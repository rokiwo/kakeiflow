import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CardBilling = require('../src/cardBilling.js');
const Investments = require('../src/investments.js');
const Loans = require('../src/loans.js');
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

// =========================================================================
// 6. Loan Remaining Balance (Fixed Linkage + Zero Double Deduct + Prepayment + Undo)
// =========================================================================
{
  let store = StoreAPI.createDefaultStore(new Date('2026-12-17T00:00:00'));
  // Give みなと銀行 ¥1,000,000
  store.accounts[0].balance = 1000000;

  // Set current remaining balance of 住宅ローン to ¥18,000,000 (Dec fixed ¥38,864 already exists)
  store = Loans.upsertLoan(store, {
    id: 'loan-housing',
    name: '住宅ローン',
    currentRemaining: 18000000,
    linkedRuleId: 'rec-4-loan'
  });

  let ls = Loans.getLoanSummary(store);
  assert.equal(ls.items[0].remaining, 18000000, 'Loan balance must be EXACT ¥18,000,000 right after setting');

  // Next month (2027-01-01): fixed loan ¥38,864 runs automatically
  const janRun = StoreAPI.runMonthlyRecurringRules(store, '2027-01-01');
  store = janRun.store;
  ls = Loans.getLoanSummary(store);
  assert.equal(ls.items[0].remaining, 18000000 - 38864, 'Next month auto-deducts ¥38,864 from loan balance');

  // Prepayment (繰り上げ返済) ¥500,000 from みなと銀行
  const bankBeforePrepay = store.accounts.find((a) => a.id === 'acc-bank-minato').balance;
  store = Loans.addPrepayment(
    store,
    { loanId: 'loan-housing', amount: 500000, fromAccountId: 'acc-bank-minato', date: '2027-01-15', memo: 'ボーナス' },
    StoreAPI.applyTransactionToAccounts
  );
  ls = Loans.getLoanSummary(store);
  assert.equal(ls.items[0].remaining, 18000000 - 38864 - 500000, 'Prepayment reduces loan balance immediately');
  assert.equal(
    store.accounts.find((a) => a.id === 'acc-bank-minato').balance,
    bankBeforePrepay - 500000,
    'Prepayment deducts ¥500,000 from linked bank account'
  );

  // Undo prepayment -> BOTH loan balance and bank balance restore exactly
  const prepayId = store.loans[0].prepayments[0].id;
  store = Loans.removePrepayment(store, 'loan-housing', prepayId, StoreAPI.applyTransactionToAccounts);
  ls = Loans.getLoanSummary(store);
  assert.equal(ls.items[0].remaining, 18000000 - 38864, 'Undoing prepayment restores loan balance');
  assert.equal(
    store.accounts.find((a) => a.id === 'acc-bank-minato').balance,
    bankBeforePrepay,
    'Undoing prepayment restores bank balance'
  );
  console.log('PASS [6]: ローン残高連動（二重引落なし・翌月自動減算・繰り上げ返済＆取消）');
}

// =========================================================================
// 7. Reserve-Bank Linking (NO Bank Deduct on Deposit; BOTH Deducted on Spend + Reversal)
// =========================================================================
{
  let store = StoreAPI.createDefaultStore(new Date('2026-12-17T00:00:00'));
  store.accounts.find((a) => a.id === 'acc-bank-minato').balance = 500000;
  // Utility reserve starts at ¥20,000 linked to みなと銀行 (deductBankOnDeposit: false)
  const utilBefore = store.accounts.find((a) => a.id === 'acc-res-utility').balance;
  assert.equal(utilBefore, 20000);

  // Run Jan 2027 monthly recurring fixed costs
  const janRun = StoreAPI.runMonthlyRecurringRules(store, '2027-01-01');
  store = janRun.store;

  // Real cash outflows ONLY:
  // 管理費(23150) + ローン(38864) + 妻へ(5000) + 仕事投資(980) + リース(17820) + NISA(10000) + iDeCo(5000) = 100,814
  // Bank-internal reserves (光熱費20000+医療9000+車検5000+夫婦35000+火災3000+固定資産税7500+予備5000 = 84,500) MUST NOT deduct from bank!
  const expectedBankAfterJan = 500000 - (23150 + 38864 + 5000 + 980 + 17820 + 10000 + 5000);
  assert.equal(
    store.accounts.find((a) => a.id === 'acc-bank-minato').balance,
    expectedBankAfterJan,
    'Bank-internal reserves MUST NOT deduct from bank on monthly fixed run'
  );
  assert.equal(
    store.accounts.find((a) => a.id === 'acc-res-utility').balance,
    40000,
    'Utility reserve MUST still increase by +¥20,000'
  );

  // Now spend ¥15,000 FROM 光熱費積立 -> BOTH 光熱費積立 and みなと銀行 must decrease by ¥15,000!
  const spendTx = {
    id: 'tx-res-spend-test',
    type: 'expense',
    date: '2027-01-20',
    amount: 15000,
    fromAccountId: 'acc-res-utility',
    linkedBankAccountId: 'acc-bank-minato',
    category: '水道・光熱費',
    description: '電気代'
  };
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, spendTx, 1);
  assert.equal(store.accounts.find((a) => a.id === 'acc-res-utility').balance, 25000, 'Reserve reduced by ¥15,000');
  assert.equal(store.accounts.find((a) => a.id === 'acc-bank-minato').balance, expectedBankAfterJan - 15000, 'Linked bank ALSO reduced by ¥15,000');

  // Reverse/delete that spend -> BOTH restore to exact yen!
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, spendTx, -1);
  assert.equal(store.accounts.find((a) => a.id === 'acc-res-utility').balance, 40000, 'Reserve restored on delete');
  assert.equal(store.accounts.find((a) => a.id === 'acc-bank-minato').balance, expectedBankAfterJan, 'Linked bank restored on delete');
  console.log('PASS [7]: 積立固定費は銀行から引かず・積立取崩時に連動銀行も同時引落＆削除時完全復元');
}

// =========================================================================
// 8. Home Total = Bank Total + NISA Total (Strictly Excluding iDeCo)
// =========================================================================
{
  let store = StoreAPI.createDefaultStore(new Date('2026-12-17T00:00:00'));
  store.accounts.find((a) => a.id === 'acc-bank-minato').balance = 300000;
  store.accounts.find((a) => a.id === 'acc-bank-ja').balance = 200000;
  store = Investments.upsertWeeklySnapshot(store, {
    date: '2026-12-18',
    values: {
      'inv-nisa-1': 150000,
      'inv-nisa-2': 250000,
      'inv-nisa-3': 100000,
      'inv-ideco-1': 190000
    }
  });
  const bankTotal = store.accounts.filter((a) => a.type === 'bank').reduce((s, a) => s + a.balance, 0);
  const inv = Investments.getInvestmentSummary(store);
  const homeTotal = bankTotal + inv.nisaTotal.value;
  assert.equal(bankTotal, 500000);
  assert.equal(inv.nisaTotal.value, 500000);
  assert.equal(inv.idecoTotal.value, 190000);
  assert.equal(homeTotal, 1000000, 'Home total must be Bank(500k) + NISA(500k) = 1,000,000, EXCLUDING iDeCo(190k)');
  console.log('PASS [8]: ホーム合計＝銀行合計＋NISA合計（iDeCo除外）');
}

// =========================================================================
// 9. Editing Pre-Withdrawal Card Amounts (Both Increase & Decrease!)
// =========================================================================
{
  let store = {
    accounts: [
      { id: 'bank-1', name: 'みなと銀行', type: 'bank', balance: 200000 },
      {
        id: 'card-1',
        name: '楽天カード',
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
      { id: 'c1', type: 'expense', date: '2026-12-10', amount: 30000, fromAccountId: 'card-1' },
      { id: 'c2', type: 'expense', date: '2026-12-20', amount: 12000, fromAccountId: 'card-1' }
    ],
    cardSettlements: []
  };

  // Decrease closed amount from 30,000 -> 22,000 (-8,000) and post-closing from 12,000 -> 8,000 (-4,000)
  store.transactions.unshift({ id: 'adj1', type: 'expense', date: '2026-12-15', amount: -8000, fromAccountId: 'card-1' });
  store.transactions.unshift({ id: 'adj2', type: 'expense', date: '2026-12-22', amount: -4000, fromAccountId: 'card-1' });

  const beforePay = CardBilling.getCardSummary(store.accounts[1], store.transactions, '2027-01-09');
  assert.equal(beforePay.closedTotalAmount, 22000, 'Edited closed amount must reflect exact decrease to 22,000');
  assert.equal(beforePay.postClosingAmount, 8000, 'Edited post-closing amount must reflect exact decrease to 8,000');

  // On payment day 2027-01-10 -> withdraws ONLY edited ¥22,000 and keeps ¥8,000!
  const settled = CardBilling.processCardWithdrawals(store, '2027-01-10');
  assert.equal(settled.settlements[0].amount, 22000);
  assert.equal(settled.store.accounts[0].balance, 200000 - 22000);
  assert.equal(settled.store.accounts[1].balance, 8000);
  console.log('PASS [9]: カード引き落とし前金額の増減編集＆正確な引落反映');
}

// =========================================================================
// 10. Reserve Spent via Credit Card (Reserve -, Card +, Bank 0 until Payment Day!)
// =========================================================================
{
  let store = {
    accounts: [
      { id: 'bank-minato', name: 'みなと銀行', type: 'bank', balance: 300000 },
      {
        id: 'card-rakuten',
        name: '楽天カード',
        type: 'credit_card',
        balance: 0,
        linkedBankAccountId: 'bank-minato',
        closingDay: 15,
        paymentMonthOffset: 1,
        paymentDay: 10,
        settledCycles: []
      },
      {
        id: 'res-gas',
        name: 'ガソリン積立',
        type: 'reserve',
        balance: 20000,
        linkedBankAccountId: 'card-rakuten',
        deductBankOnDeposit: false
      }
    ],
    transactions: [],
    cardSettlements: []
  };

  // Spend ¥8,000 BEFORE closing day (12/10) from ガソリン積立 via 楽天カード
  const gasTx1 = {
    id: 'tx-gas-1',
    type: 'expense',
    date: '2026-12-10',
    amount: 8000,
    fromAccountId: 'res-gas',
    linkedBankAccountId: 'card-rakuten',
    category: '自動車',
    description: 'ガソリン'
  };
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, gasTx1, 1);
  store.transactions.unshift(gasTx1);

  // Spend ¥3,000 AFTER closing day (12/20) from ガソリン積立 via 楽天カード
  const gasTx2 = {
    id: 'tx-gas-2',
    type: 'expense',
    date: '2026-12-20',
    amount: 3000,
    fromAccountId: 'res-gas',
    linkedBankAccountId: 'card-rakuten',
    category: '自動車',
    description: 'ガソリン2'
  };
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, gasTx2, 1);
  store.transactions.unshift(gasTx2);

  // Right after spending (before payment day):
  assert.equal(store.accounts.find((a) => a.id === 'res-gas').balance, 9000, 'Reserve reduced by 8,000 + 3,000 -> 9,000');
  assert.equal(store.accounts.find((a) => a.id === 'bank-minato').balance, 300000, 'Bank NOT deducted yet before card payment day!');

  const cardBefore = CardBilling.getCardSummary(store.accounts[1], store.transactions, '2027-01-09');
  assert.equal(cardBefore.closedTotalAmount, 8000, 'Closed card bill includes ¥8,000 gas');
  assert.equal(cardBefore.postClosingAmount, 3000, 'Post-closing card bill includes ¥3,000 gas');

  // On payment day (2027-01-10):
  const settled = CardBilling.processCardWithdrawals(store, '2027-01-10');
  assert.equal(settled.settlements.length, 1);
  assert.equal(settled.settlements[0].amount, 8000);
  assert.equal(settled.store.accounts.find((a) => a.id === 'bank-minato').balance, 292000, 'Bank deducted EXACTLY ONCE (¥8,000) on payment day');
  assert.equal(settled.store.accounts.find((a) => a.id === 'card-rakuten').balance, 3000, 'Post-closing ¥3,000 remains intact');
  assert.equal(settled.store.accounts.find((a) => a.id === 'res-gas').balance, 9000, 'Reserve stays 9,000');
  console.log('PASS [10]: 積立からクレカ払い（使用時:積立-＆クレカ+＆銀行±0 → 引落日:銀行から1回だけ-＆締め後維持）');
}

// =========================================================================
// 11. E-Money Charging (Cash -> Halows, Credit Card -> PayPay + Card Billing!)
// =========================================================================
{
  let store = {
    accounts: [
      { id: 'bank-minato', name: 'みなと銀行', type: 'bank', balance: 200000 },
      { id: 'cash-1', name: '現金', type: 'cash', balance: 10000 },
      { id: 'em-halows', name: 'ハローズカード', type: 'emoney', balance: 500, chargeSourceAccountId: 'cash-1' },
      { id: 'em-paypay', name: 'PayPay', type: 'emoney', balance: 1000, chargeSourceAccountId: 'card-1' },
      {
        id: 'card-1',
        name: '楽天カード',
        type: 'credit_card',
        balance: 0,
        linkedBankAccountId: 'bank-minato',
        closingDay: 15,
        paymentMonthOffset: 1,
        paymentDay: 10,
        settledCycles: []
      }
    ],
    transactions: [],
    cardSettlements: []
  };

  // 1) Charge ¥3,000 from 現金 -> ハローズカード
  const chargeCash = {
    id: 'tx-chg-1',
    type: 'transfer',
    date: '2026-12-10',
    amount: 3000,
    fromAccountId: 'cash-1',
    toAccountId: 'em-halows',
    category: 'チャージ'
  };
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, chargeCash, 1);
  store.transactions.unshift(chargeCash);
  assert.equal(store.accounts.find((a) => a.id === 'cash-1').balance, 7000, 'Cash decreases by ¥3,000');
  assert.equal(store.accounts.find((a) => a.id === 'em-halows').balance, 3500, 'Halows increases by ¥3,000');

  // 2) Charge ¥10,000 from 楽天カード -> PayPay (before closing day 12/15)
  const chargeCard = {
    id: 'tx-chg-2',
    type: 'transfer',
    date: '2026-12-12',
    amount: 10000,
    fromAccountId: 'card-1',
    toAccountId: 'em-paypay',
    category: 'チャージ'
  };
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, chargeCard, 1);
  store.transactions.unshift(chargeCard);
  assert.equal(store.accounts.find((a) => a.id === 'em-paypay').balance, 11000, 'PayPay increases by ¥10,000');
  assert.equal(store.accounts.find((a) => a.id === 'bank-minato').balance, 200000, 'Bank untouched before card payment day');

  const cardSum = CardBilling.getCardSummary(store.accounts[4], store.transactions, '2027-01-09');
  assert.equal(cardSum.closedTotalAmount, 10000, 'Card charge ¥10,000 appears in closed card bill');

  // On payment day 2027-01-10 -> bank deducts ¥10,000, card resets to ¥0, PayPay stays ¥11,000!
  const settled = CardBilling.processCardWithdrawals(store, '2027-01-10');
  assert.equal(settled.settlements[0].amount, 10000);
  assert.equal(settled.store.accounts.find((a) => a.id === 'bank-minato').balance, 190000);
  assert.equal(settled.store.accounts.find((a) => a.id === 'card-1').balance, 0);
  assert.equal(settled.store.accounts.find((a) => a.id === 'em-paypay').balance, 11000);
  console.log('PASS [11]: 電子マネーチャージ（現金→ハローズ / クレカ→PayPay＆カード引落連動）');
}

// =========================================================================
// Test 12: Audit Regression (積立カード払い明細編集・マイナスカード調整・繰り上げ編集)
// =========================================================================
{
  let store = {
    accounts: [
      { id: 'bank-1', name: 'みなと銀行', type: 'bank', balance: 200000 },
      { id: 'card-1', name: '楽天カード', type: 'credit_card', balance: 0, closingDay: 15, paymentDay: 10, paymentMonthOffset: 1, linkedBankAccountId: 'bank-1' },
      { id: 'res-gas', name: 'ガソリン積立', type: 'reserve', balance: 15000, linkedBankAccountId: 'card-1', deductBankOnDeposit: false }
    ],
    transactions: [],
    recurringRules: [],
    loans: [{ id: 'loan-1', name: '住宅ローン', baseRemaining: 1000000, linkedRuleId: '', prepayments: [] }]
  };

  // 1) Reserve-linked credit card expense: ¥5,000, then edited to ¥6,500
  const oldTx = {
    id: 'tx-gas-1',
    type: 'expense',
    date: '2026-12-10',
    amount: 5000,
    fromAccountId: 'res-gas',
    linkedBankAccountId: 'card-1',
    category: '自動車',
    description: 'ガソリン給油'
  };
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, oldTx, 1);
  store.transactions.unshift(oldTx);
  assert.equal(store.accounts.find((a) => a.id === 'res-gas').balance, 10000);
  assert.equal(CardBilling.getCardSummary(store.accounts[1], store.transactions, '2027-01-09').closedTotalAmount, 5000);

  // Edit amount 5000 -> 6500 while preserving fromAccountId === 'res-gas' & linkedBankAccountId === 'card-1'
  const newTx = Object.assign({}, oldTx, { amount: 6500 });
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, oldTx, -1);
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, newTx, 1);
  store.transactions = [newTx];
  assert.equal(store.accounts.find((a) => a.id === 'res-gas').balance, 8500, 'Edited reserve tx adjusts reserve by exact delta');
  assert.equal(store.accounts.find((a) => a.id === 'bank-1').balance, 200000, 'Bank remains untouched until card payment day');
  assert.equal(CardBilling.getCardSummary(store.accounts[1], store.transactions, '2027-01-09').closedTotalAmount, 6500, 'Card closed bill reflects ¥6,500');

  // 2) Negative card adjustment (-¥2,000) reduces closed bill to ¥4,500
  const negAdj = {
    id: 'tx-adj-1',
    type: 'expense',
    date: '2026-12-12',
    amount: -2000,
    fromAccountId: 'card-1',
    category: 'カード残高調整',
    description: 'カード使用額調整'
  };
  store.transactions.unshift(negAdj);
  assert.equal(CardBilling.getCardSummary(store.accounts[1], store.transactions, '2027-01-09').closedTotalAmount, 4500, 'Negative card adjustment reduces closed bill');

  // 3) Loan prepayment ¥100,000 then edited to ¥120,000 keeps loan balance and bank balance synced
  store = Loans.upsertLoan(store, { id: 'loan-1', name: '住宅ローン', currentRemaining: 1000000, linkedRuleId: '' });
  store = Loans.addPrepayment(
    store,
    { loanId: 'loan-1', date: '2026-12-13', amount: 100000, fromAccountId: 'bank-1', memo: 'ボーナス' },
    StoreAPI.applyTransactionToAccounts
  );
  assert.equal(Loans.getLoanSummary(store).items[0].remaining, 900000);
  assert.equal(store.accounts.find((a) => a.id === 'bank-1').balance, 100000);

  const prepayTx = store.transactions.find((t) => t.loanPrepaymentId);
  const editedPrepayTx = Object.assign({}, prepayTx, { amount: 120000 });
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, prepayTx, -1);
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, editedPrepayTx, 1);
  store.transactions = store.transactions.map((t) => (t.id === prepayTx.id ? editedPrepayTx : t));
  store.loans = store.loans.map((l) =>
    l.id === 'loan-1'
      ? Object.assign({}, l, {
          prepayments: l.prepayments.map((p) => (p.id === prepayTx.loanPrepaymentId ? Object.assign({}, p, { amount: 120000 }) : p))
        })
      : l
  );
  assert.equal(Loans.getLoanSummary(store).items[0].remaining, 880000, 'Edited prepayment updates loan remaining');
  assert.equal(store.accounts.find((a) => a.id === 'bank-1').balance, 80000, 'Edited prepayment updates bank balance');

  console.log('PASS [12]: 監査リグレッション（積立カード払い編集・マイナスカード調整・繰り上げ返済編集）');
}

// =========================================================================
// Test 13: Annual Summary (1月1日〜12月31日 厳密集計・振替除外・月別＆カテゴリ別)
// =========================================================================
{
  const txs = [
    // Out of 2026 bounds (must be excluded from 2026, included in 2025/2027)
    { id: 't-2025', type: 'income', date: '2025-12-31', amount: 300000, category: '給与' },
    { id: 't-2027', type: 'expense', date: '2027-01-01', amount: 50000, category: '食費' },
    // Strictly inside 2026 (Jan 1 & Dec 31 boundary)
    { id: 't-jan1-inc', type: 'income', date: '2026-01-01', amount: 250000, category: '給与' },
    { id: 't-jan-fix', type: 'expense', date: '2026-01-10', amount: 80000, category: '住宅・ローン', recurringRuleId: 'rec-1' },
    { id: 't-jun-var', type: 'expense', date: '2026-06-15', amount: 20000, category: '食費' },
    { id: 't-dec31-var', type: 'expense', date: '2026-12-31', amount: 15000, category: '食費' },
    // Transfer / charge (must be excluded to prevent double counting)
    { id: 't-trf', type: 'transfer', date: '2026-06-20', amount: 100000, category: 'カード引落' }
  ];

  const years = StoreAPI.getAvailableYears(txs, 2026);
  assert.deepEqual(years, [2027, 2026, 2025], 'Available years sorted descending');

  const ann2026 = StoreAPI.computeAnnualSummary(txs, 2026);
  assert.equal(ann2026.startDate, '2026-01-01');
  assert.equal(ann2026.endDate, '2026-12-31');
  assert.equal(ann2026.income, 250000, '2026 income includes 1/1 and excludes 2025-12-31');
  assert.equal(ann2026.fixedExpense, 80000, '2026 fixed expense');
  assert.equal(ann2026.variableExpense, 35000, '2026 variable expense includes 12/31 and excludes 2027-01-01');
  assert.equal(ann2026.totalExpense, 115000, '2026 total expense excludes transfer');
  assert.equal(ann2026.net, 135000, '2026 net = income - totalExpense');
  assert.equal(ann2026.months.length, 12);
  assert.equal(ann2026.months[0].net, 170000, 'Jan net = 250k - 80k');
  assert.equal(ann2026.months[5].totalExpense, 20000, 'Jun expense = 20k (transfer excluded)');
  assert.equal(ann2026.months[11].totalExpense, 15000, 'Dec expense = 15k (12/31 included)');
  assert.equal(ann2026.byCategory[0].name, '住宅・ローン');
  assert.equal(ann2026.byCategory[1].name, '食費');
  assert.equal(ann2026.byCategory[1].amount, 35000);

  const ann2025 = StoreAPI.computeAnnualSummary(txs, 2025);
  assert.equal(ann2025.income, 300000);
  assert.equal(ann2025.net, 300000);

  console.log('PASS [13]: 年間収支まとめ（1/1〜12/31 厳密集計・振替除外・月別＆カテゴリ別）');
}

// =========================================================================
// Test 14: 残高誤差調整（家計簿反映ON/OFF・財布増減・積立連動非破壊・カード家計簿外）
// =========================================================================
{
  let accounts = [
    { id: 'cash-1', name: '現金（財布）', type: 'cash', balance: 10000 },
    { id: 'bank-1', name: 'みなと銀行', type: 'bank', balance: 100000 },
    { id: 'card-1', name: '楽天カード', type: 'credit_card', balance: 0, closingDay: 15, paymentDay: 10, paymentMonthOffset: 1, linkedBankAccountId: 'bank-1' },
    { id: 'res-1', name: 'ガソリン積立', type: 'reserve', balance: 20000, linkedBankAccountId: 'bank-1' }
  ];
  let txs = [];

  // 1) Wallet shortage: ¥10,000 -> ¥8,800 (reflect ON) -> expense ¥1,200
  const txShort = StoreAPI.createBalanceAdjustmentTx(accounts[0], 10000, 8800, { date: '2026-12-31', category: '残高調整', description: '月末財布チェック' });
  assert.equal(txShort.type, 'expense');
  assert.equal(txShort.amount, 1200);
  assert.equal(txShort.fromAccountId, 'cash-1');
  accounts = StoreAPI.applyTransactionToAccounts(accounts, txShort, 1);
  txs.unshift(txShort);
  assert.equal(accounts.find((a) => a.id === 'cash-1').balance, 8800);

  // 2) Wallet surplus: ¥8,800 -> ¥9,300 (reflect ON) -> income ¥500
  const txSurplus = StoreAPI.createBalanceAdjustmentTx(accounts[0], 8800, 9300, { date: '2026-12-31' });
  assert.equal(txSurplus.type, 'income');
  assert.equal(txSurplus.amount, 500);
  assert.equal(txSurplus.toAccountId, 'cash-1');
  accounts = StoreAPI.applyTransactionToAccounts(accounts, txSurplus, 1);
  txs.unshift(txSurplus);
  assert.equal(accounts.find((a) => a.id === 'cash-1').balance, 9300);

  // 3) Reserve adjustment: ¥20,000 -> ¥18,500 (reflect ON) -> reserve drops ¥1,500, linked bank untouched!
  const txRes = StoreAPI.createBalanceAdjustmentTx(accounts[3], 20000, 18500, { date: '2026-12-31' });
  assert.equal(txRes.linkedBankAccountId, '', 'Balance adjustment must not cascade to linked bank');
  accounts = StoreAPI.applyTransactionToAccounts(accounts, txRes, 1);
  txs.unshift(txRes);
  assert.equal(accounts.find((a) => a.id === 'res-1').balance, 18500);
  assert.equal(accounts.find((a) => a.id === 'bank-1').balance, 100000, 'Linked bank remains untouched');

  // 4) Card adjustment with excludeFromBudget: true -> counts in card bill, excluded from annual budget!
  txs.unshift({
    id: 'tx-card-excl',
    type: 'expense',
    date: '2026-12-10',
    amount: 7000,
    fromAccountId: 'card-1',
    category: '残高調整',
    excludeFromBudget: true
  });
  const cardSum = CardBilling.getCardSummary(accounts[2], txs, '2027-01-09');
  assert.equal(cardSum.closedTotalAmount, 7000, 'Card bill still includes excludeFromBudget adjustment');

  const ann = StoreAPI.computeAnnualSummary(txs, 2026);
  assert.equal(ann.income, 500, 'Annual income includes ¥500 surplus');
  assert.equal(ann.totalExpense, 2700, 'Annual expense includes ¥1,200 + ¥1,500 and excludes ¥7,000 excludeFromBudget');
  assert.equal(ann.net, -2200);

  // 5) Zero diff returns null
  assert.equal(StoreAPI.createBalanceAdjustmentTx(accounts[0], 9300, 9300), null);

  console.log('PASS [14]: 残高誤差調整（家計簿反映ON/OFF・財布増減・積立連動非破壊・カード家計簿外）');
}

// =========================================================================
// Test 15: 積立枠の二重支出防止・複数月スキップ固定費自動補完・過去金曜スナップ元本
// =========================================================================
{
  let store = StoreAPI.createDefaultStore(new Date('2026-12-17T00:00:00'));
  store.accounts.find((a) => a.id === 'acc-bank-minato').balance = 1000000;

  // 1) Reserve allocation excluded from totalExpense, actual spend counted once
  const utilSpend = {
    id: 'tx-util-real',
    type: 'expense',
    date: '2026-12-20',
    amount: 15000,
    fromAccountId: 'acc-res-utility',
    linkedBankAccountId: 'acc-bank-minato',
    category: '水道・光熱費',
    description: '電気代'
  };
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, utilSpend, 1);
  store.transactions.unshift(utilSpend);

  const ann2026 = StoreAPI.computeAnnualSummary(store.transactions, 2026, store.accounts);
  // Default 14 fixed = ¥185,314, of which 7 bank-internal reserves = 20000+9000+5000+35000+3000+7500+5000 = ¥84,500
  // Real fixed (loan, mgmt, wife, work, lease, nisa, ideco) = ¥100,814
  assert.equal(ann2026.reserveAllocTotal, 84500, 'Bank-internal reserve allocations separated cleanly');
  assert.equal(ann2026.fixedExpense, 100814, 'Real fixed expense excludes bank-internal reserve allocations');
  assert.equal(ann2026.variableExpense, 15000, 'Actual reserve spend counted once');
  assert.equal(ann2026.totalExpense, 115814, 'No double counting between monthly reserve alloc and real spend');

  // 2) Multi-month gap catch-up: lastExecutedMonth = 2026-12, user opens app on 2027-03-10 -> catches up Jan, Feb, Mar!
  store = Loans.upsertLoan(store, { id: 'loan-housing', name: '住宅ローン', currentRemaining: 10000000, linkedRuleId: 'rec-4-loan' });
  const catchUp = StoreAPI.runMonthlyRecurringRules(store, '2027-03-10');
  store = catchUp.store;
  assert.equal(catchUp.executedCount, 14 * 3, 'All 14 rules executed for Jan, Feb, and Mar (42 txs)');
  assert.equal(Loans.getLoanSummary(store).items[0].remaining, 10000000 - 38864 * 3, 'Loan auto-deducted 3 months');

  // 3) Backdated Friday snapshot uses principal as of that Friday (not future months!)
  // NISA rule rec-8-nisa is ¥10,000/mo on 1st: 2026-12-01, 2027-01-01, 2027-02-01, 2027-03-01 (total ¥40,000 by Mar)
  // Recording a backdated snapshot on 2027-01-15 must store principal = ¥20,000 (Dec + Jan only)!
  store = Investments.upsertWeeklySnapshot(store, { date: '2027-01-15', values: { 'inv-nisa-1': 22000, 'inv-ideco-1': 11000 } });
  const janSnap = store.investmentSnapshots.find((s) => s.date === '2027-01-15');
  assert.equal(janSnap.principals['inv-nisa-1'], 20000, 'Backdated Jan snapshot stores Dec+Jan principal (¥20,000), not Mar (¥40,000)');
  assert.equal(janSnap.principals['inv-ideco-1'], 10000, 'Backdated Jan snapshot stores Dec+Jan iDeCo principal (¥10,000)');

  // Deleting snapshot re-syncs acc-res-nisa back to current principal (¥40,000)
  store = Investments.deleteWeeklySnapshot(store, janSnap.id);
  assert.equal(store.accounts.find((a) => a.id === 'acc-res-nisa').balance, 40000, 'Deleting last snapshot re-syncs NISA reserve balance');

  console.log('PASS [15]: 積立枠の二重支出防止・複数月スキップ固定費自動補完・過去金曜スナップ元本＆削除同期');
}

// =========================================================================
// Test 16: 追加カード手動引落・リセット時ローン保全・JSON復元正規化・共通自動積立マッチ
// =========================================================================
{
  let store = {
    accounts: [
      { id: 'bank-1', name: 'みなと銀行', type: 'bank', balance: 500000 },
      { id: 'card-1', name: '楽天カード', type: 'credit_card', balance: 0, closingDay: 15, paymentDay: 10, paymentMonthOffset: 1, linkedBankAccountId: 'bank-1', settledCycles: [] },
      { id: 'res-gas', name: 'ガソリン積立', type: 'reserve', balance: 15000, linkedBankAccountId: 'card-1', deductBankOnDeposit: false, autoMatchCategory: '自動車', autoMatchKeyword: 'ガソリン' }
    ],
    transactions: [
      { id: 'tx-c1', type: 'expense', date: '2026-12-10', amount: 10000, fromAccountId: 'card-1', category: '食費' }
    ],
    recurringRules: [],
    loans: [{ id: 'loan-1', name: '住宅ローン', baseBalance: 5000000, isConfigured: true, linkedRuleId: '', prepayments: [] }]
  };

  // 1) Auto-settle Dec 15 cycle on Jan 10, then add a late receipt dated Dec 12 and settle manually -> unique withdrawal tx logged!
  store = CardBilling.processCardWithdrawals(store, '2027-01-10').store;
  assert.equal(store.accounts.find((a) => a.id === 'bank-1').balance, 490000);
  store.transactions.unshift({ id: 'tx-c2-late', type: 'expense', date: '2026-12-12', amount: 3000, fromAccountId: 'card-1', category: '食費' });
  const extraSettle = CardBilling.processCardWithdrawals(store, '2027-01-12', { manualCardId: 'card-1' });
  store = extraSettle.store;
  assert.equal(store.accounts.find((a) => a.id === 'bank-1').balance, 487000, 'Extra manual settlement deducts late ¥3,000');
  const withdrawalTxs = store.transactions.filter((t) => t.type === 'transfer' && t.cardCycleKey === '2026-12-15');
  assert.equal(withdrawalTxs.length, 2, 'Second settlement creates unique extra withdrawal tx without collision');

  // 2) Prepay loan ¥200,000 then resetNonFixedTransactions -> loan remaining stays ¥4,800,000 with empty prepayments!
  store = Loans.addPrepayment(store, { loanId: 'loan-1', amount: 200000, fromAccountId: 'bank-1', date: '2027-01-15' }, StoreAPI.applyTransactionToAccounts);
  assert.equal(Loans.getLoanSummary(store).items[0].remaining, 4800000);
  const resetRes = StoreAPI.resetNonFixedTransactions(store, '2027-01-16');
  assert.equal(resetRes.store.loans[0].prepayments.length, 0, 'Prepayment history cleaned on reset');
  assert.equal(Loans.getLoanSummary(resetRes.store).items[0].remaining, 4800000, 'Loan remaining preserved after reset');
  assert.equal(resetRes.store.accounts.find((a) => a.id === 'card-1').settledCycles.length, 0, 'Orphaned settledCycles cleaned on reset');

  // 3) normalizeImportedStore preserves restored transactions without running destructive nonFixedResetV2
  const legacyBackup = {
    accounts: [{ id: 'bank-old', name: '旧銀行', type: 'bank', balance: 123456 }],
    transactions: [{ id: 'tx-old', type: 'expense', date: '2026-11-05', amount: 5000, fromAccountId: 'bank-old', category: '食費' }]
  };
  const restored = StoreAPI.normalizeImportedStore(legacyBackup, '2026-12-17');
  assert.equal(restored.transactions.length, 1, 'Restored backup keeps its non-fixed transactions');
  assert.ok(Array.isArray(restored.loans) && restored.loans.length >= 1, 'Restored backup initializes loans cleanly');
  assert.ok(Array.isArray(restored.investmentAccounts) && restored.investmentAccounts.length >= 4, 'Restored backup initializes investmentAccounts');

  // 4) Shared findAutoMatchingReserve works for GAS / AI / Manual
  const matched = StoreAPI.findAutoMatchingReserve(store.accounts, '自動車', '', 'ENEOS ガソリン給油');
  assert.equal(matched && matched.id, 'res-gas', 'Shared auto-match helper detects ガソリン積立');

  console.log('PASS [16]: 追加カード手動引落・リセット時ローン保全・JSON復元正規化・共通自動積立マッチ');
}

// =========================================================================
// Test 17: 二重請求ゼロ保証（積立枠×クレカ非請求・相殺¥0サイクル・全経路収支一致）
// =========================================================================
{
  let store = {
    accounts: [
      { id: 'bank-1', name: 'メイン銀行', type: 'bank', balance: 300000 },
      { id: 'card-1', name: '楽天カード', type: 'credit_card', balance: 0, closingDay: 15, paymentDay: 10, paymentMonthOffset: 1, linkedBankAccountId: 'bank-1', settledCycles: [] },
      { id: 'em-paypay', name: 'PayPay', type: 'emoney', balance: 0 },
      { id: 'res-gas', name: 'ガソリン積立', type: 'reserve', balance: 0, linkedBankAccountId: 'card-1', deductBankOnDeposit: false }
    ],
    transactions: [],
    recurringRules: []
  };

  // 1) Reserve allocation tx mistakenly pointing fromAccountId to credit_card MUST NEVER be billed!
  const resAllocOnCard = {
    id: 'tx-res-alloc-card',
    type: 'expense',
    date: '2026-12-01',
    amount: 15000,
    fromAccountId: 'card-1',
    toAccountId: 'res-gas',
    reserveAllocation: true,
    category: '自動車'
  };
  store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, resAllocOnCard, 1);
  store.transactions.unshift(resAllocOnCard);
  assert.equal(store.accounts.find((a) => a.id === 'res-gas').balance, 15000);
  assert.equal(CardBilling.getCardSummary(store.accounts[1], store.transactions, '2026-12-20').totalUnsettled, 0, 'Reserve allocation is NEVER billed on credit card');

  // 2) Actual gas spend via reserve + card (¥6,000) + PayPay charge from card (¥10,000) + canceled item (+¥4,000 / -¥4,000)
  const gasSpend = { id: 'tx-gas', type: 'expense', date: '2026-12-10', amount: 6000, fromAccountId: 'res-gas', linkedBankAccountId: 'card-1', category: '自動車' };
  const paypayCharge = { id: 'tx-chg', type: 'transfer', date: '2026-12-11', amount: 10000, fromAccountId: 'card-1', toAccountId: 'em-paypay', category: 'チャージ' };
  const paypayShop = { id: 'tx-shop', type: 'expense', date: '2026-12-12', amount: 3500, fromAccountId: 'em-paypay', category: '食費' };
  const cancelPlus = { id: 'tx-c-plus', type: 'expense', date: '2026-11-10', amount: 4000, fromAccountId: 'card-1', category: '食費' };
  const cancelMinus = { id: 'tx-c-minus', type: 'expense', date: '2026-11-12', amount: -4000, fromAccountId: 'card-1', category: '残高調整' };

  [gasSpend, paypayCharge, paypayShop, cancelPlus, cancelMinus].forEach((tx) => {
    store.accounts = StoreAPI.applyTransactionToAccounts(store.accounts, tx, 1);
    store.transactions.unshift(tx);
  });

  // On 2027-01-10: Nov zero-net cycle settles silently (¥0 withdrawn), Dec cycle withdraws EXACTLY ¥16,000 (6,000 + 10,000) ONCE!
  const res = CardBilling.processCardWithdrawals(store, '2027-01-10');
  assert.equal(res.settlements.length, 1, 'Only Dec non-zero cycle creates a bank withdrawal');
  assert.equal(res.settlements[0].amount, 16000, 'Exact card withdrawal = ¥6,000 (gas) + ¥10,000 (PayPay charge), ZERO double-billing');
  assert.equal(res.store.accounts.find((a) => a.id === 'bank-1').balance, 284000, 'Bank deducted exactly ¥16,000 once');
  assert.equal(res.store.accounts.find((a) => a.id === 'card-1').balance, 0, 'Card resets to ¥0');
  assert.equal(res.store.accounts.find((a) => a.id === 'res-gas').balance, 9000, 'Reserve reduced by ¥6,000 once');
  assert.equal(res.store.accounts.find((a) => a.id === 'em-paypay').balance, 6500, 'PayPay = 10,000 - 3,500');
  assert.ok(res.store.transactions.find((t) => t.id === 'tx-c-plus').settledCycleKey, 'Zero-net canceled Nov tx marked settled cleanly');

  // Re-running processCardWithdrawals again MUST do nothing (0 settlements, bank stays 284,000)!
  const resAgain = CardBilling.processCardWithdrawals(res.store, '2027-01-15');
  assert.equal(resAgain.settlements.length, 0, 'Re-opening app NEVER double-withdraws');
  assert.equal(resAgain.store.accounts.find((a) => a.id === 'bank-1').balance, 284000);

  // Annual budget expense = ¥6,000 (gas) + ¥3,500 (PayPay shop) = ¥9,500 (reserve alloc & PayPay charge NOT double-counted!)
  const ann = StoreAPI.computeAnnualSummary(res.store.transactions, 2026, res.store.accounts);
  assert.equal(ann.totalExpense, 9500, 'Budget expense = ¥6,000 + ¥3,500 = ¥9,500 with zero double-counting');

  console.log('PASS [17]: 二重請求ゼロ保証（積立枠×クレカ非請求・相殺¥0サイクル・再起動二重引落ゼロ）');
}

// =========================================================================
// Test 18: 家計簿の集計開始日（aggregationStartDate）フィルタ＆固定費スキップ
// =========================================================================
{
  let store = StoreAPI.createDefaultStore(new Date('2026-12-18T00:00:00'));
  store.aggregationStartDate = '2026-12-20';
  store.transactions.unshift(
    { id: 'tx-pre', type: 'expense', date: '2026-12-19', amount: 50000, fromAccountId: 'acc-bank-minato', category: '食費' },
    { id: 'tx-on', type: 'expense', date: '2026-12-20', amount: 3000, fromAccountId: 'acc-bank-minato', category: '食費' },
    { id: 'tx-inc', type: 'income', date: '2026-12-25', amount: 100000, toAccountId: 'acc-bank-minato', category: '収入' }
  );

  const ann2026 = StoreAPI.computeAnnualSummary(store.transactions, 2026, store.accounts, store.aggregationStartDate);
  assert.equal(ann2026.effectiveStartDate, '2026-12-20');
  assert.equal(ann2026.totalExpense, 3000, 'Pre-start Dec 1 fixed & Dec 19 setup expense excluded; Dec 20 included');
  assert.equal(ann2026.income, 100000);
  assert.equal(ann2026.net, 97000);

  // If start date is 2027-01-01, 2026 totals must be ¥0 and Dec recurring rules before 2027-01-01 must not auto-run
  store.aggregationStartDate = '2027-01-01';
  const ann2026Zero = StoreAPI.computeAnnualSummary(store.transactions, 2026, store.accounts, store.aggregationStartDate);
  assert.equal(ann2026Zero.totalExpense, 0);
  assert.equal(ann2026Zero.income, 0);

  store.recurringRules[0].lastExecutedMonth = '';
  const skipRun = StoreAPI.runMonthlyRecurringRules(store, '2026-12-25');
  assert.equal(skipRun.executedCount, 0, 'Fixed costs scheduled before aggregationStartDate do not auto-execute');

  console.log('PASS [18]: 家計簿の集計開始日（開始前明細の集計除外・年間開始日調整・固定費自動スキップ）');
}

// =========================================================================
// Test 19: 友達用初期モード(?mode=starter)・既存データ絶対保護・自動バックアップ履歴
// =========================================================================
{
  const makeMockStorage = () => {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k)
    };
  };

  // 1) Brand-new friend opens ?mode=starter -> clean empty starter store (NO personal banks/fixed costs)
  const friendSt = makeMockStorage();
  const friendInit = StoreAPI.loadAndInitializeStore(friendSt, new Date('2026-12-18T00:00:00'), { starterMode: true });
  assert.equal(friendInit.isFreshStarter, true);
  assert.equal(friendInit.store.profileMode, 'starter');
  assert.equal(friendInit.store.recurringRules.length, 0, 'Starter has 0 personal fixed costs');
  assert.equal(friendInit.store.transactions.length, 0, 'Starter has 0 personal transactions');
  assert.equal(friendInit.store.aggregationStartDate, '2026-12-18', 'Starter defaults aggregationStartDate to today');
  assert.ok(!friendInit.store.accounts.some((a) => a.name === 'みなと銀行' || a.name === 'ハローズカード'), 'No personal bank/store names in starter');

  // Reloading friend's browser MUST keep recurringRules === [] (never inject personal 14 rules!)
  const friendReload = StoreAPI.loadAndInitializeStore(friendSt, new Date('2026-12-18T00:00:00'), { starterMode: true });
  assert.equal(friendReload.store.recurringRules.length, 0, 'Reload preserves empty starter recurringRules');

  // 2) Existing owner (with みなと銀行 ¥777,777 + 14 fixed costs) accidentally opens ?mode=starter -> 100% PROTECTED!
  const ownerSt = makeMockStorage();
  const ownerBase = StoreAPI.createDefaultStore(new Date('2026-12-18T00:00:00'));
  ownerBase.accounts.find((a) => a.id === 'acc-bank-minato').balance = 777777;
  StoreAPI.saveStore(ownerBase, ownerSt);

  const ownerVisitStarter = StoreAPI.loadAndInitializeStore(ownerSt, new Date('2026-12-18T00:00:00'), { starterMode: true });
  assert.equal(ownerVisitStarter.hadExistingData, true);
  assert.equal(ownerVisitStarter.isFreshStarter, false);
  assert.equal(ownerVisitStarter.store.accounts.find((a) => a.id === 'acc-bank-minato').balance, 777777, 'Owner existing balance 100% preserved!');
  assert.equal(ownerVisitStarter.store.recurringRules.length, 14, 'Owner 14 fixed costs 100% preserved!');

  // 3) Auto-backup ring buffer & portable v2 backup bundle (strips API key, restores cleanly)
  for (let i = 0; i < 9; i++) {
    StoreAPI.saveAutoBackupSnapshot(ownerBase, ownerSt, '手動チェック#' + i);
  }
  const autoList = StoreAPI.listAutoBackups(ownerSt);
  assert.equal(autoList.length, 7, 'Auto-backup ring buffer caps cleanly at 7 restore points');

  const payload = StoreAPI.buildBackupPayload(ownerBase, { geminiApiKey: 'SECRET-KEY', monthlyBudget: 85000 }, false);
  assert.equal(payload.settings.geminiApiKey, undefined, 'Portable backup strips secret API key by default');
  assert.equal(payload.settings.monthlyBudget, 85000);
  const parsed = StoreAPI.parseBackupPayload(payload, '2026-12-18');
  assert.equal(parsed.store.accounts.find((a) => a.id === 'acc-bank-minato').balance, 777777);
  assert.equal(parsed.settings.monthlyBudget, 85000);

  console.log('PASS [19]: 友達用初期モード(?mode=starter)・既存データ絶対保護・自動バックアップ7世代＆安全JSON復元');
}

// =========================================================================
// Test 20: 日本語音声入力パーサー（金額・漢数字・日付・口座・カテゴリ/小項目）
// =========================================================================
{
  const store = StoreAPI.createDefaultStore(new Date('2026-12-20T00:00:00'));

  // 1) スーパーで2380円カード払い
  const v1 = StoreAPI.parseVoiceTranscript('スーパーで2380円カード払い', store, '2026-12-20');
  assert.equal(v1.type, 'expense');
  assert.equal(v1.amount, 2380);
  assert.equal(v1.category, '食費');
  assert.equal(v1.fromAccountId, 'acc-card-main');
  assert.equal(v1.date, '2026-12-20');

  // 2) 昨日ガソリン4500円クレジット
  const v2 = StoreAPI.parseVoiceTranscript('昨日ガソリン4500円クレジット', store, '2026-12-20');
  assert.equal(v2.date, '2026-12-19', '昨日 parses to yesterday');
  assert.equal(v2.amount, 4500);
  assert.equal(v2.category, '自動車');
  assert.equal(v2.subCategory, 'ガソリン・駐車場');
  assert.equal(v2.fromAccountId, 'acc-card-main');

  // 3) コンビニでコーヒー420円ペイペイ
  const v3 = StoreAPI.parseVoiceTranscript('コンビニでコーヒー420円ペイペイ', store, '2026-12-20');
  assert.equal(v3.amount, 420);
  assert.equal(v3.category, '食費');
  assert.equal(v3.subCategory, 'コンビニ・カフェ');
  assert.equal(v3.fromAccountId, 'acc-emoney-paypay');

  // 4) 給料25万円みなと銀行 (income + 万)
  const v4 = StoreAPI.parseVoiceTranscript('給料25万円みなと銀行', store, '2026-12-20');
  assert.equal(v4.type, 'income');
  assert.equal(v4.amount, 250000);
  assert.equal(v4.toAccountId, 'acc-bank-minato');
  assert.equal(v4.category, '収入');

  // 5) 12月15日 三千五百円 ランチ 現金 (date digits MUST NOT be mistaken for amount, Kanji numeral!)
  const v5 = StoreAPI.parseVoiceTranscript('12月15日 三千五百円 ランチ 現金', store, '2026-12-20');
  assert.equal(v5.date, '2026-12-15');
  assert.equal(v5.amount, 3500, 'Kanji 三千五百円 parses to 3500');
  assert.equal(v5.category, '食費');
  assert.equal(v5.subCategory, '外食・ランチ');
  assert.equal(v5.fromAccountId, 'acc-cash-wallet');

  // 6) 2万5千円 病院 現金
  const v6 = StoreAPI.parseVoiceTranscript('2万5千円 病院 現金', store, '2026-12-20');
  assert.equal(v6.amount, 25000);
  assert.equal(v6.category, '医療・保険');

  // 7) 1.5万円 ドラッグストア
  const v7 = StoreAPI.parseVoiceTranscript('1.5万円 ドラッグストア', store, '2026-12-20');
  assert.equal(v7.amount, 15000);
  assert.equal(v7.category, '日用品・家族');

  console.log('PASS [20]: 日本語音声入力パーサー（数字/漢数字/万円/日付/口座/カテゴリ＆小項目自動判定）');
}

// =========================================================================
// Test 21: UIカスタム（NISA/iDeCo/ローン表示切替）＆デフォルト支払い設定の保存・復元
// =========================================================================
{
  const map = new Map();
  const mockSt = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v))
  };

  // Defaults are all true for backward compatibility
  const defSettings = StoreAPI.loadSettings(mockSt);
  assert.equal(defSettings.uiPrefs.showNisa, true);
  assert.equal(defSettings.uiPrefs.showIdeco, true);
  assert.equal(defSettings.uiPrefs.showLoans, true);
  assert.equal(defSettings.defaultFromAccountId, '');

  // Save custom UI toggles + default payment accounts
  const customSettings = Object.assign({}, defSettings, {
    defaultFromAccountId: 'acc-emoney-paypay',
    defaultToAccountId: 'acc-bank-ja',
    uiPrefs: {
      showNisa: true,
      showIdeco: false,
      showLoans: false,
      showReserves: true,
      showVoiceInput: true
    }
  });
  StoreAPI.saveSettings(customSettings, mockSt);

  const reloaded = StoreAPI.loadSettings(mockSt);
  assert.equal(reloaded.defaultFromAccountId, 'acc-emoney-paypay');
  assert.equal(reloaded.defaultToAccountId, 'acc-bank-ja');
  assert.equal(reloaded.uiPrefs.showNisa, true);
  assert.equal(reloaded.uiPrefs.showIdeco, false);
  assert.equal(reloaded.uiPrefs.showLoans, false);

  // Portable backup preserves uiPrefs & default payment settings
  const store = StoreAPI.createDefaultStore(new Date('2026-12-21T00:00:00'));
  const payload = StoreAPI.buildBackupPayload(store, reloaded, false);
  const restored = StoreAPI.parseBackupPayload(payload, '2026-12-21');
  assert.equal(restored.settings.defaultFromAccountId, 'acc-emoney-paypay');
  assert.equal(restored.settings.uiPrefs.showLoans, false);
  assert.equal(restored.settings.uiPrefs.showIdeco, false);

  console.log('PASS [21]: UIカスタム（NISA/iDeCo/ローン表示切替）＆デフォルト支払い設定の保存・バックアップ復元');
}

// =========================================================================
// 22. Dual Credit Card Adjustment (BOTH 確定分 & 今月分 editable even after paymentDate!)
// =========================================================================
{
  const today = '2026-12-26';
  let store = {
    accounts: [
      { id: 'bank-1', name: 'みなと銀行', type: 'bank', balance: 200000 },
      {
        id: 'card-1',
        name: '三井住友カード',
        type: 'credit_card',
        balance: 0,
        linkedBankAccountId: 'bank-1',
        closingDay: 31,
        paymentMonthOffset: 1,
        paymentDay: 10,
        settledCycles: []
      }
    ],
    transactions: [
      { id: 'tx-dec', type: 'expense', date: '2026-12-15', amount: 12000, fromAccountId: 'card-1' }
    ],
    cardSettlements: []
  };

  // On 2026-12-26, lastClosedCycle is 2026-11-30 (paymentDate 2026-12-10 <= today)
  const curSum = CardBilling.getCardSummary(store.accounts[1], store.transactions, today);
  assert.equal(curSum.closedTotalAmount, 0);
  assert.equal(curSum.postClosingAmount, 12000);

  // User adjusts BOTH 確定分 -> ¥35,000 AND 今月分 -> ¥18,000 on 2026-12-26
  const card = store.accounts[1];
  card.settledCycles.push(curSum.lastClosedCycle.cycleKey); // paymentDate <= today: keep in billedGroups
  store.transactions.unshift({
    id: 'adj-closed',
    type: 'expense',
    date: curSum.lastClosedCycle.closingDate,
    amount: 35000,
    fromAccountId: 'card-1',
    excludeFromBudget: true
  });
  store.transactions.unshift({
    id: 'adj-post',
    type: 'expense',
    date: today,
    amount: 6000,
    fromAccountId: 'card-1',
    excludeFromBudget: true
  });

  // Auto processCardWithdrawals must NOT wipe out the newly edited 確定分 immediately on save!
  const afterSave = CardBilling.processCardWithdrawals(store, today);
  assert.equal(afterSave.settlements.length, 0, 'Must not auto-withdraw immediately on save');
  const sumAfterSave = CardBilling.getCardSummary(afterSave.store.accounts[1], afterSave.store.transactions, today);
  assert.equal(sumAfterSave.closedTotalAmount, 35000, '確定分 must show exact ¥35,000');
  assert.equal(sumAfterSave.postClosingAmount, 18000, '今月分 must show exact ¥18,000');
  assert.equal(afterSave.store.accounts[0].balance, 200000, 'Bank balance untouched until settled');

  // Manual settle withdraws ONLY 確定分 (¥35,000) and preserves 今月分 (¥18,000)
  const manualSettled = CardBilling.processCardWithdrawals(afterSave.store, today, { manualCardId: 'card-1' });
  assert.equal(manualSettled.settlements.length, 1);
  assert.equal(manualSettled.settlements[0].amount, 35000);
  assert.equal(manualSettled.store.accounts[0].balance, 165000);
  const sumAfterManual = CardBilling.getCardSummary(manualSettled.store.accounts[1], manualSettled.store.transactions, today);
  assert.equal(sumAfterManual.closedTotalAmount, 0);
  assert.equal(sumAfterManual.postClosingAmount, 18000);

  console.log('PASS [22]: クレカ請求額修正（引落日後でも確定分・今月分の両方を同時修正＆手動引落精算）');
}

// =========================================================================
// 23. 12-Month Continuous Rollover Stress Test (当月→確定→自動引落×12か月・二重引落ゼロ保証)
// =========================================================================
{
  let store = {
    accounts: [
      { id: 'bank-minato', name: 'みなと銀行', type: 'bank', balance: 2000000 },
      {
        id: 'card-main',
        name: 'メインカード',
        type: 'credit_card',
        balance: 0,
        linkedBankAccountId: 'bank-minato',
        closingDay: 31, // 月末締め（2/28・4/30・12/31自動調整）
        paymentMonthOffset: 1,
        paymentDay: 27, // 翌月27日自動引落
        settledCycles: []
      }
    ],
    transactions: [],
    cardSettlements: []
  };

  let totalSpent = 0;
  let totalWithdrawn = 0;
  const monthlySpend = [10000, 15000, 20000, 12000, 18000, 25000, 11000, 14000, 16000, 22000, 19000, 30000];

  for (let m = 1; m <= 12; m++) {
    const ym = `2027-${String(m).padStart(2, '0')}`;
    const spend = monthlySpend[m - 1];
    totalSpent += spend;

    // 1) 月中（10日）にカード利用
    store.transactions.unshift({
      id: `tx-m${m}`,
      type: 'expense',
      date: `${ym}-10`,
      amount: spend,
      fromAccountId: 'card-main'
    });
    store.accounts[1].balance += spend;

    // 2) 引落日前日（26日）にアプリ起動 → 先月分が確定分に入っており、まだ引き落とされない！
    const day26 = `${ym}-26`;
    const beforePay = CardBilling.getCardSummary(store.accounts[1], store.transactions, day26);
    if (m === 1) {
      assert.equal(beforePay.closedTotalAmount, 0, '1/26はまだ先月確定分0');
    } else {
      assert.equal(beforePay.closedTotalAmount, monthlySpend[m - 2], `${day26}: 先月分が確定分へ正確に繰り上がり`);
    }
    assert.equal(beforePay.postClosingAmount, spend, `${day26}: 当月分が正確に集計`);
    const run26 = CardBilling.processCardWithdrawals(store, day26);
    assert.equal(run26.settlements.length, 0, `${day26}: 引落日前日に誤引落しない`);
    store = run26.store;

    // 3) 引落日当日（27日）にアプリを5回連続起動 → 先月分だけが正確に1回だけ自動引落！
    const day27 = `${ym}-27`;
    for (let openCount = 0; openCount < 5; openCount++) {
      const run27 = CardBilling.processCardWithdrawals(store, day27);
      if (m > 1 && openCount === 0) {
        assert.equal(run27.settlements.length, 1, `${day27}: 先月分を1回だけ自動引落`);
        assert.equal(run27.settlements[0].amount, monthlySpend[m - 2]);
        totalWithdrawn += run27.settlements[0].amount;
      } else {
        assert.equal(run27.settlements.length, 0, `${day27} open#${openCount}: 二重引落ゼロ`);
      }
      store = run27.store;
    }

    // 4) 残高不変条件チェック：銀行残高＋カード未精算額が常に1円の誤差もなく一致
    assert.equal(store.accounts[0].balance, 2000000 - totalWithdrawn, `${day27}: 銀行残高が1円単位で正確`);
    assert.equal(store.accounts[1].balance, spend, `${day27}: 当月利用分が消えずにそのまま残る`);
  }

  // 翌年1/27に12月分（¥30,000）も自動引落されて全12か月完済！
  const finalRes = CardBilling.processCardWithdrawals(store, '2028-01-27');
  assert.equal(finalRes.settlements.length, 1);
  assert.equal(finalRes.settlements[0].amount, 30000);
  totalWithdrawn += 30000;
  assert.equal(totalWithdrawn, totalSpent, '12か月累計引落額 === 12か月累計利用額');
  assert.equal(finalRes.store.accounts[0].balance, 2000000 - totalSpent);
  assert.equal(finalRes.store.accounts[1].balance, 0);
  console.log('PASS [23]: 12か月連続ロールオーバー（月末2/28・4/30・12/31自動調整＆5連起動二重引落ゼロ）');
}

// =========================================================================
// 24. Fixed Cost Idempotency (No Double Charge on Repeated Open)
// =========================================================================
{
  let store = StoreAPI.createDefaultStore(new Date('2026-12-26T12:00:00'));
  store.accounts[0].balance = 500000;
  const jan1a = StoreAPI.runMonthlyRecurringRules(store, '2027-01-01');
  assert.ok(jan1a.executedCount > 0);
  const bankAfter1 = jan1a.store.accounts[0].balance;
  const txCountAfter1 = jan1a.store.transactions.length;

  // Re-running on same day & later in January must execute ZERO additional times
  const jan1b = StoreAPI.runMonthlyRecurringRules(jan1a.store, '2027-01-01');
  const jan15 = StoreAPI.runMonthlyRecurringRules(jan1b.store, '2027-01-15');
  assert.equal(jan1b.executedCount, 0);
  assert.equal(jan15.executedCount, 0);
  assert.equal(jan15.store.accounts[0].balance, bankAfter1);
  assert.equal(jan15.store.transactions.length, txCountAfter1);
  console.log('PASS [24]: 固定費自動計上の冪等性（同月複数回起動でも二重計上ゼロ）');
}

console.log('\nALL TESTS PASSED!');
