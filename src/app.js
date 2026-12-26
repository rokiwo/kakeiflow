/* ==========================================================================
 * KakeiFlow v2 — Ultra-Usable Personal Finance App Controller & Views
 * ========================================================================== */

(function () {
  'use strict';

  const CardBilling = window.KFCardBilling;
  const Investments = window.KFInvestments;
  const Loans = window.KFLoans;
  const StoreAPI = window.KFStore;

  const state = {
    store: null,
    settings: null,
    activeTab: 'home', // 'home' | 'ledger' | 'input' | 'accounts' | 'menu'
    accountsSubTab: 'banks', // 'banks' | 'cards' | 'invest'
    selectedMonth: CardBilling.todayYMD().slice(0, 7),
    selectedYear: Number(CardBilling.todayYMD().slice(0, 4)),
    ledgerFilter: 'all', // 'all' | 'variable' | 'fixed' | 'income' | 'card' | 'transfer'
    ledgerSearch: '',
    chartSeries: 'all', // 'all' | 'nisa_total' | 'ideco_total' | <invAccId>
    chartMode: 'gain', // 'gain' (いくら増えているか) | 'value' (残高推移)
    inputForm: {
      type: 'expense', // 'expense' | 'income' | 'transfer'
      amount: '',
      category: '食費',
      subCategory: '',
      minorCategory: '',
      fromAccountId: '',
      toAccountId: '',
      date: CardBilling.todayYMD(),
      description: '',
      linkedReserveId: '',
      linkedReserveTouched: false,
      showInlineSubAdd: false,
      newSubCatDraft: ''
    },
    modal: null, // { type: string, data?: any }
    showExitConfirm: false,
    toast: null,
    emojiGroup: 'all',
    voice: {
      listening: false,
      transcript: '',
      interim: '',
      target: 'input' // 'input' | 'ai'
    }
  };

  let toastTimer = null;
  let activeRecognition = null;

  // ---------- Rich Curated Emoji Catalog (120+ Emojis for Category Editor) ----------
  const EMOJI_GROUPS = [
    {
      key: 'food',
      label: '🍽️ 食事・グルメ',
      emojis: ['🍽️', '🍚', '🍜', '🍣', '🍔', '🍕', '🍱', '🥗', '🍞', '🥐', '🍙', '🥩', '☕', '🍵', '🍺', '🍷', '🍰', '🍦', '🛒', '🏪']
    },
    {
      key: 'daily',
      label: '🧴 日用品・買物',
      emojis: ['🧴', '🧻', '🧼', '🧹', '🧺', '🛍️', '📦', '🎁', '👕', '👗', '👟', '👜', '💄', '💈', '🕶️', '🛋️', '🪴', '🔋', '🕯️', '🧰']
    },
    {
      key: 'car',
      label: '🚗 車・交通・旅行',
      emojis: ['🚗', '⛽', '🅿️', '🛣️', '🔧', '🛞', '🚃', '🚅', '🚌', '🚕', '✈️', '🚲', '🏍️', '🧳', '🏨', '🗺️', '⛱️', '🏕️']
    },
    {
      key: 'home',
      label: '🏠 住居・光熱・通信',
      emojis: ['🏠', '🏢', '🔑', '💡', '🔥', '💧', '🚰', '❄️', '🌡️', '📱', '💻', '📡', '📺', '☎️', '📮', '🔌', '🛏️']
    },
    {
      key: 'health',
      label: '🩺 医療・保険・健康',
      emojis: ['🩺', '🏥', '💊', '🦷', '🩹', '👓', '🏋️', '🧘', '♨️', '🛡️', '❤️‍🩹', '👶', '🍼', '🧒']
    },
    {
      key: 'hobby',
      label: '🎉 趣味・娯楽・ペット',
      emojis: ['🎉', '🎮', '🎬', '🎵', '🎸', '📚', '⚽', '⚾', '⛳', '🎣', '🏃', '🎳', '🎤', '📷', '🎟️', '🐶', '🐱', '💐']
    },
    {
      key: 'work',
      label: '📘 仕事・教育・学び',
      emojis: ['📘', '📖', '✏️', '🎓', '🏫', '💼', '📊', '🗂️', '🧠', '📰', '🖋️', '🖥️', '⚙️', '🔬']
    },
    {
      key: 'money',
      label: '💰 お金・貯金・家族',
      emojis: ['💰', '💴', '💳', '🏦', '🐖', '📈', '💎', '🌟', '💑', '👨‍👩‍👧‍👦', '💍', '🧧', '⚖️', '🏷️', '📝', '✨', '🔔', '📅']
    }
  ];

  function renderEmojiPickerHtml(targetInputId, previewId, currentEmoji) {
    const grpKey = state.emojiGroup || 'all';
    const emojis = grpKey === 'all'
      ? EMOJI_GROUPS.reduce(function (arr, g) { return arr.concat(g.emojis); }, [])
      : (EMOJI_GROUPS.find(function (g) { return g.key === grpKey; }) || EMOJI_GROUPS[0]).emojis;

    return (
      '<div class="kf-emoji-box">' +
        '<div class="kf-flex-between" style="margin-bottom:8px;">' +
          '<span style="font-size:11.5px;font-weight:900;color:var(--navy);">🎨 絵文字を選ぶ（' + emojis.length + '種類）</span>' +
          '<select id="kf-emoji-group-sel" class="kf-select" style="width:auto;max-width:175px;min-height:32px;padding:4px 28px 4px 8px;font-size:11.5px;">' +
            '<option value="all" ' + (grpKey === 'all' ? 'selected' : '') + '>すべて（130+）</option>' +
            EMOJI_GROUPS.map(function (g) {
              return '<option value="' + esc(g.key) + '" ' + (grpKey === g.key ? 'selected' : '') + '>' + esc(g.label) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div class="kf-emoji-grid">' +
          emojis.map(function (em) {
            return (
              '<button type="button" class="kf-emoji-btn ' + (currentEmoji === em ? 'active' : '') + '" data-action="pick-emoji" data-emoji="' + esc(em) + '" data-target="' + esc(targetInputId) + '" data-preview="' + esc(previewId) + '">' +
                esc(em) +
              '</button>'
            );
          }).join('') +
        '</div>' +
      '</div>'
    );
  }

  // ---------- Web Speech API Voice Input Controller ----------

  function stopVoiceInput() {
    if (activeRecognition) {
      try { activeRecognition.stop(); } catch (err) {}
      activeRecognition = null;
    }
    if (state.voice.listening) {
      state.voice.listening = false;
      state.voice.interim = '';
    }
  }

  function applyVoiceTextToForm(spokenText) {
    const parsed = StoreAPI.parseVoiceTranscript(spokenText, state.store, CardBilling.todayYMD());
    if (!parsed) return;
    const f = state.inputForm;
    f.type = parsed.type || 'expense';
    if (parsed.amount > 0) f.amount = String(parsed.amount);
    if (parsed.date) f.date = parsed.date;
    if (parsed.category) f.category = parsed.category;
    f.subCategory = parsed.subCategory || '';
    if (parsed.type === 'income') {
      if (parsed.toAccountId) f.toAccountId = parsed.toAccountId;
    } else {
      if (parsed.fromAccountId) f.fromAccountId = parsed.fromAccountId;
    }
    if (parsed.description) f.description = parsed.description;
    f.linkedReserveTouched = false;
    state.voice.transcript = spokenText;
    render();
    showToast(
      parsed.amount > 0
        ? ('🎤 音声入力を反映しました（' + yen(parsed.amount) + (parsed.category ? '・' + parsed.category : '') + '）')
        : '🎤 音声をメモに入力しました（金額をご確認ください）'
    );
  }

  function toggleVoiceInput(target) {
    const voiceTarget = target === 'ai' ? 'ai' : 'input';
    if (state.voice.listening) {
      stopVoiceInput();
      render();
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('このブラウザは音声認識に未対応です（Chrome / Safari をお試しください）');
      return;
    }

    try {
      const rec = new SpeechRec();
      rec.lang = 'ja-JP';
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;

      activeRecognition = rec;
      state.voice.listening = true;
      state.voice.target = voiceTarget;
      state.voice.interim = '';
      render();

      let finalText = '';

      rec.onresult = function (event) {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const r = event.results[i];
          if (r.isFinal) {
            finalText += r[0].transcript;
          } else {
            interim += r[0].transcript;
          }
        }
        state.voice.interim = (finalText + interim).trim();
        const liveEl = document.getElementById('kf-voice-live-text');
        if (liveEl) {
          liveEl.textContent = '🗣️ ' + (state.voice.interim || 'お話しください...');
        }
      };

      rec.onerror = function (event) {
        const errCode = event && event.error;
        activeRecognition = null;
        state.voice.listening = false;
        state.voice.interim = '';
        render();
        if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
          showToast('マイクの使用が許可されていません。ブラウザの設定でマイクを許可してください');
        } else if (errCode === 'no-speech') {
          showToast('音声が聞き取れませんでした。もう一度お試しください');
        } else if (errCode !== 'aborted') {
          showToast('音声入力エラー: ' + errCode);
        }
      };

      rec.onend = function () {
        const spoken = (finalText || state.voice.interim || '').trim();
        activeRecognition = null;
        state.voice.listening = false;
        state.voice.interim = '';
        if (!spoken) {
          render();
          return;
        }
        if (voiceTarget === 'ai') {
          const ta = document.getElementById('kf-ai-prompt-textarea');
          if (ta) {
            ta.value = ta.value ? (ta.value + '、' + spoken) : spoken;
          }
          state.voice.transcript = spoken;
          showToast('🎤 AI記帳欄に音声を入力しました');
          const btn = document.getElementById('kf-ai-voice-btn');
          if (btn) btn.textContent = '🎤 音声で話す';
        } else {
          applyVoiceTextToForm(spoken);
        }
      };

      rec.start();
    } catch (err) {
      activeRecognition = null;
      state.voice.listening = false;
      render();
      showToast('音声入力を開始できませんでした: ' + err.message);
    }
  }

  // ---------- Android / Browser Back Button Navigation (Chromium-Compliant) ----------
  // Every navigation click pushes a real user-activated history entry with #/ hash,
  // and NEVER calls pushState inside popstate (which Chromium's History Manipulation
  // Intervention would skip).
  let navSeq = 0;
  let dismissedModalsUpToSeq = 0;

  function makeNavSnapshot() {
    return {
      activeTab: state.activeTab,
      accountsSubTab: state.accountsSubTab,
      modal: state.modal ? JSON.parse(JSON.stringify(state.modal)) : null
    };
  }

  function navSnapshotKey(s) {
    if (!s) return '';
    return s.activeTab + '|' + s.accountsSubTab + '|' + (s.modal ? JSON.stringify(s.modal) : '');
  }

  function navRouteHash(s) {
    if (!s) return '#/home';
    if (s.modal && s.modal.type) return '#/modal/' + s.modal.type;
    if (s.activeTab === 'accounts') return '#/accounts/' + s.accountsSubTab;
    return '#/' + s.activeTab;
  }

  function initHistoryGuard() {
    if (typeof window === 'undefined' || !window.history || !window.history.replaceState) return;
    try {
      window.history.replaceState({ kfGuard: true, kfSeq: 0 }, '', '#/guard');
    } catch (e) {}
  }

  /**
   * Called inside a real user gesture (pointerdown/click) to ensure the initial
   * Home screen sits above kfGuard with real user activation.
   */
  function armHomeHistoryEntry() {
    if (state.showExitConfirm) return;
    if (typeof window === 'undefined' || !window.history || !window.history.pushState) return;
    try {
      if (!window.history.state || window.history.state.kfGuard) {
        const homeSnap = { activeTab: 'home', accountsSubTab: 'banks', modal: null };
        navSeq++;
        window.history.pushState({ kfApp: true, kfSeq: navSeq, snap: homeSnap }, '', '#/home');
      }
    } catch (e) {}
  }

  /**
   * Push a new user-initiated screen/modal onto browser history.
   */
  function pushNavState() {
    if (typeof window === 'undefined' || !window.history || !window.history.pushState) return;
    try {
      armHomeHistoryEntry();
      const snap = makeNavSnapshot();
      const curState = window.history.state;
      if (curState && curState.kfApp && navSnapshotKey(curState.snap) === navSnapshotKey(snap)) {
        return;
      }
      navSeq++;
      window.history.pushState({ kfApp: true, kfSeq: navSeq, snap: snap }, '', navRouteHash(snap));
    } catch (e) {}
  }

  /**
   * Replace current history entry only when screen/modal actually changed.
   */
  function replaceNavState() {
    if (typeof window === 'undefined' || !window.history || !window.history.replaceState) return;
    try {
      armHomeHistoryEntry();
      const snap = makeNavSnapshot();
      const curState = window.history.state;
      if (curState && curState.kfApp && navSnapshotKey(curState.snap) === navSnapshotKey(snap)) {
        return;
      }
      if (!snap.modal) {
        dismissedModalsUpToSeq = navSeq;
      }
      window.history.replaceState({ kfApp: true, kfSeq: navSeq, snap: snap }, '', navRouteHash(snap));
    } catch (e) {}
  }

  /**
   * Close modal immediately and deterministically (never stuck waiting on history.back).
   * Marks all prior modal history entries as dismissed so Android Back skips past them cleanly.
   */
  function closeModalCleanly() {
    dismissedModalsUpToSeq = navSeq;
    state.modal = null;
    replaceNavState();
    render();
  }

  function handlePopState(ev) {
    // 1. If GAS receipt modal is open, close it cleanly
    const gasModal = document.getElementById('kf-gas-receipt-modal');
    if (gasModal && gasModal.style.display && gasModal.style.display !== 'none') {
      gasModal.style.display = 'none';
      return;
    }

    const st = ev && ev.state;

    // 2. Stepped back into a previous in-app screen/modal
    if (st && st.kfApp && st.snap) {
      // Skip already-dismissed modals or exact duplicate of the currently displayed screen
      const isDismissedModal = Boolean(st.snap.modal) && st.kfSeq <= dismissedModalsUpToSeq;
      const isSameScreen = navSnapshotKey(st.snap) === navSnapshotKey(makeNavSnapshot());
      if (isDismissedModal || isSameScreen) {
        window.history.back();
        return;
      }
      state.showExitConfirm = false;
      state.activeTab = st.snap.activeTab || 'home';
      state.accountsSubTab = st.snap.accountsSubTab || 'banks';
      state.modal = st.snap.modal ? JSON.parse(JSON.stringify(st.snap.modal)) : null;
      render();
      if (!state.modal) window.scrollTo(0, 0);
      return;
    }

    // 3. Reached the bottom guard from the initial Home screen -> show confirmation dialog!
    if (st && st.kfGuard) {
      state.activeTab = 'home';
      state.modal = null;
      state.showExitConfirm = true;
      render();
      return;
    }
  }

  // ---------- Helpers ----------

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function yen(n) {
    const v = Math.round(Number(n) || 0);
    return (v < 0 ? '-¥' : '¥') + Math.abs(v).toLocaleString('ja-JP');
  }

  function signedYen(n) {
    const v = Math.round(Number(n) || 0);
    if (v > 0) return '+¥' + v.toLocaleString('ja-JP');
    if (v < 0) return '-¥' + Math.abs(v).toLocaleString('ja-JP');
    return '¥0';
  }

  function shiftMonth(ym, delta) {
    const parts = ym.split('-').map(Number);
    const dt = new Date(parts[0], parts[1] - 1 + delta, 1);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
  }

  function fmtMonthJP(ym) {
    const p = ym.split('-').map(Number);
    return p[0] + '年' + p[1] + '月';
  }

  function fmtDateShort(ymd) {
    if (!ymd) return '';
    const p = ymd.split('-').map(Number);
    if (p.length !== 3) return ymd;
    const d = new Date(p[0], p[1] - 1, p[2]);
    const w = ['日', '月', '火', '水', '木', '金', '土'][d.getDay()];
    return p[1] + '/' + p[2] + '(' + w + ')';
  }

  function showToast(msg, durationMs) {
    state.toast = msg;
    renderToast();
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      state.toast = null;
      renderToast();
    }, durationMs || 3400);
  }

  function renderToast() {
    const existing = document.getElementById('kf-toast-node');
    if (existing) existing.remove();
    if (!state.toast) return;
    const el = document.createElement('div');
    el.id = 'kf-toast-node';
    el.className = 'kf-toast';
    el.textContent = state.toast;
    document.body.appendChild(el);
  }

  function commitStore(nextStore, toastMsg) {
    state.store = nextStore;
    StoreAPI.saveStore(state.store);
    replaceNavState();
    render();
    if (toastMsg) showToast(toastMsg);
  }

  function commitSettings(nextSettings, toastMsg) {
    state.settings = nextSettings;
    StoreAPI.saveSettings(state.settings);
    replaceNavState();
    render();
    if (toastMsg) showToast(toastMsg);
  }

  function getAccountById(id) {
    return (state.store.accounts || []).find(function (a) { return a.id === id; }) || null;
  }

  function getCategoryIcon(catName) {
    if (catName === '残高調整') return '⚖️';
    const found = (state.store.categoryGroups || []).find(function (c) { return c.name === catName; });
    return found ? found.icon : '📝';
  }

  function findAutoMatchingReserve(category, subCategory, description) {
    return StoreAPI.findAutoMatchingReserve(state.store.accounts, category, subCategory, description);
  }

  const DEFAULT_SUMMARY_ORDER = ['hero', 'budget', 'banks', 'cards', 'invest', 'loans', 'recent'];
  const DEFAULT_SUMMARY_OPEN = {
    hero: true,
    budget: true,
    banks: false,
    cards: false,
    invest: false,
    loans: false,
    recent: false
  };

  function getNormalizedSummaryOrder(rawOrder) {
    const base = Array.isArray(rawOrder) ? rawOrder.filter(function (k) { return DEFAULT_SUMMARY_ORDER.indexOf(k) !== -1; }) : [];
    const seen = {};
    const out = [];
    base.forEach(function (k) {
      if (!seen[k]) { seen[k] = true; out.push(k); }
    });
    DEFAULT_SUMMARY_ORDER.forEach(function (k) {
      if (!seen[k]) { seen[k] = true; out.push(k); }
    });
    return out;
  }

  function getUiPrefs() {
    const p = (state.settings && state.settings.uiPrefs) || {};
    const rawOpen = (p.summaryOpen && typeof p.summaryOpen === 'object') ? p.summaryOpen : {};
    const summaryOpen = {};
    DEFAULT_SUMMARY_ORDER.forEach(function (k) {
      summaryOpen[k] = typeof rawOpen[k] === 'boolean' ? rawOpen[k] : DEFAULT_SUMMARY_OPEN[k];
    });
    return {
      showNisa: p.showNisa !== false,
      showIdeco: p.showIdeco !== false,
      showLoans: p.showLoans !== false,
      showReserves: p.showReserves !== false,
      showVoiceInput: p.showVoiceInput !== false,
      summaryOrder: getNormalizedSummaryOrder(p.summaryOrder),
      summaryOpen: summaryOpen
    };
  }

  function saveSummaryUiPrefs(partial, toastMsg) {
    const curUi = getUiPrefs();
    const nextUi = Object.assign({}, curUi, partial);
    const nextSettings = Object.assign({}, state.settings, { uiPrefs: nextUi });
    commitSettings(nextSettings, toastMsg || '');
  }

  function getDefaultFromAccountId() {
    const accs = state.store.accounts || [];
    const savedId = state.settings && state.settings.defaultFromAccountId;
    if (savedId && accs.some(function (a) { return a.id === savedId; })) {
      return savedId;
    }
    const prefer =
      accs.find(function (a) { return a.type === 'credit_card'; }) ||
      accs.find(function (a) { return a.type === 'bank'; }) ||
      accs.find(function (a) { return a.type === 'cash' || a.type === 'emoney'; }) ||
      accs[0];
    return prefer ? prefer.id : '';
  }

  function getDefaultBankId() {
    const accs = state.store.accounts || [];
    const savedId = state.settings && state.settings.defaultToAccountId;
    if (savedId && accs.some(function (a) { return a.id === savedId && a.type !== 'credit_card'; })) {
      return savedId;
    }
    const bank = accs.find(function (a) { return a.type === 'bank'; }) || accs[0];
    return bank ? bank.id : '';
  }

  // ---------- Monthly Metrics ----------

  function isBeforeStartDate(dateStr) {
    const start = state.store && state.store.aggregationStartDate;
    if (!start) return false;
    return String(dateStr || '').slice(0, 10) < String(start).slice(0, 10);
  }

  function fmtYmdJP(ymd) {
    if (!ymd || String(ymd).length < 10) return '未設定（全期間）';
    const p = String(ymd).slice(0, 10).split('-').map(Number);
    if (p.length !== 3 || p.some(isNaN)) return String(ymd);
    return p[0] + '年' + p[1] + '月' + p[2] + '日';
  }

  function computeMonthMetrics(monthStr) {
    const txs = (state.store.transactions || []).filter(function (t) {
      return t && String(t.date || '').startsWith(monthStr);
    });
    let income = 0;
    let fixedExpense = 0;
    let variableExpense = 0;
    let reserveAllocTotal = 0;
    const byCategory = {};

    txs.forEach(function (t) {
      if (t.excludeFromBudget || isBeforeStartDate(t.date)) return;
      const amt = Number(t.amount) || 0;
      if (t.type === 'income') {
        income += amt;
      } else if (t.type === 'expense') {
        if (StoreAPI.isReserveAllocationTx(t, state.store.accounts)) {
          reserveAllocTotal += amt;
          return;
        }
        if (StoreAPI.isFixedTransaction(t)) {
          fixedExpense += amt;
        } else {
          variableExpense += amt;
        }
        const cat = t.category || 'その他';
        byCategory[cat] = (byCategory[cat] || 0) + amt;
      }
    });

    return {
      txs: txs,
      income: income,
      fixedExpense: fixedExpense,
      variableExpense: variableExpense,
      reserveAllocTotal: reserveAllocTotal,
      totalExpense: fixedExpense + variableExpense,
      net: income - (fixedExpense + variableExpense),
      byCategory: byCategory
    };
  }

  // ---------- Views ----------

  function renderHeader() {
    const showMonth = state.activeTab === 'home' || state.activeTab === 'ledger';
    return (
      '<header class="kf-header">' +
        '<button type="button" class="kf-brand" data-action="go-tab" data-tab="home">' +
          '<span class="kf-brand-mark">¥</span>' +
          '<span>KakeiFlow</span>' +
        '</button>' +
        (showMonth
          ? '<div class="kf-month-pill">' +
              '<button type="button" data-action="shift-month" data-delta="-1" aria-label="前月">‹</button>' +
              '<span class="num">' + esc(fmtMonthJP(state.selectedMonth)) + '</span>' +
              '<button type="button" data-action="shift-month" data-delta="1" aria-label="翌月">›</button>' +
            '</div>'
          : '<span class="kf-badge kf-badge-slate">' + esc(getTabTitle(state.activeTab)) + '</span>') +
      '</header>'
    );
  }

  function getTabTitle(tab) {
    if (tab === 'input') return 'かんたん記帳';
    if (tab === 'accounts') return '口座・カード・資産';
    if (tab === 'menu') return 'メニュー・設定';
    return '';
  }

  // ---------- TAB 1: HOME ----------

  function renderHome() {
    const accounts = state.store.accounts || [];
    const banks = accounts.filter(function (a) { return a.type === 'bank'; });
    const cards = accounts.filter(function (a) { return a.type === 'credit_card'; });
    const reserves = accounts.filter(function (a) {
      return a.type === 'reserve' && a.id !== 'acc-res-nisa' && a.id !== 'acc-res-ideco';
    });

    const bankTotal = banks.reduce(function (s, a) { return s + (Number(a.balance) || 0); }, 0);
    const otherReserveTotal = reserves.reduce(function (s, a) { return s + (Number(a.balance) || 0); }, 0);

    const today = CardBilling.todayYMD();
    const cardSummaries = cards.map(function (c) {
      return { card: c, summary: CardBilling.getCardSummary(c, state.store.transactions, today) };
    });
    const totalCardClosed = cardSummaries.reduce(function (s, x) { return s + x.summary.closedTotalAmount; }, 0);
    const totalCardPost = cardSummaries.reduce(function (s, x) { return s + x.summary.postClosingAmount; }, 0);

    const monthStats = computeMonthMetrics(state.selectedMonth);
    const inv = Investments.getInvestmentSummary(state.store);
    const loanSummary = Loans.getLoanSummary(state.store);
    const ui = getUiPrefs();
    const heroTotal = ui.showNisa ? (bankTotal + inv.nisaTotal.value) : bankTotal;

    const budget = Number(state.settings.monthlyBudget) || 0;
    const budgetRatio = budget > 0 ? Math.min(100, Math.round((monthStats.variableExpense / budget) * 100)) : 0;
    const budgetColor = budgetRatio >= 100 ? '#E11D48' : budgetRatio >= 80 ? '#D97706' : '#059669';

    const recentTxs = (state.store.transactions || [])
      .slice()
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; })
      .slice(0, 5);

    let html = '';

    // 0. Starter mode welcome guide (only shown to brand-new ?mode=starter users until dismissed)
    if (state.store.profileMode === 'starter' && !state.settings.starterWelcomeDismissed) {
      html +=
        '<section class="kf-card" style="background:linear-gradient(145deg,#FFF7ED 0%,#FFFFFF 75%);border:1.5px solid #FDBA74;">' +
          '<div class="kf-flex-between" style="margin-bottom:6px;">' +
            '<div class="kf-sec-title" style="color:#9A3412;">👋 KakeiFlowへようこそ！かんたん初期設定</div>' +
            '<button type="button" class="kf-link-btn" style="color:var(--text-muted);" data-action="dismiss-starter-welcome">閉じる ✕</button>' +
          '</div>' +
          '<div class="kf-row-sub" style="white-space:normal;line-height:1.55;margin-bottom:10px;">' +
            '① 下の銀行・財布をタップして<strong>今の残高</strong>を入力<br/>' +
            '② <strong>メニュー → 固定費の管理</strong>で毎月の固定費を登録<br/>' +
            '③ <strong>集計開始日</strong>（現在 ' + esc(fmtYmdJP(state.store.aggregationStartDate)) + '〜）に合わせて集計スタート！<br/>' +
            '※ データはこのスマホ内に自動保存＆自動バックアップされます。' +
          '</div>' +
          '<div class="kf-grid-2">' +
            '<button type="button" class="kf-btn kf-btn-primary kf-btn-sm" data-action="open-modal" data-modal="start-date">🗓️ 集計開始日を設定</button>' +
            '<button type="button" class="kf-btn kf-btn-outline kf-btn-sm" data-action="open-modal" data-modal="backup">💾 バックアップ確認</button>' +
          '</div>' +
        '</section>';
    }

    // 1. Friday valuation reminder banner (only on Friday if NISA or iDeCo enabled & unrecorded)
    if ((ui.showNisa || ui.showIdeco) && inv.needsFridayPrompt) {
      const targetLbl = (ui.showNisa && ui.showIdeco) ? 'NISA・iDeCo' : (ui.showNisa ? 'NISA' : 'iDeCo');
      html +=
        '<div class="kf-banner kf-banner-indigo">' +
          '<div>📅 今日は金曜日です！' + targetLbl + 'の合計金額を記録しましょう</div>' +
          '<button type="button" class="kf-btn kf-btn-indigo kf-btn-sm" data-action="open-friday-modal">入力</button>' +
        '</div>';
    }

    // サマリー用アコーディオン管理（全セクション開閉記憶＋順番自由変更）
    const isReordering = Boolean(state.summaryReorderMode);
    const sectionsMap = {};

    // 2. Hero Card (銀行口座合計 ＋ NISA合計 ※iDeCoは含めない / NISA非表示時は銀行合計のみ)
    sectionsMap.hero = {
      key: 'hero',
      isHero: true,
      title: ui.showNisa ? '💰 合計残高（銀行＋NISA）' : '💰 合計残高（銀行口座）',
      summaryText: yen(heroTotal),
      bodyHtml:
        '<div class="kf-hero-acc-body">' +
          '<div class="kf-hero-label" style="margin-bottom:2px;">' +
            '<span style="font-size:11.5px;opacity:0.85;">' +
              (ui.showNisa
                ? '🏦 銀行 ' + yen(bankTotal) + ' ＋ 📈 NISA ' + yen(inv.nisaTotal.value) + (ui.showIdeco ? '（iDeCo別枠）' : '')
                : '🏦 銀行口座（' + banks.length + '口座）の合計残高') +
            '</span>' +
            '<button type="button" class="kf-link-btn" style="color:#FDBA74;" data-action="go-accounts" data-sub="banks">口座管理 ›</button>' +
          '</div>' +
          '<div class="kf-hero-amount num">' + yen(heroTotal) + '</div>' +
          (state.store.aggregationStartDate
            ? '<div style="margin-top:8px;">' +
                '<button type="button" data-action="open-modal" data-modal="start-date" style="background:rgba(255,255,255,0.14);border:1px solid rgba(255,255,255,0.22);color:#FDE68A;border-radius:999px;padding:3px 10px;font-size:11px;font-weight:800;cursor:pointer;">🗓️ 集計開始：' + esc(state.store.aggregationStartDate.replace(/-/g, '/')) + '〜</button>' +
              '</div>'
            : '') +
          '<div class="kf-hero-grid">' +
            '<div>' +
              '<div class="kf-hero-stat-label">今月の支出</div>' +
              '<div class="kf-hero-stat-val num">' + yen(monthStats.totalExpense) + '</div>' +
            '</div>' +
            '<div>' +
              '<div class="kf-hero-stat-label">うち固定費</div>' +
              '<div class="kf-hero-stat-val num">' + yen(monthStats.fixedExpense) + '</div>' +
            '</div>' +
            '<div>' +
              '<div class="kf-hero-stat-label">カード確定引落</div>' +
              '<div class="kf-hero-stat-val num" style="color:#FDBA74;">' + yen(totalCardClosed) + '</div>' +
            '</div>' +
          '</div>' +
        '</div>'
    };

    // 3. Bank Accounts Quick Card
    sectionsMap.banks = {
      key: 'banks',
      title: '🏦 銀行口座',
      summaryText: yen(bankTotal),
      bodyHtml:
        '<div class="kf-acc-sub-actions">' +
          '<span class="kf-row-sub">' + banks.length + '口座</span>' +
          '<button type="button" class="kf-link-btn" data-action="open-account-modal" data-acctype="bank">＋ 口座追加</button>' +
        '</div>' +
        '<div class="kf-list">' +
          (banks.length === 0
            ? '<div class="kf-empty">銀行口座が未登録です。「＋ 口座追加」から登録してください。</div>'
            : banks.map(function (b) {
                return (
                  '<button type="button" class="kf-row" data-action="open-account-modal" data-accid="' + esc(b.id) + '">' +
                    '<div class="kf-row-left">' +
                      '<div class="kf-icon-box">' + esc(b.icon || '🏦') + '</div>' +
                      '<div>' +
                        '<div class="kf-row-title">' + esc(b.name) + '</div>' +
                        '<div class="kf-row-sub">タップして残高を修正</div>' +
                      '</div>' +
                    '</div>' +
                    '<div class="kf-row-right">' +
                      '<div class="kf-row-amount num ' + (b.balance < 0 ? 'text-rose' : '') + '">' + yen(b.balance) + '</div>' +
                    '</div>' +
                  '</button>'
                );
              }).join('')) +
        '</div>'
    };

    // 4. Credit Cards Summary Card
    sectionsMap.cards = {
      key: 'cards',
      title: '💳 クレジットカード',
      summaryText: '確定 ' + yen(totalCardClosed),
      bodyHtml:
        '<div class="kf-acc-sub-actions">' +
          '<span class="kf-row-sub">' + cardSummaries.length + '枚登録</span>' +
          '<button type="button" class="kf-link-btn" data-action="go-accounts" data-sub="cards">カード管理 ›</button>' +
        '</div>' +
        '<div class="kf-list">' +
          (cardSummaries.length === 0
            ? '<div class="kf-empty">クレジットカードが未登録です</div>'
            : cardSummaries.map(function (item) {
                const c = item.card;
                const s = item.summary;
                const bank = getAccountById(c.linkedBankAccountId);
                return (
                  '<button type="button" class="kf-row" data-action="go-accounts" data-sub="cards">' +
                    '<div class="kf-row-left">' +
                      '<div class="kf-icon-box">💳</div>' +
                      '<div style="min-width:0;">' +
                        '<div class="kf-row-title">' + esc(c.name) + '</div>' +
                        '<div class="kf-row-sub">' +
                          esc(fmtDateShort(s.nextPaymentDate)) + ' 引落 / ' +
                          esc(bank ? bank.name : '引落口座未設定') +
                        '</div>' +
                      '</div>' +
                    '</div>' +
                    '<div class="kf-row-right">' +
                      '<div class="kf-row-amount num text-orange">' + yen(s.closedTotalAmount) + '</div>' +
                      '<div class="kf-row-sub num">締め後 ' + yen(s.postClosingAmount) + '</div>' +
                    '</div>' +
                  '</button>'
                );
              }).join('')) +
        '</div>' +
        (totalCardPost > 0
          ? '<div class="kf-row-sub kf-mt-8" style="text-align:right;">※ 引き落とし時は「締め日までの確定分」のみリセットされます</div>'
          : '')
    };

    // 5. NISA / iDeCo / Reserve Summary Card (respects uiPrefs)
    if (ui.showNisa || ui.showIdeco || ui.showReserves) {
      const nisaGainStr = signedYen(inv.nisaTotal.gain.diff);
      const idecoGainStr = signedYen(inv.idecoTotal.gain.diff);
      const firstIdeco = inv.idecoItems[0];
      const titleParts = [];
      if (ui.showNisa) titleParts.push('NISA');
      if (ui.showIdeco) titleParts.push('iDeCo');
      if (ui.showReserves) titleParts.push('積立');
      const secIcon = ui.showNisa ? '📈' : (ui.showIdeco ? '🛡️' : '🐖');
      const hasBothInv = ui.showNisa && ui.showIdeco;
      const investSumVal = (ui.showNisa ? inv.nisaTotal.value : 0) + (ui.showIdeco ? inv.idecoTotal.value : 0) + (ui.showReserves ? otherReserveTotal : 0);

      sectionsMap.invest = {
        key: 'invest',
        title: secIcon + ' ' + titleParts.join('・'),
        summaryText: yen(investSumVal),
        bodyHtml:
          '<div class="kf-acc-sub-actions">' +
            '<span class="kf-row-sub">資産・積立内訳</span>' +
            '<button type="button" class="kf-link-btn" data-action="go-accounts" data-sub="invest">' + (ui.showNisa || ui.showIdeco ? '詳細・チャート ›' : '積立管理 ›') + '</button>' +
          '</div>' +
          (ui.showNisa || ui.showIdeco
            ? '<div class="kf-inv-grid" style="' + (!hasBothInv ? 'grid-template-columns:1fr;' : '') + '">' +
                (ui.showNisa
                  ? '<div class="kf-inv-box" data-action="go-accounts" data-sub="invest" style="cursor:pointer;">' +
                      '<div class="kf-inv-label"><span>NISA 合計</span><span class="kf-badge kf-badge-indigo">' + inv.nisaItems.length + '口座</span></div>' +
                      '<div class="kf-inv-val num">' + yen(inv.nisaTotal.value) + '</div>' +
                      '<div class="kf-inv-sub num ' + (inv.nisaTotal.gain.diff >= 0 ? 'text-emerald' : 'text-rose') + '">損益 ' + nisaGainStr + '</div>' +
                    '</div>'
                  : '') +
                (ui.showIdeco
                  ? '<div class="kf-inv-box" data-action="go-accounts" data-sub="invest" style="cursor:pointer;">' +
                      '<div class="kf-inv-label"><span>iDeCo</span><span class="kf-badge kf-badge-emerald">' + esc(firstIdeco ? firstIdeco.durationLabel : '0か月') + '</span></div>' +
                      '<div class="kf-inv-val num">' + yen(inv.idecoTotal.value) + '</div>' +
                      '<div class="kf-inv-sub num ' + (inv.idecoTotal.gain.diff >= 0 ? 'text-emerald' : 'text-rose') + '">損益 ' + idecoGainStr + '</div>' +
                    '</div>'
                  : '') +
              '</div>'
            : '') +
          (ui.showReserves
            ? '<div class="kf-flex-between' + (ui.showNisa || ui.showIdeco ? ' kf-mt-8" style="padding-top:8px;border-top:1px solid var(--border);' : '" style="') + '">' +
                '<span class="kf-row-sub">🐖 その他積立口座（' + reserves.length + '件）</span>' +
                '<span class="num" style="font-weight:800;color:var(--navy);">' + yen(otherReserveTotal) + '</span>' +
              '</div>'
            : '')
      };
    }

    // 5b. Compact Loan Summary Card on Home (if enabled & configured)
    const configuredLoans = loanSummary.items.filter(function (it) { return it.loan.isConfigured; });
    if (ui.showLoans && configuredLoans.length > 0) {
      const totalLoanRem = configuredLoans.reduce(function (s, it) { return s + (Number(it.remaining) || 0); }, 0);
      sectionsMap.loans = {
        key: 'loans',
        title: '🏠 ローン残高',
        summaryText: '残 ' + yen(totalLoanRem),
        bodyHtml:
          '<div class="kf-acc-sub-actions">' +
            '<span class="kf-row-sub">' + configuredLoans.length + '件</span>' +
            '<button type="button" class="kf-link-btn" data-action="go-accounts" data-sub="banks">管理・繰上返済 ›</button>' +
          '</div>' +
          '<div class="kf-list">' +
            configuredLoans.map(function (it) {
              return (
                '<button type="button" class="kf-row" data-action="go-accounts" data-sub="banks">' +
                  '<div class="kf-row-left">' +
                    '<div class="kf-icon-box">🏠</div>' +
                    '<div style="min-width:0;">' +
                      '<div class="kf-row-title">' + esc(it.loan.name) + '</div>' +
                      '<div class="kf-row-sub">' + esc(it.remainingLabel) + '</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="kf-row-right"><div class="kf-row-amount num text-rose">' + yen(it.remaining) + '</div></div>' +
                '</button>'
              );
            }).join('') +
          '</div>'
      };
    }

    // 6. Compact Variable Budget Bar (only if budget > 0)
    if (budget > 0) {
      const remBudget = budget - monthStats.variableExpense;
      sectionsMap.budget = {
        key: 'budget',
        title: '🎯 今月の変動費予算',
        summaryText: (remBudget < 0 ? '超過 -' : '残 ') + yen(Math.abs(remBudget)),
        bodyHtml:
          '<div class="kf-flex-between" style="margin-bottom:6px;">' +
            '<span class="kf-row-sub">' + (remBudget < 0 ? '予算超過' : '今月の予算残り') + '</span>' +
            '<span class="num" style="font-size:13px;font-weight:900;color:' + budgetColor + ';">' +
              yen(monthStats.variableExpense) + ' / ' + yen(budget) + '（' + budgetRatio + '%）' +
            '</span>' +
          '</div>' +
          '<div class="kf-progress-track">' +
            '<div class="kf-progress-fill" style="width:' + budgetRatio + '%;background:' + budgetColor + ';"></div>' +
          '</div>'
      };
    }

    // 7. Recent 5 Transactions
    sectionsMap.recent = {
      key: 'recent',
      title: '🧾 最近の明細',
      summaryText: recentTxs.length + '件',
      bodyHtml:
        '<div class="kf-acc-sub-actions">' +
          '<span class="kf-row-sub">直近の取引</span>' +
          '<button type="button" class="kf-link-btn" data-action="go-tab" data-tab="ledger">すべて見る ›</button>' +
        '</div>' +
        '<div class="kf-list">' +
          (recentTxs.length === 0
            ? '<div class="kf-empty">明細はまだありません</div>'
            : recentTxs.map(renderTxRow).join('')) +
        '</div>'
    };

    const visibleKeys = ui.summaryOrder.filter(function (k) { return Boolean(sectionsMap[k]); });

    // サマリー上部の操作バー（順番変更・全開・全閉）
    html +=
      '<div class="kf-sum-bar">' +
        '<button type="button" class="kf-sum-bar-btn ' + (isReordering ? 'active' : '') + '" data-action="toggle-summary-reorder">' +
          (isReordering ? '✓ 並び替え完了' : '⇅ 表示順を変更') +
        '</button>' +
        '<div class="kf-sum-bar-right">' +
          '<button type="button" class="kf-sum-mini-btn" data-action="summary-expand-all">すべて開く</button>' +
          '<button type="button" class="kf-sum-mini-btn" data-action="summary-collapse-all">すべて閉じる</button>' +
        '</div>' +
      '</div>';

    visibleKeys.forEach(function (key, idx) {
      const sec = sectionsMap[key];
      const isOpen = !isReordering && Boolean(ui.summaryOpen[key]);
      const cardClass = sec.isHero ? 'kf-card-hero kf-acc-card kf-acc-hero' : 'kf-card kf-acc-card';
      html +=
        '<section class="' + cardClass + (isOpen ? ' is-open' : ' is-closed') + (isReordering ? ' is-reordering' : '') + '">' +
          '<div class="kf-acc-head-row">' +
            '<button type="button" class="kf-acc-head-btn" data-action="toggle-summary-acc" data-seckey="' + esc(key) + '" aria-expanded="' + (isOpen ? 'true' : 'false') + '">' +
              '<span class="kf-acc-title">' + sec.title + '</span>' +
              '<span class="kf-acc-meta-wrap">' +
                '<span class="kf-acc-summary num">' + esc(sec.summaryText) + '</span>' +
                (!isReordering ? '<span class="kf-acc-chev">' + (isOpen ? '▴' : '▾') + '</span>' : '') +
              '</span>' +
            '</button>' +
            (isReordering
              ? '<div class="kf-acc-order-btns">' +
                  '<button type="button" class="kf-acc-move-btn" data-action="move-summary-sec" data-seckey="' + esc(key) + '" data-dir="-1" ' + (idx === 0 ? 'disabled' : '') + ' aria-label="上へ">▲</button>' +
                  '<button type="button" class="kf-acc-move-btn" data-action="move-summary-sec" data-seckey="' + esc(key) + '" data-dir="1" ' + (idx === visibleKeys.length - 1 ? 'disabled' : '') + ' aria-label="下へ">▼</button>' +
                '</div>'
              : '') +
          '</div>' +
          (isOpen ? '<div class="kf-acc-body">' + sec.bodyHtml + '</div>' : '') +
        '</section>';
    });

    return html;
  }

  function renderTxRow(tx) {
    const isInc = tx.type === 'income';
    const isTrf = tx.type === 'transfer';
    const isCharge = isTrf && (tx.category === 'チャージ' || String(tx.id || '').startsWith('tx-charge-'));
    const isFixed = StoreAPI.isFixedTransaction(tx);
    const isResAlloc = StoreAPI.isReserveAllocationTx(tx, state.store.accounts);
    const isPreStart = isBeforeStartDate(tx.date);
    const fromAcc = getAccountById(tx.fromAccountId);
    const toAcc = getAccountById(tx.toAccountId);
    const linkedAcc = tx.linkedBankAccountId ? getAccountById(tx.linkedBankAccountId) : null;
    const accLabel = isTrf
      ? (fromAcc ? fromAcc.name : '?') + ' → ' + (toAcc ? toAcc.name : '?')
      : isInc
        ? (toAcc ? toAcc.name : '')
        : (fromAcc ? fromAcc.name : '') + (linkedAcc ? '（' + linkedAcc.icon + ' ' + linkedAcc.name + '）' : '');
    const rawAmt = Number(tx.amount) || 0;
    const isNegExpAdj = !isInc && !isTrf && rawAmt < 0;
    const amtClass = (isInc || isNegExpAdj) ? 'text-emerald' : isTrf ? 'text-sky' : '';
    const displayAmt = isInc
      ? '+' + yen(Math.abs(rawAmt))
      : isTrf
        ? yen(Math.abs(rawAmt))
        : (rawAmt < 0 ? '+' + yen(Math.abs(rawAmt)) : '-' + yen(rawAmt));

    return (
      '<button type="button" class="kf-row" data-action="open-tx-modal" data-txid="' + esc(tx.id) + '">' +
        '<div class="kf-row-left">' +
          '<div class="kf-icon-box">' + esc(isCharge ? '⚡' : isTrf ? '🔄' : getCategoryIcon(tx.category)) + '</div>' +
          '<div style="min-width:0;">' +
            '<div class="kf-row-title">' +
              esc(tx.description || tx.subCategory || tx.category || '明細') +
              (isCharge ? ' <span class="kf-badge kf-badge-sky" style="font-size:9.5px;background:#E0F2FE;color:#0369A1;">⚡チャージ</span>' : '') +
              (isFixed ? ' <span class="kf-badge kf-badge-slate" style="font-size:9.5px;">固定</span>' : '') +
              (tx.settledCycleKey ? ' <span class="kf-badge kf-badge-emerald" style="font-size:9.5px;">引落済</span>' : '') +
            '</div>' +
            '<div class="kf-row-sub">' +
              (isPreStart ? '<span class="kf-badge kf-badge-slate" style="font-size:9.5px;margin-right:4px;">開始前</span>' : '') +
              ((tx.excludeFromBudget || isCharge) ? '<span class="kf-badge kf-badge-slate" style="font-size:9.5px;margin-right:4px;">集計外</span>' : '') +
              (isResAlloc ? '<span class="kf-badge kf-badge-slate" style="font-size:9.5px;margin-right:4px;">積立枠</span>' : '') +
              esc(fmtDateShort(tx.date)) +
              (tx.category ? '・' + esc(tx.category) : '') +
              (accLabel ? '・' + esc(accLabel) : '') +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="kf-row-right">' +
          '<div class="kf-row-amount num ' + amtClass + '">' + displayAmt + '</div>' +
        '</div>' +
      '</button>'
    );
  }

  // ---------- TAB 2: LEDGER ----------

  function renderLedger() {
    const allMonth = (state.store.transactions || []).filter(function (t) {
      return t && String(t.date || '').startsWith(state.selectedMonth);
    });

    const q = state.ledgerSearch.trim().toLowerCase();
    const filtered = allMonth
      .filter(function (t) {
        if (state.ledgerFilter === 'variable') return t.type === 'expense' && !StoreAPI.isFixedTransaction(t);
        if (state.ledgerFilter === 'fixed') return StoreAPI.isFixedTransaction(t);
        if (state.ledgerFilter === 'income') return t.type === 'income';
        if (state.ledgerFilter === 'transfer') return t.type === 'transfer';
        if (state.ledgerFilter === 'card') {
          const acc = getAccountById(t.fromAccountId);
          const linked = t.linkedBankAccountId ? getAccountById(t.linkedBankAccountId) : null;
          return (acc && acc.type === 'credit_card') || (linked && linked.type === 'credit_card');
        }
        return true;
      })
      .filter(function (t) {
        if (!q) return true;
        return (
          (t.description || '').toLowerCase().includes(q) ||
          (t.category || '').toLowerCase().includes(q) ||
          (t.subCategory || '').toLowerCase().includes(q)
        );
      })
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });

    const sumExp = filtered
      .filter(function (t) { return t.type === 'expense' && !t.excludeFromBudget && !isBeforeStartDate(t.date) && !StoreAPI.isReserveAllocationTx(t, state.store.accounts); })
      .reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);
    const sumInc = filtered
      .filter(function (t) { return t.type === 'income' && !t.excludeFromBudget && !isBeforeStartDate(t.date); })
      .reduce(function (s, t) { return s + (Number(t.amount) || 0); }, 0);

    const chips = [
      { key: 'all', label: 'すべて' },
      { key: 'variable', label: '変動支出' },
      { key: 'fixed', label: '固定費' },
      { key: 'card', label: 'カード' },
      { key: 'income', label: '収入' },
      { key: 'transfer', label: '振替・引落' }
    ];

    // Group by date
    const byDate = new Map();
    filtered.forEach(function (t) {
      if (!byDate.has(t.date)) byDate.set(t.date, []);
      byDate.get(t.date).push(t);
    });

    let listHtml = '';
    if (filtered.length === 0) {
      listHtml = '<div class="kf-empty">該当する明細はありません</div>';
    } else {
      byDate.forEach(function (items, dateStr) {
        listHtml +=
          '<div style="margin-top:8px;">' +
            '<div style="font-size:11.5px;font-weight:800;color:var(--text-muted);margin:0 4px 6px;">' + esc(fmtDateShort(dateStr)) + '</div>' +
            '<div class="kf-list">' + items.map(renderTxRow).join('') + '</div>' +
          '</div>';
      });
    }

    return (
      '<section class="kf-card">' +
        '<input type="search" class="kf-input" id="kf-ledger-search" placeholder="店名・メモ・費目で検索..." value="' + esc(state.ledgerSearch) + '" style="margin-bottom:10px;"/>' +
        '<div class="kf-field" style="margin-bottom:6px;">' +
          '<label for="kf-ledger-filter-sel">絞り込み</label>' +
          '<select id="kf-ledger-filter-sel" class="kf-select">' +
            chips.map(function (c) {
              return '<option value="' + esc(c.key) + '" ' + (state.ledgerFilter === c.key ? 'selected' : '') + '>' + esc(c.label) + '</option>';
            }).join('') +
          '</select>' +
        '</div>' +
        '<div class="kf-flex-between kf-mt-8" style="font-size:12px;font-weight:800;color:var(--text-sub);">' +
          '<span>表示 ' + filtered.length + '件</span>' +
          '<span class="num">支出 ' + yen(sumExp) + (sumInc > 0 ? ' / 収入 ' + yen(sumInc) : '') + '</span>' +
        '</div>' +
        '<div style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;">' +
          '<button type="button" class="kf-link-btn" data-action="open-annual-modal">📆 ' + esc(state.selectedMonth.slice(0, 4)) + '年の年間収支まとめ（1/1〜12/31） ›</button>' +
        '</div>' +
      '</section>' +
      listHtml
    );
  }

  // ---------- TAB 3: INPUT ----------

  function renderInput() {
    const f = state.inputForm;
    const accounts = state.store.accounts || [];
    const cards = accounts.filter(function (a) { return a.type === 'credit_card'; });
    const emoneys = accounts.filter(function (a) { return a.type === 'emoney'; });
    const cashes = accounts.filter(function (a) { return a.type === 'cash'; });
    const banks = accounts.filter(function (a) { return a.type === 'bank'; });
    const reserveSources = accounts.filter(function (a) {
      return a.type === 'reserve' && !StoreAPI.isExternalInvestmentReserve(a.id);
    });

    if (!f.fromAccountId || !getAccountById(f.fromAccountId)) {
      f.fromAccountId = getDefaultFromAccountId();
    }
    if (!f.toAccountId || !getAccountById(f.toAccountId)) {
      f.toAccountId = getDefaultBankId();
    }

    const cats = (state.store.categoryGroups || []).filter(function (c) {
      return f.type === 'income' ? c.type === 'income' : c.type !== 'income';
    });
    if (f.type !== 'transfer' && cats.length > 0 && !cats.some(function (c) { return c.name === f.category; })) {
      f.category = cats[0].name;
      f.subCategory = '';
    }
    const activeCat = cats.find(function (c) { return c.name === f.category; });
    const subCats = (activeCat && Array.isArray(activeCat.subCategories)) ? activeCat.subCategories : [];
    if (f.subCategory && !subCats.some(function (sc) { return sc.name === f.subCategory; })) {
      f.subCategory = '';
    }

    const selectedFrom = getAccountById(f.fromAccountId);
    const isSelectedReserve = Boolean(selectedFrom && selectedFrom.type === 'reserve');
    const linkedBank = isSelectedReserve && selectedFrom.linkedBankAccountId
      ? getAccountById(selectedFrom.linkedBankAccountId)
      : null;

    const quickAdd = [100, 500, 1000, 5000];
    const isListening = state.voice.listening && state.voice.target === 'input';
    const ui = getUiPrefs();

    return (
      '<form id="kf-input-form" class="kf-card">' +
        '<div class="kf-segment" style="margin-bottom:12px;">' +
          '<button type="button" class="' + (f.type === 'expense' ? 'active' : '') + '" data-action="set-input-type" data-type="expense">支出</button>' +
          '<button type="button" class="' + (f.type === 'income' ? 'active' : '') + '" data-action="set-input-type" data-type="income">収入</button>' +
          '<button type="button" class="' + (f.type === 'transfer' ? 'active' : '') + '" data-action="set-input-type" data-type="transfer">振替</button>' +
        '</div>' +

        // Voice Input Bar (Web Speech API, works offline without API key!)
        (ui.showVoiceInput
          ? '<div class="kf-voice-bar ' + (isListening ? 'listening' : '') + '">' +
              '<button type="button" class="kf-voice-btn ' + (isListening ? 'listening' : '') + '" data-action="toggle-voice" data-target="input">' +
                (isListening ? '⏹️ 聞き取り中...（タップで停止）' : '🎤 音声でかんたん入力') +
              '</button>' +
              (isListening
                ? '<div id="kf-voice-live-text" class="kf-voice-transcript">🗣️ ' + esc(state.voice.interim || '例：「スーパーで2380円カード払い」とお話しください...') + '</div>'
                : (state.voice.transcript
                    ? '<div class="kf-voice-transcript">📝 認識結果：「' + esc(state.voice.transcript) + '」</div>'
                    : '<div class="kf-row-sub" style="margin-top:5px;white-space:normal;">例：「スーパーで2380円カード払い」「昨日ガソリン4500円」</div>')) +
            '</div>'
          : '') +

        // Amount input
        '<div class="kf-field">' +
          '<label>金額</label>' +
          '<div class="kf-amount-input-wrap">' +
            '<span class="kf-amount-prefix">¥</span>' +
            '<input type="number" inputmode="numeric" id="kf-in-amount" class="kf-amount-input num" placeholder="0" value="' + esc(f.amount) + '" required />' +
          '</div>' +
          '<div class="kf-flex-gap" style="margin-top:6px;">' +
            quickAdd.map(function (v) {
              return '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm num" data-action="add-quick-amount" data-val="' + v + '">+' + v.toLocaleString() + '</button>';
            }).join('') +
            '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="clear-amount">クリア</button>' +
          '</div>' +
        '</div>' +

        // Clean Category & Subcategory Dropdowns + inline "＋ 追加" for missing subcategory!
        (f.type !== 'transfer'
          ? '<div class="kf-grid-2">' +
              '<div class="kf-field">' +
                '<div class="kf-flex-between" style="margin-bottom:5px;">' +
                  '<label for="kf-in-cat-sel" style="margin:0;">カテゴリ</label>' +
                  '<button type="button" class="kf-link-btn" style="font-size:11px;" data-action="open-modal" data-modal="categories">編集 ›</button>' +
                '</div>' +
                '<select id="kf-in-cat-sel" class="kf-select">' +
                  cats.map(function (c) {
                    return '<option value="' + esc(c.name) + '" ' + (f.category === c.name ? 'selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
              '<div class="kf-field">' +
                '<div class="kf-flex-between" style="margin-bottom:5px;">' +
                  '<label for="kf-in-sub-sel" style="margin:0;">小項目（任意）</label>' +
                  '<button type="button" class="kf-link-btn" style="font-size:11px;font-weight:800;" data-action="toggle-inline-subcat">' + (f.showInlineSubAdd ? '閉じる' : '＋ 追加') + '</button>' +
                '</div>' +
                '<select id="kf-in-sub-sel" class="kf-select">' +
                  '<option value="">指定なし</option>' +
                  subCats.map(function (sc) {
                    return '<option value="' + esc(sc.name) + '" ' + (f.subCategory === sc.name ? 'selected' : '') + '>' + esc(sc.name) + '</option>';
                  }).join('') +
                '</select>' +
              '</div>' +
            '</div>' +
            (f.showInlineSubAdd
              ? '<div class="kf-field" style="background:#F0FDF4;border:1.5px solid #86EFAC;border-radius:12px;padding:10px;margin-top:-4px;margin-bottom:10px;">' +
                  '<label for="kf-inline-subcat-input" style="font-size:11px;color:#166534;margin-bottom:5px;">「' + esc(f.category) + '」に新しい小項目を追加</label>' +
                  '<div class="kf-flex-gap">' +
                    '<input type="text" id="kf-inline-subcat-input" class="kf-input" style="flex:1;min-width:0;" placeholder="例: ドラッグストア・カフェ等" value="' + esc(f.newSubCatDraft || '') + '" />' +
                    '<button type="button" class="kf-btn kf-btn-primary kf-btn-sm" data-action="save-inline-subcat">追加</button>' +
                  '</div>' +
                '</div>'
              : '')
          : '') +

        // Clean Grouped Account Dropdown (replaces sprawling pill walls!)
        (f.type === 'expense'
          ? '<div class="kf-field">' +
              '<div class="kf-flex-between" style="margin-bottom:5px;">' +
                '<label for="kf-in-from-sel" style="margin:0;">支払元（口座・カード・現金）</label>' +
                '<button type="button" class="kf-link-btn" style="font-size:11px;" data-action="open-modal" data-modal="ui-custom">既定を設定 ›</button>' +
              '</div>' +
              '<select id="kf-in-from-sel" class="kf-select">' +
                (cards.length > 0
                  ? '<optgroup label="💳 クレジットカード">' + cards.map(function (a) {
                      return '<option value="' + esc(a.id) + '" ' + (f.fromAccountId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                    }).join('') + '</optgroup>'
                  : '') +
                (emoneys.length > 0
                  ? '<optgroup label="📱 電子マネー">' + emoneys.map(function (a) {
                      return '<option value="' + esc(a.id) + '" ' + (f.fromAccountId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '（残高 ' + yen(a.balance) + '）</option>';
                    }).join('') + '</optgroup>'
                  : '') +
                (cashes.length > 0
                  ? '<optgroup label="👛 現金">' + cashes.map(function (a) {
                      return '<option value="' + esc(a.id) + '" ' + (f.fromAccountId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '（残高 ' + yen(a.balance) + '）</option>';
                    }).join('') + '</optgroup>'
                  : '') +
                (banks.length > 0
                  ? '<optgroup label="🏦 銀行口座">' + banks.map(function (a) {
                      return '<option value="' + esc(a.id) + '" ' + (f.fromAccountId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '（残高 ' + yen(a.balance) + '）</option>';
                    }).join('') + '</optgroup>'
                  : '') +
                (reserveSources.length > 0
                  ? '<optgroup label="🐖 積立口座から直接支払う">' + reserveSources.map(function (r) {
                      return '<option value="' + esc(r.id) + '" ' + (f.fromAccountId === r.id ? 'selected' : '') + '>' + esc(r.icon + ' ' + r.name) + '（残高 ' + yen(r.balance) + '）</option>';
                    }).join('') + '</optgroup>'
                  : '') +
              '</select>' +
              (isSelectedReserve
                ? '<div class="kf-row-sub kf-mt-8" style="white-space:normal;">' +
                    (linkedBank
                      ? (linkedBank.type === 'credit_card'
                          ? '🔗 <strong>' + esc(selectedFrom.name) + '</strong> から減り、<strong>💳 ' + esc(linkedBank.name) + '</strong> の利用額に加算されます（銀行からは引落日に1回だけ引落）'
                          : '🔗 <strong>' + esc(selectedFrom.name) + '</strong> と連動銀行（<strong>🏦 ' + esc(linkedBank.name) + '</strong>）の両方から差し引かれます')
                      : '※ ' + esc(selectedFrom.name) + ' の残高のみ差し引かれます（連動なし）') +
                  '</div>'
                : '') +
            '</div>'
          : f.type === 'income'
            ? '<div class="kf-field">' +
                '<div class="kf-flex-between" style="margin-bottom:5px;">' +
                  '<label for="kf-in-to-sel" style="margin:0;">入金先口座</label>' +
                  '<button type="button" class="kf-link-btn" style="font-size:11px;" data-action="open-modal" data-modal="ui-custom">既定を設定 ›</button>' +
                '</div>' +
                '<select id="kf-in-to-sel" class="kf-select">' +
                  (banks.length > 0
                    ? '<optgroup label="🏦 銀行口座">' + banks.map(function (a) {
                        return '<option value="' + esc(a.id) + '" ' + (f.toAccountId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '（残高 ' + yen(a.balance) + '）</option>';
                      }).join('') + '</optgroup>'
                    : '') +
                  (cashes.length > 0
                    ? '<optgroup label="👛 現金">' + cashes.map(function (a) {
                        return '<option value="' + esc(a.id) + '" ' + (f.toAccountId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '（残高 ' + yen(a.balance) + '）</option>';
                      }).join('') + '</optgroup>'
                    : '') +
                  (emoneys.length > 0
                    ? '<optgroup label="📱 電子マネー">' + emoneys.map(function (a) {
                        return '<option value="' + esc(a.id) + '" ' + (f.toAccountId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '（残高 ' + yen(a.balance) + '）</option>';
                      }).join('') + '</optgroup>'
                    : '') +
                '</select>' +
              '</div>'
            : '<div class="kf-grid-2">' +
                '<div class="kf-field">' +
                  '<label for="kf-in-from-sel">出金元（チャージ元）</label>' +
                  '<select class="kf-select" id="kf-in-from-sel">' +
                    accounts.map(function (a) {
                      return '<option value="' + esc(a.id) + '" ' + (f.fromAccountId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + (a.type === 'credit_card' ? '（請求加算）' : '（残高 ' + yen(a.balance) + '）') + '</option>';
                    }).join('') +
                  '</select>' +
                '</div>' +
                '<div class="kf-field">' +
                  '<label for="kf-in-to-sel">入金先</label>' +
                  '<select class="kf-select" id="kf-in-to-sel">' +
                    accounts.map(function (a) {
                      return '<option value="' + esc(a.id) + '" ' + (f.toAccountId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                    }).join('') +
                  '</select>' +
                '</div>' +
              '</div>') +

        // Date + Memo row
        '<div class="kf-grid-2">' +
          '<div class="kf-field">' +
            '<label for="kf-in-date">日付</label>' +
            '<input type="date" id="kf-in-date" class="kf-input" value="' + esc(f.date) + '" required />' +
          '</div>' +
          '<div class="kf-field">' +
            '<label for="kf-in-desc">メモ・店名（任意）</label>' +
            '<input type="text" id="kf-in-desc" class="kf-input" placeholder="例: スーパー" value="' + esc(f.description) + '" />' +
          '</div>' +
        '</div>' +

        // Auto-matching Reserve Deduction (e.g., ガソリン -> ガソリン積立 + クレカ払い連動!)
        (f.type === 'expense' && ui.showReserves
          ? (function () {
              const selFrom = getAccountById(f.fromAccountId);
              if (selFrom && selFrom.type === 'reserve') return '';
              const reserves = accounts.filter(function (a) {
                return a.type === 'reserve' && !StoreAPI.isExternalInvestmentReserve(a.id);
              });
              if (reserves.length === 0) return '';
              const matched = findAutoMatchingReserve(f.category, f.subCategory, f.description);
              const activeResId = f.linkedReserveTouched ? f.linkedReserveId : (matched ? matched.id : '');
              const isAuto = !f.linkedReserveTouched && Boolean(matched);
              return (
                '<div class="kf-field" style="background:' + (activeResId ? 'var(--emerald-soft)' : 'var(--surface-soft)') + ';border:1px solid ' + (activeResId ? '#A7F3D0' : 'var(--border)') + ';border-radius:13px;padding:10px 12px;margin-bottom:14px;">' +
                  '<label for="kf-in-linked-reserve" style="display:flex;align-items:center;justify-content:space-between;gap:6px;">' +
                    '<span>🐖 積立口座からも連動して減らす</span>' +
                    (isAuto ? '<span class="kf-badge kf-badge-emerald">✨ 自動反映</span>' : '') +
                  '</label>' +
                  '<select id="kf-in-linked-reserve" class="kf-select" style="min-height:38px;padding:6px 10px;font-size:13.5px;">' +
                    '<option value="">連動しない（通常の支出）</option>' +
                    reserves.map(function (r) {
                      return '<option value="' + esc(r.id) + '" ' + (activeResId === r.id ? 'selected' : '') + '>' + esc(r.icon + ' ' + r.name) + '（残高 ' + yen(r.balance) + '）</option>';
                    }).join('') +
                  '</select>' +
                  (activeResId && selFrom && selFrom.type === 'credit_card'
                    ? '<div class="kf-row-sub" style="white-space:normal;">積立から減らし、💳 ' + esc(selFrom.name) + ' の請求額に加算（銀行からは引落日に1回だけ引落）</div>'
                    : '') +
                '</div>'
              );
            })()
          : '') +

        '<button type="submit" class="kf-btn kf-btn-primary kf-btn-block" style="font-size:15px;">✓ 記帳する</button>' +
      '</form>' +

      // Hidden/auxiliary input shortcuts
      '<div class="kf-card">' +
        '<div class="kf-sec-title" style="font-size:12.5px;color:var(--text-sub);margin-bottom:8px;">補助ツール（必要なときだけ利用）</div>' +
        '<div class="kf-grid-2">' +
          '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-gas-modal">🧾 レシート自動反映</button>' +
          '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-ai-input">🤖 AIテキスト記帳</button>' +
        '</div>' +
      '</div>'
    );
  }

  // ---------- TAB 4: ACCOUNTS / CARDS / NISA & IDECO ----------

  function renderAccountsTab() {
    const ui = getUiPrefs();
    const hasInvestTab = ui.showNisa || ui.showIdeco || ui.showReserves;
    if (!hasInvestTab && state.accountsSubTab === 'invest') {
      state.accountsSubTab = 'banks';
    }
    const sub = state.accountsSubTab;
    let body = '';
    if (sub === 'banks') body = renderBanksSubTab();
    else if (sub === 'cards') body = renderCardsSubTab();
    else body = renderInvestSubTab();

    const investTabLabel = ui.showNisa
      ? (ui.showReserves ? '📈 NISA・積立' : (ui.showIdeco ? '📈 NISA・iDeCo' : '📈 NISA'))
      : (ui.showIdeco ? (ui.showReserves ? '🛡️ iDeCo・積立' : '🛡️ iDeCo') : '🐖 積立口座');

    return (
      '<div class="kf-segment">' +
        '<button type="button" class="' + (sub === 'banks' ? 'active' : '') + '" data-action="set-accounts-sub" data-sub="banks">🏦 銀行・現金</button>' +
        '<button type="button" class="' + (sub === 'cards' ? 'active' : '') + '" data-action="set-accounts-sub" data-sub="cards">💳 カード管理</button>' +
        (hasInvestTab
          ? '<button type="button" class="' + (sub === 'invest' ? 'active' : '') + '" data-action="set-accounts-sub" data-sub="invest">' + investTabLabel + '</button>'
          : '') +
      '</div>' +
      body
    );
  }

  function renderBanksSubTab() {
    const ui = getUiPrefs();
    const accounts = state.store.accounts || [];
    const banks = accounts.filter(function (a) { return a.type === 'bank'; });
    const cashList = accounts.filter(function (a) { return a.type === 'cash' || a.type === 'emoney'; });
    const bankTotal = banks.reduce(function (s, a) { return s + (Number(a.balance) || 0); }, 0);
    const cashTotal = cashList.reduce(function (s, a) { return s + (Number(a.balance) || 0); }, 0);
    const loanSummary = Loans.getLoanSummary(state.store);

    return (
      '<section class="kf-card">' +
        '<div class="kf-sec-head">' +
          '<div>' +
            '<div class="kf-sec-title">🏦 銀行口座</div>' +
            '<div class="kf-row-sub">合計残高：<strong class="num" style="color:var(--navy);">' + yen(bankTotal) + '</strong></div>' +
          '</div>' +
          '<button type="button" class="kf-btn kf-btn-emerald kf-btn-sm" data-action="open-account-modal" data-acctype="bank">＋ 銀行口座を登録</button>' +
        '</div>' +
        '<div class="kf-list">' +
          (banks.length === 0
            ? '<div class="kf-empty">銀行口座が登録されていません</div>'
            : banks.map(function (b) {
                return (
                  '<button type="button" class="kf-row" data-action="open-account-modal" data-accid="' + esc(b.id) + '">' +
                    '<div class="kf-row-left">' +
                      '<div class="kf-icon-box">' + esc(b.icon || '🏦') + '</div>' +
                      '<div>' +
                        '<div class="kf-row-title">' + esc(b.name) + '</div>' +
                        '<div class="kf-row-sub">タップで名前・残高を編集</div>' +
                      '</div>' +
                    '</div>' +
                    '<div class="kf-row-right">' +
                      '<div class="kf-row-amount num ' + (b.balance < 0 ? 'text-rose' : 'text-emerald') + '">' + yen(b.balance) + '</div>' +
                    '</div>' +
                  '</button>'
                );
              }).join('')) +
        '</div>' +
      '</section>' +

      // Loan Management Section (hidden when ui.showLoans === false)
      (ui.showLoans
        ? '<section class="kf-card">' +
            '<div class="kf-sec-head">' +
              '<div>' +
                '<div class="kf-sec-title">🏠 ローン残高管理</div>' +
                '<div class="kf-row-sub">残高合計：<strong class="num text-rose">' + yen(loanSummary.totalRemaining) + '</strong></div>' +
              '</div>' +
              '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-loan-modal">＋ ローン追加</button>' +
            '</div>' +
            '<div class="kf-list">' +
              (loanSummary.items.length === 0
                ? '<div class="kf-empty">ローンが登録されていません</div>'
                : loanSummary.items.map(function (it) {
                    const l = it.loan;
                    const preps = l.prepayments || [];
                    return (
                      '<div class="kf-row" style="cursor:default;flex-direction:column;align-items:stretch;gap:8px;">' +
                        '<div class="kf-flex-between">' +
                          '<div class="kf-row-left">' +
                            '<div class="kf-icon-box">🏠</div>' +
                            '<div style="min-width:0;">' +
                              '<div class="kf-row-title">' + esc(l.name) + '</div>' +
                              '<div class="kf-row-sub">' +
                                esc(it.remainingLabel) +
                                (it.rule ? '・毎月 ' + yen(it.monthlyAmount) + ' 自動減算' : '') +
                              '</div>' +
                            '</div>' +
                          '</div>' +
                          '<div class="kf-row-right">' +
                            '<div class="kf-row-amount num ' + (l.isConfigured ? 'text-rose' : 'text-muted') + '">' +
                              (l.isConfigured ? yen(it.remaining) : '未設定') +
                            '</div>' +
                          '</div>' +
                        '</div>' +
                        '<div class="kf-grid-2">' +
                          '<button type="button" class="kf-btn kf-btn-primary kf-btn-sm" data-action="open-loan-prepay-modal" data-loanid="' + esc(l.id) + '" ' + (l.isConfigured && it.remaining > 0 ? '' : 'disabled style="opacity:0.45;"') + '>⚡ 繰り上げ返済</button>' +
                          '<button type="button" class="kf-btn kf-btn-outline kf-btn-sm" data-action="open-loan-modal" data-loanid="' + esc(l.id) + '">⚙️ 残高・設定</button>' +
                        '</div>' +
                        (preps.length > 0
                          ? '<details class="kf-details">' +
                              '<summary>📜 繰り上げ返済履歴（' + preps.length + '件 / 計 ' + yen(it.prepaidTotal) + '）</summary>' +
                              '<div class="kf-list kf-mt-8">' +
                                preps.map(function (p) {
                                  const bank = getAccountById(p.fromAccountId);
                                  return (
                                    '<div class="kf-flex-between" style="font-size:12px;padding:4px 0;border-bottom:1px dashed var(--border);">' +
                                      '<div>' +
                                        '<div style="font-weight:800;">' + esc(p.date) + ' ' + (p.memo ? esc(p.memo) : '繰り上げ返済') + '</div>' +
                                        '<div class="kf-row-sub">' + esc(bank ? bank.name + 'より引落' : '残高減算のみ') + '</div>' +
                                      '</div>' +
                                      '<div class="kf-flex-gap">' +
                                        '<strong class="num text-emerald">-' + yen(p.amount) + '</strong>' +
                                        '<button type="button" class="kf-link-btn text-rose" data-action="undo-loan-prepay" data-loanid="' + esc(l.id) + '" data-prepayid="' + esc(p.id) + '">取消</button>' +
                                      '</div>' +
                                    '</div>'
                                  );
                                }).join('') +
                              '</div>' +
                            '</details>'
                          : '') +
                      '</div>'
                    );
                  }).join('')) +
            '</div>' +
          '</section>'
        : '') +

      '<section class="kf-card">' +
        '<div class="kf-sec-head">' +
          '<div>' +
            '<div class="kf-sec-title">👛 現金・電子マネー</div>' +
            '<div class="kf-row-sub">合計：<strong class="num">' + yen(cashTotal) + '</strong></div>' +
          '</div>' +
          '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-account-modal" data-acctype="emoney">＋ 追加</button>' +
        '</div>' +
        '<div class="kf-list">' +
          cashList.map(function (a) {
            const isEmoney = a.type === 'emoney';
            const chargeSrc = isEmoney && a.chargeSourceAccountId ? getAccountById(a.chargeSourceAccountId) : null;
            return (
              '<div class="kf-row" style="cursor:default;">' +
                '<button type="button" class="kf-row-left" style="border:none;background:transparent;padding:0;text-align:left;cursor:pointer;" data-action="open-account-modal" data-accid="' + esc(a.id) + '">' +
                  '<div class="kf-icon-box">' + esc(a.icon || '👛') + '</div>' +
                  '<div style="min-width:0;">' +
                    '<div class="kf-row-title">' + esc(a.name) + '</div>' +
                    (isEmoney
                      ? '<div class="kf-row-sub">' + esc(chargeSrc ? ('チャージ元：' + chargeSrc.icon + ' ' + chargeSrc.name) : 'タップで残高・チャージ元設定') + '</div>'
                      : '<div class="kf-row-sub">タップで残高を修正</div>') +
                  '</div>' +
                '</button>' +
                '<div class="kf-flex-gap" style="flex-shrink:0;">' +
                  '<div class="kf-row-amount num">' + yen(a.balance) + '</div>' +
                  (isEmoney
                    ? '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-charge-modal" data-accid="' + esc(a.id) + '">チャージ</button>'
                    : '') +
                '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>' +
      '</section>'
    );
  }

  function renderCardsSubTab() {
    const accounts = state.store.accounts || [];
    const cards = accounts.filter(function (a) { return a.type === 'credit_card'; });
    const today = CardBilling.todayYMD();
    const settlements = (state.store.cardSettlements || []).slice(0, 10);

    let html =
      '<div class="kf-flex-between">' +
        '<div style="font-size:12px;font-weight:700;color:var(--text-sub);">引き落とし日にアプリを開くと、締め日までの確定分だけを自動で口座から引き落とします</div>' +
        '<button type="button" class="kf-btn kf-btn-primary kf-btn-sm" style="flex-shrink:0;" data-action="open-card-modal">＋ カード登録</button>' +
      '</div>';

    if (cards.length === 0) {
      html += '<div class="kf-card"><div class="kf-empty">クレジットカードが登録されていません。「＋ カード登録」から追加してください。</div></div>';
    } else {
      cards.forEach(function (card) {
        const s = CardBilling.getCardSummary(card, state.store.transactions, today);
        const bank = getAccountById(card.linkedBankAccountId);
        const closeLabel = CardBilling.formatDayLabel(card.closingDay);
        const payOffsetLabel = CardBilling.formatOffsetLabel(card.paymentMonthOffset);
        const payLabel = CardBilling.formatDayLabel(card.paymentDay);

        html +=
          '<section class="kf-cc-card">' +
            '<div class="kf-cc-head">' +
              '<div>' +
                '<div class="kf-sec-title" style="font-size:15.5px;">💳 ' + esc(card.name) + '</div>' +
                '<div class="kf-cc-meta">' +
                  '<span class="kf-badge kf-badge-emerald">🏦 ' + esc(bank ? bank.name : '引落口座未設定') + '</span>' +
                  '<span class="kf-badge kf-badge-slate">毎月' + esc(closeLabel) + '締め → ' + esc(payOffsetLabel + payLabel) + '引落</span>' +
                '</div>' +
              '</div>' +
              '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-card-modal" data-cardid="' + esc(card.id) + '">金額・設定</button>' +
            '</div>' +

            '<div class="kf-cc-split" data-action="open-card-modal" data-cardid="' + esc(card.id) + '" style="cursor:pointer;">' +
              '<div class="kf-cc-box billed">' +
                '<div class="kf-cc-box-label">次回引き落とし（確定分）</div>' +
                '<div class="kf-cc-box-val num text-orange">' + yen(s.closedTotalAmount) + '</div>' +
                '<div class="kf-cc-box-sub">' + esc(fmtDateShort(s.nextClosingDate)) + '締め → ' + esc(fmtDateShort(s.nextPaymentDate)) + '引落</div>' +
              '</div>' +
              '<div class="kf-cc-box post">' +
                '<div class="kf-cc-box-label">締め日以降の利用額</div>' +
                '<div class="kf-cc-box-val num text-sky">' + yen(s.postClosingAmount) + '</div>' +
                '<div class="kf-cc-box-sub">' + esc(fmtDateShort(s.currentOpenCycle.closingDate)) + '締め（引落時も維持）</div>' +
              '</div>' +
            '</div>' +

            '<div class="kf-flex-between">' +
              '<span class="kf-row-sub num">未精算合計：' + yen(s.totalUnsettled) + '</span>' +
              (s.closedTotalAmount > 0
                ? '<button type="button" class="kf-btn kf-btn-navy kf-btn-sm" data-action="manual-card-settle" data-cardid="' + esc(card.id) + '">今すぐ確定分を引落</button>'
                : '<span class="kf-badge kf-badge-slate">確定分 ¥0</span>') +
            '</div>' +
          '</section>';
      });
    }

    if (settlements.length > 0) {
      html +=
        '<details class="kf-details">' +
          '<summary>📜 最近のカード引き落とし履歴（' + settlements.length + '件）</summary>' +
          '<div class="kf-list kf-mt-8">' +
            settlements.map(function (st) {
              return (
                '<div class="kf-row" style="cursor:default;">' +
                  '<div class="kf-row-left">' +
                    '<div class="kf-icon-box">✅</div>' +
                    '<div>' +
                      '<div class="kf-row-title">' + esc(st.cardName) + '（' + esc(st.closingDate.slice(5).replace('-', '/')) + '締め分）</div>' +
                      '<div class="kf-row-sub">' + esc(st.paymentDate) + '・' + esc(st.bankName) + 'より引落（' + (st.mode === 'auto' ? '自動' : '手動') + '）</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="kf-row-right"><div class="kf-row-amount num text-emerald">' + yen(st.amount) + '</div></div>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</details>';
    }

    return html;
  }

  function renderInvestSubTab() {
    const ui = getUiPrefs();
    const inv = Investments.getInvestmentSummary(state.store);
    const reserves = (state.store.accounts || []).filter(function (a) {
      return a.type === 'reserve' && a.id !== 'acc-res-nisa' && a.id !== 'acc-res-ideco';
    });
    const reserveTotal = reserves.reduce(function (s, a) { return s + (Number(a.balance) || 0); }, 0);

    const seriesOptions = [];
    if (ui.showNisa && ui.showIdeco) seriesOptions.push({ key: 'all', label: '全体合計（NISA＋iDeCo）' });
    if (ui.showNisa) {
      seriesOptions.push({ key: 'nisa_total', label: 'NISA合計' });
      inv.nisaItems.forEach(function (it) { seriesOptions.push({ key: it.account.id, label: it.account.name }); });
    }
    if (ui.showIdeco) {
      seriesOptions.push({ key: 'ideco_total', label: 'iDeCo' });
    }

    if (seriesOptions.length > 0 && !seriesOptions.some(function (o) { return o.key === state.chartSeries; })) {
      state.chartSeries = seriesOptions[0].key;
    }

    const snapsDesc = inv.snapshots.slice().reverse();
    const overviewVal = (ui.showNisa ? inv.nisaTotal.value : 0) + (ui.showIdeco ? inv.idecoTotal.value : 0);
    const overviewPri = (ui.showNisa ? inv.nisaTotal.principal : 0) + (ui.showIdeco ? inv.idecoTotal.principal : 0);
    const overviewGain = {
      diff: overviewVal - overviewPri,
      pct: overviewPri > 0 ? ((overviewVal - overviewPri) / overviewPri) * 100 : 0
    };
    const overviewTitle = (ui.showNisa && ui.showIdeco)
      ? '📈 NISA・iDeCo 合計残高'
      : (ui.showNisa ? '📈 NISA 合計残高' : '🛡️ iDeCo 残高');
    const addGroupDefault = ui.showNisa ? 'nisa' : 'ideco';

    function gainBadge(gain) {
      const cls = gain.diff >= 0 ? 'kf-badge-emerald' : 'kf-badge-rose';
      const pctStr = gain.pct ? ' (' + (gain.diff >= 0 ? '+' : '') + gain.pct.toFixed(1) + '%)' : '';
      return '<span class="kf-badge ' + cls + ' num">' + signedYen(gain.diff) + pctStr + '</span>';
    }

    return (
      // 1. Grand Investment Overview + Friday Input & Add Account Buttons
      (ui.showNisa || ui.showIdeco
        ? '<section class="kf-card" style="background:linear-gradient(145deg,#EEF2FF 0%,#FFFFFF 60%);border-color:#C7D2FE;">' +
            '<div class="kf-flex-between">' +
              '<div>' +
                '<div style="font-size:12px;font-weight:800;color:var(--indigo);">' + overviewTitle + '</div>' +
                '<div class="num" style="font-size:28px;font-weight:900;color:var(--navy);line-height:1.2;margin-top:2px;">' + yen(overviewVal) + '</div>' +
                '<div class="kf-flex-gap" style="margin-top:6px;">' +
                  '<span class="kf-row-sub num">元本 ' + yen(overviewPri) + '</span>' +
                  gainBadge(overviewGain) +
                  (ui.showNisa && ui.showIdeco && inv.wowTotal !== null ? '<span class="kf-badge kf-badge-slate num">先週比 ' + signedYen(inv.wowTotal) + '</span>' : '') +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="kf-grid-2 kf-mt-12">' +
              '<button type="button" class="kf-btn kf-btn-indigo" data-action="open-friday-modal">📅 金曜の金額記録</button>' +
              '<button type="button" class="kf-btn kf-btn-outline" data-action="open-inv-account-modal" data-group="' + addGroupDefault + '">＋ 口座を追加</button>' +
            '</div>' +
            '<div class="kf-row-sub kf-mt-8" style="white-space:normal;line-height:1.45;">' +
              '💡 <strong>使い方</strong>：下の各口座をタップして「今の累計元本・年数」を最初だけ登録（以降は毎月の固定費引落日に自動加算）。毎週金曜日は上のボタンから現在額（評価額）を入力するとチャートが育ちます。' +
            '</div>' +
          '</section>'
        : '') +

      // 2. NISA Accounts List
      (ui.showNisa
        ? '<section class="kf-card">' +
            '<div class="kf-sec-head">' +
              '<div>' +
                '<div class="kf-sec-title">📈 NISA口座（' + inv.nisaItems.length + '口座 / <span class="num">' + yen(inv.nisaTotal.value) + '</span>）</div>' +
                '<div class="kf-row-sub">タップして口座名・累計年数・元本・固定費連動を編集</div>' +
              '</div>' +
              gainBadge(inv.nisaTotal.gain) +
            '</div>' +
            '<div class="kf-list">' +
              (inv.nisaItems.length === 0
                ? '<div class="kf-empty"><button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-inv-account-modal" data-group="nisa">＋ NISA口座を追加</button></div>'
                : inv.nisaItems.map(function (it) {
                const acc = it.account;
                const modeBadge = acc.mode === 'recurring'
                  ? '<span class="kf-badge kf-badge-orange">定期・累計 ' + esc(it.durationLabel) + '</span>'
                  : '<span class="kf-badge kf-badge-slate">定額(先入れ)' + (it.monthsCount > 0 ? '・' + esc(it.durationLabel) : '') + '</span>';
                return (
                  '<button type="button" class="kf-row" data-action="open-inv-account-modal" data-invid="' + esc(acc.id) + '">' +
                    '<div class="kf-row-left">' +
                      '<div class="kf-icon-box" style="border-color:' + esc(acc.color) + '40;">' + esc(acc.icon || '📈') + '</div>' +
                      '<div style="min-width:0;">' +
                        '<div class="kf-row-title">' + esc(acc.name) + '</div>' +
                        '<div class="kf-flex-gap" style="margin-top:2px;">' + modeBadge + '</div>' +
                        '<div class="kf-row-sub num" style="margin-top:2px;">' +
                          '元本 ' + yen(it.principal) +
                          (it.rule ? ' / 固定費連動 月' + yen(it.monthlyAmount) : '') +
                        '</div>' +
                      '</div>' +
                    '</div>' +
                    '<div class="kf-row-right">' +
                      '<div class="kf-row-amount num">' + yen(it.value) + '</div>' +
                      '<div class="kf-row-sub num ' + (it.gain.diff >= 0 ? 'text-emerald' : 'text-rose') + '">' + signedYen(it.gain.diff) + '</div>' +
                    '</div>' +
                  '</button>'
                );
              }).join('')) +
            '</div>' +
          '</section>'
        : '') +

      // 3. iDeCo Card
      (ui.showIdeco
        ? '<section class="kf-card">' +
            '<div class="kf-sec-head">' +
              '<div class="kf-sec-title">🛡️ iDeCo（<span class="num">' + yen(inv.idecoTotal.value) + '</span>）</div>' +
              '<div class="kf-flex-gap">' +
                (inv.idecoItems.length > 0 ? gainBadge(inv.idecoTotal.gain) : '') +
                '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-inv-account-modal" data-group="ideco">＋ 追加</button>' +
              '</div>' +
            '</div>' +
            '<div class="kf-list">' +
              (inv.idecoItems.length === 0
                ? '<div class="kf-empty">' +
                    '<div style="margin-bottom:8px;">iDeCo口座がありません</div>' +
                    '<button type="button" class="kf-btn kf-btn-emerald kf-btn-sm" data-action="open-inv-account-modal" data-group="ideco">＋ iDeCo口座を追加する</button>' +
                  '</div>'
                : inv.idecoItems.map(function (it) {
                    const acc = it.account;
                    return (
                      '<button type="button" class="kf-row" data-action="open-inv-account-modal" data-invid="' + esc(acc.id) + '">' +
                        '<div class="kf-row-left">' +
                          '<div class="kf-icon-box">🛡️</div>' +
                          '<div style="min-width:0;">' +
                            '<div class="kf-row-title">' + esc(acc.name) + ' <span class="kf-badge kf-badge-emerald">累計 ' + esc(it.durationLabel) + '</span></div>' +
                            '<div class="kf-row-sub num">元本 ' + yen(it.principal) + (it.rule ? ' / 固定費連動 月' + yen(it.monthlyAmount) : '') + '（タップで累計年数・元本を編集）</div>' +
                          '</div>' +
                        '</div>' +
                        '<div class="kf-row-right">' +
                          '<div class="kf-row-amount num">' + yen(it.value) + '</div>' +
                          '<div class="kf-row-sub num ' + (it.gain.diff >= 0 ? 'text-emerald' : 'text-rose') + '">' + signedYen(it.gain.diff) + '</div>' +
                        '</div>' +
                      '</button>'
                    );
                  }).join('')) +
            '</div>' +
          '</section>'
        : '') +

      // 4. Weekly Friday Valuation Chart
      (ui.showNisa || ui.showIdeco
        ? '<section class="kf-card">' +
            '<div class="kf-sec-head">' +
              '<div class="kf-sec-title">📊 毎週金曜の推移チャート</div>' +
              '<span class="kf-row-sub">' + inv.snapshots.length + '週分</span>' +
            '</div>' +
            '<div class="kf-segment" style="margin-bottom:10px;">' +
              '<button type="button" class="' + (state.chartMode === 'gain' ? 'active' : '') + '" data-action="set-chart-mode" data-mode="gain">📈 増減（損益）</button>' +
              '<button type="button" class="' + (state.chartMode === 'value' ? 'active' : '') + '" data-action="set-chart-mode" data-mode="value">💰 残高推移</button>' +
            '</div>' +
            '<div class="kf-field" style="margin-bottom:10px;">' +
              '<label for="kf-chart-series-sel">表示する口座</label>' +
              '<select id="kf-chart-series-sel" class="kf-select">' +
                seriesOptions.map(function (opt) {
                  return '<option value="' + esc(opt.key) + '" ' + (state.chartSeries === opt.key ? 'selected' : '') + '>' + esc(opt.label) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
            Investments.renderChartSVG(inv, state.chartSeries, state.chartMode) +
            (snapsDesc.length > 0
              ? '<details class="kf-details kf-mt-12">' +
                  '<summary>🗓️ 金曜日の記録履歴（' + snapsDesc.length + '件）</summary>' +
                  '<div class="kf-list kf-mt-8">' +
                    snapsDesc.map(function (sn) {
                      const nisaSum = inv.nisaItems.reduce(function (sum, it) {
                        return sum + Investments.getSnapshotValueForAccount(sn, it.account);
                      }, 0);
                      const idecoSum = inv.idecoItems.reduce(function (sum, it) {
                        return sum + Investments.getSnapshotValueForAccount(sn, it.account);
                      }, 0);
                      const tot = (ui.showNisa ? nisaSum : 0) + (ui.showIdeco ? idecoSum : 0);
                      const pri = (ui.showNisa ? inv.nisaItems : []).concat(ui.showIdeco ? inv.idecoItems : []).reduce(function (sum, it) {
                        return sum + Investments.getSnapshotPrincipalForAccount(sn, it.account);
                      }, 0);
                      const diff = tot - pri;
                      return (
                        '<button type="button" class="kf-row" data-action="open-friday-modal" data-snapid="' + esc(sn.id) + '">' +
                          '<div class="kf-row-left">' +
                            '<div>' +
                              '<div class="kf-row-title">' + esc(sn.date) + ' ' + esc(fmtDateShort(sn.date).slice(-3)) + '</div>' +
                              '<div class="kf-row-sub num">' +
                                (ui.showNisa ? 'NISA計 ' + yen(nisaSum) : '') +
                                (ui.showNisa && ui.showIdeco ? ' / ' : '') +
                                (ui.showIdeco ? 'iDeCo ' + yen(idecoSum) : '') +
                              '</div>' +
                            '</div>' +
                          '</div>' +
                          '<div class="kf-row-right">' +
                            '<div class="kf-row-amount num ' + (diff >= 0 ? 'text-emerald' : 'text-rose') + '">' + signedYen(diff) + '</div>' +
                            '<div class="kf-row-sub num">現在額 ' + yen(tot) + '</div>' +
                          '</div>' +
                        '</button>'
                      );
                    }).join('') +
                  '</div>' +
                '</details>'
              : '') +
          '</section>'
        : '') +

      // 5. Other Reserve Accounts
      (ui.showReserves
        ? '<section class="kf-card">' +
            '<div class="kf-sec-head">' +
              '<div>' +
                '<div class="kf-sec-title">🐖 その他の積立口座</div>' +
                '<div class="kf-row-sub">合計：<strong class="num">' + yen(reserveTotal) + '</strong></div>' +
              '</div>' +
              '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-account-modal" data-acctype="reserve">＋ 積立追加</button>' +
            '</div>' +
            '<div class="kf-list">' +
              (reserves.length === 0
                ? '<div class="kf-empty">積立口座がありません</div>'
                : reserves.map(function (r) {
                    const linkedAcc = r.linkedBankAccountId ? getAccountById(r.linkedBankAccountId) : null;
                    const linkLabel = r.deductBankOnDeposit
                      ? '毎月銀行から別引落'
                      : (linkedAcc
                          ? (linkedAcc.type === 'credit_card'
                              ? '💳 ' + linkedAcc.name + '払い連動'
                              : '🏦 ' + linkedAcc.name + '連動')
                          : '連動なし（別管理）');
                    return (
                      '<div class="kf-row" style="cursor:default;">' +
                        '<button type="button" class="kf-row-left" style="border:none;background:transparent;padding:0;text-align:left;cursor:pointer;" data-action="open-account-modal" data-accid="' + esc(r.id) + '">' +
                          '<div class="kf-icon-box">' + esc(r.icon || '🐖') + '</div>' +
                          '<div style="min-width:0;">' +
                            '<div class="kf-row-title">' + esc(r.name) + '</div>' +
                            '<div class="kf-row-sub">' + esc(linkLabel) + '</div>' +
                          '</div>' +
                        '</button>' +
                        '<div class="kf-flex-gap" style="flex-shrink:0;">' +
                          '<div class="kf-row-amount num">' + yen(r.balance) + '</div>' +
                          '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-reserve-spend-modal" data-accid="' + esc(r.id) + '">使う</button>' +
                        '</div>' +
                      '</div>'
                    );
                  }).join('')) +
            '</div>' +
          '</section>'
        : '')
    );
  }

  // ---------- TAB 5: MENU (Secondary / Hidden Features) ----------

  function renderMenu() {
    const activeFixed = (state.store.recurringRules || []).filter(function (r) { return r.isActive; });
    const fixedSum = activeFixed.reduce(function (s, r) { return s + (Number(r.amount) || 0); }, 0);
    const curYear = Number(String(state.selectedMonth || '').slice(0, 4)) || Number(CardBilling.todayYMD().slice(0, 4));
    const annPreview = StoreAPI.computeAnnualSummary(state.store.transactions, curYear, state.store.accounts, state.store.aggregationStartDate);
    const autoBackups = StoreAPI.listAutoBackups();
    const lastBackupAt = state.settings.lastBackupAt || '';
    const daysSinceBackup = lastBackupAt
      ? Math.floor((Date.now() - new Date(lastBackupAt).getTime()) / (1000 * 60 * 60 * 24))
      : null;
    const needsBackupReminder =
      (state.store.transactions || []).length >= 5 &&
      (daysSinceBackup === null || daysSinceBackup >= 14);

    return (
      (needsBackupReminder
        ? '<div class="kf-banner kf-banner-amber" style="margin-bottom:12px;">' +
            '<div style="font-size:12px;">🛡️ ' + (lastBackupAt ? '前回のバックアップから ' + daysSinceBackup + '日 経っています' : '大切なデータのバックアップを保存しておきましょう') + '</div>' +
            '<button type="button" class="kf-btn kf-btn-navy kf-btn-sm" data-action="open-modal" data-modal="backup">保存</button>' +
          '</div>'
        : '') +
      '<div class="kf-menu-group">' +
        '<button type="button" class="kf-menu-item" data-action="open-modal" data-modal="fixed-list">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico">📅</div>' +
            '<div>' +
              '<div class="kf-row-title">固定費の管理</div>' +
              '<div class="kf-row-sub">有効 ' + activeFixed.length + '件（毎月 ' + yen(fixedSum) + '）</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +

        '<button type="button" class="kf-menu-item" data-action="open-annual-modal">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico">📆</div>' +
            '<div>' +
              '<div class="kf-row-title">年間収支まとめ（1/1〜12/31）</div>' +
              '<div class="kf-row-sub num">' + curYear + '年 収支 ' + signedYen(annPreview.net) + '（支出 ' + yen(annPreview.totalExpense) + '）</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +

        '<button type="button" class="kf-menu-item" data-action="open-modal" data-modal="ui-custom">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico">🎨</div>' +
            '<div>' +
              '<div class="kf-row-title">表示カスタム・デフォルト支払い</div>' +
              '<div class="kf-row-sub">' + (function () {
                const ui = getUiPrefs();
                const defAcc = getAccountById(getDefaultFromAccountId());
                const hidden = [];
                if (!ui.showNisa) hidden.push('NISA');
                if (!ui.showIdeco) hidden.push('iDeCo');
                if (!ui.showLoans) hidden.push('ローン');
                if (!ui.showReserves) hidden.push('積立');
                return '既定：' + (defAcc ? defAcc.name : '自動') + ' ／ ' + (hidden.length > 0 ? hidden.join('・') + '非表示' : 'すべて表示');
              })() + '</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +

        '<button type="button" class="kf-menu-item" data-action="open-modal" data-modal="start-date">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico">🗓️</div>' +
            '<div>' +
              '<div class="kf-row-title">家計簿の集計開始日</div>' +
              '<div class="kf-row-sub">' + (state.store.aggregationStartDate ? esc(fmtYmdJP(state.store.aggregationStartDate)) + '〜（それ以前は集計除外）' : '未設定（全期間を集計）') + '</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +

        '<button type="button" class="kf-menu-item" data-action="open-modal" data-modal="analytics">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico">📊</div>' +
            '<div>' +
              '<div class="kf-row-title">支出分析・予算設定</div>' +
              '<div class="kf-row-sub">カテゴリ別集計・今月の変動費予算</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +

        '<button type="button" class="kf-menu-item" data-action="open-gas-modal">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico">🧾</div>' +
            '<div>' +
              '<div class="kf-row-title">レシート自動反映（GAS連携）</div>' +
              '<div class="kf-row-sub">Googleドライブ解析・ワンタップ取込</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +

        '<button type="button" class="kf-menu-item" data-action="open-modal" data-modal="categories">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico">🏷️</div>' +
            '<div>' +
              '<div class="kf-row-title">カテゴリの編集</div>' +
              '<div class="kf-row-sub">費目の追加・削除</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +
      '</div>' +

      '<div class="kf-menu-group">' +
        '<button type="button" class="kf-menu-item" data-action="open-modal" data-modal="ai-settings">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico">🤖</div>' +
            '<div>' +
              '<div class="kf-row-title">AI記帳設定（Gemini API）</div>' +
              '<div class="kf-row-sub">' + (state.settings.geminiApiKey ? 'APIキー設定済み' : '未設定（任意）') + '</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +

        '<button type="button" class="kf-menu-item" data-action="open-modal" data-modal="backup">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico">📤</div>' +
            '<div>' +
              '<div class="kf-row-title">バックアップ・復元・友達へ共有</div>' +
              '<div class="kf-row-sub">自動保存 ' + autoBackups.length + '件' + (lastBackupAt ? ' ／ 最終JSON ' + lastBackupAt.slice(0, 10) : ' ／ まだJSON未保存') + '</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +

        '<button type="button" class="kf-menu-item" data-action="confirm-reset-non-fixed">' +
          '<div class="kf-menu-item-left">' +
            '<div class="kf-menu-ico" style="background:var(--rose-soft);">🔄</div>' +
            '<div>' +
              '<div class="kf-row-title text-rose">固定費以外をリセット</div>' +
              '<div class="kf-row-sub">固定費を残して収入・変動支出をすべて消去</div>' +
            '</div>' +
          '</div>' +
          '<span class="kf-menu-chev">›</span>' +
        '</button>' +
      '</div>'
    );
  }

  // ---------- BOTTOM NAVIGATION ----------

  function renderNav() {
    const inv = Investments.getInvestmentSummary(state.store);
    const ui = getUiPrefs();
    const showFriDot = (ui.showNisa || ui.showIdeco) && inv.needsFridayPrompt;
    return (
      '<nav class="kf-nav" aria-label="メインナビゲーション">' +
        '<div class="kf-nav-inner">' +
          '<button type="button" class="kf-nav-btn ' + (state.activeTab === 'home' ? 'active' : '') + '" data-action="go-tab" data-tab="home">' +
            '<span class="ico">🏠</span><span>ホーム</span>' +
          '</button>' +
          '<button type="button" class="kf-nav-btn ' + (state.activeTab === 'ledger' ? 'active' : '') + '" data-action="go-tab" data-tab="ledger">' +
            '<span class="ico">📒</span><span>明細</span>' +
          '</button>' +
          '<button type="button" class="kf-nav-fab" data-action="go-tab" data-tab="input" aria-label="記帳">＋</button>' +
          '<button type="button" class="kf-nav-btn ' + (state.activeTab === 'accounts' ? 'active' : '') + '" data-action="go-tab" data-tab="accounts">' +
            (showFriDot ? '<span class="kf-nav-dot"></span>' : '') +
            '<span class="ico">🏦</span><span>口座・資産</span>' +
          '</button>' +
          '<button type="button" class="kf-nav-btn ' + (state.activeTab === 'menu' ? 'active' : '') + '" data-action="go-tab" data-tab="menu">' +
            '<span class="ico">☰</span><span>メニュー</span>' +
          '</button>' +
        '</div>' +
      '</nav>'
    );
  }

  // ---------- MODALS ----------

  function renderModal() {
    if (!state.modal) return '';
    const m = state.modal;
    let title = '';
    let content = '';

    if (m.type === 'account') {
      const existing = m.data && m.data.id ? getAccountById(m.data.id) : null;
      const accType = existing ? existing.type : (m.data && m.data.accType) || 'bank';
      const typeLabel = accType === 'bank' ? '銀行口座' : accType === 'reserve' ? '積立口座' : '現金・電子マネー';
      title = existing ? typeLabel + 'の編集' : typeLabel + 'を登録';
      const presets = accType === 'bank'
        ? ['みなと銀行', 'JAバンク', '三井住友銀行', '楽天銀行', '住信SBIネット銀行', 'ゆうちょ銀行']
        : accType === 'reserve'
          ? ['ガソリン積立', '旅行積立', '家電積立', '特別費積立', '教育資金']
          : ['現金', 'PayPay', '楽天ペイ', 'Suica'];
      const banks = (state.store.accounts || []).filter(function (a) { return a.type === 'bank'; });
      const cards = (state.store.accounts || []).filter(function (a) { return a.type === 'credit_card'; });
      const expCats = (state.store.categoryGroups || []).filter(function (c) { return c.type !== 'income'; });
      const curLinkedBank = existing ? (existing.linkedBankAccountId || '') : (banks[0] ? banks[0].id : '');
      const curDeductOnDeposit = existing ? Boolean(existing.deductBankOnDeposit) : false;
      const curAutoCat = existing ? (existing.autoMatchCategory || '') : '';
      const curAutoKw = existing ? (existing.autoMatchKeyword || '') : '';
      const cashAccs = (state.store.accounts || []).filter(function (a) { return a.type === 'cash'; });
      const otherEmoneys = (state.store.accounts || []).filter(function (a) { return a.type === 'emoney' && (!existing || a.id !== existing.id); });
      const reserveAccs = (state.store.accounts || []).filter(function (a) { return a.type === 'reserve'; });
      const curChargeSrc = existing ? (existing.chargeSourceAccountId || '') : (cashAccs[0] ? cashAccs[0].id : '');

      content =
        '<form id="kf-modal-account-form">' +
          '<input type="hidden" name="id" value="' + esc(existing ? existing.id : '') + '"/>' +
          '<input type="hidden" name="type" value="' + esc(accType) + '"/>' +
          (!existing
            ? '<div class="kf-flex-gap" style="margin-bottom:10px;">' +
                presets.map(function (p) {
                  return '<button type="button" class="kf-chip" data-action="fill-input" data-target="kf-acc-name" data-val="' + esc(p) + '">＋ ' + esc(p) + '</button>';
                }).join('') +
              '</div>'
            : '') +
          '<div class="kf-field">' +
            '<label>' + typeLabel + '名</label>' +
            '<input type="text" id="kf-acc-name" name="name" class="kf-input" required placeholder="例: 楽天銀行" value="' + esc(existing ? existing.name : '') + '"/>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>現在残高（円）</label>' +
            '<input type="number" inputmode="numeric" id="kf-acc-balance" name="balance" data-old-balance="' + esc(existing ? existing.balance : 0) + '" class="kf-input num" required value="' + esc(existing ? existing.balance : 0) + '"/>' +
          '</div>' +
          (existing
            ? '<div style="background:var(--surface-soft);border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;">' +
                '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:4px 8px;margin-bottom:8px;">' +
                  '<span style="font-size:12px;font-weight:900;color:var(--navy);">⚖️ 誤差を家計簿に反映する？</span>' +
                  '<span id="kf-acc-diff-preview" class="kf-row-sub num" style="font-weight:800;flex-shrink:0;">誤差 ¥0</span>' +
                '</div>' +
                '<input type="hidden" name="reflectInBudget" id="kf-acc-reflect-val" value="0"/>' +
                '<div class="kf-segment" id="kf-acc-reflect-seg" style="margin-bottom:6px;">' +
                  '<button type="button" class="active" data-action="set-acc-reflect" data-val="0">🔧 残高だけ修正</button>' +
                  '<button type="button" class="" data-action="set-acc-reflect" data-val="1">📒 家計簿に反映する</button>' +
                '</div>' +
                '<div id="kf-acc-reflect-hint" class="kf-row-sub" style="white-space:normal;line-height:1.4;">残高のみ書き換えます（明細・今月の収支・年間合計には反映しません）。</div>' +
                '<div id="kf-acc-reflect-fields" style="display:none;margin-top:10px;padding-top:10px;border-top:1px solid var(--border);">' +
                  '<div class="kf-grid-2">' +
                    '<div class="kf-field" style="margin:0;">' +
                      '<label>計上日</label>' +
                      '<input type="date" name="adjustDate" class="kf-input" value="' + esc(CardBilling.todayYMD()) + '"/>' +
                    '</div>' +
                    '<div class="kf-field" style="margin:0;">' +
                      '<label>カテゴリ</label>' +
                      '<select name="adjustCategory" class="kf-select">' +
                        '<option value="残高調整" selected>⚖️ 残高調整</option>' +
                        expCats.map(function (c) {
                          return '<option value="' + esc(c.name) + '">' + esc(c.icon + ' ' + c.name) + '</option>';
                        }).join('') +
                      '</select>' +
                    '</div>' +
                  '</div>' +
                  '<div class="kf-field" style="margin:8px 0 0;">' +
                    '<label>メモ（任意）</label>' +
                    '<input type="text" name="adjustMemo" class="kf-input" placeholder="例: 月末財布チェック誤差調整"/>' +
                  '</div>' +
                '</div>' +
              '</div>'
            : '') +
          (accType === 'emoney'
            ? '<div class="kf-field">' +
                '<label>デフォルトのチャージ元（すべての財布・口座）</label>' +
                '<select name="chargeSourceAccountId" class="kf-select">' +
                  '<option value="">指定なし（チャージ時に選択）</option>' +
                  (cashAccs.length > 0
                    ? '<optgroup label="👛 現金">' + cashAccs.map(function (c) {
                        return '<option value="' + esc(c.id) + '" ' + (curChargeSrc === c.id ? 'selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '</option>';
                      }).join('') + '</optgroup>'
                    : '') +
                  (otherEmoneys.length > 0
                    ? '<optgroup label="📱 電子マネー・財布">' + otherEmoneys.map(function (em) {
                        return '<option value="' + esc(em.id) + '" ' + (curChargeSrc === em.id ? 'selected' : '') + '>' + esc(em.icon + ' ' + em.name) + '</option>';
                      }).join('') + '</optgroup>'
                    : '') +
                  (cards.length > 0
                    ? '<optgroup label="💳 クレジットカード">' + cards.map(function (c) {
                        return '<option value="' + esc(c.id) + '" ' + (curChargeSrc === c.id ? 'selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '</option>';
                      }).join('') + '</optgroup>'
                    : '') +
                  (banks.length > 0
                    ? '<optgroup label="🏦 銀行口座">' + banks.map(function (b) {
                        return '<option value="' + esc(b.id) + '" ' + (curChargeSrc === b.id ? 'selected' : '') + '>' + esc(b.icon + ' ' + b.name) + '</option>';
                      }).join('') + '</optgroup>'
                    : '') +
                  (reserveAccs.length > 0
                    ? '<optgroup label="🐖 積立口座">' + reserveAccs.map(function (r) {
                        return '<option value="' + esc(r.id) + '" ' + (curChargeSrc === r.id ? 'selected' : '') + '>' + esc(r.icon + ' ' + r.name) + '</option>';
                      }).join('') + '</optgroup>'
                    : '') +
                '</select>' +
              '</div>' +
              '<div class="kf-row-sub" style="margin-bottom:10px;white-space:normal;">※ クレジットカードをチャージ元にすると、チャージ額がカード請求に加算されます（買い物時の二重支出は起きません）。</div>'
            : '') +
          (accType === 'reserve'
            ? '<div class="kf-field">' +
                '<label>使うときの支払先（銀行 or クレジットカード）</label>' +
                '<select name="linkedBankAccountId" class="kf-select">' +
                  '<optgroup label="🏦 銀行口座から直接引き落とす">' +
                    banks.map(function (b) {
                      return '<option value="' + esc(b.id) + '" ' + (curLinkedBank === b.id ? 'selected' : '') + '>🏦 ' + esc(b.name) + '</option>';
                    }).join('') +
                  '</optgroup>' +
                  (cards.length > 0
                    ? '<optgroup label="💳 クレジットカード払いにする（ガソリン等）">' +
                        cards.map(function (c) {
                          return '<option value="' + esc(c.id) + '" ' + (curLinkedBank === c.id ? 'selected' : '') + '>💳 ' + esc(c.name) + '（カード引落日に銀行から1回引落）</option>';
                        }).join('') +
                      '</optgroup>'
                    : '') +
                  '<option value="" ' + (!curLinkedBank ? 'selected' : '') + '>連動なし（現金・別通帳で管理）</option>' +
                '</select>' +
              '</div>' +
              '<div class="kf-row-sub" style="margin-bottom:10px;white-space:normal;line-height:1.45;">' +
                '💡 <strong>銀行</strong>を選ぶと使用時に銀行から即引落。<strong>クレカ</strong>を選ぶと使用時にカード利用額へ加算され、カード引落日に銀行から1回だけ落ちます。' +
              '</div>' +
              '<div style="background:var(--surface-soft);border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:10px;">' +
                '<div style="font-size:12px;font-weight:900;color:var(--navy);margin-bottom:6px;">✨ 記帳時に自動でこの積立から減らす設定（任意）</div>' +
                '<div class="kf-grid-2">' +
                  '<div class="kf-field" style="margin:0;">' +
                    '<label>対象カテゴリ</label>' +
                    '<select name="autoMatchCategory" class="kf-select" style="min-height:38px;padding:6px 8px;font-size:13px;">' +
                      '<option value="">指定なし</option>' +
                      expCats.map(function (c) {
                        return '<option value="' + esc(c.name) + '" ' + (curAutoCat === c.name ? 'selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '</option>';
                      }).join('') +
                    '</select>' +
                  '</div>' +
                  '<div class="kf-field" style="margin:0;">' +
                    '<label>キーワード（例: ガソリン）</label>' +
                    '<input type="text" name="autoMatchKeyword" class="kf-input" style="min-height:38px;padding:6px 8px;font-size:13px;" placeholder="例: ガソリン" value="' + esc(curAutoKw) + '"/>' +
                  '</div>' +
                '</div>' +
              '</div>' +
              '<details class="kf-details" style="margin-bottom:12px;">' +
                '<summary>詳細設定（通常は変更不要）</summary>' +
                '<label style="display:flex;align-items:flex-start;gap:8px;font-size:12px;font-weight:700;color:var(--text-sub);margin-top:8px;line-height:1.45;">' +
                  '<input type="checkbox" name="deductBankOnDeposit" style="margin-top:3px;" ' + (curDeductOnDeposit ? 'checked' : '') + '/>' +
                  '<span>毎月の積立時点で銀行から差し引く（別通帳へ実際に移す場合のみON）</span>' +
                '</label>' +
              '</details>'
            : '') +
          '<div class="kf-flex-gap kf-mt-12">' +
            '<button type="submit" class="kf-btn kf-btn-primary" style="flex:1;">保存する</button>' +
            (existing
              ? '<button type="button" class="kf-btn kf-btn-danger-soft" data-action="delete-account" data-id="' + esc(existing.id) + '">削除</button>'
              : '') +
          '</div>' +
        '</form>';
    }

    else if (m.type === 'emoney-charge') {
      const targetAcc = m.data && m.data.accId ? getAccountById(m.data.accId) : null;
      if (!targetAcc) return '';
      const allAccs = (state.store.accounts || []).filter(function (a) { return a && a.id !== targetAcc.id; });
      const cashAccs = allAccs.filter(function (a) { return a.type === 'cash'; });
      const emoneyAccs = allAccs.filter(function (a) { return a.type === 'emoney'; });
      const cards = allAccs.filter(function (a) { return a.type === 'credit_card'; });
      const banks = allAccs.filter(function (a) { return a.type === 'bank'; });
      const reserves = allAccs.filter(function (a) { return a.type === 'reserve'; });
      const defSrc = targetAcc.chargeSourceAccountId || (cashAccs[0] ? cashAccs[0].id : (cards[0] ? cards[0].id : (banks[0] ? banks[0].id : (emoneyAccs[0] ? emoneyAccs[0].id : ''))));
      const quickCharges = [1000, 3000, 5000, 10000];

      title = '⚡ ' + targetAcc.name + ' へチャージ';
      content =
        '<form id="kf-modal-charge-form">' +
          '<input type="hidden" name="toAccountId" value="' + esc(targetAcc.id) + '"/>' +
          '<div class="kf-row-sub" style="margin-bottom:10px;">現在残高：<strong class="num" style="color:var(--navy);">' + yen(targetAcc.balance) + '</strong></div>' +
          '<div class="kf-field">' +
            '<label>チャージ金額（円）</label>' +
            '<input type="number" inputmode="numeric" id="kf-charge-amt" name="amount" class="kf-input num" min="1" required placeholder="例: 3000"/>' +
            '<div class="kf-flex-gap" style="margin-top:6px;">' +
              quickCharges.map(function (v) {
                return '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm num" data-action="add-charge-quick" data-val="' + v + '">+' + v.toLocaleString() + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>チャージ元（すべての財布・口座から選択）</label>' +
            '<select name="fromAccountId" class="kf-select" required>' +
              (cashAccs.length > 0
                ? '<optgroup label="👛 現金・財布">' + cashAccs.map(function (c) {
                    return '<option value="' + esc(c.id) + '" ' + (defSrc === c.id ? 'selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '（残高 ' + yen(c.balance) + '）</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (emoneyAccs.length > 0
                ? '<optgroup label="📱 電子マネー・財布">' + emoneyAccs.map(function (em) {
                    return '<option value="' + esc(em.id) + '" ' + (defSrc === em.id ? 'selected' : '') + '>' + esc(em.icon + ' ' + em.name) + '（残高 ' + yen(em.balance) + '）</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (cards.length > 0
                ? '<optgroup label="💳 クレジットカード">' + cards.map(function (c) {
                    return '<option value="' + esc(c.id) + '" ' + (defSrc === c.id ? 'selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '（カード請求に加算）</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (banks.length > 0
                ? '<optgroup label="🏦 銀行口座">' + banks.map(function (b) {
                    return '<option value="' + esc(b.id) + '" ' + (defSrc === b.id ? 'selected' : '') + '>' + esc(b.icon + ' ' + b.name) + '（残高 ' + yen(b.balance) + '）</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (reserves.length > 0
                ? '<optgroup label="🐖 積立口座">' + reserves.map(function (r) {
                    return '<option value="' + esc(r.id) + '" ' + (defSrc === r.id ? 'selected' : '') + '>' + esc(r.icon + ' ' + r.name) + '（残高 ' + yen(r.balance) + '）</option>';
                  }).join('') + '</optgroup>'
                : '') +
            '</select>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>チャージ日</label>' +
            '<input type="date" name="date" class="kf-input" value="' + esc(CardBilling.todayYMD()) + '" required/>' +
          '</div>' +
          '<div class="kf-row-sub" style="margin-bottom:12px;white-space:normal;">※ チャージは残高移動として記録されます（支出に二重計上されません）。クレカからのチャージはカード請求に自動加算されます。</div>' +
          '<button type="submit" class="kf-btn kf-btn-primary kf-btn-block">⚡ チャージを実行する</button>' +
        '</form>';
    }

    else if (m.type === 'reserve-spend') {
      const reserve = m.data && m.data.accId ? getAccountById(m.data.accId) : null;
      if (!reserve) return '';
      const banks = (state.store.accounts || []).filter(function (a) { return a.type === 'bank'; });
      const cards = (state.store.accounts || []).filter(function (a) { return a.type === 'credit_card'; });
      const cats = (state.store.categoryGroups || []).filter(function (c) { return c.type !== 'income'; });
      const defCat = reserve.defaultCategory || (cats[0] ? cats[0].name : 'その他');
      const defTarget = reserve.linkedBankAccountId || '';
      title = '💸 ' + reserve.name + ' から使う';
      content =
        '<form id="kf-modal-reserve-spend-form">' +
          '<input type="hidden" name="reserveId" value="' + esc(reserve.id) + '"/>' +
          '<div class="kf-row-sub" style="margin-bottom:10px;white-space:normal;">現在の積立残高：<strong class="num" style="color:var(--navy);">' + yen(reserve.balance) + '</strong></div>' +
          '<div class="kf-field">' +
            '<label>使う金額（円）</label>' +
            '<input type="number" inputmode="numeric" name="amount" class="kf-input num" min="1" required placeholder="例: 8000"/>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>支払方法（連動先）</label>' +
            '<select name="linkedBankAccountId" class="kf-select">' +
              '<optgroup label="🏦 銀行から直接引き落とす">' +
                banks.map(function (b) {
                  return '<option value="' + esc(b.id) + '" ' + (defTarget === b.id ? 'selected' : '') + '>🏦 ' + esc(b.name) + '（残高 ' + yen(b.balance) + '）</option>';
                }).join('') +
              '</optgroup>' +
              (cards.length > 0
                ? '<optgroup label="💳 クレジットカードで払う">' +
                    cards.map(function (c) {
                      return '<option value="' + esc(c.id) + '" ' + (defTarget === c.id ? 'selected' : '') + '>💳 ' + esc(c.name) + '（カード請求に加算）</option>';
                    }).join('') +
                  '</optgroup>'
                : '') +
              '<option value="" ' + (!defTarget ? 'selected' : '') + '>連動なし（積立残高だけ減らす）</option>' +
            '</select>' +
          '</div>' +
          '<div class="kf-grid-2">' +
            '<div class="kf-field">' +
              '<label>日付</label>' +
              '<input type="date" name="date" class="kf-input" value="' + esc(CardBilling.todayYMD()) + '" required/>' +
            '</div>' +
            '<div class="kf-field">' +
              '<label>カテゴリ</label>' +
              '<select name="category" class="kf-select">' +
                cats.map(function (c) {
                  return '<option value="' + esc(c.name) + '" ' + (c.name === defCat ? 'selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '</option>';
                }).join('') +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>メモ（任意）</label>' +
            '<input type="text" name="description" class="kf-input" placeholder="例: ' + esc(reserve.name + 'より支払') + '"/>' +
          '</div>' +
          '<button type="submit" class="kf-btn kf-btn-primary kf-btn-block kf-mt-12">この内容で記録する</button>' +
        '</form>';
    }

    else if (m.type === 'loan-edit') {
      const loanSummary = Loans.getLoanSummary(state.store);
      const existingItem = m.data && m.data.loanId
        ? loanSummary.items.find(function (it) { return it.loan.id === m.data.loanId; })
        : null;
      const loan = existingItem ? existingItem.loan : null;
      const rules = state.store.recurringRules || [];
      const curLinked = loan
        ? loan.linkedRuleId
        : (rules.some(function (r) { return r.id === 'rec-4-loan'; }) ? 'rec-4-loan' : '');

      title = loan ? (loan.name + ' の設定') : '＋ ローンを追加';
      content =
        '<form id="kf-modal-loan-form">' +
          '<input type="hidden" name="id" value="' + esc(loan ? loan.id : '') + '"/>' +
          '<div class="kf-field">' +
            '<label>ローン名</label>' +
            '<input type="text" name="name" class="kf-input" required placeholder="例: 住宅ローン / 車ローン" value="' + esc(loan ? loan.name : '') + '"/>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>現在のローン残高（合計金額・円）</label>' +
            '<input type="number" inputmode="numeric" name="currentRemaining" class="kf-input num" min="0" required value="' + esc(existingItem && loan.isConfigured ? existingItem.remaining : '') + '" placeholder="例: 18000000"/>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>毎月連動して差し引く固定費ルール</label>' +
            '<select name="linkedRuleId" class="kf-select">' +
              '<option value="">連動なし（手動・繰り上げのみ）</option>' +
              rules.map(function (r) {
                return '<option value="' + esc(r.id) + '" ' + (curLinked === r.id ? 'selected' : '') + '>' + esc(r.name) + '（毎月 ' + yen(r.amount) + ' / ' + r.dayOfMonth + '日）</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div class="kf-row-sub" style="margin-bottom:10px;white-space:normal;line-height:1.45;">' +
            '※ 現時点のローン残高をそのまま入力してください（今月分が二重引き落としされることはありません）。翌月以降の返済日に自動で毎月の返済額が差し引かれます。' +
          '</div>' +
          '<div class="kf-flex-gap kf-mt-12">' +
            '<button type="submit" class="kf-btn kf-btn-primary" style="flex:1;">保存する</button>' +
            (loan
              ? '<button type="button" class="kf-btn kf-btn-danger-soft" data-action="delete-loan" data-id="' + esc(loan.id) + '">削除</button>'
              : '') +
          '</div>' +
        '</form>';
    }

    else if (m.type === 'loan-prepay') {
      const loanSummary = Loans.getLoanSummary(state.store);
      const item = m.data && m.data.loanId
        ? loanSummary.items.find(function (it) { return it.loan.id === m.data.loanId; })
        : null;
      if (!item) return '';
      const banks = (state.store.accounts || []).filter(function (a) { return a.type === 'bank'; });
      title = '⚡ ' + item.loan.name + ' 繰り上げ返済';
      content =
        '<form id="kf-modal-loan-prepay-form">' +
          '<input type="hidden" name="loanId" value="' + esc(item.loan.id) + '"/>' +
          '<div class="kf-row-sub" style="margin-bottom:10px;white-space:normal;">現在のローン残高：<strong class="num text-rose">' + yen(item.remaining) + '</strong></div>' +
          '<div class="kf-field">' +
            '<label>繰り上げ返済額（円）</label>' +
            '<input type="number" inputmode="numeric" name="amount" class="kf-input num" min="1" max="' + esc(item.remaining) + '" required placeholder="例: 500000"/>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>引き落とし元の銀行口座</label>' +
            '<select name="fromAccountId" class="kf-select">' +
              banks.map(function (b) {
                return '<option value="' + esc(b.id) + '">🏦 ' + esc(b.name) + '（残高 ' + yen(b.balance) + '）</option>';
              }).join('') +
              '<option value="">口座からは引かない（ローン残高だけ減らす）</option>' +
            '</select>' +
          '</div>' +
          '<div class="kf-grid-2">' +
            '<div class="kf-field">' +
              '<label>返済日</label>' +
              '<input type="date" name="date" class="kf-input" value="' + esc(CardBilling.todayYMD()) + '" required/>' +
            '</div>' +
            '<div class="kf-field">' +
              '<label>メモ（任意）</label>' +
              '<input type="text" name="memo" class="kf-input" placeholder="例: ボーナス返済"/>' +
            '</div>' +
          '</div>' +
          '<button type="submit" class="kf-btn kf-btn-primary kf-btn-block kf-mt-12">繰り上げ返済を実行する</button>' +
        '</form>';
    }

    else if (m.type === 'card') {
      const existing = m.data && m.data.id ? getAccountById(m.data.id) : null;
      const banks = (state.store.accounts || []).filter(function (a) { return a.type === 'bank'; });
      title = existing ? 'クレジットカード編集' : 'クレジットカードを登録';
      const presets = ['楽天カード', '三井住友カード', 'PayPayカード', 'イオンカード', 'dカード'];

      const dayOptions = function (selected) {
        let opts = '<option value="31" ' + (Number(selected) >= 31 ? 'selected' : '') + '>月末</option>';
        for (let d = 1; d <= 28; d++) {
          opts += '<option value="' + d + '" ' + (Number(selected) === d ? 'selected' : '') + '>' + d + '日</option>';
        }
        return opts;
      };

      const curClosing = existing ? existing.closingDay : 31;
      const curOffset = existing && typeof existing.paymentMonthOffset === 'number' ? existing.paymentMonthOffset : 1;
      const curPay = existing ? existing.paymentDay : 27;
      const curBank = existing ? existing.linkedBankAccountId : (banks[0] ? banks[0].id : '');
      const todayStr = CardBilling.todayYMD();
      const existingSummary = existing ? CardBilling.getCardSummary(existing, state.store.transactions, todayStr) : null;
      const closedCycleForEdit =
        (existingSummary && existingSummary.billedGroups[0] && existingSummary.billedGroups[0].cycle) ||
        (existingSummary && existingSummary.dueGroups[0] && existingSummary.dueGroups[0].cycle) ||
        (existingSummary ? existingSummary.lastClosedCycle : null);
      const closedPayDatePassed = Boolean(closedCycleForEdit && closedCycleForEdit.paymentDate <= todayStr);

      content =
        '<form id="kf-modal-card-form">' +
          '<input type="hidden" name="id" value="' + esc(existing ? existing.id : '') + '"/>' +
          (existing
            ? '<div style="background:var(--orange-soft);border:1.5px solid #FED7AA;border-radius:13px;padding:12px;margin-bottom:14px;">' +
                '<div style="font-size:12.5px;font-weight:900;color:var(--navy);margin-bottom:8px;">✏️ カード請求額を修正（確定分・今月分）</div>' +
                '<div class="kf-grid-2">' +
                  '<div class="kf-field" style="margin:0;">' +
                    '<label>確定分（' + esc(fmtDateShort(closedCycleForEdit ? closedCycleForEdit.paymentDate : existingSummary.nextPaymentDate)) + '引落' + (closedPayDatePassed ? '済/予定' : '') + '）</label>' +
                    '<input type="number" inputmode="numeric" id="kf-card-edit-closed" name="editClosed" class="kf-input num" min="0" value="' + esc(existingSummary.closedTotalAmount) + '"/>' +
                  '</div>' +
                  '<div class="kf-field" style="margin:0;">' +
                    '<label>今月分（' + esc(fmtDateShort(existingSummary.currentOpenCycle.closingDate)) + '締め）</label>' +
                    '<input type="number" inputmode="numeric" id="kf-card-edit-post" name="editPost" class="kf-input num" min="0" value="' + esc(existingSummary.postClosingAmount) + '"/>' +
                  '</div>' +
                '</div>' +
                (closedPayDatePassed
                  ? '<div class="kf-row-sub" style="margin-top:6px;white-space:normal;">※ 引落日を過ぎた確定分を修正した場合は、自動引落せず確定欄に反映します（必要なタイミングで「今すぐ確定分を引落」から精算できます）。</div>'
                  : '') +
                '<div style="margin-top:10px;">' +
                  '<input type="hidden" name="cardReflectInBudget" id="kf-card-reflect-val" value="1"/>' +
                  '<div class="kf-segment" id="kf-card-reflect-seg" style="margin-bottom:6px;background:rgba(255,255,255,0.7);">' +
                    '<button type="button" class="active" data-action="set-card-reflect" data-val="1">📒 家計簿に反映する</button>' +
                    '<button type="button" class="" data-action="set-card-reflect" data-val="0">🔧 請求額だけ修正</button>' +
                  '</div>' +
                  '<div id="kf-card-reflect-hint" class="kf-row-sub" style="white-space:normal;">差額を明細・月間/年間収支にも反映します。金額を書き換えて下の「保存する」を押してください。</div>' +
                '</div>' +
              '</div>'
            : '') +
          (!existing
            ? '<div class="kf-flex-gap" style="margin-bottom:10px;">' +
                presets.map(function (p) {
                  return '<button type="button" class="kf-chip" data-action="fill-input" data-target="kf-card-name" data-val="' + esc(p) + '">＋ ' + esc(p) + '</button>';
                }).join('') +
              '</div>'
            : '') +
          '<div class="kf-field">' +
            '<label>カード名</label>' +
            '<input type="text" id="kf-card-name" name="name" class="kf-input" required placeholder="例: 楽天カード" value="' + esc(existing ? existing.name : '') + '"/>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>引き落とし口座（銀行口座）</label>' +
            '<select name="linkedBankAccountId" class="kf-select">' +
              (banks.length === 0
                ? '<option value="">先に銀行口座を登録してください</option>'
                : banks.map(function (b) {
                    return '<option value="' + esc(b.id) + '" ' + (b.id === curBank ? 'selected' : '') + '>🏦 ' + esc(b.name) + '（残高 ' + yen(b.balance) + '）</option>';
                  }).join('')) +
            '</select>' +
          '</div>' +
          '<div class="kf-grid-2">' +
            '<div class="kf-field">' +
              '<label>毎月の締め日</label>' +
              '<select name="closingDay" class="kf-select">' + dayOptions(curClosing) + '</select>' +
            '</div>' +
            '<div class="kf-field">' +
              '<label>引き落とし月</label>' +
              '<select name="paymentMonthOffset" class="kf-select">' +
                '<option value="0" ' + (curOffset === 0 ? 'selected' : '') + '>当月</option>' +
                '<option value="1" ' + (curOffset === 1 ? 'selected' : '') + '>翌月</option>' +
                '<option value="2" ' + (curOffset === 2 ? 'selected' : '') + '>翌々月</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>引き落とし日</label>' +
            '<select name="paymentDay" class="kf-select">' + dayOptions(curPay) + '</select>' +
          '</div>' +
          (!existing
            ? '<details class="kf-details" style="margin-bottom:12px;">' +
                '<summary>初期利用額を入力する（任意）</summary>' +
                '<div class="kf-grid-2 kf-mt-8">' +
                  '<div class="kf-field" style="margin:0;">' +
                    '<label>次回確定分（締め済）</label>' +
                    '<input type="number" inputmode="numeric" name="initialClosed" class="kf-input num" value="0"/>' +
                  '</div>' +
                  '<div class="kf-field" style="margin:0;">' +
                    '<label>締め日以降の利用額</label>' +
                    '<input type="number" inputmode="numeric" name="initialPost" class="kf-input num" value="0"/>' +
                  '</div>' +
                '</div>' +
                '<div class="kf-row-sub kf-mt-8" style="white-space:normal;">※ 初期残高はカード請求額のみに反映され、今月・年間の支出には二重計上されません。</div>' +
              '</details>'
            : '') +
          '<div class="kf-row-sub" style="margin-bottom:12px;">※ 引き落とし日になると、登録口座から<strong>締め日までの累計加算分のみ</strong>を自動引き落とし＆リセットします。</div>' +
          '<div class="kf-flex-gap">' +
            '<button type="submit" class="kf-btn kf-btn-primary" style="flex:1;">保存する</button>' +
            (existing
              ? '<button type="button" class="kf-btn kf-btn-danger-soft" data-action="delete-account" data-id="' + esc(existing.id) + '">削除</button>'
              : '') +
          '</div>' +
        '</form>';
    }

    else if (m.type === 'friday-snapshot') {
      const ui = getUiPrefs();
      const inv = Investments.getInvestmentSummary(state.store);
      const visibleInvItems = inv.items.filter(function (it) {
        return it.account.group === 'ideco' ? ui.showIdeco : ui.showNisa;
      });
      const existingSnap = m.data && m.data.snapId
        ? inv.snapshots.find(function (s) { return s.id === m.data.snapId; })
        : null;
      const baseSnap = existingSnap || inv.latestSnapshot;
      const defaultDate = existingSnap ? existingSnap.date : inv.latestFriday;

      title = existingSnap ? '金曜記録の編集' : '📅 金曜の現在額を記録';
      content =
        '<form id="kf-modal-friday-form">' +
          '<input type="hidden" name="id" value="' + esc(existingSnap ? existingSnap.id : '') + '"/>' +
          '<div class="kf-field">' +
            '<label>記録日（毎週金曜日）</label>' +
            '<input type="date" name="date" class="kf-input" value="' + esc(defaultDate) + '" required/>' +
          '</div>' +
          '<div class="kf-row-sub" style="margin-bottom:10px;white-space:normal;">証券画面に表示されている<strong>現在の金額（評価額）</strong>をそのまま入力してください。元本からいくら増減しているかを自動計算してチャートにします。</div>' +

          visibleInvItems.map(function (it) {
            const acc = it.account;
            const val = existingSnap
              ? Investments.getSnapshotValueForAccount(existingSnap, acc)
              : it.value;
            const diff = val - it.principal;
            const pct = it.principal > 0 ? ((diff / it.principal) * 100).toFixed(1) : null;
            const inputId = 'kf-fri-' + acc.id;
            const previewId = 'kf-fri-prev-' + acc.id;
            return (
              '<div class="kf-field">' +
                '<label>' + esc(acc.icon || '📈') + ' ' + esc(acc.name) + ' の現在の金額（円）</label>' +
                '<input type="number" inputmode="numeric" id="' + esc(inputId) + '" name="val_' + esc(acc.id) + '" class="kf-input num kf-fri-val-input" data-principal="' + esc(it.principal) + '" data-preview="' + esc(previewId) + '" value="' + esc(val) + '" required/>' +
                '<div class="kf-flex-between" style="margin-top:4px;">' +
                  '<span class="kf-row-sub num">元本 ' + yen(it.principal) + '</span>' +
                  '<span id="' + esc(previewId) + '" class="kf-row-sub num ' + (diff >= 0 ? 'text-emerald' : 'text-rose') + '" style="font-weight:800;">' +
                    '増減 ' + signedYen(diff) + (pct !== null ? ' (' + (diff >= 0 ? '+' : '') + pct + '%)' : '') +
                  '</span>' +
                '</div>' +
              '</div>'
            );
          }).join('') +

          '<div class="kf-field">' +
            '<label>メモ（任意）</label>' +
            '<input type="text" name="memo" class="kf-input" placeholder="例: 米国株好調" value="' + esc(existingSnap ? existingSnap.memo : '') + '"/>' +
          '</div>' +

          '<div class="kf-flex-gap kf-mt-12">' +
            '<button type="submit" class="kf-btn kf-btn-indigo" style="flex:1;">チャートに記録する</button>' +
            (existingSnap
              ? '<button type="button" class="kf-btn kf-btn-danger-soft" data-action="delete-friday-snap" data-id="' + esc(existingSnap.id) + '">削除</button>'
              : '') +
          '</div>' +
        '</form>';
    }

    else if (m.type === 'inv-account') {
      const inv = Investments.getInvestmentSummary(state.store);
      const existingItem = m.data && m.data.invId
        ? inv.items.find(function (it) { return it.account.id === m.data.invId; })
        : null;
      const acc = existingItem ? existingItem.account : null;
      const group = acc ? acc.group : (m.data && m.data.group === 'ideco' ? 'ideco' : 'nisa');
      const mode = acc ? acc.mode : (group === 'ideco' ? 'recurring' : 'recurring');
      const rules = state.store.recurringRules || [];
      const currentTotalMonths = existingItem ? existingItem.monthsCount : 0;
      const curYears = Math.floor(currentTotalMonths / 12);
      const curRemMonths = currentTotalMonths % 12;
      const currentTotalPrincipal = existingItem ? existingItem.principal : 0;

      const defaultNewName = acc ? acc.name : (group === 'ideco' ? 'iDeCo' : '');
      const defaultLinkedRuleId = acc
        ? acc.linkedRuleId
        : (group === 'ideco' && rules.some(function (r) { return r.id === 'rec-1-ideco'; }) ? 'rec-1-ideco' : '');

      title = acc ? (acc.name + ' の設定') : (group === 'ideco' ? '＋ iDeCo口座を追加' : '＋ NISA・投資口座を追加');
      content =
        '<form id="kf-modal-inv-account-form">' +
          '<input type="hidden" name="id" value="' + esc(acc ? acc.id : '') + '"/>' +
          '<div class="kf-grid-2">' +
            '<div class="kf-field">' +
              '<label>口座グループ</label>' +
              '<select name="group" class="kf-select">' +
                '<option value="nisa" ' + (group === 'nisa' ? 'selected' : '') + '>📈 NISA</option>' +
                '<option value="ideco" ' + (group === 'ideco' ? 'selected' : '') + '>🛡️ iDeCo</option>' +
              '</select>' +
            '</div>' +
            '<div class="kf-field">' +
              '<label>運用タイプ</label>' +
              '<select name="mode" class="kf-select">' +
                '<option value="recurring" ' + (mode === 'recurring' ? 'selected' : '') + '>定期積立</option>' +
                '<option value="lump" ' + (mode === 'lump' ? 'selected' : '') + '>定額（先入れ）</option>' +
              '</select>' +
            '</div>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>口座名</label>' +
            '<input type="text" name="name" class="kf-input" required placeholder="例: ' + (group === 'ideco' ? 'iDeCo' : 'NISA④（成長投資枠）') + '" value="' + esc(defaultNewName) + '"/>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>連動する固定費ルール（毎月自動加算）</label>' +
            '<select name="linkedRuleId" class="kf-select">' +
              '<option value="">連動なし（先入れ・手動のみ）</option>' +
              rules.map(function (r) {
                return '<option value="' + esc(r.id) + '" ' + (defaultLinkedRuleId === r.id ? 'selected' : '') + '>' + esc(r.name) + '（毎月 ' + yen(r.amount) + ' / ' + r.dayOfMonth + '日）</option>';
              }).join('') +
            '</select>' +
          '</div>' +
          '<div style="font-size:12px;font-weight:900;color:var(--navy);margin:6px 0 6px;">📅 現時点の累計期間（今月分も含めた合計）</div>' +
          '<div class="kf-grid-2">' +
            '<div class="kf-field">' +
              '<label>年数（年）</label>' +
              '<input type="number" inputmode="numeric" name="totalYears" class="kf-input num" min="0" max="50" value="' + esc(curYears) + '"/>' +
            '</div>' +
            '<div class="kf-field">' +
              '<label>月数（か月）</label>' +
              '<input type="number" inputmode="numeric" name="totalRemMonths" class="kf-input num" min="0" max="11" value="' + esc(curRemMonths) + '"/>' +
            '</div>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>現時点の累計元本（今まで掛けた合計金額・円）</label>' +
            '<input type="number" inputmode="numeric" name="totalPrincipal" class="kf-input num" min="0" value="' + esc(currentTotalPrincipal) + '"/>' +
          '</div>' +
          '<div class="kf-row-sub" style="margin-bottom:10px;white-space:normal;line-height:1.45;">' +
            '※ 今現在の累計をそのまま入力してください（今月分が二重加算されることはありません）。固定費と連動していれば、<strong>翌月以降の引き落とし日に自動で＋1か月＆毎月の積立額が加算</strong>されます。' +
          '</div>' +
          '<div class="kf-flex-gap kf-mt-12">' +
            '<button type="submit" class="kf-btn kf-btn-primary" style="flex:1;">保存する</button>' +
            (acc && inv.accounts.length > 1
              ? '<button type="button" class="kf-btn kf-btn-danger-soft" data-action="delete-inv-account" data-id="' + esc(acc.id) + '">削除</button>'
              : '') +
          '</div>' +
        '</form>';
    }

    else if (m.type === 'tx-edit') {
      const tx = (state.store.transactions || []).find(function (t) { return t.id === m.data.txId; });
      if (!tx) return '';
      const cats = state.store.categoryGroups || [];
      const accs = state.store.accounts || [];
      const nonResAccs = accs.filter(function (a) { return a.type !== 'reserve'; });
      const isCardWithdrawalTx = Boolean(tx.type === 'transfer' && tx.cardCycleKey && tx.toAccountId);
      title = '明細の編集';
      content =
        (tx.settledCycleKey
          ? '<div class="kf-banner kf-banner-amber" style="margin-bottom:10px;font-size:12px;">⚠️ このカード明細は引き落とし済みです。金額を変更・削除すると、差額分が引落元銀行の残高にも反映されます。</div>'
          : '') +
        (isCardWithdrawalTx
          ? '<div class="kf-banner kf-banner-amber" style="margin-bottom:10px;font-size:12px;">💳 カード自動引落の明細です。削除すると引落が取り消され、銀行残高とカード未精算額が元に戻ります。</div>'
          : '') +
        '<form id="kf-modal-tx-form">' +
          '<input type="hidden" name="id" value="' + esc(tx.id) + '"/>' +
          '<div class="kf-grid-2">' +
            '<div class="kf-field">' +
              '<label>日付</label>' +
              '<input type="date" name="date" class="kf-input" value="' + esc(tx.date) + '" required/>' +
            '</div>' +
            '<div class="kf-field">' +
              '<label>金額（円）</label>' +
              '<input type="number" inputmode="numeric" name="amount" class="kf-input num" value="' + esc(tx.amount) + '" required/>' +
            '</div>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>メモ・内容</label>' +
            '<input type="text" name="description" class="kf-input" value="' + esc(tx.description || '') + '"/>' +
          '</div>' +
          (tx.type !== 'transfer'
            ? (function () {
                const hasCurCat = cats.some(function (c) { return c.name === tx.category; });
                return (
                  '<div class="kf-field">' +
                    '<label>カテゴリ</label>' +
                    '<select name="category" class="kf-select">' +
                      (!hasCurCat && tx.category
                        ? '<option value="' + esc(tx.category) + '" selected>' + esc(getCategoryIcon(tx.category) + ' ' + tx.category) + '</option>'
                        : '') +
                      cats.map(function (c) {
                        return '<option value="' + esc(c.name) + '" ' + (c.name === tx.category ? 'selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '</option>';
                      }).join('') +
                    '</select>' +
                  '</div>'
                );
              })()
            : '') +
          (tx.type === 'expense'
            ? (function () {
                const curFrom = getAccountById(tx.fromAccountId);
                const isFromReserve = curFrom && curFrom.type === 'reserve';
                const linkedAcc = tx.linkedBankAccountId ? getAccountById(tx.linkedBankAccountId) : null;
                if (isFromReserve) {
                  return (
                    '<div class="kf-field">' +
                      '<label>支払元（積立口座連動）</label>' +
                      '<input type="hidden" name="fromAccountId" value="' + esc(tx.fromAccountId) + '"/>' +
                      '<div class="kf-input" style="background:var(--surface-soft);color:var(--text-sub);min-height:auto;font-size:13px;">' +
                        esc(curFrom.icon + ' ' + curFrom.name) +
                        (linkedAcc ? ' ＋ ' + esc(linkedAcc.icon + ' ' + linkedAcc.name) : '') +
                      '</div>' +
                    '</div>'
                  );
                }
                return (
                  '<div class="kf-field">' +
                    '<label>支払元</label>' +
                    '<select name="fromAccountId" class="kf-select">' +
                      nonResAccs.map(function (a) {
                        return '<option value="' + esc(a.id) + '" ' + (a.id === tx.fromAccountId ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                      }).join('') +
                    '</select>' +
                  '</div>'
                );
              })()
            : '') +
          (tx.type === 'income'
            ? '<div class="kf-field">' +
                '<label>入金先口座</label>' +
                '<select name="toAccountId" class="kf-select">' +
                  nonResAccs.filter(function (a) { return a.type !== 'credit_card'; }).map(function (a) {
                    return '<option value="' + esc(a.id) + '" ' + (a.id === tx.toAccountId ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                  }).join('') +
                '</select>' +
              '</div>'
            : '') +
          (tx.type === 'transfer' && !isCardWithdrawalTx
            ? '<div class="kf-grid-2">' +
                '<div class="kf-field">' +
                  '<label>移動元口座</label>' +
                  '<select name="fromAccountId" class="kf-select">' +
                    accs.map(function (a) {
                      return '<option value="' + esc(a.id) + '" ' + (a.id === tx.fromAccountId ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                    }).join('') +
                  '</select>' +
                '</div>' +
                '<div class="kf-field">' +
                  '<label>移動先口座</label>' +
                  '<select name="toAccountId" class="kf-select">' +
                    accs.map(function (a) {
                      return '<option value="' + esc(a.id) + '" ' + (a.id === tx.toAccountId ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                    }).join('') +
                  '</select>' +
                '</div>' +
              '</div>'
            : '') +
          (tx.type !== 'transfer'
            ? '<label style="display:flex;align-items:center;gap:8px;font-size:12.5px;font-weight:800;color:var(--text-sub);margin:6px 0 4px;">' +
                '<input type="checkbox" name="excludeFromBudget" ' + (tx.excludeFromBudget ? 'checked' : '') + '/>' +
                '<span>家計簿の収支合計から除外する（家計簿外）</span>' +
              '</label>'
            : '') +
          '<div class="kf-flex-gap kf-mt-12">' +
            '<button type="submit" class="kf-btn kf-btn-primary" style="flex:1;">変更を保存</button>' +
            '<button type="button" class="kf-btn kf-btn-danger-soft" data-action="delete-tx" data-id="' + esc(tx.id) + '">削除</button>' +
          '</div>' +
        '</form>';
    }

    else if (m.type === 'fixed-list') {
      const rules = state.store.recurringRules || [];
      const paySources = (state.store.accounts || []).filter(function (a) { return a.type !== 'reserve'; });
      const activeRules = rules.filter(function (r) { return r.isActive; });

      // Group active fixed total by deduction account
      const byAcc = new Map();
      activeRules.forEach(function (r) {
        const key = r.fromAccountId || '__none__';
        byAcc.set(key, (byAcc.get(key) || 0) + (Number(r.amount) || 0));
      });
      const summaryBadges = Array.from(byAcc.entries()).map(function (pair) {
        const acc = getAccountById(pair[0]);
        return '<span class="kf-badge kf-badge-slate num">' + esc(acc ? (acc.icon + ' ' + acc.name) : '未設定') + '：' + yen(pair[1]) + '</span>';
      }).join('');

      function buildSourceOptions(selectedId) {
        const banks = paySources.filter(function (a) { return a.type === 'bank'; });
        const cards = paySources.filter(function (a) { return a.type === 'credit_card'; });
        const others = paySources.filter(function (a) { return a.type !== 'bank' && a.type !== 'credit_card'; });
        let opts = '';
        if (banks.length > 0) {
          opts += '<optgroup label="🏦 銀行口座">' + banks.map(function (a) {
            return '<option value="' + esc(a.id) + '" ' + (selectedId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
          }).join('') + '</optgroup>';
        }
        if (cards.length > 0) {
          opts += '<optgroup label="💳 クレジットカード">' + cards.map(function (a) {
            return '<option value="' + esc(a.id) + '" ' + (selectedId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
          }).join('') + '</optgroup>';
        }
        if (others.length > 0) {
          opts += '<optgroup label="👛 現金・電子マネー">' + others.map(function (a) {
            return '<option value="' + esc(a.id) + '" ' + (selectedId === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
          }).join('') + '</optgroup>';
        }
        return opts;
      }

      title = '📅 固定費の管理（引き落とし元設定）';
      content =
        '<div class="kf-flex-between" style="margin-bottom:10px;">' +
          '<span class="kf-row-sub">各固定費をどの銀行・カードから落とすか選べます</span>' +
          '<button type="button" class="kf-btn kf-btn-primary kf-btn-sm" data-action="open-fixed-edit">＋ 追加</button>' +
        '</div>' +
        (summaryBadges
          ? '<div style="background:var(--surface-soft);border:1px solid var(--border);border-radius:12px;padding:10px;margin-bottom:12px;">' +
              '<div style="font-size:11px;font-weight:800;color:var(--text-sub);margin-bottom:6px;">口座・カード別の毎月の固定費合計</div>' +
              '<div class="kf-flex-gap">' + summaryBadges + '</div>' +
            '</div>'
          : '') +
        '<div class="kf-list">' +
          rules.map(function (r) {
            return (
              '<div class="kf-row" style="cursor:default;flex-direction:column;align-items:stretch;gap:8px;' + (r.isActive ? '' : 'opacity:0.55;') + '">' +
                '<div class="kf-flex-between">' +
                  '<div class="kf-row-left">' +
                    '<div class="kf-icon-box">' + esc(getCategoryIcon(r.category)) + '</div>' +
                    '<div style="min-width:0;">' +
                      '<div class="kf-row-title">' + esc(r.name) + (r.isActive ? '' : '（停止中）') + '</div>' +
                      '<div class="kf-row-sub">毎月' + r.dayOfMonth + '日・<strong class="num" style="color:var(--navy);">' + yen(r.amount) + '</strong></div>' +
                    '</div>' +
                  '</div>' +
                  '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="open-fixed-edit" data-ruleid="' + esc(r.id) + '">詳細編集</button>' +
                '</div>' +
                '<div style="display:flex;align-items:center;gap:8px;">' +
                  '<span style="font-size:11.5px;font-weight:800;color:var(--text-sub);white-space:nowrap;">引落元：</span>' +
                  '<select class="kf-select kf-fixed-source-sel" data-ruleid="' + esc(r.id) + '" style="min-height:36px;padding:5px 10px;font-size:13px;">' +
                    buildSourceOptions(r.fromAccountId) +
                  '</select>' +
                '</div>' +
              '</div>'
            );
          }).join('') +
        '</div>';
    }

    else if (m.type === 'fixed-edit') {
      const rule = m.data && m.data.ruleId
        ? (state.store.recurringRules || []).find(function (r) { return r.id === m.data.ruleId; })
        : null;
      const banks = (state.store.accounts || []).filter(function (a) { return a.type !== 'reserve'; });
      const reserves = (state.store.accounts || []).filter(function (a) { return a.type === 'reserve'; });
      const cats = (state.store.categoryGroups || []).filter(function (c) { return c.type !== 'income'; });
      title = rule ? '固定費の編集' : '固定費を追加';
      content =
        '<form id="kf-modal-fixed-form">' +
          '<input type="hidden" name="id" value="' + esc(rule ? rule.id : '') + '"/>' +
          '<div class="kf-field"><label>固定費名</label><input type="text" name="name" class="kf-input" required value="' + esc(rule ? rule.name : '') + '" placeholder="例: スマホ代"/></div>' +
          '<div class="kf-grid-2">' +
            '<div class="kf-field"><label>金額（円）</label><input type="number" inputmode="numeric" name="amount" class="kf-input num" required value="' + esc(rule ? rule.amount : '') + '"/></div>' +
            '<div class="kf-field"><label>毎月の計上日</label><input type="number" inputmode="numeric" name="dayOfMonth" class="kf-input num" min="1" max="28" value="' + esc(rule ? rule.dayOfMonth : 1) + '"/></div>' +
          '</div>' +
          '<div class="kf-field"><label>カテゴリ</label><select name="category" class="kf-select">' +
            cats.map(function (c) {
              return '<option value="' + esc(c.name) + '" ' + (rule && rule.category === c.name ? 'selected' : '') + '>' + esc(c.icon + ' ' + c.name) + '</option>';
            }).join('') +
          '</select></div>' +
          '<div class="kf-field"><label>引き落とし元口座</label><select name="fromAccountId" class="kf-select">' +
            banks.map(function (b) {
              return '<option value="' + esc(b.id) + '" ' + (rule && rule.fromAccountId === b.id ? 'selected' : '') + '>' + esc(b.icon + ' ' + b.name) + '</option>';
            }).join('') +
          '</select></div>' +
          '<div class="kf-field"><label>積立先口座（積立の場合のみ選択）</label><select name="toReserveAccountId" class="kf-select">' +
            '<option value="">なし（通常の固定支出）</option>' +
            reserves.map(function (r) {
              return '<option value="' + esc(r.id) + '" ' + (rule && rule.toReserveAccountId === r.id ? 'selected' : '') + '>' + esc(r.icon + ' ' + r.name) + '</option>';
            }).join('') +
          '</select></div>' +
          '<label style="display:flex;align-items:center;gap:8px;font-weight:800;margin-bottom:12px;">' +
            '<input type="checkbox" name="isActive" ' + (!rule || rule.isActive ? 'checked' : '') + '/> 有効にする' +
          '</label>' +
          '<div class="kf-flex-gap">' +
            '<button type="submit" class="kf-btn kf-btn-primary" style="flex:1;">保存する</button>' +
            (rule ? '<button type="button" class="kf-btn kf-btn-danger-soft" data-action="delete-fixed" data-id="' + esc(rule.id) + '">削除</button>' : '') +
          '</div>' +
        '</form>';
    }

    else if (m.type === 'annual-summary') {
      const todayY = Number(CardBilling.todayYMD().slice(0, 4));
      const years = StoreAPI.getAvailableYears(state.store.transactions, todayY);
      const selY = years.includes(state.selectedYear) ? state.selectedYear : years[0];
      state.selectedYear = selY;
      const ann = StoreAPI.computeAnnualSummary(state.store.transactions, selY, state.store.accounts, state.store.aggregationStartDate);
      const maxCatAmt = ann.byCategory.length > 0 ? Math.max(1, Math.abs(ann.byCategory[0].amount)) : 1;
      const rangeLabel = ann.effectiveStartDate > ann.endDate
        ? selY + '年（集計開始日 ' + fmtYmdJP(state.store.aggregationStartDate) + ' より前のため対象外）'
        : fmtYmdJP(ann.effectiveStartDate) + '〜12月31日';

      title = '📆 年間収支まとめ';
      content =
        '<div class="kf-field" style="margin-bottom:10px;">' +
          '<div class="kf-flex-between" style="margin-bottom:4px;">' +
            '<label for="kf-annual-year-sel" style="margin:0;">集計年（1月1日〜12月31日）</label>' +
            '<button type="button" class="kf-link-btn" data-action="open-modal" data-modal="start-date">🗓️ 開始日設定 ›</button>' +
          '</div>' +
          '<select id="kf-annual-year-sel" class="kf-select">' +
            years.map(function (y) {
              return '<option value="' + y + '" ' + (y === selY ? 'selected' : '') + '>' + y + '年（1/1〜12/31）</option>';
            }).join('') +
          '</select>' +
        '</div>' +

        // Hero annual totals card
        '<div class="kf-card-hero" style="margin-bottom:14px;padding:16px;">' +
          '<div style="font-size:11.5px;font-weight:700;opacity:0.85;">' + esc(rangeLabel) + ' 年間収支（収入 − 支出）</div>' +
          '<div class="num" style="font-size:28px;font-weight:900;line-height:1.2;margin-top:4px;color:' + (ann.net >= 0 ? '#6EE7B7' : '#FDA4AF') + ';">' +
            signedYen(ann.net) +
          '</div>' +
          '<div class="kf-grid-2 kf-mt-12" style="gap:8px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.14);">' +
            '<div style="min-width:0;">' +
              '<div style="font-size:11px;opacity:0.78;">年間収入合計</div>' +
              '<div class="num" style="font-size:15px;font-weight:900;color:#6EE7B7;">+' + yen(ann.income) + '</div>' +
            '</div>' +
            '<div style="min-width:0;">' +
              '<div style="font-size:11px;opacity:0.78;">年間支出合計</div>' +
              '<div class="num" style="font-size:15px;font-weight:900;color:#FFFFFF;">-' + yen(ann.totalExpense) + '</div>' +
            '</div>' +
            '<div style="min-width:0;">' +
              '<div style="font-size:11px;opacity:0.78;">うち固定費</div>' +
              '<div class="num" style="font-size:13.5px;font-weight:800;color:#FDE68A;">' + yen(ann.fixedExpense) + '</div>' +
            '</div>' +
            '<div style="min-width:0;">' +
              '<div style="font-size:11px;opacity:0.78;">うち変動費</div>' +
              '<div class="num" style="font-size:13.5px;font-weight:800;color:#FED7AA;">' + yen(ann.variableExpense) + '</div>' +
            '</div>' +
          '</div>' +
          '<div style="font-size:11px;opacity:0.75;margin-top:8px;">' +
            '※ 振替・カード引落・チャージ・銀行内積立枠（' + yen(ann.reserveAllocTotal || 0) + '）は二重計上防止のため実支出から除外しています' +
          '</div>' +
        '</div>' +

        // Monthly 1-12 breakdown
        '<div style="font-size:13px;font-weight:900;color:var(--navy);margin-bottom:8px;">月別収支（1月〜12月・タップで明細へ）</div>' +
        '<div class="kf-list" style="margin-bottom:14px;">' +
          ann.months.map(function (mo) {
            const hasData = mo.count > 0;
            const netColor = !hasData ? 'var(--text-muted)' : (mo.net >= 0 ? 'var(--emerald)' : 'var(--rose)');
            return (
              '<button type="button" class="kf-row" data-action="jump-month" data-month="' + esc(mo.monthKey) + '" style="padding:10px 12px;' + (!hasData ? 'opacity:0.65;' : '') + '">' +
                '<div class="kf-row-left" style="gap:8px;">' +
                  '<div class="num" style="font-size:13.5px;font-weight:900;color:var(--navy);min-width:34px;">' + mo.month + '月</div>' +
                  '<div style="min-width:0;">' +
                    '<div class="kf-row-sub num" style="font-size:11.5px;">' +
                      '収 ' + yen(mo.income) + ' / 支 ' + yen(mo.totalExpense) +
                    '</div>' +
                  '</div>' +
                '</div>' +
                '<div class="kf-row-right">' +
                  '<div class="kf-row-amount num" style="font-size:13.5px;color:' + netColor + ';">' + (hasData ? signedYen(mo.net) : '¥0') + '</div>' +
                '</div>' +
              '</button>'
            );
          }).join('') +
        '</div>' +

        // Annual category breakdown
        '<details class="kf-details" open>' +
          '<summary>🏷️ 年間カテゴリ別支出（' + ann.byCategory.length + '費目）</summary>' +
          '<div class="kf-mt-8">' +
            (ann.byCategory.length === 0
              ? '<div class="kf-empty">' + selY + '年の支出データがありません</div>'
              : ann.byCategory.map(function (c) {
                  const barPct = Math.max(2, Math.min(100, Math.round((Math.abs(c.amount) / maxCatAmt) * 100)));
                  const sharePct = ann.totalExpense > 0 ? ((c.amount / ann.totalExpense) * 100).toFixed(1) : '0.0';
                  return (
                    '<div style="margin-bottom:9px;">' +
                      '<div class="kf-flex-between" style="font-size:12.5px;font-weight:800;">' +
                        '<span>' + esc(getCategoryIcon(c.name) + ' ' + c.name) + '</span>' +
                        '<span class="num">' + yen(c.amount) + ' <span style="font-size:11px;color:var(--text-muted);font-weight:700;">(' + sharePct + '%)</span></span>' +
                      '</div>' +
                      '<div class="kf-progress-track"><div class="kf-progress-fill" style="width:' + barPct + '%;background:var(--orange);"></div></div>' +
                    '</div>'
                  );
                }).join('')) +
          '</div>' +
        '</details>';
    }

    else if (m.type === 'analytics') {
      const stats = computeMonthMetrics(state.selectedMonth);
      const entries = Object.keys(stats.byCategory)
        .map(function (k) { return { name: k, amount: stats.byCategory[k] }; })
        .sort(function (a, b) { return b.amount - a.amount; });
      const maxAmt = entries.length > 0 ? entries[0].amount : 1;

      title = '📊 支出分析・予算（' + fmtMonthJP(state.selectedMonth) + '）';
      content =
        '<form id="kf-modal-budget-form" class="kf-field" style="margin-bottom:16px;">' +
          '<label>今月の変動費予算（円）</label>' +
          '<div class="kf-flex-gap">' +
            '<input type="number" inputmode="numeric" name="monthlyBudget" class="kf-input num" style="flex:1;" value="' + esc(state.settings.monthlyBudget || 0) + '"/>' +
            '<button type="submit" class="kf-btn kf-btn-navy kf-btn-sm">保存</button>' +
          '</div>' +
        '</form>' +
        '<div style="font-size:13px;font-weight:900;color:var(--navy);margin-bottom:10px;">カテゴリ別支出（合計 ' + yen(stats.totalExpense) + '）</div>' +
        (entries.length === 0
          ? '<div class="kf-empty">この月の支出データがありません</div>'
          : entries.map(function (e) {
              const pct = Math.round((e.amount / maxAmt) * 100);
              return (
                '<div style="margin-bottom:10px;">' +
                  '<div class="kf-flex-between" style="font-size:12.5px;font-weight:800;">' +
                    '<span>' + esc(getCategoryIcon(e.name) + ' ' + e.name) + '</span>' +
                    '<span class="num">' + yen(e.amount) + '</span>' +
                  '</div>' +
                  '<div class="kf-progress-track"><div class="kf-progress-fill" style="width:' + pct + '%;background:var(--orange);"></div></div>' +
                '</div>'
              );
            }).join(''));
    }

    else if (m.type === 'categories') {
      const cats = state.store.categoryGroups || [];
      const curNewEmoji = (m.data && m.data.newEmoji) || '🏷️';
      title = '🏷️ カテゴリ・小項目の編集';
      content =
        '<form id="kf-modal-cat-form" style="margin-bottom:12px;">' +
          '<div style="font-size:12.5px;font-weight:900;color:var(--navy);margin-bottom:6px;">＋ 新しいカテゴリを追加</div>' +
          '<div class="kf-flex-gap" style="margin-bottom:8px;">' +
            '<input type="text" id="kf-new-cat-icon" name="icon" class="kf-input" style="width:52px;text-align:center;font-size:20px;padding:6px;" value="' + esc(curNewEmoji) + '"/>' +
            '<input type="text" name="name" class="kf-input" style="flex:1;" placeholder="カテゴリ名（例: カフェ・交際費）" required/>' +
          '</div>' +
          '<div class="kf-flex-gap" style="margin-bottom:8px;">' +
            '<select name="catType" class="kf-select" style="flex:1;min-height:38px;padding:6px 30px 6px 10px;font-size:13px;">' +
              '<option value="expense" selected>支出カテゴリ</option>' +
              '<option value="income">収入カテゴリ</option>' +
            '</select>' +
            '<button type="submit" class="kf-btn kf-btn-primary kf-btn-sm" style="min-height:38px;padding:0 16px;">追加する</button>' +
          '</div>' +
          '<details class="kf-details" open>' +
            '<summary>🎨 絵文字リストから選ぶ（タップでセット）</summary>' +
            '<div class="kf-mt-8">' + renderEmojiPickerHtml('kf-new-cat-icon', '', curNewEmoji) + '</div>' +
          '</details>' +
        '</form>' +
        '<div style="font-size:12.5px;font-weight:900;color:var(--navy);margin-bottom:6px;">登録済みカテゴリ（タップで絵文字・小項目を編集）</div>' +
        '<div class="kf-list">' +
          cats.map(function (c) {
            const subs = Array.isArray(c.subCategories) ? c.subCategories : [];
            const subSummary = subs.length > 0
              ? '小項目：' + subs.map(function (s) { return s.name; }).join(' / ')
              : '小項目なし（タップして追加）';
            return (
              '<button type="button" class="kf-row" data-action="open-cat-edit" data-catid="' + esc(c.id) + '">' +
                '<div class="kf-row-left">' +
                  '<div class="kf-icon-box">' + esc(c.icon) + '</div>' +
                  '<div style="min-width:0;">' +
                    '<div class="kf-row-title">' +
                      esc(c.name) +
                      (c.type === 'income' ? ' <span class="kf-badge kf-badge-emerald" style="font-size:9.5px;">収入</span>' : '') +
                    '</div>' +
                    '<div class="kf-row-sub">' + esc(subSummary) + '</div>' +
                  '</div>' +
                '</div>' +
                '<span class="kf-btn kf-btn-soft kf-btn-sm" style="flex-shrink:0;">編集 ›</span>' +
              '</button>'
            );
          }).join('') +
        '</div>';
    }

    else if (m.type === 'cat-edit') {
      const catId = m.data && m.data.catId;
      const cat = (state.store.categoryGroups || []).find(function (c) { return c.id === catId; });
      if (!cat) return '';
      const subs = Array.isArray(cat.subCategories) ? cat.subCategories : [];
      const curIcon = (m.data && m.data.draftIcon) || cat.icon || '🏷️';

      title = '✏️ カテゴリの編集・小項目';
      content =
        '<div style="margin-bottom:10px;">' +
          '<button type="button" class="kf-link-btn" data-action="back-to-cats">← カテゴリ一覧へ戻る</button>' +
        '</div>' +
        '<form id="kf-modal-cat-edit-form" style="margin-bottom:16px;">' +
          '<input type="hidden" name="id" value="' + esc(cat.id) + '"/>' +
          '<div class="kf-flex-gap" style="margin-bottom:8px;">' +
            '<input type="text" id="kf-edit-cat-icon" name="icon" class="kf-input" style="width:54px;text-align:center;font-size:22px;padding:6px;" value="' + esc(curIcon) + '" required/>' +
            '<input type="text" name="name" class="kf-input" style="flex:1;" value="' + esc(cat.name) + '" required/>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>種別</label>' +
            '<select name="catType" class="kf-select">' +
              '<option value="expense" ' + (cat.type !== 'income' ? 'selected' : '') + '>支出カテゴリ</option>' +
              '<option value="income" ' + (cat.type === 'income' ? 'selected' : '') + '>収入カテゴリ</option>' +
            '</select>' +
          '</div>' +
          '<details class="kf-details" style="margin-bottom:10px;">' +
            '<summary>🎨 絵文字を変更する（130種類以上から選択）</summary>' +
            '<div class="kf-mt-8">' + renderEmojiPickerHtml('kf-edit-cat-icon', '', curIcon) + '</div>' +
          '</details>' +
          '<div class="kf-flex-gap">' +
            '<button type="submit" class="kf-btn kf-btn-primary" style="flex:1;">カテゴリ名を保存</button>' +
            '<button type="button" class="kf-btn kf-btn-danger-soft" data-action="delete-cat" data-id="' + esc(cat.id) + '">削除</button>' +
          '</div>' +
        '</form>' +

        // Subcategories management section
        '<div style="padding-top:12px;border-top:1.5px solid var(--border);">' +
          '<div style="font-size:13px;font-weight:900;color:var(--navy);margin-bottom:8px;">📂 小項目（サブカテゴリ）の編集・追加（' + subs.length + '件）</div>' +
          '<form id="kf-modal-subcat-add-form" class="kf-flex-gap" style="margin-bottom:10px;">' +
            '<input type="hidden" name="catId" value="' + esc(cat.id) + '"/>' +
            '<input type="text" name="subName" class="kf-input" style="flex:1;" placeholder="新しい小項目名（例: カフェ・おやつ）" required/>' +
            '<button type="submit" class="kf-btn kf-btn-navy kf-btn-sm">＋ 追加</button>' +
          '</form>' +
          '<div class="kf-list">' +
            (subs.length === 0
              ? '<div class="kf-empty">小項目はまだありません。上から追加できます。</div>'
              : subs.map(function (sc) {
                  return (
                    '<div class="kf-subcat-row">' +
                      '<input type="text" class="kf-input" id="kf-sub-inp-' + esc(sc.id) + '" value="' + esc(sc.name) + '"/>' +
                      '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="save-subcat" data-catid="' + esc(cat.id) + '" data-subid="' + esc(sc.id) + '">保存</button>' +
                      '<button type="button" class="kf-btn kf-btn-danger-soft kf-btn-sm" data-action="delete-subcat" data-catid="' + esc(cat.id) + '" data-subid="' + esc(sc.id) + '">削除</button>' +
                    '</div>'
                  );
                }).join('')) +
          '</div>' +
        '</div>';
    }

    else if (m.type === 'ai-settings') {
      title = '🤖 AI記帳設定（Gemini API）';
      content =
        '<form id="kf-modal-ai-settings-form">' +
          '<div class="kf-field">' +
            '<label>Gemini APIキー</label>' +
            '<input type="password" name="geminiApiKey" class="kf-input" placeholder="AIza..." value="' + esc(state.settings.geminiApiKey || '') + '"/>' +
          '</div>' +
          '<div class="kf-field">' +
            '<label>使用モデル</label>' +
            '<input type="text" name="geminiModel" class="kf-input" value="' + esc(state.settings.geminiModel || 'gemini-2.5-flash') + '"/>' +
          '</div>' +
          '<button type="submit" class="kf-btn kf-btn-primary kf-btn-block">設定を保存</button>' +
        '</form>';
    }

    else if (m.type === 'ai-input') {
      title = '🤖 AIテキスト・音声記帳';
      content =
        (!state.settings.geminiApiKey
          ? '<div class="kf-banner kf-banner-amber" style="margin-bottom:12px;">先に「メニュー → AI記帳設定」からGemini APIキーを設定してください。</div>'
          : '') +
        '<form id="kf-modal-ai-parse-form">' +
          '<div class="kf-field">' +
            '<div class="kf-flex-between" style="margin-bottom:5px;">' +
              '<label for="kf-ai-prompt-textarea" style="margin:0;">文章または音声でまとめて入力</label>' +
              '<button type="button" id="kf-ai-voice-btn" class="kf-btn kf-btn-soft kf-btn-sm" data-action="toggle-voice" data-target="ai">🎤 音声で話す</button>' +
            '</div>' +
            '<textarea id="kf-ai-prompt-textarea" name="prompt" rows="3" class="kf-input" style="min-height:86px;" placeholder="例：昨日ハローズで3200円クレジット払い、コンビニで420円PayPay" required></textarea>' +
          '</div>' +
          '<button type="submit" class="kf-btn kf-btn-indigo kf-btn-block" id="kf-ai-submit-btn">AIで解析して記帳</button>' +
        '</form>';
    }

    else if (m.type === 'ui-custom') {
      const ui = getUiPrefs();
      const accs = state.store.accounts || [];
      const cards = accs.filter(function (a) { return a.type === 'credit_card'; });
      const emoneys = accs.filter(function (a) { return a.type === 'emoney'; });
      const cashes = accs.filter(function (a) { return a.type === 'cash'; });
      const banks = accs.filter(function (a) { return a.type === 'bank'; });
      const reserves = accs.filter(function (a) { return a.type === 'reserve' && !StoreAPI.isExternalInvestmentReserve(a.id); });
      const curDefFrom = (state.settings && state.settings.defaultFromAccountId) || '';
      const curDefTo = (state.settings && state.settings.defaultToAccountId) || '';

      function toggleRow(name, icon, label, sub, checked) {
        return (
          '<label class="kf-row" style="cursor:pointer;padding:10px 12px;">' +
            '<div class="kf-row-left">' +
              '<div class="kf-icon-box" style="width:34px;height:34px;font-size:16px;">' + icon + '</div>' +
              '<div style="min-width:0;">' +
                '<div class="kf-row-title" style="font-size:13px;">' + label + '</div>' +
                '<div class="kf-row-sub">' + sub + '</div>' +
              '</div>' +
            '</div>' +
            '<input type="checkbox" name="' + name + '" ' + (checked ? 'checked' : '') + ' style="width:20px;height:20px;accent-color:var(--orange);flex-shrink:0;"/>' +
          '</label>'
        );
      }

      title = '🎨 表示カスタム・デフォルト支払い';
      content =
        '<form id="kf-modal-ui-custom-form">' +
          '<div style="font-size:12.5px;font-weight:900;color:var(--navy);margin-bottom:8px;">💳 記帳時のデフォルト支払い（毎回自動で選択）</div>' +
          '<div class="kf-field">' +
            '<label for="kf-def-from-sel">支出のデフォルト支払元</label>' +
            '<select id="kf-def-from-sel" name="defaultFromAccountId" class="kf-select">' +
              '<option value="" ' + (!curDefFrom ? 'selected' : '') + '>自動（登録済みカード／先頭口座）</option>' +
              (cards.length > 0
                ? '<optgroup label="💳 クレジットカード">' + cards.map(function (a) {
                    return '<option value="' + esc(a.id) + '" ' + (curDefFrom === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (emoneys.length > 0
                ? '<optgroup label="📱 電子マネー">' + emoneys.map(function (a) {
                    return '<option value="' + esc(a.id) + '" ' + (curDefFrom === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (cashes.length > 0
                ? '<optgroup label="👛 現金">' + cashes.map(function (a) {
                    return '<option value="' + esc(a.id) + '" ' + (curDefFrom === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (banks.length > 0
                ? '<optgroup label="🏦 銀行口座">' + banks.map(function (a) {
                    return '<option value="' + esc(a.id) + '" ' + (curDefFrom === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (reserves.length > 0
                ? '<optgroup label="🐖 積立口座">' + reserves.map(function (a) {
                    return '<option value="' + esc(a.id) + '" ' + (curDefFrom === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                  }).join('') + '</optgroup>'
                : '') +
            '</select>' +
          '</div>' +
          '<div class="kf-field" style="margin-bottom:16px;">' +
            '<label for="kf-def-to-sel">収入のデフォルト入金先</label>' +
            '<select id="kf-def-to-sel" name="defaultToAccountId" class="kf-select">' +
              '<option value="" ' + (!curDefTo ? 'selected' : '') + '>自動（先頭の銀行口座）</option>' +
              (banks.length > 0
                ? '<optgroup label="🏦 銀行口座">' + banks.map(function (a) {
                    return '<option value="' + esc(a.id) + '" ' + (curDefTo === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (cashes.length > 0
                ? '<optgroup label="👛 現金">' + cashes.map(function (a) {
                    return '<option value="' + esc(a.id) + '" ' + (curDefTo === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                  }).join('') + '</optgroup>'
                : '') +
              (emoneys.length > 0
                ? '<optgroup label="📱 電子マネー">' + emoneys.map(function (a) {
                    return '<option value="' + esc(a.id) + '" ' + (curDefTo === a.id ? 'selected' : '') + '>' + esc(a.icon + ' ' + a.name) + '</option>';
                  }).join('') + '</optgroup>'
                : '') +
            '</select>' +
          '</div>' +

          '<div style="font-size:12.5px;font-weight:900;color:var(--navy);margin-bottom:8px;">👁️ 画面に表示する機能（ON / OFF）</div>' +
          '<div class="kf-list" style="margin-bottom:8px;">' +
            toggleRow('showNisa', '📈', 'NISA を表示する', 'ホーム合計（銀行＋NISA）・口座・チャート', ui.showNisa) +
            toggleRow('showIdeco', '🛡️', 'iDeCo を表示する', 'ホーム・口座・金曜チャート', ui.showIdeco) +
            toggleRow('showLoans', '🏠', 'ローン残高管理を表示する', 'ホーム・銀行タブのローン＆繰り上げ返済', ui.showLoans) +
            toggleRow('showReserves', '🐖', 'その他の積立口座を表示する', 'ホーム・積立タブ・記帳時の積立連動', ui.showReserves) +
            toggleRow('showVoiceInput', '🎤', '音声入力ボタンを表示する', '＋記帳画面の上部バー', ui.showVoiceInput) +
          '</div>' +
          '<div class="kf-row-sub" style="margin-bottom:12px;white-space:normal;">※ OFFにしても登録済みのデータは一切消えません。いつでもONに戻せます。</div>' +
          '<button type="submit" class="kf-btn kf-btn-primary kf-btn-block">設定を保存する</button>' +
        '</form>';
    }

    else if (m.type === 'start-date') {
      const today = CardBilling.todayYMD();
      const todayParsed = CardBilling.parseYMD(today);
      const nextMonth = CardBilling.addMonths(todayParsed.year, todayParsed.month, 1);
      const nextMonthFirst = CardBilling.formatYMD(nextMonth.year, nextMonth.month, 1);
      const nextYearFirst = (todayParsed.year + 1) + '-01-01';
      const curStart = state.store.aggregationStartDate || '';

      title = '🗓️ 家計簿の集計開始日';
      content =
        '<div class="kf-row-sub" style="margin-bottom:12px;white-space:normal;line-height:1.55;">' +
          '初期設定や準備中に入力した明細が収支に混ざらないよう、<strong>指定した日付以降だけ</strong>を「今月の支出」「支出分析」「年間収支まとめ」に集計します。<br/>' +
          '※ 口座残高やカード引落の計算には影響しません（明細自体は消えずに「開始前」と表示されます）。' +
        '</div>' +
        '<form id="kf-modal-start-date-form">' +
          '<div class="kf-field">' +
            '<label>集計開始日（空欄で全期間集計）</label>' +
            '<input type="date" id="kf-start-date-input" name="aggregationStartDate" class="kf-input" value="' + esc(curStart) + '"/>' +
          '</div>' +
          '<div class="kf-grid-2" style="margin-bottom:12px;">' +
            '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="fill-input" data-target="kf-start-date-input" data-val="' + esc(today) + '">今日（' + esc(today.slice(5).replace('-', '/')) + '）から</button>' +
            '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="fill-input" data-target="kf-start-date-input" data-val="' + esc(nextMonthFirst) + '">来月1日（' + esc(nextMonthFirst.slice(5).replace('-', '/')) + '）から</button>' +
            '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="fill-input" data-target="kf-start-date-input" data-val="' + esc(nextYearFirst) + '">来年1/1から</button>' +
            '<button type="button" class="kf-btn kf-btn-outline kf-btn-sm" data-action="fill-input" data-target="kf-start-date-input" data-val="">解除（全期間）</button>' +
          '</div>' +
          '<button type="submit" class="kf-btn kf-btn-primary kf-btn-block">集計開始日を保存する</button>' +
        '</form>';
    }

    else if (m.type === 'backup') {
      const autoBackups = StoreAPI.listAutoBackups();
      const lastBak = state.settings.lastBackupAt ? state.settings.lastBackupAt.slice(0, 16).replace('T', ' ') : '未保存';
      const shareUrl = 'https://rokiwo.github.io/kakeiflow/?mode=starter';
      const canWebShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

      title = '📤 バックアップ・復元・共有';
      content =
        '<div style="background:var(--surface-soft);border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:12px;font-size:12px;line-height:1.55;">' +
          '<div>🛡️ <strong>自動二重保護</strong>：端末内（localStorage ＋ IndexedDB）に常時自動保存＋最大7件の自動復元ポイントを保持しています。</div>' +
          '<div class="kf-row-sub kf-mt-8">最終JSONバックアップ：<strong class="num" style="color:var(--navy);">' + esc(lastBak) + '</strong></div>' +
        '</div>' +
        '<div class="kf-list" style="margin-bottom:12px;">' +
          '<button type="button" class="kf-btn kf-btn-navy kf-btn-block" data-action="export-json">💾 バックアップファイルを保存（JSON）</button>' +
          (canWebShare
            ? '<button type="button" class="kf-btn kf-btn-indigo kf-btn-block" data-action="share-json">📤 Googleドライブ・iCloud・LINE等に送る</button>'
            : '') +
          '<label class="kf-btn kf-btn-outline kf-btn-block" style="cursor:pointer;">' +
            '📂 バックアップJSONから復元' +
            '<input type="file" id="kf-import-json" accept="application/json" style="display:none;"/>' +
          '</label>' +
          '<button type="button" class="kf-btn kf-btn-emerald kf-btn-block" data-action="export-csv">📊 明細をCSVダウンロード</button>' +
        '</div>' +

        // Auto-backup history restore points
        '<details class="kf-details" style="margin-bottom:12px;">' +
          '<summary>🕒 自動バックアップ履歴から復元（' + autoBackups.length + '件）</summary>' +
          '<div class="kf-list kf-mt-8">' +
            (autoBackups.length === 0
              ? '<div class="kf-empty">自動バックアップはまだありません</div>'
              : autoBackups.map(function (b) {
                  const dtStr = String(b.savedAt || '').slice(0, 16).replace('T', ' ');
                  return (
                    '<div class="kf-row" style="cursor:default;padding:9px 10px;">' +
                      '<div style="min-width:0;">' +
                        '<div class="kf-row-title" style="font-size:12.5px;">' + esc(b.label || '自動保存') + '</div>' +
                        '<div class="kf-row-sub num">' + esc(dtStr) + '・明細 ' + (b.txCount || 0) + '件</div>' +
                      '</div>' +
                      '<button type="button" class="kf-btn kf-btn-soft kf-btn-sm" data-action="restore-auto-backup" data-bakid="' + esc(b.id) + '">復元</button>' +
                    '</div>'
                  );
                }).join('')) +
          '</div>' +
        '</details>' +

        // Friend share starter URL
        '<div style="background:linear-gradient(145deg,#FFF7ED 0%,#FFFFFF 80%);border:1.5px solid #FED7AA;border-radius:12px;padding:12px;">' +
          '<div style="font-size:12.5px;font-weight:900;color:#9A3412;margin-bottom:4px;">🔗 他の人に使ってもらう用URL（初期データ版）</div>' +
          '<div class="kf-row-sub" style="white-space:normal;line-height:1.45;margin-bottom:8px;">' +
            'このURLから開くと<strong>空の初期状態（汎用口座のみ・個人データなし）</strong>でスタートします。あなたのデータとは完全に別管理され、消えることはありません。' +
          '</div>' +
          '<div class="kf-flex-gap">' +
            '<input type="text" readonly id="kf-share-url-input" class="kf-input" style="flex:1;font-size:11.5px;min-height:38px;padding:6px 8px;" value="' + esc(shareUrl) + '"/>' +
            '<button type="button" class="kf-btn kf-btn-primary kf-btn-sm" data-action="copy-share-url">コピー</button>' +
          '</div>' +
        '</div>';
    }

    return (
      '<div class="kf-modal-backdrop" id="kf-modal-backdrop">' +
        '<div class="kf-modal" role="dialog" aria-modal="true" data-modal-type="' + esc(m.type) + '">' +
          '<div class="kf-modal-head">' +
            '<div class="kf-modal-title">' + title + '</div>' +
            '<button type="button" class="kf-modal-close" data-action="close-modal" aria-label="閉じる">✕</button>' +
          '</div>' +
          content +
        '</div>' +
      '</div>'
    );
  }

  function renderExitConfirmModal() {
    if (!state.showExitConfirm) return '';
    return (
      '<div class="kf-modal-backdrop" id="kf-exit-backdrop">' +
        '<div class="kf-modal" role="dialog" aria-modal="true" style="max-width:400px;">' +
          '<div class="kf-modal-head">' +
            '<div class="kf-modal-title">🏠 戻りますか？</div>' +
            '<button type="button" class="kf-modal-close" data-action="cancel-exit" aria-label="閉じる">✕</button>' +
          '</div>' +
          '<div style="font-size:13.5px;color:var(--text-sub);margin-bottom:16px;line-height:1.6;">' +
            '最初のホーム画面です。前のページ（またはスマホのホーム画面）に戻りますか？' +
          '</div>' +
          '<div class="kf-grid-2">' +
            '<button type="button" class="kf-btn kf-btn-soft" data-action="cancel-exit">いいえ（続ける）</button>' +
            '<button type="button" class="kf-btn kf-btn-primary" data-action="confirm-exit">はい（戻る）</button>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  // ---------- Main Render ----------

  function render() {
    const root = document.getElementById('root');
    if (!root) return;

    // Preserve modal scroll position when re-rendering the same open modal (e.g. changing fixed-cost dropdowns)
    const prevModalEl = root.querySelector('.kf-modal');
    const prevModalType = prevModalEl ? prevModalEl.getAttribute('data-modal-type') : null;
    const prevModalScroll = prevModalEl ? prevModalEl.scrollTop : 0;

    let mainHtml = '';
    if (state.activeTab === 'home') mainHtml = renderHome();
    else if (state.activeTab === 'ledger') mainHtml = renderLedger();
    else if (state.activeTab === 'input') mainHtml = renderInput();
    else if (state.activeTab === 'accounts') mainHtml = renderAccountsTab();
    else if (state.activeTab === 'menu') mainHtml = renderMenu();

    root.innerHTML =
      '<div class="kf-shell">' +
        renderHeader() +
        '<main class="kf-main">' + mainHtml + '</main>' +
        renderNav() +
        renderModal() +
        renderExitConfirmModal() +
      '</div>';

    if (prevModalType && state.modal && state.modal.type === prevModalType) {
      const nextModalEl = root.querySelector('.kf-modal');
      if (nextModalEl) nextModalEl.scrollTop = prevModalScroll;
    }

    bindDynamicInputs();
  }

  function bindDynamicInputs() {
    const searchEl = document.getElementById('kf-ledger-search');
    if (searchEl) {
      searchEl.oninput = function (e) {
        state.ledgerSearch = e.target.value;
        const pos = searchEl.selectionStart;
        render();
        const again = document.getElementById('kf-ledger-search');
        if (again) {
          again.focus();
          try { again.setSelectionRange(pos, pos); } catch (err) {}
        }
      };
    }

    const amtEl = document.getElementById('kf-in-amount');
    if (amtEl) amtEl.oninput = function (e) { state.inputForm.amount = e.target.value; };
    const inlineSubEl = document.getElementById('kf-inline-subcat-input');
    if (inlineSubEl) {
      inlineSubEl.oninput = function (e) { state.inputForm.newSubCatDraft = e.target.value; };
      inlineSubEl.onkeydown = function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          const saveBtn = document.querySelector('[data-action="save-inline-subcat"]');
          if (saveBtn) saveBtn.click();
        }
      };
    }
    const dateEl = document.getElementById('kf-in-date');
    if (dateEl) dateEl.onchange = function (e) { state.inputForm.date = e.target.value; };
    const descEl = document.getElementById('kf-in-desc');
    if (descEl) {
      descEl.oninput = function (e) {
        state.inputForm.description = e.target.value;
        // Dynamically refresh auto-matched reserve dropdown without losing focus
        const resSel = document.getElementById('kf-in-linked-reserve');
        if (resSel && !state.inputForm.linkedReserveTouched) {
          const matched = findAutoMatchingReserve(state.inputForm.category, state.inputForm.subCategory, state.inputForm.description);
          resSel.value = matched ? matched.id : '';
        }
      };
    }
    const linkedResSel = document.getElementById('kf-in-linked-reserve');
    if (linkedResSel) {
      linkedResSel.onchange = function (e) {
        state.inputForm.linkedReserveId = e.target.value;
        state.inputForm.linkedReserveTouched = true;
        render();
      };
    }
    const catSel = document.getElementById('kf-in-cat-sel');
    if (catSel) {
      catSel.onchange = function (e) {
        state.inputForm.category = e.target.value;
        state.inputForm.subCategory = '';
        state.inputForm.linkedReserveTouched = false;
        render();
      };
    }
    const subSel = document.getElementById('kf-in-sub-sel');
    if (subSel) {
      subSel.onchange = function (e) {
        state.inputForm.subCategory = e.target.value;
        state.inputForm.linkedReserveTouched = false;
        render();
      };
    }
    const fromSel = document.getElementById('kf-in-from-sel');
    if (fromSel) {
      fromSel.onchange = function (e) {
        state.inputForm.fromAccountId = e.target.value;
        render();
      };
    }
    const toSel = document.getElementById('kf-in-to-sel');
    if (toSel) toSel.onchange = function (e) { state.inputForm.toAccountId = e.target.value; };

    const emojiGroupSel = document.getElementById('kf-emoji-group-sel');
    if (emojiGroupSel) {
      emojiGroupSel.onchange = function (e) {
        state.emojiGroup = e.target.value || 'all';
        render();
      };
    }

    const ledgerFilterSel = document.getElementById('kf-ledger-filter-sel');
    if (ledgerFilterSel) {
      ledgerFilterSel.onchange = function (e) {
        state.ledgerFilter = e.target.value;
        render();
      };
    }

    const chartSeriesSel = document.getElementById('kf-chart-series-sel');
    if (chartSeriesSel) {
      chartSeriesSel.onchange = function (e) {
        state.chartSeries = e.target.value;
        render();
      };
    }

    const annualYearSel = document.getElementById('kf-annual-year-sel');
    if (annualYearSel) {
      annualYearSel.onchange = function (e) {
        state.selectedYear = Number(e.target.value) || Number(CardBilling.todayYMD().slice(0, 4));
        render();
      };
    }

    const accBalInput = document.getElementById('kf-acc-balance');
    if (accBalInput) {
      accBalInput.oninput = function () {
        const oldBal = Math.round(Number(accBalInput.getAttribute('data-old-balance')) || 0);
        const newBal = Math.round(Number(accBalInput.value) || 0);
        const diff = newBal - oldBal;
        const preview = document.getElementById('kf-acc-diff-preview');
        if (preview) {
          if (diff === 0) {
            preview.textContent = '誤差 ¥0';
            preview.style.color = 'var(--text-muted)';
          } else if (diff < 0) {
            preview.textContent = '誤差 -' + yen(Math.abs(diff)) + '（支出）';
            preview.style.color = 'var(--rose)';
          } else {
            preview.textContent = '誤差 +' + yen(diff) + '（収入）';
            preview.style.color = 'var(--emerald)';
          }
        }
      };
    }

    const fixedSourceSelects = document.querySelectorAll('.kf-fixed-source-sel');
    fixedSourceSelects.forEach(function (sel) {
      sel.onchange = function (e) {
        const ruleId = sel.getAttribute('data-ruleid');
        const newAccId = e.target.value;
        const rule = (state.store.recurringRules || []).find(function (r) { return r.id === ruleId; });
        const acc = getAccountById(newAccId);
        if (!rule) return;
        const curMonth = CardBilling.todayYMD().slice(0, 7);
        const nextRules = state.store.recurringRules.map(function (r) {
          return r.id === ruleId ? Object.assign({}, r, { fromAccountId: newAccId }) : r;
        });
        // Update current month's unsettled fixed tx cleanly (reversing old account impact if applied)
        let nextAccounts = state.store.accounts.slice();
        const nextTxs = (state.store.transactions || []).map(function (t) {
          if (t.recurringRuleId === ruleId && String(t.date || '').startsWith(curMonth) && !t.settledCycleKey) {
            const updatedTx = Object.assign({}, t, { fromAccountId: newAccId });
            if (t.appliedToAccounts !== false) {
              nextAccounts = StoreAPI.applyTransactionToAccounts(nextAccounts, t, -1);
              nextAccounts = StoreAPI.applyTransactionToAccounts(nextAccounts, updatedTx, 1);
            }
            return updatedTx;
          }
          return t;
        });
        // If this fixed cost targets a bank-internal reserve and the selected source is a bank,
        // keep that reserve's linkedBankAccountId aligned automatically!
        if (rule.toReserveAccountId && !StoreAPI.isExternalInvestmentReserve(rule.toReserveAccountId) && acc && acc.type === 'bank') {
          nextAccounts = nextAccounts.map(function (a) {
            return a.id === rule.toReserveAccountId ? Object.assign({}, a, { linkedBankAccountId: newAccId }) : a;
          });
        }
        let nextStore = Object.assign({}, state.store, { accounts: nextAccounts, recurringRules: nextRules, transactions: nextTxs });
        nextStore = CardBilling.processCardWithdrawals(nextStore, CardBilling.todayYMD()).store;
        commitStore(nextStore, '「' + rule.name + '」の引落元を ' + (acc ? acc.name : '') + ' に変更しました');
      };
    });

    const friValInputs = document.querySelectorAll('.kf-fri-val-input');
    friValInputs.forEach(function (inp) {
      inp.oninput = function () {
        const pri = Number(inp.getAttribute('data-principal')) || 0;
        const previewEl = document.getElementById(inp.getAttribute('data-preview'));
        if (!previewEl) return;
        const val = Number(inp.value) || 0;
        const diff = val - pri;
        const pct = pri > 0 ? ((diff / pri) * 100).toFixed(1) : null;
        previewEl.className = 'kf-row-sub num ' + (diff >= 0 ? 'text-emerald' : 'text-rose');
        previewEl.textContent = '増減 ' + signedYen(diff) + (pct !== null ? ' (' + (diff >= 0 ? '+' : '') + pct + '%)' : '');
      };
    });

    const importJson = document.getElementById('kf-import-json');
    if (importJson) {
      importJson.onchange = function (e) {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function () {
          try {
            const parsed = JSON.parse(String(reader.result));
            const restored = StoreAPI.parseBackupPayload(parsed, CardBilling.todayYMD());
            // Save a pre-restore automatic snapshot so accidental imports can be rolled back in 1 tap!
            StoreAPI.saveAutoBackupSnapshot(state.store, undefined, '復元前の自動保存');
            if (restored.settings) {
              state.settings = Object.assign({}, state.settings, restored.settings, {
                geminiApiKey: state.settings.geminiApiKey || restored.settings.geminiApiKey || ''
              });
              StoreAPI.saveSettings(state.settings);
            }
            state.modal = null;
            commitStore(restored.store, 'バックアップから復元しました');
          } catch (err) {
            showToast('読み込みに失敗しました: ' + err.message);
          }
        };
        reader.readAsText(file);
      };
    }
  }

  // ---------- Event Delegation ----------

  function handleClick(e) {
    // Exit confirm backdrop click cancels exit (re-arms Home entry with real user gesture)
    if (e.target && e.target.id === 'kf-exit-backdrop') {
      state.showExitConfirm = false;
      armHomeHistoryEntry();
      render();
      return;
    }

    // Backdrop click closes modal
    if (e.target && e.target.id === 'kf-modal-backdrop') {
      closeModalCleanly();
      return;
    }

    const btn = e.target.closest('[data-action]');
    if (!btn) {
      armHomeHistoryEntry();
      return;
    }
    const action = btn.getAttribute('data-action');

    if (action === 'cancel-exit') {
      state.showExitConfirm = false;
      armHomeHistoryEntry();
      render();
    } else if (action === 'confirm-exit') {
      state.showExitConfirm = false;
      window.removeEventListener('popstate', handlePopState);
      render();
      window.history.back();
    } else if (action === 'go-tab') {
      stopVoiceInput();
      const prevTab = state.activeTab;
      const nextTab = btn.getAttribute('data-tab');
      state.activeTab = nextTab;
      state.modal = null;
      // Always apply configured default payment accounts when opening ＋記帳 freshly!
      if (nextTab === 'input' && prevTab !== 'input' && !String(state.inputForm.amount || '').trim()) {
        state.inputForm.fromAccountId = getDefaultFromAccountId();
        state.inputForm.toAccountId = getDefaultBankId();
        state.inputForm.linkedReserveId = '';
        state.inputForm.linkedReserveTouched = false;
      }
      pushNavState();
      render();
      window.scrollTo(0, 0);
    } else if (action === 'go-accounts') {
      state.activeTab = 'accounts';
      state.accountsSubTab = btn.getAttribute('data-sub') || 'banks';
      state.modal = null;
      pushNavState();
      render();
      window.scrollTo(0, 0);
    } else if (action === 'set-accounts-sub') {
      state.accountsSubTab = btn.getAttribute('data-sub');
      pushNavState();
      render();
    } else if (action === 'shift-month') {
      state.selectedMonth = shiftMonth(state.selectedMonth, Number(btn.getAttribute('data-delta')));
      render();
    } else if (action === 'set-ledger-filter') {
      state.ledgerFilter = btn.getAttribute('data-filter');
      render();
    } else if (action === 'set-chart-series') {
      state.chartSeries = btn.getAttribute('data-series');
      render();
    } else if (action === 'set-chart-mode') {
      state.chartMode = btn.getAttribute('data-mode') === 'value' ? 'value' : 'gain';
      render();
    } else if (action === 'set-input-type') {
      state.inputForm.type = btn.getAttribute('data-type');
      render();
    } else if (action === 'set-input-cat') {
      state.inputForm.category = btn.getAttribute('data-cat');
      state.inputForm.subCategory = '';
      state.inputForm.linkedReserveTouched = false;
      render();
    } else if (action === 'set-input-sub') {
      const sub = btn.getAttribute('data-sub');
      state.inputForm.subCategory = state.inputForm.subCategory === sub ? '' : sub;
      state.inputForm.linkedReserveTouched = false;
      render();
    } else if (action === 'set-input-from') {
      state.inputForm.fromAccountId = btn.getAttribute('data-id');
      render();
    } else if (action === 'set-input-to') {
      state.inputForm.toAccountId = btn.getAttribute('data-id');
      render();
    } else if (action === 'add-quick-amount') {
      const cur = Number(state.inputForm.amount) || 0;
      state.inputForm.amount = String(cur + Number(btn.getAttribute('data-val')));
      render();
    } else if (action === 'toggle-inline-subcat') {
      state.inputForm.showInlineSubAdd = !state.inputForm.showInlineSubAdd;
      state.inputForm.newSubCatDraft = '';
      render();
      if (state.inputForm.showInlineSubAdd) {
        const inp = document.getElementById('kf-inline-subcat-input');
        if (inp) inp.focus();
      }
    } else if (action === 'save-inline-subcat') {
      const inp = document.getElementById('kf-inline-subcat-input');
      const newName = String((inp ? inp.value : state.inputForm.newSubCatDraft) || '').trim();
      if (!newName) {
        showToast('小項目名を入力してください');
        return;
      }
      const targetCatName = state.inputForm.category;
      const targetType = state.inputForm.type === 'income' ? 'income' : 'expense';
      let duplicated = false;
      const nextGroups = (state.store.categoryGroups || []).map(function (cg) {
        if (cg.name !== targetCatName || (cg.type || 'expense') !== targetType) return cg;
        const subs = Array.isArray(cg.subCategories) ? cg.subCategories.slice() : [];
        if (subs.some(function (s) { return s && s.name === newName; })) {
          duplicated = true;
          return cg;
        }
        subs.push({ id: 'sub-' + Date.now() + '-' + Math.floor(Math.random() * 1000), name: newName, minorTags: [] });
        return Object.assign({}, cg, { subCategories: subs });
      });
      state.inputForm.subCategory = newName;
      state.inputForm.showInlineSubAdd = false;
      state.inputForm.newSubCatDraft = '';
      if (duplicated) {
        render();
        showToast('「' + newName + '」を選択しました');
      } else {
        const nextStore = Object.assign({}, state.store, { categoryGroups: nextGroups });
        commitStore(nextStore, '小項目「' + newName + '」を追加して選択しました');
      }
    } else if (action === 'clear-amount') {
      state.inputForm.amount = '';
      render();
    } else if (action === 'close-modal') {
      closeModalCleanly();
    } else if (action === 'open-modal') {
      state.modal = { type: btn.getAttribute('data-modal') };
      pushNavState();
      render();
    } else if (action === 'open-annual-modal') {
      const yr = Number(String(state.selectedMonth || '').slice(0, 4)) || Number(CardBilling.todayYMD().slice(0, 4));
      state.selectedYear = yr;
      state.modal = { type: 'annual-summary' };
      pushNavState();
      render();
    } else if (action === 'jump-month') {
      const mKey = btn.getAttribute('data-month');
      if (mKey) {
        state.selectedMonth = mKey;
        state.activeTab = 'ledger';
        state.modal = null;
        pushNavState();
        render();
      }
    } else if (action === 'open-account-modal') {
      state.modal = {
        type: 'account',
        data: {
          id: btn.getAttribute('data-accid') || '',
          accType: btn.getAttribute('data-acctype') || 'bank'
        }
      };
      pushNavState();
      render();
    } else if (action === 'open-card-modal') {
      state.modal = {
        type: 'card',
        data: { id: btn.getAttribute('data-cardid') || '' }
      };
      pushNavState();
      render();
    } else if (action === 'open-friday-modal') {
      state.modal = {
        type: 'friday-snapshot',
        data: { snapId: btn.getAttribute('data-snapid') || '' }
      };
      pushNavState();
      render();
    } else if (action === 'open-inv-account-modal') {
      state.modal = {
        type: 'inv-account',
        data: {
          invId: btn.getAttribute('data-invid') || '',
          group: btn.getAttribute('data-group') || 'nisa'
        }
      };
      pushNavState();
      render();
    } else if (action === 'open-loan-modal') {
      state.modal = { type: 'loan-edit', data: { loanId: btn.getAttribute('data-loanid') || '' } };
      pushNavState();
      render();
    } else if (action === 'open-loan-prepay-modal') {
      state.modal = { type: 'loan-prepay', data: { loanId: btn.getAttribute('data-loanid') || '' } };
      pushNavState();
      render();
    } else if (action === 'open-charge-modal') {
      state.modal = { type: 'emoney-charge', data: { accId: btn.getAttribute('data-accid') || '' } };
      pushNavState();
      render();
    } else if (action === 'add-charge-quick') {
      const el = document.getElementById('kf-charge-amt');
      if (el) {
        el.value = String((Number(el.value) || 0) + Number(btn.getAttribute('data-val')));
      }
    } else if (action === 'set-acc-reflect') {
      const val = btn.getAttribute('data-val') === '1' ? '1' : '0';
      const hidden = document.getElementById('kf-acc-reflect-val');
      if (hidden) hidden.value = val;
      const seg = document.getElementById('kf-acc-reflect-seg');
      if (seg) {
        seg.querySelectorAll('button').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-val') === val);
        });
      }
      const fields = document.getElementById('kf-acc-reflect-fields');
      if (fields) fields.style.display = val === '1' ? 'block' : 'none';
      const hint = document.getElementById('kf-acc-reflect-hint');
      if (hint) {
        hint.textContent = val === '1'
          ? '残高の差額を「支出（減った分）」または「収入（増えた分）」として明細・月間/年間収支に記録します。'
          : '残高のみ書き換えます（明細・今月の収支・年間合計には反映しません）。';
      }
    } else if (action === 'set-card-reflect') {
      const val = btn.getAttribute('data-val') === '0' ? '0' : '1';
      const hidden = document.getElementById('kf-card-reflect-val');
      if (hidden) hidden.value = val;
      const seg = document.getElementById('kf-card-reflect-seg');
      if (seg) {
        seg.querySelectorAll('button').forEach(function (b) {
          b.classList.toggle('active', b.getAttribute('data-val') === val);
        });
      }
      const hint = document.getElementById('kf-card-reflect-hint');
      if (hint) {
        hint.textContent = val === '1'
          ? '差額を明細・月間/年間収支にも反映します。金額を書き換えて下の「保存する」を押してください。'
          : 'カード請求額・引落額のみ修正します（今月の支出や年間収支には計上しません）。';
      }
    } else if (action === 'open-reserve-spend-modal') {
      state.modal = { type: 'reserve-spend', data: { accId: btn.getAttribute('data-accid') || '' } };
      pushNavState();
      render();
    } else if (action === 'open-tx-modal') {
      state.modal = { type: 'tx-edit', data: { txId: btn.getAttribute('data-txid') } };
      pushNavState();
      render();
    } else if (action === 'open-fixed-edit') {
      state.modal = { type: 'fixed-edit', data: { ruleId: btn.getAttribute('data-ruleid') || '' } };
      pushNavState();
      render();
    } else if (action === 'open-ai-input') {
      state.modal = { type: 'ai-input' };
      pushNavState();
      render();
    } else if (action === 'open-gas-modal') {
      if (typeof window.openKakeiGasSyncModal === 'function') {
        armHomeHistoryEntry();
        try {
          navSeq++;
          window.history.pushState({ kfApp: true, kfSeq: navSeq, snap: makeNavSnapshot(), gasModal: true }, '', '#/gas');
        } catch (err) {}
        window.openKakeiGasSyncModal();
      } else {
        showToast('レシート自動反映モジュールを読み込み中です');
      }
    } else if (action === 'fill-input') {
      const target = document.getElementById(btn.getAttribute('data-target'));
      if (target) target.value = btn.getAttribute('data-val');
    } else if (action === 'apply-delta') {
      const target = document.getElementById(btn.getAttribute('data-target'));
      if (!target) return;
      const cur = Number(target.value) || 0;
      const deltaStr = window.prompt('前回（' + yen(cur) + '）からの増減額を入力してください（例: 2500 または -1200）', '');
      if (deltaStr === null || deltaStr.trim() === '') return;
      const delta = Number(deltaStr.replace(/,/g, ''));
      if (isNaN(delta)) {
        showToast('数値を入力してください');
        return;
      }
      target.value = String(Math.max(0, Math.round(cur + delta)));
    } else if (action === 'manual-card-settle') {
      const cardId = btn.getAttribute('data-cardid');
      const card = getAccountById(cardId);
      if (!card) return;
      const s = CardBilling.getCardSummary(card, state.store.transactions, CardBilling.todayYMD());
      if (s.closedTotalAmount <= 0) {
        showToast('締め日までの確定分は ¥0 です（締め日以降の利用額は次回に繰り越されます）');
        return;
      }
      const bank = getAccountById(card.linkedBankAccountId);
      const ok = window.confirm(
        card.name + ' の締め日までの確定分 ' + yen(s.closedTotalAmount) + ' を\n' +
        (bank ? bank.name : '銀行口座') + ' から引き落とし、確定分のみリセットしますか？\n' +
        '（※締め日以降の利用額 ' + yen(s.postClosingAmount) + ' は残ります）'
      );
      if (!ok) return;
      const res = CardBilling.processCardWithdrawals(state.store, CardBilling.todayYMD(), { manualCardId: cardId });
      if (res.settlements.length > 0) {
        commitStore(res.store, '💳 ' + card.name + ' の確定分 ' + yen(s.closedTotalAmount) + ' を引き落としました');
      } else {
        showToast('引き落とし対象の銀行口座が見つかりません');
      }
    } else if (action === 'delete-account') {
      const id = btn.getAttribute('data-id');
      const acc = getAccountById(id);
      if (!acc || !window.confirm('「' + acc.name + '」を削除しますか？')) return;
      const remaining = state.store.accounts.filter(function (a) { return a.id !== id; });
      const fallbackBank = remaining.find(function (a) { return a.type === 'bank'; });
      const fallbackBankId = fallbackBank ? fallbackBank.id : '';
      // Clean up dangling references on cards, reserves, e-money, and recurring rules
      const cleanedAccounts = remaining.map(function (a) {
        let nextAcc = a;
        if (nextAcc.linkedBankAccountId === id) {
          nextAcc = Object.assign({}, nextAcc, { linkedBankAccountId: a.type === 'credit_card' ? fallbackBankId : '' });
        }
        if (nextAcc.chargeSourceAccountId === id) {
          nextAcc = Object.assign({}, nextAcc, { chargeSourceAccountId: '' });
        }
        return nextAcc;
      });
      const cleanedRules = (state.store.recurringRules || []).map(function (r) {
        if (r.fromAccountId === id) return Object.assign({}, r, { fromAccountId: fallbackBankId });
        if (r.toReserveAccountId === id) return Object.assign({}, r, { toReserveAccountId: undefined });
        return r;
      });
      state.modal = null;
      commitStore(
        Object.assign({}, state.store, { accounts: cleanedAccounts, recurringRules: cleanedRules }),
        '「' + acc.name + '」を削除しました'
      );
    } else if (action === 'delete-friday-snap') {
      const id = btn.getAttribute('data-id');
      if (!window.confirm('この金曜記録を削除しますか？')) return;
      const next = Investments.deleteWeeklySnapshot(state.store, id);
      state.modal = null;
      commitStore(next, '金曜記録を削除しました');
    } else if (action === 'delete-inv-account') {
      const id = btn.getAttribute('data-id');
      const curList = Investments.normalizeInvestmentAccounts(state.store);
      const target = curList.find(function (a) { return a.id === id; });
      if (!target || !window.confirm('「' + target.name + '」を削除しますか？')) return;
      const nextList = curList.filter(function (a) { return a.id !== id; });
      state.modal = null;
      commitStore(Object.assign({}, state.store, { investmentAccounts: nextList }), '「' + target.name + '」を削除しました');
    } else if (action === 'delete-loan') {
      const id = btn.getAttribute('data-id');
      if (!window.confirm('このローンを削除しますか？')) return;
      state.modal = null;
      commitStore(Loans.deleteLoan(state.store, id), 'ローンを削除しました');
    } else if (action === 'undo-loan-prepay') {
      const loanId = btn.getAttribute('data-loanid');
      const prepayId = btn.getAttribute('data-prepayid');
      if (!window.confirm('この繰り上げ返済を取り消して残高を元に戻しますか？')) return;
      const next = Loans.removePrepayment(state.store, loanId, prepayId, StoreAPI.applyTransactionToAccounts);
      commitStore(next, '繰り上げ返済を取り消しました');
    } else if (action === 'delete-tx') {
      const id = btn.getAttribute('data-id');
      const tx = (state.store.transactions || []).find(function (t) { return t.id === id; });
      if (!tx || !window.confirm('この明細を削除しますか？')) return;
      // If deleting a loan prepayment transaction, keep loan prepayment history in sync
      if (tx.loanId && tx.loanPrepaymentId) {
        const next = Loans.removePrepayment(state.store, tx.loanId, tx.loanPrepaymentId, StoreAPI.applyTransactionToAccounts);
        state.modal = null;
        commitStore(next, '繰り上げ返済明細を削除しました');
        return;
      }

      const today = CardBilling.todayYMD();
      let nextAccounts = state.store.accounts.slice();
      let nextTxs = state.store.transactions.filter(function (t) { return t.id !== id; });
      let nextSettlements = Array.isArray(state.store.cardSettlements) ? state.store.cardSettlements.slice() : [];

      // Case 1: Deleting a card-withdrawal transfer -> undo the settlement completely!
      if (tx.type === 'transfer' && tx.cardCycleKey && tx.toAccountId) {
        const cardId = tx.toAccountId;
        const cycleKey = tx.cardCycleKey;
        // Refund bank balance
        nextAccounts = StoreAPI.applyTransactionToAccounts(nextAccounts, tx, -1);
        // Unmark settledCycleKey on all card txs belonging to this cycle
        nextTxs = nextTxs.map(function (t) {
          if (t.settledCycleKey === cycleKey && (t.fromAccountId === cardId || t.linkedBankAccountId === cardId)) {
            const copy = Object.assign({}, t);
            delete copy.settledCycleKey;
            delete copy.settledAt;
            return copy;
          }
          return t;
        });
        // Remove cycleKey from card.settledCycles
        nextAccounts = nextAccounts.map(function (a) {
          if (a.id !== cardId) return a;
          return Object.assign({}, a, {
            settledCycles: (Array.isArray(a.settledCycles) ? a.settledCycles : []).filter(function (ck) { return ck !== cycleKey; })
          });
        });
        nextSettlements = nextSettlements.filter(function (s) {
          return !(s.cardId === cardId && s.closingDate === cycleKey);
        });
      } else if (tx.settledCycleKey) {
        // Case 2: Deleting an ALREADY-SETTLED card expense -> reverse reserve (if any) AND refund card's linked bank!
        const cardId = (getAccountById(tx.fromAccountId) && getAccountById(tx.fromAccountId).type === 'credit_card')
          ? tx.fromAccountId
          : (tx.linkedBankAccountId && getAccountById(tx.linkedBankAccountId) && getAccountById(tx.linkedBankAccountId).type === 'credit_card' ? tx.linkedBankAccountId : '');
        const cardObj = cardId ? nextAccounts.find(function (a) { return a.id === cardId; }) : null;
        const linkedBankId = cardObj ? cardObj.linkedBankAccountId : '';
        nextAccounts = StoreAPI.applyTransactionToAccounts(nextAccounts, tx, -1);
        if (linkedBankId) {
          const refundAmt = Number(tx.amount) || 0;
          nextAccounts = nextAccounts.map(function (a) {
            return a.id === linkedBankId ? Object.assign({}, a, { balance: (Number(a.balance) || 0) + refundAmt }) : a;
          });
        }
      } else {
        // Case 3: Normal unsettled transaction
        if (tx.appliedToAccounts !== false) {
          nextAccounts = StoreAPI.applyTransactionToAccounts(nextAccounts, tx, -1);
        }
      }

      // Sync credit card balances accurately
      nextAccounts = nextAccounts.map(function (a) {
        if (a.type === 'credit_card') {
          return Object.assign({}, a, {
            balance: CardBilling.getCardSummary(a, nextTxs, today).totalUnsettled
          });
        }
        return a;
      });
      state.modal = null;
      commitStore(
        Object.assign({}, state.store, { accounts: nextAccounts, transactions: nextTxs, cardSettlements: nextSettlements }),
        tx.type === 'transfer' && tx.cardCycleKey ? 'カード引落を取り消し、銀行残高とカード未精算額を戻しました' : '明細を削除しました'
      );
    } else if (action === 'delete-fixed') {
      const id = btn.getAttribute('data-id');
      if (!window.confirm('この固定費ルールを削除しますか？')) return;
      const next = Object.assign({}, state.store, {
        recurringRules: (state.store.recurringRules || []).filter(function (r) { return r.id !== id; })
      });
      state.modal = { type: 'fixed-list' };
      commitStore(next, '固定費を削除しました');
    } else if (action === 'delete-cat') {
      const id = btn.getAttribute('data-id');
      if (!window.confirm('このカテゴリを削除しますか？')) return;
      const next = Object.assign({}, state.store, {
        categoryGroups: (state.store.categoryGroups || []).filter(function (c) { return c.id !== id; })
      });
      state.modal = { type: 'categories' };
      commitStore(next, 'カテゴリを削除しました');
    } else if (action === 'toggle-voice') {
      toggleVoiceInput(btn.getAttribute('data-target') || 'input');
    } else if (action === 'open-cat-edit') {
      const catId = btn.getAttribute('data-catid');
      state.modal = { type: 'cat-edit', data: { catId: catId } };
      pushNavState();
      render();
    } else if (action === 'back-to-cats') {
      state.modal = { type: 'categories' };
      render();
    } else if (action === 'pick-emoji') {
      const em = btn.getAttribute('data-emoji') || '🏷️';
      const targetId = btn.getAttribute('data-target');
      const targetEl = targetId ? document.getElementById(targetId) : null;
      if (targetEl) targetEl.value = em;
      if (state.modal && state.modal.type === 'categories') {
        state.modal.data = Object.assign({}, state.modal.data || {}, { newEmoji: em });
      } else if (state.modal && state.modal.type === 'cat-edit') {
        state.modal.data = Object.assign({}, state.modal.data || {}, { draftIcon: em });
      }
      // Highlight selected emoji smoothly without losing typed category name
      const box = btn.closest('.kf-emoji-grid');
      if (box) {
        box.querySelectorAll('.kf-emoji-btn').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
      }
    } else if (action === 'save-subcat') {
      const catId = btn.getAttribute('data-catid');
      const subId = btn.getAttribute('data-subid');
      const inp = document.getElementById('kf-sub-inp-' + subId);
      const newName = inp ? String(inp.value || '').trim() : '';
      if (!newName) {
        showToast('小項目名を入力してください');
        return;
      }
      const nextCats = (state.store.categoryGroups || []).map(function (c) {
        if (c.id !== catId) return c;
        return Object.assign({}, c, {
          subCategories: (c.subCategories || []).map(function (sc) {
            return sc.id === subId ? Object.assign({}, sc, { name: newName }) : sc;
          })
        });
      });
      commitStore(Object.assign({}, state.store, { categoryGroups: nextCats }), '小項目を保存しました');
    } else if (action === 'delete-subcat') {
      const catId = btn.getAttribute('data-catid');
      const subId = btn.getAttribute('data-subid');
      if (!window.confirm('この小項目を削除しますか？')) return;
      const nextCats = (state.store.categoryGroups || []).map(function (c) {
        if (c.id !== catId) return c;
        return Object.assign({}, c, {
          subCategories: (c.subCategories || []).filter(function (sc) { return sc.id !== subId; })
        });
      });
      commitStore(Object.assign({}, state.store, { categoryGroups: nextCats }), '小項目を削除しました');
    } else if (action === 'confirm-reset-non-fixed') {
      const ok = window.confirm(
        '固定費（固定費ルールと固定費明細）だけを残して、収入・変動支出の明細をすべて消去します。よろしいですか？\n（※実行前の状態は自動バックアップに保存されます）'
      );
      if (!ok) return;
      StoreAPI.saveAutoBackupSnapshot(state.store, undefined, 'リセット前の自動保存');
      const res = StoreAPI.resetNonFixedTransactions(state.store, CardBilling.todayYMD());
      commitStore(res.store, '固定費以外の ' + res.removedCount + '件 をリセットしました');
    } else if (action === 'dismiss-starter-welcome') {
      commitSettings(Object.assign({}, state.settings, { starterWelcomeDismissed: true }));
    } else if (action === 'toggle-summary-acc') {
      if (state.summaryReorderMode) return;
      const secKey = btn.getAttribute('data-seckey');
      if (!secKey) return;
      const curUi = getUiPrefs();
      const nextOpen = Object.assign({}, curUi.summaryOpen);
      nextOpen[secKey] = !curUi.summaryOpen[secKey];
      saveSummaryUiPrefs({ summaryOpen: nextOpen });
    } else if (action === 'toggle-summary-reorder') {
      state.summaryReorderMode = !state.summaryReorderMode;
      render();
    } else if (action === 'summary-expand-all') {
      const nextOpen = {};
      DEFAULT_SUMMARY_ORDER.forEach(function (k) { nextOpen[k] = true; });
      state.summaryReorderMode = false;
      saveSummaryUiPrefs({ summaryOpen: nextOpen });
    } else if (action === 'summary-collapse-all') {
      const nextOpen = {};
      DEFAULT_SUMMARY_ORDER.forEach(function (k) { nextOpen[k] = false; });
      state.summaryReorderMode = false;
      saveSummaryUiPrefs({ summaryOpen: nextOpen });
    } else if (action === 'move-summary-sec') {
      const secKey = btn.getAttribute('data-seckey');
      const dir = Number(btn.getAttribute('data-dir')) || 0;
      if (!secKey || !dir) return;
      const curUi = getUiPrefs();
      const order = curUi.summaryOrder.slice();
      // 現在画面に表示されている項目同士で直感的に入れ替え
      const domButtons = Array.from(document.querySelectorAll('.kf-acc-head-btn[data-seckey]'));
      const visKeys = domButtons.map(function (el) { return el.getAttribute('data-seckey'); }).filter(Boolean);
      const visIdx = visKeys.indexOf(secKey);
      const swapIdx = visIdx + dir;
      if (visIdx < 0 || swapIdx < 0 || swapIdx >= visKeys.length) return;
      const otherKey = visKeys[swapIdx];
      const a = order.indexOf(secKey);
      const b = order.indexOf(otherKey);
      if (a < 0 || b < 0) return;
      order[a] = otherKey;
      order[b] = secKey;
      saveSummaryUiPrefs({ summaryOrder: order });
    } else if (action === 'restore-auto-backup') {
      const bakId = btn.getAttribute('data-bakid');
      const list = StoreAPI.listAutoBackups();
      const target = list.find(function (b) { return b.id === bakId; });
      if (!target || !target.store) return;
      if (!window.confirm('「' + (target.label || '自動保存') + '」時点のデータに復元しますか？\n（※現在の状態も復元前ポイントとして保存されます）')) return;
      StoreAPI.saveAutoBackupSnapshot(state.store, undefined, '自動復元前の退避');
      const normalized = StoreAPI.normalizeImportedStore(target.store, CardBilling.todayYMD());
      state.modal = null;
      commitStore(normalized, '自動バックアップから復元しました');
    } else if (action === 'copy-share-url') {
      const urlInput = document.getElementById('kf-share-url-input');
      const shareUrl = urlInput ? urlInput.value : 'https://rokiwo.github.io/kakeiflow/?mode=starter';
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(shareUrl).then(function () {
          showToast('🔗 友達用URLをコピーしました');
        }).catch(function () {
          if (urlInput) { urlInput.select(); document.execCommand('copy'); }
          showToast('🔗 友達用URLをコピーしました');
        });
      } else {
        if (urlInput) { urlInput.select(); try { document.execCommand('copy'); } catch (err) {} }
        showToast('🔗 友達用URLをコピーしました');
      }
    } else if (action === 'export-csv') {
      exportCSV();
    } else if (action === 'export-json') {
      exportJSON();
    } else if (action === 'share-json') {
      shareJSONBackup();
    }
  }

  function handleSubmit(e) {
    const form = e.target;
    if (!form || typeof form.getAttribute !== 'function') return;
    const formId = form.getAttribute('id');
    if (!formId) return;
    e.preventDefault();

    if (formId === 'kf-input-form') {
      const f = state.inputForm;
      const amt = Math.round(Number(f.amount) || 0);
      if (amt <= 0) {
        showToast('金額を入力してください');
        return;
      }
      const fromAccObj = f.type === 'expense' ? getAccountById(f.fromAccountId) : null;
      const autoMatchedRes = (f.type === 'expense' && !(fromAccObj && fromAccObj.type === 'reserve'))
        ? findAutoMatchingReserve(f.category, f.subCategory, f.description)
        : null;
      const chosenLinkedResId = (f.type === 'expense' && !(fromAccObj && fromAccObj.type === 'reserve'))
        ? (f.linkedReserveTouched ? f.linkedReserveId : (autoMatchedRes ? autoMatchedRes.id : ''))
        : '';

      let finalFromId = f.type === 'income' ? undefined : f.fromAccountId;
      let reserveLinkedTarget = undefined;

      if (f.type === 'expense') {
        if (chosenLinkedResId) {
          // User paid with Card/Bank/Cash AND linked a reserve -> reserve decreases AND card/bank linked!
          finalFromId = chosenLinkedResId;
          reserveLinkedTarget = f.fromAccountId || '';
        } else if (fromAccObj && fromAccObj.type === 'reserve' && !StoreAPI.isExternalInvestmentReserve(fromAccObj.id)) {
          reserveLinkedTarget = fromAccObj.linkedBankAccountId || '';
        }
      }

      const tx = {
        id: 'tx-man-' + Date.now(),
        type: f.type,
        date: f.date || CardBilling.todayYMD(),
        amount: amt,
        fromAccountId: finalFromId,
        toAccountId: f.type === 'expense' ? undefined : f.toAccountId,
        linkedBankAccountId: reserveLinkedTarget,
        category: f.type === 'transfer' ? '振替・資金移動' : f.category,
        subCategory: f.subCategory || '',
        description: (f.description || '').trim() || (f.type === 'transfer' ? '振替' : f.category),
        source: 'manual',
        createdAt: new Date().toISOString()
      };

      let nextAccounts = StoreAPI.applyTransactionToAccounts(state.store.accounts, tx, 1);
      const nextTxs = [tx].concat(state.store.transactions || []);
      let nextStore = Object.assign({}, state.store, { accounts: nextAccounts, transactions: nextTxs });

      // Run card billing sync (handles if user entered a past-cycle card expense)
      const cardRes = CardBilling.processCardWithdrawals(nextStore, CardBilling.todayYMD());
      nextStore = cardRes.store;

      state.inputForm.amount = '';
      state.inputForm.description = '';
      state.inputForm.subCategory = '';
      state.inputForm.fromAccountId = getDefaultFromAccountId();
      state.inputForm.toAccountId = getDefaultBankId();
      state.inputForm.linkedReserveId = '';
      state.inputForm.linkedReserveTouched = false;
      state.voice.transcript = '';
      state.selectedMonth = tx.date.slice(0, 7);
      state.activeTab = 'home';

      let msg = yen(amt) + ' を記帳しました';
      if (reserveLinkedTarget) {
        const lb = getAccountById(reserveLinkedTarget);
        const resAcc = getAccountById(finalFromId);
        if (lb && lb.type === 'credit_card') {
          msg = (resAcc ? resAcc.name + 'から減算＆' : '') + lb.name + 'に加算しました（' + yen(amt) + '）';
        } else if (lb) {
          msg += '（' + lb.name + 'からも連動引落）';
        }
      } else if (cardRes.settlements.length > 0) {
        msg += '（カード引落も自動反映）';
      }
      commitStore(nextStore, msg);
    }

    else if (formId === 'kf-modal-account-form') {
      const fd = new FormData(form);
      const id = String(fd.get('id') || '');
      const type = String(fd.get('type') || 'bank');
      const name = String(fd.get('name') || '').trim();
      const balance = Math.round(Number(fd.get('balance')) || 0);
      if (!name) return;

      const iconMap = { bank: '🏦', cash: '👛', emoney: '📱', reserve: '🐖' };
      const colorMap = { bank: '#059669', cash: '#2563EB', emoney: '#0284C7', reserve: '#64748B' };
      const extraPatch = type === 'reserve'
        ? {
            linkedBankAccountId: String(fd.get('linkedBankAccountId') || ''),
            deductBankOnDeposit: fd.get('deductBankOnDeposit') === 'on',
            autoMatchCategory: String(fd.get('autoMatchCategory') || '').trim(),
            autoMatchKeyword: String(fd.get('autoMatchKeyword') || '').trim()
          }
        : type === 'emoney'
          ? { chargeSourceAccountId: String(fd.get('chargeSourceAccountId') || '') }
          : {};

      let nextAccounts;
      let nextTxs = state.store.transactions || [];
      let toastMsg = '「' + name + '」を保存しました';

      if (id) {
        const existingAcc = getAccountById(id);
        const reflectInBudget = fd.get('reflectInBudget') === '1';
        const oldBalance = existingAcc ? Math.round(Number(existingAcc.balance) || 0) : balance;
        const diff = balance - oldBalance;

        if (existingAcc && reflectInBudget && diff !== 0) {
          const adjTx = StoreAPI.createBalanceAdjustmentTx(
            Object.assign({}, existingAcc, { name: name }),
            oldBalance,
            balance,
            {
              date: String(fd.get('adjustDate') || CardBilling.todayYMD()),
              category: String(fd.get('adjustCategory') || '残高調整'),
              description: String(fd.get('adjustMemo') || '').trim()
            }
          );
          nextAccounts = state.store.accounts.map(function (a) {
            return a.id === id ? Object.assign({}, a, { name: name, balance: oldBalance }, extraPatch) : a;
          });
          if (adjTx) {
            nextAccounts = StoreAPI.applyTransactionToAccounts(nextAccounts, adjTx, 1);
            nextTxs = [adjTx].concat(nextTxs);
            toastMsg = '「' + name + '」を調整し、家計簿に' + (diff < 0 ? '支出 ' : '収入 ') + yen(Math.abs(diff)) + ' を反映しました';
          }
        } else {
          nextAccounts = state.store.accounts.map(function (a) {
            return a.id === id ? Object.assign({}, a, { name: name, balance: balance }, extraPatch) : a;
          });
          if (existingAcc && diff !== 0) {
            toastMsg = '「' + name + '」の残高のみ更新しました（家計簿には未反映）';
          }
        }
      } else {
        const newAcc = Object.assign({
          id: 'acc-' + type + '-' + Date.now(),
          name: name,
          type: type,
          icon: iconMap[type] || '🏦',
          balance: balance,
          color: colorMap[type] || '#059669'
        }, extraPatch);
        nextAccounts = state.store.accounts.concat([newAcc]);
      }
      state.modal = null;
      commitStore(Object.assign({}, state.store, { accounts: nextAccounts, transactions: nextTxs }), toastMsg);
    }

    else if (formId === 'kf-modal-charge-form') {
      const fd = new FormData(form);
      const toAccountId = String(fd.get('toAccountId') || '');
      const fromAccountId = String(fd.get('fromAccountId') || '');
      const amt = Math.max(0, Math.round(Number(fd.get('amount')) || 0));
      const date = String(fd.get('date') || CardBilling.todayYMD());
      const toAcc = getAccountById(toAccountId);
      const fromAcc = getAccountById(fromAccountId);
      if (!toAcc || !fromAcc || amt <= 0) return;

      const tx = {
        id: 'tx-charge-' + Date.now(),
        type: 'transfer',
        date: date,
        amount: amt,
        fromAccountId: fromAccountId,
        toAccountId: toAccountId,
        category: 'チャージ',
        subCategory: '電子マネーチャージ',
        description: toAcc.name + ' チャージ（' + fromAcc.name + 'より）',
        excludeFromBudget: true,
        source: 'manual',
        createdAt: new Date().toISOString()
      };

      // Also remember the chosen charge source as default if none was set yet
      let nextAccounts = StoreAPI.applyTransactionToAccounts(state.store.accounts, tx, 1).map(function (a) {
        if (a.id === toAccountId && !a.chargeSourceAccountId) {
          return Object.assign({}, a, { chargeSourceAccountId: fromAccountId });
        }
        return a;
      });
      const nextTxs = [tx].concat(state.store.transactions || []);
      let nextStore = Object.assign({}, state.store, { accounts: nextAccounts, transactions: nextTxs });
      nextStore = CardBilling.processCardWithdrawals(nextStore, CardBilling.todayYMD()).store;

      state.modal = null;
      commitStore(
        nextStore,
        '⚡ ' + fromAcc.name + ' → ' + toAcc.name + ' へ ' + yen(amt) + ' チャージしました'
      );
    }

    else if (formId === 'kf-modal-reserve-spend-form') {
      const fd = new FormData(form);
      const reserveId = String(fd.get('reserveId') || '');
      const reserve = getAccountById(reserveId);
      const amt = Math.max(0, Math.round(Number(fd.get('amount')) || 0));
      if (!reserve || amt <= 0) return;

      const linkedBankAccountId = String(fd.get('linkedBankAccountId') || '');
      const date = String(fd.get('date') || CardBilling.todayYMD());
      const category = String(fd.get('category') || reserve.defaultCategory || 'その他');
      const description = String(fd.get('description') || '').trim() || (reserve.name + 'より支払');

      const tx = {
        id: 'tx-res-use-' + Date.now(),
        type: 'expense',
        date: date,
        amount: amt,
        fromAccountId: reserveId,
        linkedBankAccountId: linkedBankAccountId,
        category: category,
        description: description,
        source: 'manual',
        createdAt: new Date().toISOString()
      };
      const nextAccounts = StoreAPI.applyTransactionToAccounts(state.store.accounts, tx, 1);
      const nextTxs = [tx].concat(state.store.transactions || []);
      let nextStore = Object.assign({}, state.store, { accounts: nextAccounts, transactions: nextTxs });
      nextStore = CardBilling.processCardWithdrawals(nextStore, CardBilling.todayYMD()).store;
      const lb = linkedBankAccountId ? getAccountById(linkedBankAccountId) : null;
      const toastMsg = lb
        ? (lb.type === 'credit_card'
            ? '💳 ' + reserve.name + ' から ' + yen(amt) + ' を減算し、' + lb.name + ' の利用額に加算しました'
            : '💸 ' + reserve.name + '＆' + lb.name + ' から ' + yen(amt) + ' を差し引きました')
        : '💸 ' + reserve.name + ' から ' + yen(amt) + ' を差し引きました';
      state.modal = null;
      commitStore(nextStore, toastMsg);
    }

    else if (formId === 'kf-modal-loan-form') {
      const fd = new FormData(form);
      const nextStore = Loans.upsertLoan(state.store, {
        id: String(fd.get('id') || ''),
        name: String(fd.get('name') || '').trim(),
        currentRemaining: Number(fd.get('currentRemaining')) || 0,
        linkedRuleId: String(fd.get('linkedRuleId') || '')
      });
      state.modal = null;
      commitStore(nextStore, '🏠 ローン設定を保存しました');
    }

    else if (formId === 'kf-modal-loan-prepay-form') {
      const fd = new FormData(form);
      const loanId = String(fd.get('loanId') || '');
      const amt = Math.max(0, Math.round(Number(fd.get('amount')) || 0));
      const fromAccountId = String(fd.get('fromAccountId') || '');
      if (!loanId || amt <= 0) return;
      const nextStore = Loans.addPrepayment(
        state.store,
        {
          loanId: loanId,
          amount: amt,
          fromAccountId: fromAccountId,
          date: String(fd.get('date') || CardBilling.todayYMD()),
          memo: String(fd.get('memo') || '')
        },
        StoreAPI.applyTransactionToAccounts
      );
      const bank = fromAccountId ? getAccountById(fromAccountId) : null;
      state.modal = null;
      commitStore(
        nextStore,
        '⚡ ' + yen(amt) + ' を繰り上げ返済しました' + (bank ? '（' + bank.name + 'より引落）' : '')
      );
    }

    else if (formId === 'kf-modal-card-form') {
      const fd = new FormData(form);
      const id = String(fd.get('id') || '');
      const name = String(fd.get('name') || '').trim();
      const linkedBankAccountId = String(fd.get('linkedBankAccountId') || '');
      const closingDay = Number(fd.get('closingDay')) || 31;
      const paymentMonthOffset = Number(fd.get('paymentMonthOffset'));
      const paymentDay = Number(fd.get('paymentDay')) || 27;
      if (!name) return;

      const today = CardBilling.todayYMD();
      let nextAccounts = state.store.accounts.slice();
      let nextTxs = state.store.transactions.slice();
      let cardObj;

      if (id) {
        nextAccounts = nextAccounts.map(function (a) {
          if (a.id !== id) return a;
          cardObj = Object.assign({}, a, {
            name: name,
            linkedBankAccountId: linkedBankAccountId,
            closingDay: closingDay,
            paymentMonthOffset: isNaN(paymentMonthOffset) ? 1 : paymentMonthOffset,
            paymentDay: paymentDay
          });
          return cardObj;
        });

        // Apply billing adjustments for BOTH 確定分 and 今月分（締め日以降）at any day of month
        if (cardObj) {
          const curSum = CardBilling.getCardSummary(cardObj, nextTxs, today);
          const editClosedRaw = fd.get('editClosed');
          const editPostRaw = fd.get('editPost');
          const excludeCardAdjFromBudget = fd.get('cardReflectInBudget') === '0';

          if (editClosedRaw !== null && editClosedRaw !== '') {
            const targetClosed = Math.max(0, Math.round(Number(editClosedRaw) || 0));
            const diffClosed = targetClosed - curSum.closedTotalAmount;
            const targetClosedCycle =
              (curSum.billedGroups[0] && curSum.billedGroups[0].cycle) ||
              (curSum.dueGroups[0] && curSum.dueGroups[0].cycle) ||
              curSum.lastClosedCycle;
            const targetClosedDate = targetClosedCycle ? targetClosedCycle.closingDate : null;
            if (diffClosed !== 0 && targetClosedDate) {
              // If the cycle's paymentDate has already arrived/passed, keep it in billedGroups
              // (do not auto-withdraw immediately on save; user can settle via 「今すぐ確定分を引落」)
              if (targetClosedCycle.paymentDate <= today) {
                const sc = Array.isArray(cardObj.settledCycles) ? cardObj.settledCycles.slice() : [];
                if (sc.indexOf(targetClosedCycle.cycleKey) < 0) {
                  sc.push(targetClosedCycle.cycleKey);
                  cardObj.settledCycles = sc;
                }
              }
              nextTxs.unshift({
                id: 'tx-card-adj-closed-' + Date.now(),
                type: 'expense',
                date: targetClosedDate,
                amount: diffClosed,
                fromAccountId: cardObj.id,
                category: '残高調整',
                subCategory: '残高調整',
                description: name + ' 引落確定額の修正',
                excludeFromBudget: excludeCardAdjFromBudget,
                source: 'balance-adjust',
                createdAt: new Date().toISOString()
              });
            }
          }

          if (editPostRaw !== null && editPostRaw !== '') {
            const targetPost = Math.max(0, Math.round(Number(editPostRaw) || 0));
            const diffPost = targetPost - curSum.postClosingAmount;
            if (diffPost !== 0) {
              // On the closing day itself, date === lastClosedCycle.closingDate would fall into closed;
              // shift to closingDate + 1 day so 今月分 adjustment ALWAYS lands in currentOpenCycle.
              let postTargetDate = today;
              if (curSum.lastClosedCycle && today <= curSum.lastClosedCycle.closingDate) {
                const parts = curSum.lastClosedCycle.closingDate.split('-').map(Number);
                const dNext = new Date(parts[0], parts[1] - 1, parts[2] + 1);
                postTargetDate =
                  dNext.getFullYear() + '-' +
                  String(dNext.getMonth() + 1).padStart(2, '0') + '-' +
                  String(dNext.getDate()).padStart(2, '0');
              }
              nextTxs.unshift({
                id: 'tx-card-adj-post-' + (Date.now() + 1),
                type: 'expense',
                date: postTargetDate,
                amount: diffPost,
                fromAccountId: cardObj.id,
                category: '残高調整',
                subCategory: '残高調整',
                description: name + ' 今月利用額の修正',
                excludeFromBudget: excludeCardAdjFromBudget,
                source: 'balance-adjust',
                createdAt: new Date().toISOString()
              });
            }
          }
        }
      } else {
        const newId = 'acc-card-' + Date.now();
        cardObj = {
          id: newId,
          name: name,
          type: 'credit_card',
          icon: '💳',
          balance: 0,
          linkedBankAccountId: linkedBankAccountId,
          closingDay: closingDay,
          paymentMonthOffset: isNaN(paymentMonthOffset) ? 1 : paymentMonthOffset,
          paymentDay: paymentDay,
          settledCycles: [],
          color: '#F59E0B'
        };
        nextAccounts.push(cardObj);

        // Optional initial balances (properly dated to closed vs post-closing!)
        const initClosed = Math.max(0, Math.round(Number(fd.get('initialClosed')) || 0));
        const initPost = Math.max(0, Math.round(Number(fd.get('initialPost')) || 0));
        const previewSummary = CardBilling.getCardSummary(cardObj, [], today);

        if (initClosed > 0) {
          nextTxs.unshift({
            id: 'tx-card-init-closed-' + Date.now(),
            type: 'expense',
            date: previewSummary.lastClosedCycle.closingDate,
            amount: initClosed,
            fromAccountId: newId,
            category: '残高調整',
            subCategory: '残高調整',
            description: name + ' 初期確定残高',
            excludeFromBudget: true,
            source: 'balance-adjust',
            createdAt: new Date().toISOString()
          });
        }
        if (initPost > 0) {
          nextTxs.unshift({
            id: 'tx-card-init-post-' + (Date.now() + 1),
            type: 'expense',
            date: today,
            amount: initPost,
            fromAccountId: newId,
            category: '残高調整',
            subCategory: '残高調整',
            description: name + ' 締め日以降初期残高',
            excludeFromBudget: true,
            source: 'balance-adjust',
            createdAt: new Date().toISOString()
          });
        }
      }

      let nextStore = Object.assign({}, state.store, { accounts: nextAccounts, transactions: nextTxs });
      const res = CardBilling.processCardWithdrawals(nextStore, today);
      state.modal = null;
      commitStore(res.store, '💳 「' + name + '」を保存しました');
    }

    else if (formId === 'kf-modal-friday-form') {
      const fd = new FormData(form);
      const inv = Investments.getInvestmentSummary(state.store);
      const values = {};
      inv.accounts.forEach(function (acc) {
        const raw = fd.get('val_' + acc.id);
        if (raw !== null) {
          values[acc.id] = Number(raw) || 0;
        }
      });
      const nextStore = Investments.upsertWeeklySnapshot(state.store, {
        id: String(fd.get('id') || '') || undefined,
        date: String(fd.get('date') || ''),
        values: values,
        memo: String(fd.get('memo') || '')
      });
      state.modal = null;
      state.activeTab = 'accounts';
      state.accountsSubTab = 'invest';
      commitStore(nextStore, '📈 金曜日の資産金額を記録しました');
    }

    else if (formId === 'kf-modal-inv-account-form') {
      const fd = new FormData(form);
      const id = String(fd.get('id') || '');
      const group = String(fd.get('group') || 'nisa') === 'ideco' ? 'ideco' : 'nisa';
      const mode = String(fd.get('mode') || 'recurring') === 'lump' ? 'lump' : 'recurring';
      const name = String(fd.get('name') || '').trim();
      if (!name) return;
      const linkedRuleId = String(fd.get('linkedRuleId') || '');
      const totalYears = Math.max(0, Math.round(Number(fd.get('totalYears')) || 0));
      const totalRemMonths = Math.max(0, Math.min(11, Math.round(Number(fd.get('totalRemMonths')) || 0)));
      const inputTotalMonths = totalYears * 12 + totalRemMonths;
      const inputTotalPrincipal = Math.max(0, Math.round(Number(fd.get('totalPrincipal')) || 0));

      // Subtract already-executed fixed entries so the saved cumulative matches user input
      // EXACTLY (no double-counting current month!), while future months auto-increment!
      const execStats = Investments.getRuleExecutedStats(state.store, linkedRuleId);
      const pastMonthsOffset = inputTotalMonths - execStats.executedMonths;
      const pastPrincipalOffset = inputTotalPrincipal - execStats.executedPrincipal;

      const curList = Investments.normalizeInvestmentAccounts(state.store);
      let nextList;
      if (id) {
        nextList = curList.map(function (a) {
          if (a.id !== id) return a;
          return Object.assign({}, a, {
            name: name,
            group: group,
            mode: mode,
            linkedRuleId: linkedRuleId,
            pastMonthsOffset: pastMonthsOffset,
            pastPrincipalOffset: pastPrincipalOffset,
            icon: group === 'ideco' ? '🛡️' : (mode === 'lump' ? '💎' : '📈')
          });
        });
      } else {
        const newAcc = Investments.normalizeInvestmentAccount({
          id: 'inv-' + group + '-' + Date.now(),
          name: name,
          group: group,
          mode: mode,
          linkedRuleId: linkedRuleId,
          pastMonthsOffset: pastMonthsOffset,
          pastPrincipalOffset: pastPrincipalOffset
        }, curList.length);
        nextList = curList.concat([newAcc]);
      }
      state.modal = null;
      commitStore(Object.assign({}, state.store, { investmentAccounts: nextList }), '「' + name + '」を保存しました');
    }

    else if (formId === 'kf-modal-tx-form') {
      const fd = new FormData(form);
      const id = String(fd.get('id') || '');
      const oldTx = (state.store.transactions || []).find(function (t) { return t.id === id; });
      if (!oldTx) return;
      const parsedAmt = Math.round(Number(fd.get('amount')) || 0);
      const safeAmt = oldTx.amount < 0 ? parsedAmt : Math.max(0, parsedAmt);
      const newTx = Object.assign({}, oldTx, {
        date: String(fd.get('date') || oldTx.date),
        amount: safeAmt,
        description: String(fd.get('description') || '').trim(),
        category: fd.get('category') ? String(fd.get('category')) : oldTx.category,
        fromAccountId: fd.get('fromAccountId') ? String(fd.get('fromAccountId')) : oldTx.fromAccountId,
        toAccountId: fd.get('toAccountId') ? String(fd.get('toAccountId')) : oldTx.toAccountId,
        excludeFromBudget: oldTx.type === 'transfer' ? oldTx.excludeFromBudget : (fd.get('excludeFromBudget') === 'on')
      });
      const oldCardId = (getAccountById(oldTx.fromAccountId) && getAccountById(oldTx.fromAccountId).type === 'credit_card')
        ? oldTx.fromAccountId
        : (oldTx.linkedBankAccountId && getAccountById(oldTx.linkedBankAccountId) && getAccountById(oldTx.linkedBankAccountId).type === 'credit_card' ? oldTx.linkedBankAccountId : '');
      const newCardId = (getAccountById(newTx.fromAccountId) && getAccountById(newTx.fromAccountId).type === 'credit_card')
        ? newTx.fromAccountId
        : (newTx.linkedBankAccountId && getAccountById(newTx.linkedBankAccountId) && getAccountById(newTx.linkedBankAccountId).type === 'credit_card' ? newTx.linkedBankAccountId : '');

      let accs = state.store.accounts.slice();
      if (oldTx.appliedToAccounts !== false) {
        accs = StoreAPI.applyTransactionToAccounts(accs, oldTx, -1);
        accs = StoreAPI.applyTransactionToAccounts(accs, newTx, 1);
      }
      // If editing an ALREADY-SETTLED card expense:
      // - Same card: apply exact amount delta to linked bank
      // - Moved AWAY from that card (e.g. クレカ→現金/別口座): refund full old amount to old card's bank & clear settledCycleKey
      if (oldTx.settledCycleKey && oldCardId) {
        const oldCardObj = accs.find(function (a) { return a.id === oldCardId; });
        const oldLinkedBankId = oldCardObj ? oldCardObj.linkedBankAccountId : '';
        if (newCardId !== oldCardId) {
          if (oldLinkedBankId) {
            const refundAmt = Number(oldTx.amount) || 0;
            accs = accs.map(function (a) {
              return a.id === oldLinkedBankId ? Object.assign({}, a, { balance: (Number(a.balance) || 0) + refundAmt }) : a;
            });
          }
          delete newTx.settledCycleKey;
          delete newTx.settledAt;
        } else if (safeAmt !== (Number(oldTx.amount) || 0) && oldLinkedBankId) {
          const delta = safeAmt - (Number(oldTx.amount) || 0);
          accs = accs.map(function (a) {
            return a.id === oldLinkedBankId ? Object.assign({}, a, { balance: (Number(a.balance) || 0) - delta }) : a;
          });
        }
      }
      const txs = state.store.transactions.map(function (t) { return t.id === id ? newTx : t; });
      // Sync loan prepayment amount if editing a loan prepayment tx
      let loans = state.store.loans;
      if (oldTx.loanId && oldTx.loanPrepaymentId && Array.isArray(loans)) {
        loans = loans.map(function (l) {
          if (l.id !== oldTx.loanId) return l;
          return Object.assign({}, l, {
            prepayments: (l.prepayments || []).map(function (p) {
              return p.id === oldTx.loanPrepaymentId ? Object.assign({}, p, { amount: Math.max(0, safeAmt), date: newTx.date }) : p;
            })
          });
        });
      }
      const res = CardBilling.processCardWithdrawals(
        Object.assign({}, state.store, { accounts: accs, transactions: txs, loans: loans }),
        CardBilling.todayYMD()
      );
      state.modal = null;
      commitStore(res.store, '明細を更新しました');
    }

    else if (formId === 'kf-modal-fixed-form') {
      const fd = new FormData(form);
      const id = String(fd.get('id') || '');
      const ruleObj = {
        id: id || 'rec-' + Date.now(),
        name: String(fd.get('name') || '').trim(),
        amount: Math.max(0, Math.round(Number(fd.get('amount')) || 0)),
        dayOfMonth: Math.min(28, Math.max(1, Number(fd.get('dayOfMonth')) || 1)),
        category: String(fd.get('category') || 'その他'),
        subCategory: '',
        minorCategory: '',
        fromAccountId: String(fd.get('fromAccountId') || getDefaultBankId()),
        toReserveAccountId: String(fd.get('toReserveAccountId') || '') || undefined,
        lastExecutedMonth: '',
        isActive: fd.get('isActive') === 'on'
      };
      const existing = (state.store.recurringRules || []).find(function (r) { return r.id === id; });
      if (existing) ruleObj.lastExecutedMonth = existing.lastExecutedMonth || '';
      const nextRules = existing
        ? state.store.recurringRules.map(function (r) { return r.id === id ? ruleObj : r; })
        : (state.store.recurringRules || []).concat([ruleObj]);
      const curMonth = CardBilling.todayYMD().slice(0, 7);
      let nextAccounts = state.store.accounts.slice();
      const targetRes = ruleObj.toReserveAccountId ? getAccountById(ruleObj.toReserveAccountId) : null;
      const isResAlloc = Boolean(
        targetRes &&
        targetRes.type === 'reserve' &&
        !StoreAPI.isExternalInvestmentReserve(targetRes.id) &&
        targetRes.deductBankOnDeposit !== true
      );
      const nextTxs = existing
        ? (state.store.transactions || []).map(function (t) {
            if (t.recurringRuleId === id && String(t.date || '').startsWith(curMonth) && !t.settledCycleKey) {
              const updatedTx = Object.assign({}, t, {
                amount: ruleObj.amount,
                category: ruleObj.category,
                fromAccountId: ruleObj.fromAccountId,
                toAccountId: ruleObj.toReserveAccountId || undefined,
                reserveAllocation: isResAlloc,
                description: ruleObj.name
              });
              if (t.appliedToAccounts !== false) {
                nextAccounts = StoreAPI.applyTransactionToAccounts(nextAccounts, t, -1);
                nextAccounts = StoreAPI.applyTransactionToAccounts(nextAccounts, updatedTx, 1);
              }
              return updatedTx;
            }
            return t;
          })
        : state.store.transactions;
      const srcAcc = getAccountById(ruleObj.fromAccountId);
      if (ruleObj.toReserveAccountId && !StoreAPI.isExternalInvestmentReserve(ruleObj.toReserveAccountId) && srcAcc && srcAcc.type === 'bank') {
        nextAccounts = nextAccounts.map(function (a) {
          return a.id === ruleObj.toReserveAccountId ? Object.assign({}, a, { linkedBankAccountId: ruleObj.fromAccountId }) : a;
        });
      }
      let nextStore = Object.assign({}, state.store, { accounts: nextAccounts, recurringRules: nextRules, transactions: nextTxs });
      nextStore = CardBilling.processCardWithdrawals(nextStore, CardBilling.todayYMD()).store;
      state.modal = { type: 'fixed-list' };
      commitStore(nextStore, '固定費を保存しました');
    }

    else if (formId === 'kf-modal-budget-form') {
      const fd = new FormData(form);
      const b = Math.max(0, Math.round(Number(fd.get('monthlyBudget')) || 0));
      commitSettings(Object.assign({}, state.settings, { monthlyBudget: b }), '変動費予算を更新しました');
    }

    else if (formId === 'kf-modal-cat-form') {
      const fd = new FormData(form);
      const name = String(fd.get('name') || '').trim();
      const icon = String(fd.get('icon') || '🏷️').trim() || '🏷️';
      const catType = String(fd.get('catType') || 'expense') === 'income' ? 'income' : 'expense';
      if (!name) return;
      const nextCats = (state.store.categoryGroups || []).concat([
        {
          id: 'cat-' + Date.now(),
          name: name,
          type: catType,
          color: catType === 'income' ? '#059669' : '#64748B',
          icon: icon,
          subCategories: []
        }
      ]);
      if (state.modal && state.modal.data) state.modal.data.newEmoji = '🏷️';
      commitStore(Object.assign({}, state.store, { categoryGroups: nextCats }), '「' + icon + ' ' + name + '」を追加しました');
    }

    else if (formId === 'kf-modal-cat-edit-form') {
      const fd = new FormData(form);
      const id = String(fd.get('id') || '');
      const name = String(fd.get('name') || '').trim();
      const icon = String(fd.get('icon') || '🏷️').trim() || '🏷️';
      const catType = String(fd.get('catType') || 'expense') === 'income' ? 'income' : 'expense';
      if (!id || !name) return;
      const oldCat = (state.store.categoryGroups || []).find(function (c) { return c.id === id; });
      const nextCats = (state.store.categoryGroups || []).map(function (c) {
        return c.id === id ? Object.assign({}, c, { name: name, icon: icon, type: catType }) : c;
      });
      if (oldCat && state.inputForm.category === oldCat.name) {
        state.inputForm.category = name;
      }
      if (state.modal && state.modal.data) state.modal.data.draftIcon = icon;
      commitStore(Object.assign({}, state.store, { categoryGroups: nextCats }), '「' + icon + ' ' + name + '」を保存しました');
    }

    else if (formId === 'kf-modal-subcat-add-form') {
      const fd = new FormData(form);
      const catId = String(fd.get('catId') || '');
      const subName = String(fd.get('subName') || '').trim();
      if (!catId || !subName) return;
      const nextCats = (state.store.categoryGroups || []).map(function (c) {
        if (c.id !== catId) return c;
        const subs = Array.isArray(c.subCategories) ? c.subCategories.slice() : [];
        subs.push({ id: 'sub-' + Date.now(), name: subName, minorTags: [] });
        return Object.assign({}, c, { subCategories: subs });
      });
      commitStore(Object.assign({}, state.store, { categoryGroups: nextCats }), '小項目「' + subName + '」を追加しました');
    }

    else if (formId === 'kf-modal-ai-settings-form') {
      const fd = new FormData(form);
      const nextSettings = Object.assign({}, state.settings, {
        geminiApiKey: String(fd.get('geminiApiKey') || '').trim(),
        geminiModel: String(fd.get('geminiModel') || 'gemini-2.5-flash').trim() || 'gemini-2.5-flash'
      });
      state.modal = null;
      commitSettings(nextSettings, 'AI設定を保存しました');
    }

    else if (formId === 'kf-modal-ai-parse-form') {
      const fd = new FormData(form);
      runAiTextInput(String(fd.get('prompt') || '').trim());
    }

    else if (formId === 'kf-modal-ui-custom-form') {
      const fd = new FormData(form);
      const nextDefFrom = String(fd.get('defaultFromAccountId') || '');
      const nextDefTo = String(fd.get('defaultToAccountId') || '');
      const curUi = getUiPrefs();
      const nextUiPrefs = Object.assign({}, curUi, {
        showNisa: fd.get('showNisa') === 'on',
        showIdeco: fd.get('showIdeco') === 'on',
        showLoans: fd.get('showLoans') === 'on',
        showReserves: fd.get('showReserves') === 'on',
        showVoiceInput: fd.get('showVoiceInput') === 'on'
      });
      const nextSettings = Object.assign({}, state.settings, {
        defaultFromAccountId: nextDefFrom,
        defaultToAccountId: nextDefTo,
        uiPrefs: nextUiPrefs
      });
      state.settings = nextSettings;
      // Immediately apply newly saved defaults to the ＋記帳 form!
      state.inputForm.fromAccountId = getDefaultFromAccountId();
      state.inputForm.toAccountId = getDefaultBankId();
      state.modal = null;
      commitSettings(nextSettings, '🎨 表示・デフォルト支払い設定を保存しました');
    }

    else if (formId === 'kf-modal-start-date-form') {
      const fd = new FormData(form);
      const raw = String(fd.get('aggregationStartDate') || '').trim();
      const valid = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
      const nextStore = Object.assign({}, state.store, { aggregationStartDate: valid });
      state.modal = null;
      commitStore(
        nextStore,
        valid ? ('🗓️ 集計開始日を ' + fmtYmdJP(valid) + '〜 に設定しました') : '🗓️ 集計開始日を解除しました（全期間集計）'
      );
    }
  }

  // ---------- Optional Gemini AI Text Input ----------

  async function runAiTextInput(promptText) {
    if (!promptText) return;
    if (!state.settings.geminiApiKey) {
      showToast('先に「メニュー → AI記帳設定」でAPIキーを設定してください');
      return;
    }
    const btn = document.getElementById('kf-ai-submit-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'AI解析中...'; }

    try {
      const accList = (state.store.accounts || []).map(function (a) { return a.id + ':' + a.name + '(' + a.type + ')'; }).join(', ');
      const catList = (state.store.categoryGroups || []).map(function (c) { return c.name; }).join(', ');
      const sysPrompt =
        '今日は ' + CardBilling.todayYMD() + ' です。次のメモから家計簿の取引JSONを配列で返してください。\n' +
        '口座一覧: ' + accList + '\nカテゴリ一覧: ' + catList + '\n' +
        '出力JSON形式: {"transactions":[{"type":"expense|income","date":"YYYY-MM-DD","amount":整数,"fromAccountId":"口座ID","toAccountId":"","category":"カテゴリ名","description":"内容"}]}\n' +
        'メモ: ' + promptText;

      const model = state.settings.geminiModel || 'gemini-2.5-flash';
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(state.settings.geminiApiKey);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: sysPrompt }] }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
        })
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      const text = data.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('');
      const parsed = JSON.parse(text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim());
      const items = Array.isArray(parsed.transactions) ? parsed.transactions : [];
      if (items.length === 0) throw new Error('取引を抽出できませんでした');

      let accs = state.store.accounts.slice();
      const added = [];
      items.forEach(function (it, idx) {
        const amt = Math.round(Number(it.amount) || 0);
        if (amt <= 0) return;
        const isInc = it.type === 'income';
        const cat = it.category || '食費';
        const desc = it.description || cat || 'AI記帳';
        let fromId = isInc ? undefined : (getAccountById(it.fromAccountId) ? it.fromAccountId : getDefaultFromAccountId());
        let linkedTarget = undefined;
        if (!isInc) {
          const matchedRes = StoreAPI.findAutoMatchingReserve(accs, cat, '', desc);
          if (matchedRes && fromId !== matchedRes.id) {
            linkedTarget = fromId;
            fromId = matchedRes.id;
          }
        }
        const tx = {
          id: 'tx-ai-' + Date.now() + '-' + idx,
          type: isInc ? 'income' : 'expense',
          date: it.date || CardBilling.todayYMD(),
          amount: amt,
          fromAccountId: fromId,
          toAccountId: isInc ? (getAccountById(it.toAccountId) ? it.toAccountId : getDefaultBankId()) : undefined,
          linkedBankAccountId: linkedTarget,
          category: cat,
          description: desc,
          source: 'ai',
          createdAt: new Date().toISOString()
        };
        accs = StoreAPI.applyTransactionToAccounts(accs, tx, 1);
        added.push(tx);
      });

      const nextStore = CardBilling.processCardWithdrawals(
        Object.assign({}, state.store, { accounts: accs, transactions: added.concat(state.store.transactions) }),
        CardBilling.todayYMD()
      ).store;
      state.modal = null;
      state.activeTab = 'home';
      commitStore(nextStore, '🤖 AIで ' + added.length + '件を記帳しました');
    } catch (err) {
      showToast('AI解析エラー: ' + err.message);
      if (btn) { btn.disabled = false; btn.textContent = 'AIで解析して記帳'; }
    }
  }

  // ---------- Export Helpers ----------

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function exportCSV() {
    const rows = [['日付', '種別', 'カテゴリ', '内容', '金額', '出金元', '入金先']];
    (state.store.transactions || []).forEach(function (t) {
      const f = getAccountById(t.fromAccountId);
      const to = getAccountById(t.toAccountId);
      rows.push([
        t.date || '',
        t.type || '',
        t.category || '',
        (t.description || '').replace(/"/g, '""'),
        String(t.amount || 0),
        f ? f.name : '',
        to ? to.name : ''
      ]);
    });
    const csv = '\uFEFF' + rows.map(function (r) { return r.map(function (c) { return '"' + c + '"'; }).join(','); }).join('\r\n');
    downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), 'kakeiflow_' + CardBilling.todayYMD() + '.csv');
    showToast('CSVをダウンロードしました');
  }

  function exportJSON() {
    const payload = StoreAPI.buildBackupPayload(state.store, state.settings, false);
    const json = JSON.stringify(payload, null, 2);
    const filename = 'kakeiflow_backup_' + CardBilling.todayYMD() + '.json';
    downloadBlob(new Blob([json], { type: 'application/json' }), filename);
    const nextSettings = Object.assign({}, state.settings, { lastBackupAt: new Date().toISOString() });
    state.settings = nextSettings;
    StoreAPI.saveSettings(nextSettings);
    render();
    showToast('💾 バックアップJSONを保存しました');
  }

  async function shareJSONBackup() {
    const payload = StoreAPI.buildBackupPayload(state.store, state.settings, false);
    const json = JSON.stringify(payload, null, 2);
    const filename = 'kakeiflow_backup_' + CardBilling.todayYMD() + '.json';
    try {
      const file = new File([json], filename, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: 'KakeiFlow バックアップ',
          text: 'KakeiFlowの家計簿データバックアップ（' + CardBilling.todayYMD() + '）',
          files: [file]
        });
        const nextSettings = Object.assign({}, state.settings, { lastBackupAt: new Date().toISOString() });
        state.settings = nextSettings;
        StoreAPI.saveSettings(nextSettings);
        render();
        showToast('📤 バックアップを共有・保存しました');
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    exportJSON();
  }

  // ---------- Bootstrap ----------

  function init() {
    let starterMode = false;
    try {
      const params = new URLSearchParams(window.location.search || '');
      starterMode = params.get('mode') === 'starter';
    } catch (err) {}

    const res = StoreAPI.loadAndInitializeStore(undefined, undefined, { starterMode: starterMode });
    state.store = res.store;
    state.settings = StoreAPI.loadSettings();
    state.inputForm.fromAccountId = getDefaultFromAccountId();
    state.inputForm.toAccountId = getDefaultBankId();

    document.addEventListener('pointerdown', armHomeHistoryEntry, { passive: true });
    document.addEventListener('click', handleClick);
    document.addEventListener('submit', handleSubmit);
    window.addEventListener('popstate', handlePopState);
    initHistoryGuard();

    // Listen for updates from receipt-gas-sync.js
    window.addEventListener('kakeiflow:store-updated', function () {
      const refreshed = StoreAPI.loadAndInitializeStore();
      state.store = refreshed.store;
      state.settings = StoreAPI.loadSettings();
      render();
      showToast('🧾 レシート明細を反映しました');
    });

    render();

    // If localStorage was unexpectedly empty on a non-starter visit, check IndexedDB mirror for crash/cache-clear recovery!
    if (!starterMode && !res.hadExistingData && typeof StoreAPI.tryRecoverFromIndexedDB === 'function') {
      StoreAPI.tryRecoverFromIndexedDB().then(function (idbStore) {
        if (idbStore && Array.isArray(idbStore.accounts) && (idbStore.transactions || []).length > 0) {
          if (window.confirm('端末内の自動バックアップ（IndexedDB）から前回の家計簿データが見つかりました。復元しますか？')) {
            const recovered = StoreAPI.normalizeImportedStore(idbStore, CardBilling.todayYMD());
            commitStore(recovered, '🛡️ 自動バックアップからデータを復元しました');
          }
        }
      }).catch(function () {});
    }

    // Inform user about automatic startup actions
    const notices = [];
    if (starterMode && res.hadExistingData) {
      notices.push('既存データを保護しました（あなたの登録データは消えていません）');
    } else if (res.isFreshStarter) {
      notices.push('👋 初期データで開始しました（自動バックアップ有効）');
    }
    if (res.didInitialReset) {
      notices.push('固定費以外の収支（' + res.removedNonFixedCount + '件）をリセットしました');
    }
    if (res.autoCardSettlements.length > 0) {
      const totalAmt = res.autoCardSettlements.reduce(function (s, x) { return s + x.amount; }, 0);
      notices.push('💳 カード確定分 ' + yen(totalAmt) + ' を自動引き落とししました');
    }
    if (notices.length > 0) {
      showToast(notices.join(' / '), 5000);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
