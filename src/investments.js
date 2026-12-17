/* ==========================================================================
 * KakeiFlow Investment Tracking (Multi-NISA + iDeCo + Friday Valuation Chart)
 * - Supports unlimited NISA accounts (starts with 3 NISA accounts + 1 iDeCo)
 *   and allows adding, editing, and deleting accounts anytime.
 * - Each account supports:
 *     - kind: 'nisa_recurring' | 'nisa_lump' | 'ideco'
 *     - linkedRuleId: optional fixed-cost rule linkage (e.g. NISA / iDeCo)
 *     - pastMonthsOffset: editable in years + months (for multi-year history!)
 *     - pastPrincipalOffset: editable prior/lump-sum principal
 * - Weekly valuation snapshots default to every Friday (毎週金曜日).
 * - Generates clean SVG line charts for 全体合計, NISA合計, each NISA account, and iDeCo.
 * ========================================================================== */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.KFInvestments = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function formatYMD(dt) {
    return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
  }

  /**
   * Returns the most recent Friday (or today if today is Friday) as YYYY-MM-DD.
   */
  function getLatestFridayYMD(now) {
    const d = now instanceof Date
      ? new Date(now.getFullYear(), now.getMonth(), now.getDate())
      : new Date();
    const dayOfWeek = d.getDay(); // 0=Sun ... 5=Fri, 6=Sat
    const diff = (dayOfWeek - 5 + 7) % 7;
    d.setDate(d.getDate() - diff);
    return formatYMD(d);
  }

  function isFriday(now) {
    const d = now instanceof Date ? now : new Date();
    return d.getDay() === 5;
  }

  function formatMonthsDuration(totalMonths) {
    const m = Math.max(0, Math.round(Number(totalMonths) || 0));
    if (m === 0) return '0か月';
    const years = Math.floor(m / 12);
    const rem = m % 12;
    if (years === 0) return rem + 'か月';
    if (rem === 0) return years + '年（' + m + 'か月）';
    return years + '年' + rem + 'か月（' + m + 'か月）';
  }

  function defaultInvestmentAccounts() {
    return [
      {
        id: 'inv-nisa-1',
        name: 'NISA①（定期積立）',
        group: 'nisa',
        mode: 'recurring', // 'recurring' | 'lump'
        linkedRuleId: 'rec-8-nisa',
        pastMonthsOffset: 0,
        pastPrincipalOffset: 0,
        color: '#EA580C',
        icon: '📈'
      },
      {
        id: 'inv-nisa-2',
        name: 'NISA②（定額・先入れ）',
        group: 'nisa',
        mode: 'lump',
        linkedRuleId: '',
        pastMonthsOffset: 0,
        pastPrincipalOffset: 0,
        color: '#0284C7',
        icon: '💎'
      },
      {
        id: 'inv-nisa-3',
        name: 'NISA③',
        group: 'nisa',
        mode: 'lump',
        linkedRuleId: '',
        pastMonthsOffset: 0,
        pastPrincipalOffset: 0,
        color: '#7C3AED',
        icon: '🌟'
      },
      {
        id: 'inv-ideco-1',
        name: 'iDeCo',
        group: 'ideco',
        mode: 'recurring',
        linkedRuleId: 'rec-1-ideco',
        pastMonthsOffset: 0,
        pastPrincipalOffset: 0,
        color: '#059669',
        icon: '🛡️'
      }
    ];
  }

  function normalizeInvestmentAccount(raw, fallbackIdx) {
    const palette = ['#EA580C', '#0284C7', '#7C3AED', '#DB2777', '#0D9488', '#D97706'];
    const group = raw && raw.group === 'ideco' ? 'ideco' : 'nisa';
    const mode = raw && raw.mode === 'lump' ? 'lump' : 'recurring';
    return {
      id: (raw && raw.id) || ('inv-' + group + '-' + Date.now() + '-' + (fallbackIdx || 0)),
      name: (raw && String(raw.name || '').trim()) || (group === 'ideco' ? 'iDeCo' : 'NISA口座'),
      group: group,
      mode: mode,
      linkedRuleId: (raw && raw.linkedRuleId) || '',
      pastMonthsOffset: Math.round(Number(raw && raw.pastMonthsOffset) || 0),
      pastPrincipalOffset: Math.round(Number(raw && raw.pastPrincipalOffset) || 0),
      color: (raw && raw.color) || (group === 'ideco' ? '#059669' : palette[(fallbackIdx || 0) % palette.length]),
      icon: (raw && raw.icon) || (group === 'ideco' ? '🛡️' : (mode === 'lump' ? '💎' : '📈'))
    };
  }

  /**
   * Ensure store.investmentAccounts exists, migrating legacy investmentConfig if present.
   */
  function normalizeInvestmentAccounts(store) {
    if (store && Array.isArray(store.investmentAccounts) && store.investmentAccounts.length > 0) {
      return store.investmentAccounts.map(normalizeInvestmentAccount);
    }
    const defaults = defaultInvestmentAccounts();
    const legacy = store && store.investmentConfig;
    if (legacy && typeof legacy === 'object') {
      if (legacy.nisaRecurring) {
        defaults[0].linkedRuleId = legacy.nisaRecurring.linkedRuleId || 'rec-8-nisa';
        defaults[0].pastMonthsOffset = Math.max(0, Math.round(Number(legacy.nisaRecurring.pastMonthsOffset) || 0));
        defaults[0].pastPrincipalOffset = Math.max(0, Math.round(Number(legacy.nisaRecurring.pastPrincipalOffset) || 0));
      }
      if (legacy.nisaLumpSum) {
        defaults[1].pastPrincipalOffset = Math.max(0, Math.round(Number(legacy.nisaLumpSum.principal) || 0));
      }
      if (legacy.ideco) {
        defaults[3].linkedRuleId = legacy.ideco.linkedRuleId || 'rec-1-ideco';
        defaults[3].pastMonthsOffset = Math.max(0, Math.round(Number(legacy.ideco.pastMonthsOffset) || 0));
        defaults[3].pastPrincipalOffset = Math.max(0, Math.round(Number(legacy.ideco.pastPrincipalOffset) || 0));
      }
    }
    return defaults;
  }

  /**
   * Extract a snapshot's value map ({ [invAccountId]: number }) supporting both
   * new dynamic `values` map and legacy flat fields (`nisaRecurringTotal`, etc.).
   */
  function getSnapshotValueForAccount(snap, invAcc) {
    if (!snap || !invAcc) return 0;
    if (snap.values && Object.prototype.hasOwnProperty.call(snap.values, invAcc.id)) {
      return Number(snap.values[invAcc.id]) || 0;
    }
    // Legacy compatibility fallback
    if (invAcc.id === 'inv-nisa-1') return Number(snap.nisaRecurringTotal) || 0;
    if (invAcc.id === 'inv-nisa-2') return Number(snap.nisaLumpSumTotal) || 0;
    if (invAcc.id === 'inv-ideco-1' || invAcc.group === 'ideco') return Number(snap.idecoTotal) || 0;
    return 0;
  }

  function getSnapshotPrincipalForAccount(snap, invAcc) {
    if (!snap || !invAcc) return 0;
    if (snap.principals && Object.prototype.hasOwnProperty.call(snap.principals, invAcc.id)) {
      return Number(snap.principals[invAcc.id]) || 0;
    }
    if (invAcc.id === 'inv-nisa-1') return Number(snap.nisaRecurringPrincipal) || 0;
    if (invAcc.id === 'inv-nisa-2') return Number(snap.nisaLumpSumPrincipal) || 0;
    if (invAcc.id === 'inv-ideco-1' || invAcc.group === 'ideco') return Number(snap.idecoPrincipal) || 0;
    return 0;
  }

  function findLinkedRule(recurringRules, linkedRuleId) {
    if (!linkedRuleId) return null;
    return (recurringRules || []).find(function (r) { return r && r.id === linkedRuleId; }) || null;
  }

  function calcDelta(val, base) {
    const diff = val - base;
    const pct = base > 0 ? (diff / base) * 100 : 0;
    return { diff: diff, pct: pct };
  }

  /**
   * Compute full live summary across all dynamic NISA & iDeCo accounts.
   */
  function getInvestmentSummary(store, now) {
    const invAccounts = normalizeInvestmentAccounts(store);
    const rules = Array.isArray(store.recurringRules) ? store.recurringRules : [];
    const txs = Array.isArray(store.transactions) ? store.transactions : [];
    const snapshots = Array.isArray(store.investmentSnapshots)
      ? store.investmentSnapshots
          .filter(function (s) { return s && s.date; })
          .slice()
          .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; })
      : [];

    const latest = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
    const prev = snapshots.length > 1 ? snapshots[snapshots.length - 2] : null;

    const items = invAccounts.map(function (acc) {
      const rule = findLinkedRule(rules, acc.linkedRuleId);
      const linkedTxs = rule
        ? txs.filter(function (t) { return t && t.type === 'expense' && t.recurringRuleId === rule.id; })
        : [];
      const executedMonths = new Set(linkedTxs.map(function (t) { return String(t.date || '').slice(0, 7); })).size;
      const executedPrincipal = linkedTxs.reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);
      const monthlyAmount = rule ? (Number(rule.amount) || 0) : 0;

      const monthsCount = Math.max(0, acc.pastMonthsOffset + executedMonths);
      const principal = Math.max(0, acc.pastPrincipalOffset + executedPrincipal);
      const value = latest ? getSnapshotValueForAccount(latest, acc) : principal;
      const prevValue = prev ? getSnapshotValueForAccount(prev, acc) : null;
      const wow = prevValue !== null ? value - prevValue : null;

      return {
        account: acc,
        rule: rule,
        monthlyAmount: monthlyAmount,
        executedMonths: executedMonths,
        executedPrincipal: executedPrincipal,
        monthsCount: monthsCount,
        durationLabel: formatMonthsDuration(monthsCount),
        principal: principal,
        value: value,
        gain: calcDelta(value, principal),
        wow: wow
      };
    });

    const nisaItems = items.filter(function (it) { return it.account.group === 'nisa'; });
    const idecoItems = items.filter(function (it) { return it.account.group === 'ideco'; });

    const nisaTotalVal = nisaItems.reduce(function (s, it) { return s + it.value; }, 0);
    const nisaTotalPri = nisaItems.reduce(function (s, it) { return s + it.principal; }, 0);

    const idecoTotalVal = idecoItems.reduce(function (s, it) { return s + it.value; }, 0);
    const idecoTotalPri = idecoItems.reduce(function (s, it) { return s + it.principal; }, 0);

    const grandVal = nisaTotalVal + idecoTotalVal;
    const grandPri = nisaTotalPri + idecoTotalPri;

    const latestFriday = getLatestFridayYMD(now);
    const hasLatestFridaySnapshot = snapshots.some(function (s) { return s.date === latestFriday; });
    const needsFridayPrompt = isFriday(now) && !hasLatestFridaySnapshot;

    let wowTotal = null;
    if (latest && prev) {
      const curSum = items.reduce(function (s, it) { return s + getSnapshotValueForAccount(latest, it.account); }, 0);
      const prevSum = items.reduce(function (s, it) { return s + getSnapshotValueForAccount(prev, it.account); }, 0);
      wowTotal = curSum - prevSum;
    }

    return {
      accounts: invAccounts,
      items: items,
      nisaItems: nisaItems,
      idecoItems: idecoItems,
      snapshots: snapshots,
      latestSnapshot: latest,
      prevSnapshot: prev,
      latestFriday: latestFriday,
      hasLatestFridaySnapshot: hasLatestFridaySnapshot,
      needsFridayPrompt: needsFridayPrompt,
      wowTotal: wowTotal,
      nisaTotal: {
        principal: nisaTotalPri,
        value: nisaTotalVal,
        gain: calcDelta(nisaTotalVal, nisaTotalPri)
      },
      idecoTotal: {
        principal: idecoTotalPri,
        value: idecoTotalVal,
        gain: calcDelta(idecoTotalVal, idecoTotalPri)
      },
      grandTotal: {
        principal: grandPri,
        value: grandVal,
        gain: calcDelta(grandVal, grandPri)
      }
    };
  }

  /**
   * Compute cumulative principal for an investment account as of a specific date (YYYY-MM-DD).
   * Prevents backdated Friday snapshots from storing future months' principal.
   */
  function getPrincipalAsOfDate(store, acc, asOfDateStr) {
    if (!acc) return 0;
    const cutoff = String(asOfDateStr || '9999-12-31').slice(0, 10);
    const rules = Array.isArray(store.recurringRules) ? store.recurringRules : [];
    const rule = findLinkedRule(rules, acc.linkedRuleId);
    if (!rule) return Math.max(0, acc.pastPrincipalOffset);
    const txs = Array.isArray(store.transactions) ? store.transactions : [];
    const executedPrincipal = txs
      .filter(function (t) {
        return t && t.type === 'expense' && t.recurringRuleId === rule.id && String(t.date || '').slice(0, 10) <= cutoff;
      })
      .reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);
    return Math.max(0, acc.pastPrincipalOffset + executedPrincipal);
  }

  function syncReserveInvestmentBalances(store, snapshots, summary) {
    const sum = summary || getInvestmentSummary(Object.assign({}, store, { investmentSnapshots: snapshots }));
    const latestSnap = snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
    const nisaSum = latestSnap
      ? sum.nisaItems.reduce(function (s, it) { return s + getSnapshotValueForAccount(latestSnap, it.account); }, 0)
      : sum.nisaTotal.principal;
    const idecoSum = latestSnap
      ? sum.idecoItems.reduce(function (s, it) { return s + getSnapshotValueForAccount(latestSnap, it.account); }, 0)
      : sum.idecoTotal.principal;
    return (store.accounts || []).map(function (a) {
      if (a.id === 'acc-res-nisa') return Object.assign({}, a, { balance: nisaSum });
      if (a.id === 'acc-res-ideco') return Object.assign({}, a, { balance: idecoSum });
      return a;
    });
  }

  /**
   * Upsert a Friday (or chosen date) snapshot with dynamic account values map.
   * entry: { id?, date, values: { [invAccId]: number }, memo? }
   */
  function upsertWeeklySnapshot(store, entry) {
    const summary = getInvestmentSummary(store);
    const date = String(entry.date || getLatestFridayYMD()).slice(0, 10);
    const values = {};
    const principals = {};

    summary.items.forEach(function (it) {
      const id = it.account.id;
      const rawVal = entry.values && Object.prototype.hasOwnProperty.call(entry.values, id)
        ? entry.values[id]
        : it.value;
      values[id] = Math.max(0, Math.round(Number(rawVal) || 0));
      principals[id] = getPrincipalAsOfDate(store, it.account, date);
    });

    const snap = {
      id: entry.id || 'snap-' + date,
      date: date,
      values: values,
      principals: principals,
      memo: String(entry.memo || '').trim(),
      updatedAt: new Date().toISOString()
    };

    const existing = Array.isArray(store.investmentSnapshots) ? store.investmentSnapshots.slice() : [];
    const idx = existing.findIndex(function (s) { return s.date === date || s.id === snap.id; });
    if (idx >= 0) {
      existing[idx] = snap;
    } else {
      existing.push(snap);
    }
    existing.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });

    const accounts = syncReserveInvestmentBalances(store, existing, summary);

    return Object.assign({}, store, {
      accounts: accounts,
      investmentAccounts: summary.accounts,
      investmentSnapshots: existing
    });
  }

  function deleteWeeklySnapshot(store, snapId) {
    const next = (store.investmentSnapshots || [])
      .filter(function (s) { return s.id !== snapId; })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    const accounts = syncReserveInvestmentBalances(store, next);
    return Object.assign({}, store, { accounts: accounts, investmentSnapshots: next });
  }

  /**
   * Render SVG line chart for seriesKey:
   *   seriesKey: 'all' | 'nisa_total' | 'ideco_total' | <investmentAccountId>
   *   mode: 'gain' (default: いくら増えているか = 評価額 - 元本) | 'value' (評価額 vs 元本)
   */
  function renderChartSVG(summary, seriesKey, mode) {
    const chartMode = mode === 'value' ? 'value' : 'gain';
    const list = summary.snapshots || [];
    if (list.length === 0) {
      return (
        '<div class="kf-chart-empty">' +
          '<div class="kf-chart-empty-icon">📈</div>' +
          '<div class="kf-chart-empty-title">まだ金曜日の記録がありません</div>' +
          '<div class="kf-chart-empty-sub">毎週金曜日にNISA・iDeCoの現在の金額を入力すると、いくら増えているかのチャートが自動で描かれます</div>' +
        '</div>'
      );
    }

    const singleAcc = summary.accounts.find(function (a) { return a.id === seriesKey; });
    let color = '#4F46E5';
    let label = '全体合計';

    if (seriesKey === 'nisa_total') {
      color = '#FF7717';
      label = 'NISA合計';
    } else if (seriesKey === 'ideco_total') {
      color = '#059669';
      label = 'iDeCo合計';
    } else if (singleAcc) {
      color = singleAcc.color || '#4F46E5';
      label = singleAcc.name;
    }

    function getVal(s) {
      if (singleAcc) return getSnapshotValueForAccount(s, singleAcc);
      if (seriesKey === 'nisa_total') {
        return summary.nisaItems.reduce(function (sum, it) { return sum + getSnapshotValueForAccount(s, it.account); }, 0);
      }
      if (seriesKey === 'ideco_total') {
        return summary.idecoItems.reduce(function (sum, it) { return sum + getSnapshotValueForAccount(s, it.account); }, 0);
      }
      return summary.items.reduce(function (sum, it) { return sum + getSnapshotValueForAccount(s, it.account); }, 0);
    }

    function getPrincipal(s) {
      if (singleAcc) return getSnapshotPrincipalForAccount(s, singleAcc);
      if (seriesKey === 'nisa_total') {
        return summary.nisaItems.reduce(function (sum, it) { return sum + getSnapshotPrincipalForAccount(s, it.account); }, 0);
      }
      if (seriesKey === 'ideco_total') {
        return summary.idecoItems.reduce(function (sum, it) { return sum + getSnapshotPrincipalForAccount(s, it.account); }, 0);
      }
      return summary.items.reduce(function (sum, it) { return sum + getSnapshotPrincipalForAccount(s, it.account); }, 0);
    }

    const points = list.map(function (s) {
      const val = getVal(s);
      const principal = getPrincipal(s);
      const gain = val - principal;
      const pct = principal > 0 ? (gain / principal) * 100 : 0;
      return {
        date: s.date,
        label: s.date.slice(5).replace('-', '/'),
        val: val,
        principal: principal,
        gain: gain,
        pct: pct
      };
    });

    const W = 360;
    const H = 190;
    const padL = 56;
    const padR = 16;
    const padT = 22;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const latestPt = points[points.length - 1];
    if (chartMode === 'gain') {
      color = latestPt.gain >= 0 ? '#059669' : '#E11D48';
    }

    const allNums = [];
    if (chartMode === 'gain') {
      allNums.push(0); // Always show ¥0 break-even reference line
      points.forEach(function (p) { allNums.push(p.gain); });
    } else {
      points.forEach(function (p) {
        allNums.push(p.val);
        if (p.principal > 0) allNums.push(p.principal);
      });
    }

    let minV = Math.min.apply(null, allNums);
    let maxV = Math.max.apply(null, allNums);
    if (minV === maxV) {
      const pad = Math.max(5000, Math.round(Math.abs(maxV) * 0.15));
      minV = chartMode === 'gain' ? minV - pad : Math.max(0, minV - pad);
      maxV = maxV + pad;
    } else {
      const span = maxV - minV;
      minV = chartMode === 'gain' ? minV - span * 0.18 : Math.max(0, minV - span * 0.15);
      maxV = maxV + span * 0.22;
    }

    function xAt(i) {
      if (points.length === 1) return padL + plotW / 2;
      return padL + (plotW * i) / (points.length - 1);
    }

    function yAt(v) {
      return padT + plotH - ((v - minV) / (maxV - minV)) * plotH;
    }

    function fmtAxis(v) {
      const abs = Math.abs(v);
      const sign = v < 0 ? '-' : (chartMode === 'gain' && v > 0 ? '+' : '');
      if (abs >= 10000) return sign + (abs / 10000).toFixed(abs % 10000 === 0 ? 0 : 1) + '万';
      return sign + '¥' + Math.round(abs).toLocaleString();
    }

    function fmtSigned(v) {
      const r = Math.round(v);
      if (r > 0) return '+¥' + r.toLocaleString();
      if (r < 0) return '-¥' + Math.abs(r).toLocaleString();
      return '¥0';
    }

    const gridHtml = [0, 0.5, 1].map(function (ratio) {
      const v = minV + (maxV - minV) * ratio;
      const y = yAt(v);
      return (
        '<line x1="' + padL + '" y1="' + y.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + y.toFixed(1) + '" stroke="#E2E8F0" stroke-dasharray="3 3" stroke-width="1"/>' +
        '<text x="' + (padL - 6) + '" y="' + (y + 3.5).toFixed(1) + '" text-anchor="end" font-size="9.5" fill="#64748B" font-weight="600">' + fmtAxis(v) + '</text>'
      );
    }).join('');

    const zeroY = chartMode === 'gain' ? yAt(0) : (padT + plotH);
    const zeroLineHtml = chartMode === 'gain'
      ? '<line x1="' + padL + '" y1="' + zeroY.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + zeroY.toFixed(1) + '" stroke="#94A3B8" stroke-dasharray="4 3" stroke-width="1.3"/>'
      : '';

    const mainCoords = points.map(function (p, i) {
      const yVal = chartMode === 'gain' ? p.gain : p.val;
      return xAt(i).toFixed(1) + ',' + yAt(yVal).toFixed(1);
    });
    const priCoords = points.map(function (p, i) { return xAt(i).toFixed(1) + ',' + yAt(p.principal).toFixed(1); });

    const areaPath =
      points.length > 1
        ? 'M ' + xAt(0).toFixed(1) + ',' + zeroY.toFixed(1) +
          ' L ' + mainCoords.join(' L ') +
          ' L ' + xAt(points.length - 1).toFixed(1) + ',' + zeroY.toFixed(1) + ' Z'
        : '';

    const hasPrincipal = points.some(function (p) { return p.principal > 0; });
    const step = Math.max(1, Math.ceil(points.length / 5));
    const xLabels = points.map(function (p, i) {
      if (i !== 0 && i !== points.length - 1 && i % step !== 0) return '';
      return '<text x="' + xAt(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle" font-size="9.5" fill="#64748B" font-weight="600">' + p.label + '</text>';
    }).join('');

    const dots = points.map(function (p, i) {
      const yVal = chartMode === 'gain' ? p.gain : p.val;
      const cx = xAt(i).toFixed(1);
      const cy = yAt(yVal).toFixed(1);
      const isLast = i === points.length - 1;
      const dotColor = chartMode === 'gain' ? (p.gain >= 0 ? '#059669' : '#E11D48') : color;
      const pctStr = p.principal > 0 ? ' (' + (p.gain >= 0 ? '+' : '') + p.pct.toFixed(1) + '%)' : '';
      const calloutText = chartMode === 'gain'
        ? fmtSigned(p.gain) + pctStr
        : '¥' + p.val.toLocaleString();

      return (
        '<circle cx="' + cx + '" cy="' + cy + '" r="' + (isLast ? '4.5' : '3') + '" fill="#FFFFFF" stroke="' + dotColor + '" stroke-width="2.2">' +
          '<title>' + p.date + ' 現在額: ¥' + p.val.toLocaleString() + ' / 元本: ¥' + p.principal.toLocaleString() + ' / 損益: ' + fmtSigned(p.gain) + pctStr + '</title>' +
        '</circle>' +
        (isLast
          ? '<text x="' + cx + '" y="' + Math.max(13, Number(cy) - 8).toFixed(1) + '" text-anchor="' + (points.length === 1 ? 'middle' : 'end') + '" font-size="10.5" font-weight="800" fill="' + dotColor + '">' + calloutText + '</text>'
          : '')
      );
    }).join('');

    return (
      '<svg viewBox="0 0 ' + W + ' ' + H + '" class="kf-svg-chart" role="img" aria-label="' + label + ' 推移チャート">' +
        gridHtml +
        zeroLineHtml +
        (areaPath ? '<path d="' + areaPath + '" fill="' + color + '" fill-opacity="0.14"/>' : '') +
        (chartMode === 'value' && hasPrincipal && points.length > 1
          ? '<polyline fill="none" stroke="#94A3B8" stroke-width="1.5" stroke-dasharray="4 3" points="' + priCoords.join(' ') + '"/>'
          : '') +
        (points.length > 1
          ? '<polyline fill="none" stroke="' + color + '" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" points="' + mainCoords.join(' ') + '"/>'
          : '') +
        dots +
        xLabels +
      '</svg>' +
      '<div class="kf-chart-legend">' +
        (chartMode === 'gain'
          ? '<span><i style="background:' + color + '"></i>' + label + '（増減・損益）</span><span><i class="dashed"></i>元本ライン（±¥0）</span>'
          : '<span><i style="background:' + color + '"></i>' + label + '（現在額）</span>' + (hasPrincipal ? '<span><i class="dashed"></i>投資元本</span>' : '')) +
      '</div>'
    );
  }

  /**
   * Compute how many months & total principal have already been auto-executed in store
   * for a given recurring rule ID (used so user can enter exact current cumulative values
   * without mental subtraction or double counting).
   */
  function getRuleExecutedStats(store, linkedRuleId) {
    if (!linkedRuleId) return { executedMonths: 0, executedPrincipal: 0 };
    const txs = (store && Array.isArray(store.transactions)) ? store.transactions : [];
    const linkedTxs = txs.filter(function (t) {
      return t && t.type === 'expense' && t.recurringRuleId === linkedRuleId;
    });
    const executedMonths = new Set(linkedTxs.map(function (t) { return String(t.date || '').slice(0, 7); })).size;
    const executedPrincipal = linkedTxs.reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);
    return { executedMonths: executedMonths, executedPrincipal: executedPrincipal };
  }

  return {
    getLatestFridayYMD: getLatestFridayYMD,
    isFriday: isFriday,
    formatMonthsDuration: formatMonthsDuration,
    defaultInvestmentAccounts: defaultInvestmentAccounts,
    normalizeInvestmentAccount: normalizeInvestmentAccount,
    normalizeInvestmentAccounts: normalizeInvestmentAccounts,
    getSnapshotValueForAccount: getSnapshotValueForAccount,
    getSnapshotPrincipalForAccount: getSnapshotPrincipalForAccount,
    getRuleExecutedStats: getRuleExecutedStats,
    getPrincipalAsOfDate: getPrincipalAsOfDate,
    getInvestmentSummary: getInvestmentSummary,
    upsertWeeklySnapshot: upsertWeeklySnapshot,
    deleteWeeklySnapshot: deleteWeeklySnapshot,
    renderChartSVG: renderChartSVG
  };
});
