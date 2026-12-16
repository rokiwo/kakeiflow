import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CardBilling = require('../src/cardBilling.js');
const Investments = require('../src/investments.js');
const StoreAPI = require('../src/store.js');

function createMockStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
  };
}

// =========================================================================
// 1. Credit Card Closing-Day-Only Settlement (15日締め・翌月10日引落)
// =========================================================================
{
  const store = {
    accounts: [
      { id: 'bank-1', name: '楽天銀行', type: 'bank', balance: 200000 },
      {
        id: 'card-1',
        name: '三井住友カード',
        type: 'credit_card',
        balance: 42000,
        linkedBankAccountId: 'bank-1',
        closingDay: 15,
        paymentMonthOffset: 1,
        paymentDay: 10,
        settledCycles: []
      }
    ],
    transactions: [
      // Closed cycle (11/16 - 12/15) -> 30,000 total
      { id: 't1', type: 'expense', date: '2026-12-05', amount: 18000, fromAccountId: 'card-1' },
      { id: 't2', type: 'expense', date: '2026-12-15', amount: 12000, fromAccountId: 'card-1' },
      // Post-closing cycle (12/16 - 01/15) -> 12,000 total (MUST NOT BE RESET ON 01/10!)
      { id: 't3', type: 'expense', date: '2026-12-20', amount: 7500, fromAccountId: 'card-1' },
      { id: 't4', type: 'expense', date: '2027-01-08', amount: 4500, fromAccountId: 'card-1' }
    ],
    cardSettlements: []
  };

  // Day BEFORE payment day (2027-01-09)
  const before = CardBilling.getCardSummary(store.accounts[1], store.transactions, '2027-01-09');
  assert.equal(before.closedTotalAmount, 30000, 'Closed amount before payment day should be 30000');
  assert.equal(before.postClosingAmount, 12000, 'Post-closing amount should be 12000');
  assert.equal(before.totalUnsettled, 42000);

  const runBefore = CardBilling.processCardWithdrawals(store, '2027-01-09');
  assert.equal(runBefore.settlements.length, 0, 'Should NOT withdraw before payment day');
  assert.equal(runBefore.store.accounts[0].balance, 200000);

  // ON payment day (2027-01-10)
  const runOnPayDay = CardBilling.processCardWithdrawals(runBefore.store, '2027-01-10');
  assert.equal(runOnPayDay.settlements.length, 1, 'Should auto-withdraw exactly 1 cycle on payment day');
  assert.equal(runOnPayDay.settlements[0].amount, 30000, 'Must deduct ONLY closing-day cumulative (30,000)');
  assert.equal(runOnPayDay.store.accounts[0].balance, 170000, 'Bank balance must become 170,000');
  assert.equal(runOnPayDay.store.accounts[1].balance, 12000, 'Card remaining balance must preserve post-closing 12,000');

  const afterSummary = CardBilling.getCardSummary(runOnPayDay.store.accounts[1], runOnPayDay.store.transactions, '2027-01-10');
  assert.equal(afterSummary.closedTotalAmount, 0, 'Closed cumulative must be reset to 0');
  assert.equal(afterSummary.postClosingAmount, 12000, 'Post-closing cumulative must remain 12,000');

  // Re-opening app same day or next day must be idempotent
  const runAgain = CardBilling.processCardWithdrawals(runOnPayDay.store, '2027-01-11');
  assert.equal(runAgain.settlements.length, 0, 'Must not double-withdraw');
  assert.equal(runAgain.store.accounts[0].balance, 170000);
  console.log('PASS [1]: 15日締め・翌月10日払い 自動引落＆締め日基準リセット');
}

// =========================================================================
// 2. Month-end closing card (月末締め・翌月27日払い) & Feb 28 clamp
// =========================================================================
{
  const card = {
    id: 'card-rakuten',
    name: '楽天カード',
    type: 'credit_card',
    balance: 34000,
    linkedBankAccountId: 'bank-main',
    closingDay: 31,
    paymentMonthOffset: 1,
    paymentDay: 27,
    settledCycles: []
  };
  const febCycle = CardBilling.buildCycle(card, 2027, 2);
  assert.equal(febCycle.closingDate, '2027-02-28', 'Feb non-leap closing day clamps to 28');
  assert.equal(febCycle.paymentDate, '2027-03-27');

  const store = {
    accounts: [
      { id: 'bank-main', name: 'メイン銀行', type: 'bank', balance: 100000 },
      card
    ],
    transactions: [
      { id: 'nov-1', type: 'expense', date: '2026-11-30', amount: 25000, fromAccountId: 'card-rakuten' },
      { id: 'dec-1', type: 'expense', date: '2026-12-10', amount: 9000, fromAccountId: 'card-rakuten' }
    ],
    cardSettlements: []
  };
  const res = CardBilling.processCardWithdrawals(store, '2026-12-27');
  assert.equal(res.settlements.length, 1);
  assert.equal(res.settlements[0].amount, 25000);
  assert.equal(res.store.accounts[0].balance, 75000);
  assert.equal(res.store.accounts[1].balance, 9000);
  console.log('PASS [2]: 月末締め・翌月27日払い ＆ 2月28日クランプ');
}

// =========================================================================
// 3. One-Time Migration: Keep Fixed Costs, Delete Income & Variable Expenses
// =========================================================================
{
  const legacyStore = {
    accounts: StoreAPI.createDefaultAccounts(),
    recurringRules: StoreAPI.createDefaultRecurringRules('2026-12'),
    transactions: [
      { id: 'tx-fixed-1', type: 'expense', date: '2026-12-01', amount: 10000, fromAccountId: 'acc-bank-main', recurringRuleId: 'rec-8-nisa', source: 'recurring' },
      { id: 'tx-salary', type: 'income', date: '2026-12-01', amount: 299965, toAccountId: 'acc-bank-main', source: 'manual' },
      { id: 'tx-var-1', type: 'expense', date: '2026-12-05', amount: 3200, fromAccountId: 'acc-card-main', source: 'manual' },
      { id: 'tx-var-2', type: 'expense', date: '2026-12-08', amount: 1500, fromAccountId: 'acc-cash-wallet', source: 'ai' }
    ]
  };
  const storage = createMockStorage({
    kakeiflow_store_data_permanent: JSON.stringify(legacyStore)
  });

  const init1 = StoreAPI.loadAndInitializeStore(storage, new Date('2026-12-16T12:00:00'));
  assert.equal(init1.didInitialReset, true);
  assert.equal(init1.removedNonFixedCount, 3, 'Should remove salary + 2 variable expenses');
  assert.equal(init1.store.transactions.length, 1, 'Should preserve fixed transaction');
  assert.equal(init1.store.transactions[0].id, 'tx-fixed-1');

  // Adding a new manual tx and reloading should NOT reset again
  init1.store.transactions.unshift({
    id: 'tx-new-manual',
    type: 'expense',
    date: '2026-12-16',
    amount: 500,
    fromAccountId: 'acc-cash-wallet',
    source: 'manual'
  });
  StoreAPI.saveStore(init1.store, storage);
  const init2 = StoreAPI.loadAndInitializeStore(storage, new Date('2026-12-16T13:00:00'));
  assert.equal(init2.didInitialReset, false);
  assert.ok(init2.store.transactions.some((t) => t.id === 'tx-new-manual'), 'New tx must persist after migration');
  console.log('PASS [3]: 初回マイグレーション（固定費残し・収入＆変動費リセット）');
}

// =========================================================================
// 4. Multi-NISA (3 default + add 4th), Years+Months Duration, iDeCo, Friday Chart
// =========================================================================
{
  let store = StoreAPI.createDefaultStore(new Date('2026-12-16T12:00:00'));

  // Preset 3 banks exist
  const bankNames = store.accounts.filter((a) => a.type === 'bank').map((a) => a.name);
  assert.deepEqual(bankNames, ['みなと銀行', 'JAバンク', '三井住友銀行'], 'Default 3 banks must be pre-registered');

  // 3 NISA accounts + 1 iDeCo by default
  assert.equal(store.investmentAccounts.filter((a) => a.group === 'nisa').length, 3);
  assert.equal(store.investmentAccounts.filter((a) => a.group === 'ideco').length, 1);

  // Set multi-year history on NISA① (3年3か月 = 39か月 + 1か月自動 = 40か月 = 3年4か月) and iDeCo (2年0か月 = 24か月 + 1 = 25か月)
  store.investmentAccounts[0].pastMonthsOffset = 39;
  store.investmentAccounts[0].pastPrincipalOffset = 390000;
  store.investmentAccounts[1].pastPrincipalOffset = 500000;
  store.investmentAccounts[2].pastPrincipalOffset = 200000;
  store.investmentAccounts[3].pastMonthsOffset = 24;
  store.investmentAccounts[3].pastPrincipalOffset = 120000;

  // Add a 4th NISA account dynamically
  store.investmentAccounts.push(
    Investments.normalizeInvestmentAccount({
      id: 'inv-nisa-4',
      name: 'NISA④（追加枠）',
      group: 'nisa',
      mode: 'lump',
      pastMonthsOffset: 6,
      pastPrincipalOffset: 100000
    }, 4)
  );

  // 2026-12-18 is Friday!
  let inv = Investments.getInvestmentSummary(store, new Date('2026-12-18T12:00:00'));
  assert.equal(inv.nisaItems.length, 4, 'Should support 4th NISA account');
  assert.equal(inv.nisaItems[0].monthsCount, 40, '39 past + 1 executed = 40 months');
  assert.equal(inv.nisaItems[0].durationLabel, '3年4か月（40か月）');
  assert.equal(inv.idecoItems[0].monthsCount, 25, '24 past + 1 executed = 25 months');
  assert.equal(inv.idecoItems[0].durationLabel, '2年1か月（25か月）');
  assert.equal(inv.needsFridayPrompt, true, 'Should prompt on Friday when unrecorded');
  assert.equal(inv.latestFriday, '2026-12-18');

  // Record 2 consecutive Friday snapshots
  store = Investments.upsertWeeklySnapshot(store, {
    date: '2026-12-11',
    values: {
      'inv-nisa-1': 420000,
      'inv-nisa-2': 520000,
      'inv-nisa-3': 205000,
      'inv-nisa-4': 102000,
      'inv-ideco-1': 135000
    }
  });
  store = Investments.upsertWeeklySnapshot(store, {
    date: '2026-12-18',
    values: {
      'inv-nisa-1': 428000,
      'inv-nisa-2': 530000,
      'inv-nisa-3': 210000,
      'inv-nisa-4': 104000,
      'inv-ideco-1': 138000
    }
  });

  inv = Investments.getInvestmentSummary(store, new Date('2026-12-18T15:00:00'));
  assert.equal(inv.needsFridayPrompt, false, 'Prompt clears once Friday snapshot is recorded');
  assert.equal(inv.nisaTotal.value, 428000 + 530000 + 210000 + 104000);
  assert.equal(inv.idecoTotal.value, 138000);
  assert.equal(inv.wowTotal, 28000);

  const svgGain = Investments.renderChartSVG(inv, 'all', 'gain');
  const svgVal = Investments.renderChartSVG(inv, 'all', 'value');
  const svgOne = Investments.renderChartSVG(inv, 'inv-nisa-3', 'gain');
  assert.ok(svgGain.includes('<svg') && svgGain.includes('増減・損益') && svgGain.includes('+¥'), 'Gain chart renders net profit (+¥) and zero line');
  assert.ok(svgVal.includes('<svg') && svgVal.includes('<polyline'), 'Value chart renders SVG polyline');
  assert.ok(svgOne.includes('NISA③'), 'Individual NISA account gain chart renders cleanly');
  console.log('PASS [4]: 3銀行プリセット・NISA複数口座(3+追加)・年数/月数累計・毎週金曜チャート');
}

// =========================================================================
// 5. Exact Current Cumulative Input (No +5000/+1m Double Count) & Next-Month Auto-Increment
// =========================================================================
{
  let store = StoreAPI.createDefaultStore(new Date('2026-12-17T00:00:00'));
  // Dec 2026 fixed cost for iDeCo (¥5,000) already exists in store.transactions
  const exec = Investments.getRuleExecutedStats(store, 'rec-1-ideco');
  assert.equal(exec.executedMonths, 1);
  assert.equal(exec.executedPrincipal, 5000);

  // User enters exact current cumulative: 3年2か月 (38m) & ¥190,000
  const ideco = store.investmentAccounts.find((a) => a.id === 'inv-ideco-1');
  ideco.pastMonthsOffset = 38 - exec.executedMonths;
  ideco.pastPrincipalOffset = 190000 - exec.executedPrincipal;

  const decSummary = Investments.getInvestmentSummary(store, new Date('2026-12-17T00:00:00'));
  assert.equal(decSummary.idecoItems[0].principal, 190000, 'Must be EXACT ¥190,000 without double-counting ¥5,000');
  assert.equal(decSummary.idecoItems[0].monthsCount, 38, 'Must be EXACT 38 months (3年2か月)');

  // Next month (2027-01-01) arrives -> fixed cost runs automatically!
  const janRun = StoreAPI.runMonthlyRecurringRules(store, '2027-01-01');
  assert.ok(janRun.executedCount >= 1);
  const janSummary = Investments.getInvestmentSummary(janRun.store, new Date('2027-01-01T12:00:00'));
  assert.equal(janSummary.idecoItems[0].principal, 195000, 'Next month auto-adds +¥5,000 -> ¥195,000');
  assert.equal(janSummary.idecoItems[0].monthsCount, 39, 'Next month auto-adds +1 month -> 39 months (3年3か月)');
  assert.equal(janSummary.idecoItems[0].durationLabel, '3年3か月（39か月）');
  console.log('PASS [5]: iDeCo/NISA現時点累計の二重加算防止＆翌月引落日での自動＋1か月/元本加算');
}

console.log('\nALL TESTS PASSED!');
