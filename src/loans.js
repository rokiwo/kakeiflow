/* ==========================================================================
 * KakeiFlow Loan Management & Prepayment Engine
 * - Tracks remaining loan balance linked to monthly fixed-cost loan rules.
 * - Uses offset-based math (baseBalance - executedTotal - prepaidTotal) so:
 *     1) Setting current loan balance NEVER double-deducts the current month.
 *     2) Every future month when the linked fixed cost executes, the loan
 *        balance automatically decreases by the monthly repayment amount.
 *     3) Prepayments (繰り上げ返済) immediately reduce the loan balance AND
 *        optionally deduct from the chosen bank account (fully reversible).
 * ========================================================================== */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.KFLoans = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  function defaultLoans() {
    return [
      {
        id: 'loan-housing',
        name: '住宅ローン',
        linkedRuleId: 'rec-4-loan',
        baseBalance: 0,
        isConfigured: false,
        prepayments: [],
        createdAt: new Date().toISOString()
      }
    ];
  }

  function normalizeLoan(raw, idx) {
    return {
      id: (raw && raw.id) || ('loan-' + Date.now() + '-' + (idx || 0)),
      name: (raw && String(raw.name || '').trim()) || 'ローン',
      linkedRuleId: (raw && raw.linkedRuleId) || '',
      baseBalance: Math.max(0, Math.round(Number(raw && raw.baseBalance) || 0)),
      isConfigured: Boolean(raw && (raw.isConfigured || Number(raw.baseBalance) > 0)),
      prepayments: Array.isArray(raw && raw.prepayments)
        ? raw.prepayments.filter(function (p) { return p && p.id && Number(p.amount) > 0; })
        : [],
      createdAt: (raw && raw.createdAt) || new Date().toISOString()
    };
  }

  function normalizeLoans(store) {
    if (store && Array.isArray(store.loans)) {
      return store.loans.map(normalizeLoan);
    }
    return defaultLoans();
  }

  function getRuleExecutedLoanStats(store, linkedRuleId) {
    if (!linkedRuleId) return { executedCount: 0, executedTotal: 0 };
    const txs = (store && Array.isArray(store.transactions)) ? store.transactions : [];
    const matched = txs.filter(function (t) {
      return t && t.type === 'expense' && t.recurringRuleId === linkedRuleId;
    });
    const executedTotal = matched.reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);
    return {
      executedCount: matched.length,
      executedTotal: executedTotal
    };
  }

  function formatRemainingDuration(months) {
    const m = Math.max(0, Math.ceil(Number(months) || 0));
    if (m === 0) return '完済';
    const y = Math.floor(m / 12);
    const rem = m % 12;
    if (y === 0) return '残り約' + rem + 'か月（' + m + '回）';
    if (rem === 0) return '残り約' + y + '年（' + m + '回）';
    return '残り約' + y + '年' + rem + 'か月（' + m + '回）';
  }

  function getLoanSummary(store) {
    const loans = normalizeLoans(store);
    const rules = (store && Array.isArray(store.recurringRules)) ? store.recurringRules : [];

    const items = loans.map(function (loan) {
      const rule = loan.linkedRuleId
        ? rules.find(function (r) { return r && r.id === loan.linkedRuleId; }) || null
        : null;
      const monthlyAmount = rule ? (Number(rule.amount) || 0) : 0;
      const exec = getRuleExecutedLoanStats(store, loan.linkedRuleId);
      const prepaidTotal = loan.prepayments.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);
      const remaining = loan.isConfigured
        ? Math.max(0, loan.baseBalance - exec.executedTotal - prepaidTotal)
        : 0;
      const remainingMonths = (remaining > 0 && monthlyAmount > 0)
        ? Math.ceil(remaining / monthlyAmount)
        : 0;

      return {
        loan: loan,
        rule: rule,
        monthlyAmount: monthlyAmount,
        executedCount: exec.executedCount,
        executedTotal: exec.executedTotal,
        prepaidTotal: prepaidTotal,
        remaining: remaining,
        remainingMonths: remainingMonths,
        remainingLabel: loan.isConfigured
          ? (remaining === 0 ? '🎉 完済！' : (monthlyAmount > 0 ? formatRemainingDuration(remainingMonths) : '返済額未連動'))
          : '残高未設定'
      };
    });

    const totalRemaining = items.reduce(function (s, it) { return s + it.remaining; }, 0);
    return {
      loans: loans,
      items: items,
      totalRemaining: totalRemaining
    };
  }

  /**
   * Create or update a loan so its current remaining balance equals `targetRemaining` EXACTLY
   * right now (without double-deducting already executed monthly fixed payments or prepayments).
   */
  function upsertLoan(store, input) {
    const loans = normalizeLoans(store);
    const id = input.id || '';
    const existing = id ? loans.find(function (l) { return l.id === id; }) : null;
    const linkedRuleId = String(input.linkedRuleId || '');
    const targetRemaining = Math.max(0, Math.round(Number(input.currentRemaining) || 0));

    const exec = getRuleExecutedLoanStats(store, linkedRuleId);
    const existingPrepayments = existing ? existing.prepayments.slice() : [];
    const prepaidTotal = existingPrepayments.reduce(function (s, p) { return s + (Number(p.amount) || 0); }, 0);

    const baseBalance = targetRemaining + exec.executedTotal + prepaidTotal;

    const loanObj = {
      id: existing ? existing.id : ('loan-' + Date.now()),
      name: String(input.name || 'ローン').trim() || 'ローン',
      linkedRuleId: linkedRuleId,
      baseBalance: baseBalance,
      isConfigured: true,
      prepayments: existingPrepayments,
      createdAt: existing ? existing.createdAt : new Date().toISOString()
    };

    const nextLoans = existing
      ? loans.map(function (l) { return l.id === existing.id ? loanObj : l; })
      : loans.concat([loanObj]);

    return Object.assign({}, store, { loans: nextLoans });
  }

  function deleteLoan(store, loanId) {
    const nextLoans = normalizeLoans(store).filter(function (l) { return l.id !== loanId; });
    return Object.assign({}, store, { loans: nextLoans });
  }

  /**
   * Execute a loan prepayment (繰り上げ返済).
   * - Records prepayment on the loan (reducing remaining balance immediately)
   * - If fromAccountId is provided, creates an expense tx and applies it via `applyTxFn`
   */
  function addPrepayment(store, input, applyTxFn) {
    const loans = normalizeLoans(store);
    const loan = loans.find(function (l) { return l.id === input.loanId; });
    if (!loan) return store;

    const amt = Math.max(0, Math.round(Number(input.amount) || 0));
    if (amt <= 0) return store;

    const date = String(input.date || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const fromAccountId = String(input.fromAccountId || '');
    const memo = String(input.memo || '').trim();
    const prepayId = 'prepay-' + Date.now();
    const txId = fromAccountId ? ('tx-loan-prepay-' + Date.now()) : '';

    let accounts = (store.accounts || []).slice();
    let transactions = (store.transactions || []).slice();

    if (fromAccountId && typeof applyTxFn === 'function') {
      const tx = {
        id: txId,
        type: 'expense',
        date: date,
        amount: amt,
        fromAccountId: fromAccountId,
        category: '住宅',
        subCategory: 'ローン返済',
        description: loan.name + ' 繰り上げ返済' + (memo ? '（' + memo + '）' : ''),
        loanId: loan.id,
        loanPrepaymentId: prepayId,
        source: 'manual',
        createdAt: new Date().toISOString()
      };
      accounts = applyTxFn(accounts, tx, 1);
      transactions.unshift(tx);
    }

    const record = {
      id: prepayId,
      date: date,
      amount: amt,
      fromAccountId: fromAccountId,
      txId: txId,
      memo: memo,
      createdAt: new Date().toISOString()
    };

    const nextLoans = loans.map(function (l) {
      if (l.id !== loan.id) return l;
      return Object.assign({}, l, {
        prepayments: [record].concat(l.prepayments || [])
      });
    });

    return Object.assign({}, store, {
      accounts: accounts,
      transactions: transactions,
      loans: nextLoans
    });
  }

  /**
   * Undo/delete a prepayment record and reverse its linked bank transaction if present.
   */
  function removePrepayment(store, loanId, prepayId, applyTxFn) {
    const loans = normalizeLoans(store);
    const loan = loans.find(function (l) { return l.id === loanId; });
    if (!loan) return store;

    const target = (loan.prepayments || []).find(function (p) { return p.id === prepayId; });
    if (!target) return store;

    let accounts = (store.accounts || []).slice();
    let transactions = (store.transactions || []).slice();

    if (target.txId) {
      const tx = transactions.find(function (t) { return t.id === target.txId; });
      if (tx && typeof applyTxFn === 'function') {
        accounts = applyTxFn(accounts, tx, -1);
      }
      transactions = transactions.filter(function (t) { return t.id !== target.txId; });
    }

    const nextLoans = loans.map(function (l) {
      if (l.id !== loanId) return l;
      return Object.assign({}, l, {
        prepayments: (l.prepayments || []).filter(function (p) { return p.id !== prepayId; })
      });
    });

    return Object.assign({}, store, {
      accounts: accounts,
      transactions: transactions,
      loans: nextLoans
    });
  }

  return {
    defaultLoans: defaultLoans,
    normalizeLoan: normalizeLoan,
    normalizeLoans: normalizeLoans,
    getRuleExecutedLoanStats: getRuleExecutedLoanStats,
    formatRemainingDuration: formatRemainingDuration,
    getLoanSummary: getLoanSummary,
    upsertLoan: upsertLoan,
    deleteLoan: deleteLoan,
    addPrepayment: addPrepayment,
    removePrepayment: removePrepayment
  };
});
