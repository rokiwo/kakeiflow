/* ==========================================================================
 * KakeiFlow Credit Card Billing & Closing-Day Settlement Engine
 * - Separates spending into:
 *     1) Billed / Closed cycles (tx.date <= closingDate)
 *     2) Post-closing / Unclosed current cycle (tx.date > closingDate)
 * - Auto-withdraws on or after paymentDate from linkedBankAccountId.
 * - Resets ONLY the closed-period cumulative spending; post-closing spending
 *   between closingDate and paymentDate is preserved for the next billing cycle.
 * ========================================================================== */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.KFCardBilling = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function daysInMonth(year, month1) {
    return new Date(year, month1, 0).getDate();
  }

  function clampDay(year, month1, day) {
    const d = Number(day) || 31;
    const maxD = daysInMonth(year, month1);
    if (d >= 31) return maxD;
    return Math.max(1, Math.min(d, maxD));
  }

  function formatYMD(year, month1, day) {
    return year + '-' + pad2(month1) + '-' + pad2(day);
  }

  function parseYMD(ymd) {
    const parts = String(ymd || '').split('-').map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    return { year: parts[0], month: parts[1], day: parts[2] };
  }

  function addMonths(year, month1, delta) {
    const dt = new Date(year, month1 - 1 + delta, 1);
    return { year: dt.getFullYear(), month: dt.getMonth() + 1 };
  }

  function todayYMD(now) {
    const d = now instanceof Date ? now : new Date();
    return formatYMD(d.getFullYear(), d.getMonth() + 1, d.getDate());
  }

  /**
   * Build a billing cycle descriptor for closing month (year, month1).
   */
  function buildCycle(card, closingYear, closingMonth1) {
    const closingDay = Number(card.closingDay) || 31;
    const paymentDay = Number(card.paymentDay) || 27;
    const paymentMonthOffset =
      typeof card.paymentMonthOffset === 'number' && !isNaN(card.paymentMonthOffset)
        ? card.paymentMonthOffset
        : 1;

    const cDay = clampDay(closingYear, closingMonth1, closingDay);
    const closingDate = formatYMD(closingYear, closingMonth1, cDay);

    const prev = addMonths(closingYear, closingMonth1, -1);
    const prevCDay = clampDay(prev.year, prev.month, closingDay);
    const prevClosingDate = formatYMD(prev.year, prev.month, prevCDay);

    const payYM = addMonths(closingYear, closingMonth1, paymentMonthOffset);
    const pDay = clampDay(payYM.year, payYM.month, paymentDay);
    const paymentDate = formatYMD(payYM.year, payYM.month, pDay);

    return {
      cycleKey: closingDate,
      closingDate: closingDate,
      prevClosingDate: prevClosingDate,
      paymentDate: paymentDate,
      closingYear: closingYear,
      closingMonth: closingMonth1
    };
  }

  /**
   * Determine which billing cycle a transaction date belongs to.
   * A transaction belongs to the earliest cycle with closingDate >= txDate.
   */
  function getCycleForDate(card, txDateStr) {
    const parsed = parseYMD(txDateStr);
    if (!parsed) return null;
    const sameMonthCycle = buildCycle(card, parsed.year, parsed.month);
    if (txDateStr <= sameMonthCycle.closingDate) {
      return sameMonthCycle;
    }
    const nextYM = addMonths(parsed.year, parsed.month, 1);
    return buildCycle(card, nextYM.year, nextYM.month);
  }

  /**
   * Returns all unsettled credit card expense transactions for a given card.
   */
  function getUnsettledCardExpenses(transactions, cardId) {
    return (transactions || []).filter(function (tx) {
      if (!tx || tx.settledCycleKey || Number(tx.amount) === 0) return false;
      // NEVER bill a bank-internal reserve allocation (money stays inside the bank;
      // actual card spending from the reserve is billed when spent!).
      if (tx.reserveAllocation === true) return false;
      // Include:
      // 1) Direct card expenses (fromAccountId === cardId, type === 'expense')
      // 2) Card charges to e-money / transfers out of card (fromAccountId === cardId, type === 'transfer')
      // 3) Reserve withdrawals paid via this credit card (linkedBankAccountId === cardId, type === 'expense')
      if (tx.fromAccountId === cardId && (tx.type === 'expense' || tx.type === 'transfer')) {
        return true;
      }
      if (tx.linkedBankAccountId === cardId && tx.type === 'expense') {
        return true;
      }
      return false;
    });
  }

  /**
   * Summarize a credit card's billing state as of `asOfDateStr` (default today).
   * Splits unsettled spending into:
   * - dueCycles: cycles whose paymentDate <= asOfDateStr (ready for auto-withdrawal)
   * - billedCycles: cycles whose closingDate <= asOfDateStr && paymentDate > asOfDateStr
   *   (確定済み・次回引き落とし予定)
   * - unclosedCycle: current open cycle whose closingDate > asOfDateStr
   *   (締め日以降の利用額・次回以降の請求へ)
   */
  function getCardSummary(card, transactions, asOfDateStr) {
    const today = asOfDateStr || todayYMD();
    const todayParsed = parseYMD(today);
    const unsettled = getUnsettledCardExpenses(transactions, card.id);
    const settledSet = new Set(Array.isArray(card.settledCycles) ? card.settledCycles : []);

    // Group unsettled expenses by their cycleKey (closingDate)
    const cycleMap = new Map();
    unsettled.forEach(function (tx) {
      const cyc = getCycleForDate(card, tx.date);
      if (!cyc) return;
      // If somehow a cycle was already marked settled, push to next open cycle or keep separate
      if (!cycleMap.has(cyc.cycleKey)) {
        cycleMap.set(cyc.cycleKey, {
          cycle: cyc,
          amount: 0,
          txIds: [],
          transactions: []
        });
      }
      const entry = cycleMap.get(cyc.cycleKey);
      entry.amount += Number(tx.amount) || 0;
      entry.txIds.push(tx.id);
      entry.transactions.push(tx);
    });

    const allGroups = Array.from(cycleMap.values())
      .map(function (grp) {
        grp.rawAmount = grp.amount;
        grp.amount = Math.max(0, grp.amount);
        return grp;
      })
      .sort(function (a, b) {
        return a.cycle.closingDate < b.cycle.closingDate ? -1 : 1;
      });

    const zeroNetDueGroups = allGroups.filter(function (grp) {
      return grp.amount === 0 && grp.txIds.length > 0 && grp.cycle.paymentDate <= today;
    });
    const sortedGroups = allGroups.filter(function (grp) { return grp.amount > 0; });

    const dueGroups = [];
    const billedGroups = [];
    const unclosedGroups = [];

    sortedGroups.forEach(function (grp) {
      if (grp.cycle.paymentDate <= today && !settledSet.has(grp.cycle.cycleKey)) {
        dueGroups.push(grp);
      } else if (grp.cycle.closingDate <= today) {
        billedGroups.push(grp);
      } else {
        unclosedGroups.push(grp);
      }
    });

    // Determine next upcoming closed cycle & current open cycle for display even when amount is 0
    const thisMonthCycle = buildCycle(card, todayParsed.year, todayParsed.month);
    let lastClosedCycle;
    let currentOpenCycle;
    if (today >= thisMonthCycle.closingDate) {
      lastClosedCycle = thisMonthCycle;
      const nextYM = addMonths(todayParsed.year, todayParsed.month, 1);
      currentOpenCycle = buildCycle(card, nextYM.year, nextYM.month);
    } else {
      const prevYM = addMonths(todayParsed.year, todayParsed.month, -1);
      lastClosedCycle = buildCycle(card, prevYM.year, prevYM.month);
      currentOpenCycle = thisMonthCycle;
    }

    const dueAmount = dueGroups.reduce(function (s, g) { return s + g.amount; }, 0);
    const billedAmount = billedGroups.reduce(function (s, g) { return s + g.amount; }, 0);
    const closedTotalAmount = dueAmount + billedAmount;
    const postClosingAmount = unclosedGroups.reduce(function (s, g) { return s + g.amount; }, 0);
    const totalUnsettled = closedTotalAmount + postClosingAmount;

    // Pick the primary upcoming payment info
    let nextPaymentDate = lastClosedCycle.paymentDate;
    let nextClosingDate = lastClosedCycle.closingDate;
    if (dueGroups.length > 0) {
      nextPaymentDate = dueGroups[0].cycle.paymentDate;
      nextClosingDate = dueGroups[0].cycle.closingDate;
    } else if (billedGroups.length > 0) {
      nextPaymentDate = billedGroups[0].cycle.paymentDate;
      nextClosingDate = billedGroups[0].cycle.closingDate;
    } else if (lastClosedCycle.paymentDate <= today || settledSet.has(lastClosedCycle.cycleKey)) {
      nextPaymentDate = currentOpenCycle.paymentDate;
      nextClosingDate = currentOpenCycle.closingDate;
    }

    return {
      asOf: today,
      dueGroups: dueGroups,
      billedGroups: billedGroups,
      unclosedGroups: unclosedGroups,
      zeroNetDueGroups: zeroNetDueGroups,
      dueAmount: dueAmount,
      billedAmount: billedAmount,
      closedTotalAmount: closedTotalAmount,
      postClosingAmount: postClosingAmount,
      totalUnsettled: totalUnsettled,
      lastClosedCycle: lastClosedCycle,
      currentOpenCycle: currentOpenCycle,
      nextPaymentDate: nextPaymentDate,
      nextClosingDate: nextClosingDate
    };
  }

  /**
   * Settle due credit card cycles automatically on app open (paymentDate <= asOfDateStr).
   * Returns { store, settlements } where settlements is an array of newly executed withdrawals.
   *
   * If `options.manualCardId` is provided, settles all closed cycles (closingDate <= asOfDateStr)
   * for that specific card even if paymentDate hasn't arrived yet — NEVER settles post-closing txs.
   */
  function processCardWithdrawals(store, asOfDateStr, options) {
    const today = asOfDateStr || todayYMD();
    const opts = options || {};
    const manualCardId = opts.manualCardId || null;

    let accounts = (store.accounts || []).map(function (a) { return Object.assign({}, a); });
    let transactions = (store.transactions || []).map(function (t) { return Object.assign({}, t); });
    let cardSettlements = Array.isArray(store.cardSettlements)
      ? store.cardSettlements.slice()
      : [];
    const newSettlements = [];

    const cards = accounts.filter(function (a) {
      if (a.type !== 'credit_card') return false;
      if (manualCardId && a.id !== manualCardId) return false;
      return true;
    });

    cards.forEach(function (card) {
      const summary = getCardSummary(card, transactions, today);
      // Cleanly mark zero-net past-due groups (e.g. canceled +¥10,000 and -¥10,000) as settled
      // without touching bank balance or creating a ¥0 withdrawal transfer
      if (summary.zeroNetDueGroups && summary.zeroNetDueGroups.length > 0) {
        summary.zeroNetDueGroups.forEach(function (zGrp) {
          const zSet = new Set(zGrp.txIds);
          transactions = transactions.map(function (tx) {
            if (zSet.has(tx.id)) {
              return Object.assign({}, tx, { settledCycleKey: zGrp.cycle.cycleKey, settledAt: today });
            }
            return tx;
          });
        });
      }
      const targetGroups = manualCardId
        ? summary.dueGroups.concat(summary.billedGroups)
        : summary.dueGroups;

      if (targetGroups.length === 0) {
        // Still sync card.balance to totalUnsettled so displayed balance stays exact
        card.balance = summary.totalUnsettled;
        return;
      }

      // Resolve linked bank account
      const bank =
        accounts.find(function (a) { return a.id === card.linkedBankAccountId; }) ||
        accounts.find(function (a) { return a.type === 'bank'; });

      if (!bank) {
        card.balance = summary.totalUnsettled;
        return;
      }

      const settledCycles = Array.isArray(card.settledCycles) ? card.settledCycles.slice() : [];

      targetGroups.forEach(function (grp) {
        if (grp.amount <= 0) return;

        const cycleKey = grp.cycle.cycleKey;
        const txIdSet = new Set(grp.txIds);

        // 1. Mark ONLY this closed cycle's transactions as settled
        transactions = transactions.map(function (tx) {
          if (txIdSet.has(tx.id)) {
            return Object.assign({}, tx, {
              settledCycleKey: cycleKey,
              settledAt: today
            });
          }
          return tx;
        });

        // 2. Deduct ONLY this closed cycle's amount from the linked bank account
        bank.balance = (Number(bank.balance) || 0) - grp.amount;

        // 3. Record cycle key on card
        if (!settledCycles.includes(cycleKey)) {
          settledCycles.push(cycleKey);
        }

        // 4. Create withdrawal transfer transaction for transparent ledger history
        const baseWithdrawalId = 'tx-cc-auto-' + card.id + '-' + cycleKey;
        const alreadyLogged = transactions.some(function (t) { return t.id === baseWithdrawalId; });
        const withdrawalTxId = alreadyLogged
          ? baseWithdrawalId + '-extra-' + Date.now()
          : baseWithdrawalId;
        const withdrawalDate = manualCardId ? today : grp.cycle.paymentDate;

        transactions.unshift({
          id: withdrawalTxId,
          type: 'transfer',
          date: withdrawalDate,
          amount: grp.amount,
          fromAccountId: bank.id,
          toAccountId: card.id,
          category: '振替・資金移動',
          subCategory: 'カード引落',
          description:
            card.name +
            ' 引落（' +
            grp.cycle.closingDate.slice(5).replace('-', '/') +
            '締め分' + (alreadyLogged ? '・追加' : '') + '）',
          source: manualCardId ? 'manual' : 'auto_card',
          cardCycleKey: cycleKey,
          createdAt: new Date().toISOString()
        });

        const record = {
          id: 'settle-' + card.id + '-' + cycleKey + '-' + Date.now(),
          cardId: card.id,
          cardName: card.name,
          bankAccountId: bank.id,
          bankName: bank.name,
          closingDate: grp.cycle.closingDate,
          paymentDate: withdrawalDate,
          amount: grp.amount,
          txCount: grp.txIds.length,
          mode: manualCardId ? 'manual' : 'auto',
          settledAt: new Date().toISOString()
        };
        cardSettlements.unshift(record);
        newSettlements.push(record);
      });

      card.settledCycles = settledCycles;

      // 5. Recompute remaining balance = ONLY post-closing unsettled spending!
      const afterSummary = getCardSummary(card, transactions, today);
      card.balance = afterSummary.totalUnsettled;
    });

    // Sync balances of all cards cleanly
    accounts.forEach(function (acc) {
      if (acc.type === 'credit_card') {
        const s = getCardSummary(acc, transactions, today);
        acc.balance = s.totalUnsettled;
      }
    });

    const nextStore = Object.assign({}, store, {
      accounts: accounts,
      transactions: transactions,
      cardSettlements: cardSettlements
    });

    return {
      store: nextStore,
      settlements: newSettlements
    };
  }

  function formatDayLabel(day) {
    const d = Number(day) || 31;
    return d >= 31 ? '月末' : d + '日';
  }

  function formatOffsetLabel(offset) {
    if (offset === 0) return '当月';
    if (offset === 2) return '翌々月';
    return '翌月';
  }

  return {
    clampDay: clampDay,
    formatYMD: formatYMD,
    parseYMD: parseYMD,
    addMonths: addMonths,
    todayYMD: todayYMD,
    buildCycle: buildCycle,
    getCycleForDate: getCycleForDate,
    getUnsettledCardExpenses: getUnsettledCardExpenses,
    getCardSummary: getCardSummary,
    processCardWithdrawals: processCardWithdrawals,
    formatDayLabel: formatDayLabel,
    formatOffsetLabel: formatOffsetLabel
  };
});
