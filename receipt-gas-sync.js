(function () {
  'use strict';

  const SECURE_KEYS = [
    'kakeiflow_secure_settings_permanent',
    'kakeiflow_secure_settings_v6',
    'kakeiflow_secure_settings_v5'
  ];
  const STORE_KEYS = [
    'kakeiflow_store_data_permanent',
    'kakeiflow_store_data_v6'
  ];

  const DEFAULT_RECEIPT_HUB_GAS_URL =
    'https://script.google.com/macros/s/AKfycbyY3xqAnhJdvk9gd8Tf1ZU36cp_764ChF9tW7ZGlg8jK5a6y8-9Ssi4EcfB5UfA_dfBCQ/exec';

  const KAKEIBO_CATEGORIES = [
    '食費',
    '日用品・家族',
    '衣服・美容',
    '医療・保険',
    '趣味・娯楽・交際',
    '自動車',
    'その他・雑費'
  ];

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function decodeSettings(raw) {
    if (!raw) return null;
    try { return JSON.parse(decodeURIComponent(atob(raw))); } catch (e) {
      try { return JSON.parse(raw); } catch (e2) { return null; }
    }
  }

  function getKakeiSettings() {
    for (const k of SECURE_KEYS) {
      const s = decodeSettings(localStorage.getItem(k));
      if (s) {
        if (!s.receiptHubGasUrl) s.receiptHubGasUrl = DEFAULT_RECEIPT_HUB_GAS_URL;
        return s;
      }
    }
    return {
      receiptHubGasUrl: DEFAULT_RECEIPT_HUB_GAS_URL,
      receiptHubPasscode: '',
      receiptHubOwner: ''
    };
  }

  function saveKakeiSettings(patch) {
    const cur = getKakeiSettings();
    const next = Object.assign({}, cur, patch);
    const encoded = btoa(encodeURIComponent(JSON.stringify(next)));
    localStorage.setItem('kakeiflow_secure_settings_permanent', encoded);
    localStorage.setItem('kakeiflow_secure_settings_v6', encoded);
    return next;
  }

  function getKakeiStore() {
    for (const k of STORE_KEYS) {
      const raw = localStorage.getItem(k);
      if (raw) {
        try { return JSON.parse(raw); } catch (e) {}
      }
    }
    return null;
  }

  function saveKakeiStore(store) {
    const raw = JSON.stringify(store);
    localStorage.setItem('kakeiflow_store_data_permanent', raw);
    localStorage.setItem('kakeiflow_store_data_v6', raw);
  }

  function injectStyles() {
    if (document.getElementById('kf-receipt-review-styles')) return;
    const style = document.createElement('style');
    style.id = 'kf-receipt-review-styles';
    style.textContent = `
      #kf-gas-receipt-modal, #kf-gas-receipt-modal * {
        box-sizing: border-box;
      }
      #kf-gas-receipt-modal {
        display: none;
        position: fixed;
        inset: 0;
        z-index: 80;
        background: rgba(15, 23, 42, 0.65);
        backdrop-filter: blur(4px);
        padding: calc(10px + env(safe-area-inset-top, 0px)) 10px calc(16px + env(safe-area-inset-bottom, 0px));
        overflow-y: auto;
        overflow-x: hidden;
        align-items: flex-start;
        justify-content: center;
      }
      .kfr-sheet {
        background: #F8FAFC;
        border-radius: 20px;
        width: 100%;
        max-width: 600px;
        padding: 14px;
        margin: 8px auto 24px;
        color: #0F172A;
        overflow-x: hidden;
        box-shadow: 0 20px 45px rgba(0, 0, 0, 0.25);
      }
      .kfr-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding-bottom: 10px;
        border-bottom: 1px solid #E2E8F0;
      }
      .kfr-title {
        margin: 0;
        font-size: 15px;
        font-weight: 900;
        color: #0F172A;
      }
      .kfr-sub {
        margin: 2px 0 0;
        font-size: 11px;
        color: #64748B;
        font-weight: 600;
      }
      .kfr-close {
        background: #E2E8F0;
        border: none;
        border-radius: 999px;
        width: 34px;
        height: 34px;
        flex-shrink: 0;
        font-size: 16px;
        font-weight: 900;
        color: #475569;
        cursor: pointer;
      }
      .kfr-card {
        background: #FFFFFF;
        border: 1px solid #E2E8F0;
        border-radius: 14px;
        padding: 12px;
        margin-top: 10px;
        max-width: 100%;
        overflow: hidden;
      }
      .kfr-card.warn {
        border: 2px solid #EF4444;
        background: #FFFBFB;
      }
      .kfr-settings-bar {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 8px;
      }
      .kfr-input, .kfr-select {
        width: 100%;
        min-width: 0;
        max-width: 100%;
        padding: 8px 9px;
        border-radius: 9px;
        border: 1.5px solid #CBD5E1;
        font-size: 13px;
        font-weight: 700;
        background: #FFFFFF;
        color: #0F172A;
      }
      .kfr-grid2 {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px;
        margin-bottom: 8px;
      }
      @media (max-width: 380px) {
        .kfr-grid2 {
          grid-template-columns: 1fr;
        }
      }
      .kfr-field label {
        display: block;
        font-size: 10px;
        font-weight: 800;
        color: #64748B;
        margin-bottom: 3px;
      }
      .kfr-banner {
        border-radius: 9px;
        padding: 7px 9px;
        font-size: 11px;
        font-weight: 800;
        margin-bottom: 8px;
        word-break: break-word;
      }
      .kfr-banner-dup {
        background: #FFFBEB;
        border: 1px solid #FCD34D;
        color: #92400E;
      }
      .kfr-banner-warn {
        background: #FEF2F2;
        border: 1px solid #FCA5A5;
        color: #991B1B;
      }
      .kfr-entry {
        background: #F8FAFC;
        border: 1px solid #E2E8F0;
        border-radius: 10px;
        padding: 8px;
        margin-top: 6px;
        display: flex;
        flex-direction: column;
        gap: 6px;
      }
      .kfr-entry.disabled {
        opacity: 0.45;
      }
      .kfr-entry-top {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .kfr-entry-bottom {
        display: flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .kfr-entry-note {
        font-size: 11px;
        color: #64748B;
        word-break: break-word;
      }
      .kfr-reconcile {
        margin-top: 8px;
        padding: 8px 10px;
        border-radius: 10px;
        font-size: 11px;
        font-weight: 800;
      }
      .kfr-reconcile.ok {
        background: #ECFDF5;
        border: 1.5px solid #6EE7B7;
        color: #065F46;
      }
      .kfr-reconcile.bad {
        background: #FEF2F2;
        border: 1.5px solid #FCA5A5;
        color: #991B1B;
      }
      .kfr-reconcile-nums {
        display: flex;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 4px;
      }
      .kfr-btn {
        border: none;
        border-radius: 10px;
        padding: 9px 12px;
        font-size: 12px;
        font-weight: 800;
        cursor: pointer;
        max-width: 100%;
      }
      .kfr-btn:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }
      .kfr-btn-primary { background: #2563EB; color: #fff; }
      .kfr-btn-success { background: #059669; color: #fff; }
      .kfr-btn-soft { background: #E2E8F0; color: #334155; }
      .kfr-btn-danger { background: #FEE2E2; color: #B91C1C; }
      .kfr-actions {
        display: flex;
        gap: 8px;
        margin-top: 10px;
        flex-wrap: wrap;
      }
    `;
    document.head.appendChild(style);
  }

  function initReceiptSyncUI() {
    if (document.getElementById('kf-gas-receipt-modal')) return;
    injectStyles();

    const modal = document.createElement('div');
    modal.id = 'kf-gas-receipt-modal';
    document.body.appendChild(modal);

    let reviewBatches = [];
    let pendingLedgerTxs = [];
    let statusMessage = '';
    let isBusy = false;
    let discardConfirmBatchId = '';
    let discardConfirmTimer = null;

    function openGasModal() {
      modal.style.display = 'flex';
      renderModal();
      fetchKakeiboReviewBatches();
    }

    window.openKakeiGasSyncModal = openGasModal;

    async function fetchKakeiboReviewBatches() {
      const s = getKakeiSettings();
      const url = (s.receiptHubGasUrl || DEFAULT_RECEIPT_HUB_GAS_URL).trim();
      const pass = (s.receiptHubPasscode || '').trim();
      const owner = (s.receiptHubOwner || '').trim();

      if (!owner || !pass) {
        reviewBatches = [];
        pendingLedgerTxs = [];
        statusMessage = '👤 利用者（ゆうと／さや）とレシピ帳の合言葉を設定して保存してください';
        renderModal();
        return;
      }

      statusMessage = '🔄 自分宛ての未確認レシートを取得中...';
      renderModal();
      try {
        const sep = url.includes('?') ? '&' : '?';
        const q = 'passcode=' + encodeURIComponent(pass) + '&owner=' + encodeURIComponent(owner);
        const [revRes, ledRes] = await Promise.all([
          fetch(url + sep + 'action=kakeiboReviewBatches&' + q, { method: 'GET' }),
          fetch(url + sep + 'action=kakeiboPending&' + q, { method: 'GET' })
        ]);
        const revData = await revRes.json();
        const ledData = await ledRes.json();
        if (!revData || (revData.status !== 'ok' && !revData.ok)) {
          throw new Error((revData && (revData.message || revData.error)) || '取得エラー');
        }
        reviewBatches = Array.isArray(revData.batches) ? revData.batches : [];
        const store = getKakeiStore() || { transactions: [] };
        const existingIds = new Set((store.transactions || []).map(function (t) { return t.id; }));
        pendingLedgerTxs = (ledData && Array.isArray(ledData.kakeiFlowTransactions))
          ? ledData.kakeiFlowTransactions.filter(function (t) { return t.amount !== 0 && !existingIds.has(t.id); })
          : [];

        const who = owner === 'yuto' ? 'ゆうと' : 'さや';
        const totalPending = reviewBatches.length + (pendingLedgerTxs.length > 0 ? 1 : 0);
        statusMessage = totalPending > 0
          ? '👤 ' + who + ' の未反映レシートがあります（確認待ち ' + reviewBatches.length + '件' + (pendingLedgerTxs.length > 0 ? ' / 確定済未取込 ' + pendingLedgerTxs.length + '件' : '') + '）'
          : '👤 ' + who + ' の未確認レシートはありません（最新の状態です）';
        renderModal();
      } catch (err) {
        statusMessage = '⚠️ 取得エラー: ' + err.message;
        renderModal();
      }
    }

    async function handleImportPendingLedger() {
      if (pendingLedgerTxs.length === 0 || isBusy) return;
      const store = getKakeiStore();
      if (!store || !Array.isArray(store.transactions)) {
        alert('KakeiFlowのデータストアが見つかりません。');
        return;
      }
      isBusy = true;
      renderModal();
      try {
        const existingIds = new Set(store.transactions.map(function (t) { return t.id; }));
        let accounts = Array.isArray(store.accounts) ? store.accounts.slice() : [];
        const fallbackAcc =
          accounts.find(function (a) { return a.id === 'acc-cash-wallet'; }) ||
          accounts.find(function (a) { return a.type !== 'reserve'; }) ||
          accounts[0];
        const fallbackAccId = fallbackAcc ? fallbackAcc.id : '';
        const addedTxs = [];

        pendingLedgerTxs.forEach(function (rawTx) {
          if (existingIds.has(rawTx.id)) return;
          let resolvedFromId = rawTx.fromAccountId || fallbackAccId;
          if (!accounts.some(function (a) { return a.id === resolvedFromId; })) resolvedFromId = fallbackAccId;
          let finalFromId = resolvedFromId;
          let linkedTarget = undefined;
          if (window.KFStore && typeof window.KFStore.findAutoMatchingReserve === 'function') {
            const matchedRes = window.KFStore.findAutoMatchingReserve(accounts, rawTx.category, rawTx.subCategory || '', rawTx.description || '');
            if (matchedRes && resolvedFromId !== matchedRes.id) {
              finalFromId = matchedRes.id;
              linkedTarget = resolvedFromId;
            }
          }
          const tx = {
            id: rawTx.id,
            type: 'expense',
            date: rawTx.date,
            amount: rawTx.amount,
            fromAccountId: finalFromId,
            linkedBankAccountId: linkedTarget,
            category: rawTx.category || 'その他・雑費',
            subCategory: rawTx.subCategory || '',
            minorCategory: '',
            description: rawTx.description || rawTx.storeName || '',
            source: 'ai',
            createdAt: new Date().toISOString()
          };
          if (window.KFStore && typeof window.KFStore.applyTransactionToAccounts === 'function') {
            accounts = window.KFStore.applyTransactionToAccounts(accounts, tx, 1);
          }
          addedTxs.push(tx);
        });

        if (addedTxs.length > 0) {
          store.accounts = accounts;
          store.transactions = addedTxs.concat(store.transactions);
          saveKakeiStore(store);
          window.dispatchEvent(new CustomEvent('kakeiflow:store-updated', { detail: { addedCount: addedTxs.length } }));
        }

        const s = getKakeiSettings();
        const url = (s.receiptHubGasUrl || DEFAULT_RECEIPT_HUB_GAS_URL).trim();
        await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'markKakeiboImported',
            passcode: (s.receiptHubPasscode || '').trim(),
            owner: (s.receiptHubOwner || '').trim(),
            txIds: addedTxs.map(function (t) { return t.id; })
          })
        }).catch(function () {});

        pendingLedgerTxs = [];
        statusMessage = '✅ 確定済み明細 ' + addedTxs.length + ' 件を家計簿へ取り込みました！';
      } catch (err) {
        statusMessage = '⚠️ 取込エラー: ' + err.message;
      } finally {
        isBusy = false;
        renderModal();
      }
    }

    async function handleCommitBatchToKakeiFlow(batchIndex) {
      const batch = reviewBatches[batchIndex];
      if (!batch || isBusy) return;

      const store = getKakeiStore();
      if (!store || !Array.isArray(store.transactions)) {
        alert('KakeiFlowのデータストアが見つかりません。');
        return;
      }

      isBusy = true;
      renderModal();

      try {
        const s = getKakeiSettings();
        const url = (s.receiptHubGasUrl || DEFAULT_RECEIPT_HUB_GAS_URL).trim();
        const pass = (s.receiptHubPasscode || '').trim();
        const owner = (s.receiptHubOwner || '').trim();

        // 1. ローカルのKakeiFlowへ明細＆残高を即反映（重複IDガード付き）
        const existingIds = new Set(store.transactions.map(function (t) { return t.id; }));
        let accounts = Array.isArray(store.accounts) ? store.accounts.slice() : [];
        const fallbackAcc =
          accounts.find(function (a) { return a.id === 'acc-cash-wallet'; }) ||
          accounts.find(function (a) { return a.type !== 'reserve'; }) ||
          accounts[0];
        const fallbackAccId = fallbackAcc ? fallbackAcc.id : '';

        const addedTxs = [];
        (batch.receipts || []).forEach(function (rcpt, rIdx) {
          const storeName = String(rcpt.storeName || '').trim() || '不明な店舗';
          const dateStr = String(rcpt.date || '').trim();
          let resolvedFromId = String(rcpt.fromAccountId || fallbackAccId).trim();
          if (!accounts.some(function (a) { return a.id === resolvedFromId; })) {
            resolvedFromId = fallbackAccId;
          }

          (rcpt.kakeiboEntries || []).forEach(function (ent, eIdx) {
            if (ent.enabled === false) return;
            const amt = Math.round(Number(ent.amount || 0));
            if (amt === 0) return;
            const txId = 'rh_' + batch.batchId + '_' + rIdx + '_' + eIdx;
            if (existingIds.has(txId)) return;

            let finalFromId = resolvedFromId;
            let linkedTarget = undefined;
            if (window.KFStore && typeof window.KFStore.findAutoMatchingReserve === 'function') {
              const matchedRes = window.KFStore.findAutoMatchingReserve(
                accounts,
                ent.category,
                ent.subCategory || '',
                storeName
              );
              if (matchedRes && resolvedFromId !== matchedRes.id) {
                finalFromId = matchedRes.id;
                linkedTarget = resolvedFromId;
              }
            }

            const memo = String(ent.itemsSummary || '').trim()
              ? (storeName + '（' + String(ent.itemsSummary).trim() + '）')
              : storeName;

            const tx = {
              id: txId,
              type: 'expense',
              date: dateStr,
              amount: amt,
              fromAccountId: finalFromId,
              linkedBankAccountId: linkedTarget,
              category: ent.category || 'その他・雑費',
              subCategory: ent.subCategory || '',
              minorCategory: '',
              description: memo,
              source: 'ai',
              createdAt: new Date().toISOString()
            };

            if (window.KFStore && typeof window.KFStore.applyTransactionToAccounts === 'function') {
              accounts = window.KFStore.applyTransactionToAccounts(accounts, tx, 1);
            }
            addedTxs.push(tx);
          });
        });

        // 2. GAS側へ確定完了を通知（履歴保存＆自分の確認待ちから完了化）
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'completeKakeiboReview',
            passcode: pass,
            owner: owner,
            batchId: batch.batchId,
            receipts: batch.receipts
          })
        });
        const data = await res.json();
        if (!data || (data.status !== 'ok' && !data.ok)) {
          throw new Error((data && (data.message || data.error)) || '確定処理に失敗しました');
        }

        if (addedTxs.length > 0) {
          store.accounts = accounts;
          store.transactions = addedTxs.concat(store.transactions);
          saveKakeiStore(store);
          window.dispatchEvent(new CustomEvent('kakeiflow:store-updated', { detail: { addedCount: addedTxs.length } }));
        }

        reviewBatches.splice(batchIndex, 1);
        statusMessage = '✅ 家計簿へ ' + addedTxs.length + ' 件を反映しました！';
        isBusy = false;
        renderModal();
      } catch (err) {
        statusMessage = '⚠️ 反映エラー: ' + err.message;
        isBusy = false;
        renderModal();
      }
    }

    async function handleDiscardBatch(batchIndex) {
      const batch = reviewBatches[batchIndex];
      if (!batch || isBusy) return;
      if (discardConfirmBatchId !== batch.batchId) {
        discardConfirmBatchId = batch.batchId;
        clearTimeout(discardConfirmTimer);
        discardConfirmTimer = setTimeout(function () {
          discardConfirmBatchId = '';
          renderModal();
        }, 4000);
        renderModal();
        return;
      }
      discardConfirmBatchId = '';
      clearTimeout(discardConfirmTimer);

      isBusy = true;
      renderModal();
      try {
        const s = getKakeiSettings();
        const url = (s.receiptHubGasUrl || DEFAULT_RECEIPT_HUB_GAS_URL).trim();
        const pass = (s.receiptHubPasscode || '').trim();
        const owner = (s.receiptHubOwner || '').trim();
        await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'discardKakeiboReview',
            passcode: pass,
            owner: owner,
            batchId: batch.batchId
          })
        });
        reviewBatches.splice(batchIndex, 1);
        statusMessage = '🗑️ 家計簿確認待ちを破棄しました';
      } catch (err) {
        statusMessage = '⚠️ 破棄エラー: ' + err.message;
      } finally {
        isBusy = false;
        renderModal();
      }
    }

    function renderModal() {
      const s = getKakeiSettings();
      const store = getKakeiStore() || { accounts: [] };
      const usableAccounts = (store.accounts || []).filter(function (a) { return a.type !== 'reserve'; });
      const needSetup = !s.receiptHubOwner || !s.receiptHubPasscode;

      const sheet = document.createElement('div');
      sheet.className = 'kfr-sheet';

      sheet.innerHTML =
        '<div class="kfr-head">' +
          '<div>' +
            '<h3 class="kfr-title">🧾 未確認レシート（家計簿反映） <span style="font-size:11px;font-weight:800;color:#2563EB;">v7.0.1</span></h3>' +
            '<p class="kfr-sub">自分のレシートだけ表示・引き落とし先と税込合計を確認して反映</p>' +
          '</div>' +
          '<button id="kf-gas-close-btn" class="kfr-close" type="button">✕</button>' +
        '</div>' +

        '<div class="kfr-card" style="background:#EFF6FF;border-color:#BFDBFE;">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<div style="font-size:12px;font-weight:800;color:#1E3A8A;word-break:break-word;">' + escapeHtml(statusMessage || 'レシート確認待ち') + '</div>' +
            '<button id="kf-hub-refresh-btn" class="kfr-btn kfr-btn-soft" type="button" style="padding:6px 10px;font-size:11px;">🔄 更新</button>' +
          '</div>' +
          '<details ' + (needSetup ? 'open' : '') + ' style="margin-top:8px;">' +
            '<summary style="font-size:11px;font-weight:800;color:#1D4ED8;cursor:pointer;">⚙️ 利用者・合言葉設定（' + (s.receiptHubOwner === 'yuto' ? 'ゆうと' : s.receiptHubOwner === 'saya' ? 'さや' : '未設定') + '）</summary>' +
            '<div class="kfr-settings-bar">' +
              '<select id="kf-hub-owner-select" class="kfr-select" style="flex:1 1 110px;">' +
                '<option value="">👤 利用者を選択</option>' +
                '<option value="yuto"' + (s.receiptHubOwner === 'yuto' ? ' selected' : '') + '>👤 ゆうと</option>' +
                '<option value="saya"' + (s.receiptHubOwner === 'saya' ? ' selected' : '') + '>👤 さや</option>' +
              '</select>' +
              '<input id="kf-hub-passcode-input" class="kfr-input" type="password" placeholder="レシピ帳と同じ合言葉" value="' + escapeHtml(s.receiptHubPasscode || '') + '" style="flex:2 1 150px;" />' +
              '<button id="kf-hub-save-btn" class="kfr-btn kfr-btn-primary" type="button" style="flex:1 1 100px;">保存して更新</button>' +
            '</div>' +
          '</details>' +
        '</div>' +
        '<div id="kf-review-batches-wrap"></div>';

      modal.innerHTML = '';
      modal.appendChild(sheet);

      sheet.querySelector('#kf-gas-close-btn').onclick = function () { modal.style.display = 'none'; };
      sheet.querySelector('#kf-hub-refresh-btn').onclick = fetchKakeiboReviewBatches;
      sheet.querySelector('#kf-hub-save-btn').onclick = function () {
        const ownerVal = (sheet.querySelector('#kf-hub-owner-select').value || '').trim();
        const passVal = (sheet.querySelector('#kf-hub-passcode-input').value || '').trim();
        saveKakeiSettings({ receiptHubOwner: ownerVal, receiptHubPasscode: passVal });
        fetchKakeiboReviewBatches();
      };

      const wrap = sheet.querySelector('#kf-review-batches-wrap');

      // レシートまとめ登録側で先に確定済みの未取込明細がある場合も確実に取り込めるカードを表示
      if (pendingLedgerTxs.length > 0) {
        const ledCard = document.createElement('div');
        ledCard.className = 'kfr-card';
        ledCard.style.cssText = 'background:#F0FDF4;border:2px solid #86EFAC;';
        const accMap = {};
        usableAccounts.forEach(function (a) { accMap[a.id] = (a.icon ? a.icon + ' ' : '') + a.name; });
        const listHtml = pendingLedgerTxs.slice(0, 15).map(function (t) {
          return '<div style="display:flex;justify-content:space-between;gap:6px;font-size:11px;padding:4px 0;border-bottom:1px dashed rgba(0,0,0,0.08);">' +
            '<div style="word-break:break-word;"><strong>' + escapeHtml(t.date) + '</strong> ' + escapeHtml(t.description || t.storeName) + ' [' + escapeHtml(t.category) + ' / ' + escapeHtml(accMap[t.fromAccountId] || '現金') + ']</div>' +
            '<div style="font-weight:900;flex-shrink:0;">¥' + Number(t.amount).toLocaleString() + '</div>' +
          '</div>';
        }).join('');
        ledCard.innerHTML =
          '<div style="font-size:12px;font-weight:900;color:#065F46;margin-bottom:6px;">📥 レシートアプリで確定済みの未取込明細（' + pendingLedgerTxs.length + '件）</div>' +
          '<div style="background:rgba(255,255,255,0.85);border-radius:8px;padding:6px 8px;margin-bottom:8px;">' + listHtml + '</div>' +
          '<button type="button" id="kf-import-ledger-btn" class="kfr-btn kfr-btn-success" style="width:100%;" ' + (isBusy ? 'disabled' : '') + '>📥 ' + pendingLedgerTxs.length + '件を家計簿へ一括取り込み</button>';
        ledCard.querySelector('#kf-import-ledger-btn').onclick = handleImportPendingLedger;
        wrap.appendChild(ledCard);
      }

      if (reviewBatches.length === 0 && pendingLedgerTxs.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'kfr-card';
        empty.style.cssText = 'text-align:center;color:#64748B;font-size:12px;font-weight:700;padding:20px;';
        empty.textContent = '未確認のレシートはありません。レシートまとめ登録アプリから読み込むとここに届きます。';
        wrap.appendChild(empty);
        return;
      }

      reviewBatches.forEach(function (batch, bIdx) {
        const batchBox = document.createElement('div');

        (batch.receipts || []).forEach(function (rcpt) {
          const entries = Array.isArray(rcpt.kakeiboEntries) ? rcpt.kakeiboEntries : [];
          const enabledSum = entries
            .filter(function (e) { return e.enabled !== false; })
            .reduce(function (acc, e) { return acc + Math.round(Number(e.amount || 0)); }, 0);
          const total = Math.round(Number(rcpt.receiptTotal || 0));
          const diff = enabledSum - total;
          const hasDiff = total > 0 && diff !== 0;

          const card = document.createElement('div');
          card.className = 'kfr-card' + ((rcpt.needsReview || hasDiff) ? ' warn' : '');

          let banners = '';
          if (rcpt.isDuplicate) {
            banners += '<div class="kfr-banner kfr-banner-dup">⚠️ 重複警告：同じ購入日・店舗名・税込合計の登録履歴があります</div>';
          }
          if (rcpt.needsReview || hasDiff) {
            const msg = rcpt.reviewReason || ('カテゴリ合計とレシート税込合計に差額(' + (diff > 0 ? '+' : '') + diff + '円)があります');
            banners += '<div class="kfr-banner kfr-banner-warn">🔴 要確認：' + escapeHtml(msg) + '</div>';
          }

          const accOptions = usableAccounts.map(function (a) {
            return '<option value="' + escapeHtml(a.id) + '"' + (rcpt.fromAccountId === a.id ? ' selected' : '') + '>' + escapeHtml((a.icon ? a.icon + ' ' : '') + a.name) + '</option>';
          }).join('');

          card.innerHTML =
            banners +
            '<div class="kfr-grid2">' +
              '<div class="kfr-field"><label>購入日</label><input class="kfr-input" type="date" data-f="date" value="' + escapeHtml(rcpt.date || '') + '" /></div>' +
              '<div class="kfr-field"><label>レシート税込合計 (円)</label><input class="kfr-input" type="number" inputmode="numeric" data-f="receiptTotal" value="' + total + '" /></div>' +
            '</div>' +
            '<div class="kfr-grid2">' +
              '<div class="kfr-field"><label>店舗名</label><input class="kfr-input" type="text" data-f="storeName" value="' + escapeHtml(rcpt.storeName || '') + '" /></div>' +
              '<div class="kfr-field"><label>引き落とし先（支払元）</label><select class="kfr-select" data-f="fromAccountId">' + accOptions + '</select></div>' +
            '</div>' +
            '<div class="kfr-entries-wrap"></div>' +
            '<div class="kfr-reconcile ' + (hasDiff ? 'bad' : 'ok') + '">' +
              '<div class="kfr-reconcile-nums">' +
                '<span>カテゴリ税込合計: ¥' + enabledSum.toLocaleString() + '</span>' +
                '<span>レシート税込合計: ¥' + total.toLocaleString() + '</span>' +
              '</div>' +
              '<div style="margin-top:3px;">' +
                (hasDiff
                  ? '⚠️ 差額 ' + (diff > 0 ? '+' : '') + diff.toLocaleString() + '円（確認・修正してください）'
                  : '✅ カテゴリ合計と税込合計が一致しています') +
              '</div>' +
            '</div>' +
            '<button type="button" class="kfr-btn kfr-btn-soft" data-add="entry" style="width:100%;margin-top:8px;">＋ カテゴリ行を追加</button>';

          card.querySelector('[data-f="date"]').onchange = function (e) { rcpt.date = e.target.value; };
          card.querySelector('[data-f="storeName"]').oninput = function (e) { rcpt.storeName = e.target.value; };
          card.querySelector('[data-f="fromAccountId"]').onchange = function (e) { rcpt.fromAccountId = e.target.value; };
          card.querySelector('[data-f="receiptTotal"]').onchange = function (e) {
            rcpt.receiptTotal = Math.max(0, Math.round(Number(e.target.value || 0)));
            renderModal();
          };

          const eWrap = card.querySelector('.kfr-entries-wrap');
          entries.forEach(function (ent, eIdx) {
            const row = document.createElement('div');
            row.className = 'kfr-entry' + (ent.enabled === false ? ' disabled' : '');
            const catOpts = KAKEIBO_CATEGORIES.map(function (c) {
              return '<option value="' + c + '"' + (ent.category === c ? ' selected' : '') + '>' + c + '</option>';
            }).join('');
            row.innerHTML =
              '<div class="kfr-entry-top">' +
                '<input type="checkbox" ' + (ent.enabled !== false ? 'checked' : '') + ' style="width:18px;height:18px;flex-shrink:0;" />' +
                '<select class="kfr-select" style="flex:1;">' + catOpts + '</select>' +
                '<button type="button" class="kfr-btn kfr-btn-danger" style="padding:6px 9px;flex-shrink:0;">✕</button>' +
              '</div>' +
              '<div class="kfr-entry-bottom">' +
                '<span style="font-size:11px;font-weight:800;color:#64748B;flex-shrink:0;">税込金額</span>' +
                '<input class="kfr-input" type="number" inputmode="numeric" value="' + Math.round(Number(ent.amount || 0)) + '" style="flex:1;" />' +
              '</div>' +
              (ent.itemsSummary ? '<div class="kfr-entry-note">内訳: ' + escapeHtml(ent.itemsSummary) + '</div>' : '');

            row.querySelector('input[type="checkbox"]').onchange = function (e) { ent.enabled = e.target.checked; renderModal(); };
            row.querySelector('select').onchange = function (e) { ent.category = e.target.value; ent.subCategory = ''; };
            row.querySelector('input[type="number"]').onchange = function (e) { ent.amount = Math.round(Number(e.target.value || 0)); renderModal(); };
            row.querySelector('.kfr-btn-danger').onclick = function () { entries.splice(eIdx, 1); renderModal(); };
            eWrap.appendChild(row);
          });

          card.querySelector('[data-add="entry"]').onclick = function () {
            rcpt.kakeiboEntries.push({ category: '食費', subCategory: '', amount: 0, itemsSummary: '', enabled: true, needsReview: false });
            renderModal();
          };

          batchBox.appendChild(card);
        });

        const isArmed = discardConfirmBatchId === batch.batchId;
        const actBar = document.createElement('div');
        actBar.className = 'kfr-actions';
        actBar.innerHTML =
          '<button type="button" class="kfr-btn kfr-btn-success" style="flex:2;" ' + (isBusy ? 'disabled' : '') + '>✅ 確定して家計簿へ反映</button>' +
          '<button type="button" class="kfr-btn kfr-btn-danger" style="flex:1;' + (isArmed ? 'background:#DC2626;color:#fff;' : '') + '" ' + (isBusy ? 'disabled' : '') + '>' + (isArmed ? '⚠️ 本当に破棄？' : '🗑️ 破棄') + '</button>';
        actBar.querySelector('.kfr-btn-success').onclick = function () { handleCommitBatchToKakeiFlow(bIdx); };
        actBar.querySelector('.kfr-btn-danger').onclick = function () { handleDiscardBatch(bIdx); };
        batchBox.appendChild(actBar);
        wrap.appendChild(batchBox);
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initReceiptSyncUI);
  } else {
    initReceiptSyncUI();
  }
})();
