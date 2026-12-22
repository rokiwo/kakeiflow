(function () {
  'use strict';

  // --- 設定読み込みヘルパー（KakeiFlowのlocalStorage設定と連動） ---
  const SECURE_KEYS = [
    'kakeiflow_secure_settings_permanent',
    'kakeiflow_secure_settings_v6',
    'kakeiflow_secure_settings_v5'
  ];
  const STORE_KEYS = [
    'kakeiflow_store_data_permanent',
    'kakeiflow_store_data_v6'
  ];

  // Drive / Spreadsheet links are populated dynamically from the connected GAS Web App response (no personal IDs hardcoded).

  function decodeSettings(raw) {
    if (!raw) return null;
    try {
      return JSON.parse(decodeURIComponent(atob(raw)));
    } catch (e) {
      try {
        return JSON.parse(raw);
      } catch (e2) {
        return null;
      }
    }
  }

  const DEFAULT_RECEIPT_HUB_GAS_URL =
    'https://script.google.com/macros/s/AKfycbyY3xqAnhJdvk9gd8Tf1ZU36cp_764ChF9tW7ZGlg8jK5a6y8-9Ssi4EcfB5UfA_dfBCQ/exec';
  const DEFAULT_RECEIPT_HUB_PASSCODE = 'fridge2026';

  function getKakeiSettings() {
    for (const k of SECURE_KEYS) {
      const s = decodeSettings(localStorage.getItem(k));
      if (s) {
        if (!s.receiptHubGasUrl) s.receiptHubGasUrl = DEFAULT_RECEIPT_HUB_GAS_URL;
        if (!s.receiptHubPasscode) s.receiptHubPasscode = DEFAULT_RECEIPT_HUB_PASSCODE;
        return s;
      }
    }
    return {
      gasWebhookUrl: '',
      geminiApiKey: '',
      receiptHubGasUrl: DEFAULT_RECEIPT_HUB_GAS_URL,
      receiptHubPasscode: DEFAULT_RECEIPT_HUB_PASSCODE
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
        try {
          return JSON.parse(raw);
        } catch (e) {}
      }
    }
    return null;
  }

  function saveKakeiStore(store) {
    const raw = JSON.stringify(store);
    localStorage.setItem('kakeiflow_store_data_permanent', raw);
    localStorage.setItem('kakeiflow_store_data_v6', raw);
  }

  // 画像をリサイズ＆Base64化するヘルパー
  function compressImageToBase64(file, maxDim) {
    maxDim = maxDim || 1600;
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onerror = function () { reject(new Error('画像の読み込みに失敗しました')); };
      reader.onload = function () {
        const dataUrl = reader.result;
        const img = new Image();
        img.onerror = function () {
          resolve({ base64: String(dataUrl).split(',')[1], mimeType: file.type || 'image/jpeg', fileName: file.name });
        };
        img.onload = function () {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          if (scale >= 1 && file.size < 1.5 * 1024 * 1024) {
            resolve({ base64: String(dataUrl).split(',')[1], mimeType: file.type || 'image/jpeg', fileName: file.name });
            return;
          }
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const outUrl = canvas.toDataURL('image/jpeg', 0.85);
          resolve({ base64: outUrl.split(',')[1], mimeType: 'image/jpeg', fileName: file.name });
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    });
  }

  // --- UI構築 ---
  function initReceiptSyncUI() {
    if (document.getElementById('kf-gas-receipt-modal')) return;

    // モーダルコンテナ（常時フローティングボタンは非表示にし、メニュー・記帳から呼び出す）
    const modal = document.createElement('div');
    modal.id = 'kf-gas-receipt-modal';
    modal.style.cssText = [
      'display:none',
      'position:fixed',
      'inset:0',
      'z-index:80',
      'background:rgba(15,23,42,0.65)',
      'backdrop-filter:blur(4px)',
      'padding:14px',
      'overflow-y:auto',
      'align-items:flex-start',
      'justify-content:center'
    ].join(';');

    document.body.appendChild(modal);

    let lastSyncData = null;
    let lastReceiptHubData = null;

    function openGasModal() {
      modal.style.display = 'flex';
      renderModal();
      const s = getKakeiSettings();
      if (s.receiptHubGasUrl && s.receiptHubGasUrl.trim()) {
        fetchReceiptHubPending();
      }
      if (s.gasWebhookUrl && s.gasWebhookUrl.trim()) {
        fetchGasStatus();
      }
    }

    async function fetchReceiptHubPending() {
      const s = getKakeiSettings();
      const url = (s.receiptHubGasUrl || DEFAULT_RECEIPT_HUB_GAS_URL).trim();
      const pass = (s.receiptHubPasscode || DEFAULT_RECEIPT_HUB_PASSCODE).trim();
      const owner = (s.receiptHubOwner || '').trim();
      const hubBox = document.getElementById('kf-hub-status-msg');
      if (!owner) {
        lastReceiptHubData = null;
        if (hubBox) hubBox.textContent = '👤 下で利用者（ゆうと／さや）を選んで保存してください（自分の分だけ表示されます）';
        return;
      }
      if (hubBox) hubBox.textContent = '🔄 自分宛ての確定済みレシート明細を確認中...';
      try {
        const sep = url.includes('?') ? '&' : '?';
        const res = await fetch(
          url + sep + 'action=kakeiboPending&passcode=' + encodeURIComponent(pass) + '&owner=' + encodeURIComponent(owner),
          { method: 'GET' }
        );
        const data = await res.json();
        if (!data || (data.status !== 'ok' && !data.ok)) {
          throw new Error((data && (data.message || data.error)) || '取得エラー');
        }
        lastReceiptHubData = data;
        renderModal();
      } catch (err) {
        if (hubBox) hubBox.textContent = '⚠️ レシート連携取得エラー: ' + err.message;
      }
    }

    async function handleImportFromReceiptHub() {
      if (!lastReceiptHubData || !Array.isArray(lastReceiptHubData.kakeiFlowTransactions)) return;
      const store = getKakeiStore();
      if (!store || !Array.isArray(store.transactions)) {
        alert('KakeiFlowのデータストアが見つかりません。');
        return;
      }
      const existingIds = new Set(store.transactions.map(function (t) { return t.id; }));
      const newTxs = lastReceiptHubData.kakeiFlowTransactions.filter(function (t) {
        return t.amount !== 0 && !existingIds.has(t.id);
      });
      if (newTxs.length === 0) {
        alert('未取り込みのレシート明細はありません。');
        return;
      }

      let accounts = Array.isArray(store.accounts) ? store.accounts.slice() : [];
      const fallbackAcc =
        accounts.find(function (a) { return a.id === 'acc-cash-wallet'; }) ||
        accounts.find(function (a) { return a.type !== 'reserve'; }) ||
        accounts[0];
      const fallbackAccId = fallbackAcc ? fallbackAcc.id : '';
      const addedTxs = [];

      newTxs.forEach(function (rawTx) {
        let resolvedFromId = rawTx.fromAccountId || fallbackAccId;
        if (!accounts.some(function (a) { return a.id === resolvedFromId; })) {
          resolvedFromId = fallbackAccId;
        }
        let finalFromId = resolvedFromId;
        let linkedTarget = undefined;
        if (window.KFStore && typeof window.KFStore.findAutoMatchingReserve === 'function') {
          const matchedRes = window.KFStore.findAutoMatchingReserve(
            accounts,
            rawTx.category,
            rawTx.subCategory,
            rawTx.description
          );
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
          category: rawTx.category,
          subCategory: rawTx.subCategory || '',
          minorCategory: rawTx.minorCategory || '',
          description: rawTx.description || rawTx.storeName || '',
          source: 'ai',
          createdAt: new Date().toISOString()
        };
        if (window.KFStore && typeof window.KFStore.applyTransactionToAccounts === 'function') {
          accounts = window.KFStore.applyTransactionToAccounts(accounts, tx, 1);
        }
        addedTxs.push(tx);
      });

      store.accounts = accounts;
      store.transactions = addedTxs.concat(store.transactions);
      saveKakeiStore(store);

      // GAS側にも「取込済」フラグを記録（失敗してもローカルID重複防止があるため安全）
      try {
        const s = getKakeiSettings();
        const url = (s.receiptHubGasUrl || DEFAULT_RECEIPT_HUB_GAS_URL).trim();
        const pass = (s.receiptHubPasscode || DEFAULT_RECEIPT_HUB_PASSCODE).trim();
        const owner = (s.receiptHubOwner || '').trim();
        await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({
            action: 'markKakeiboImported',
            passcode: pass,
            owner: owner,
            txIds: addedTxs.map(function (t) { return t.id; })
          })
        });
      } catch (ignore) {}

      lastReceiptHubData = null;
      modal.style.display = 'none';
      window.dispatchEvent(new CustomEvent('kakeiflow:store-updated', { detail: { addedCount: addedTxs.length } }));
    }

    window.openKakeiGasSyncModal = openGasModal;

    async function fetchGasStatus() {
      const s = getKakeiSettings();
      const url = (s.gasWebhookUrl || '').trim();
      const statusBox = document.getElementById('kf-gas-status-msg');
      if (!url) {
        if (statusBox) statusBox.innerHTML = '<span style="color:#D97706;">⚠️ まだGAS Web App URLが設定されていません。下の「初回セットアップ」またはURL欄に入力してください。</span>';
        return;
      }
      if (statusBox) statusBox.innerHTML = '<span style="color:#2563EB;">🔄 スプレッドシートの反映状況を確認中...</span>';
      try {
        const res = await fetch(url + (url.includes('?') ? '&' : '?') + 'action=status', { method: 'GET' });
        const data = await res.json();
        if (!data || !data.ok) {
          throw new Error((data && data.error) || 'GASからエラーが返されました');
        }
        lastSyncData = data;
        updateBadge(data);
        renderModal();
      } catch (err) {
        if (statusBox) {
          statusBox.innerHTML = '<span style="color:#DC2626;">🚨 通信エラー: ' + err.message + '（GASのデプロイ設定で「アクセスできるユーザー：全員」になっているか確認してください）</span>';
        }
      }
    }

    function updateBadge(data) {
      const badge = document.getElementById('kf-gas-badge');
      if (!badge || !data || !data.summary) return;
      const alertCount = (data.summary.reviewCount || 0) + (data.summary.errorCount || 0);
      if (alertCount > 0) {
        badge.style.display = 'inline-block';
        badge.textContent = '要確認 ' + alertCount;
        badge.style.background = '#EF4444';
      } else if ((data.summary.pendingCount || 0) > 0) {
        badge.style.display = 'inline-block';
        badge.textContent = '待機 ' + data.summary.pendingCount;
        badge.style.background = '#F59E0B';
      } else {
        badge.style.display = 'none';
      }
    }

    async function handleInitEnvironment() {
      const urlInput = document.getElementById('kf-gas-url-input');
      const emailInput = document.getElementById('kf-gas-email-input');
      const s = getKakeiSettings();
      const url = ((urlInput && urlInput.value) || s.gasWebhookUrl || '').trim();
      if (!url) {
        alert('先にGASのWebアプリURL（https://script.google.com/macros/s/.../exec）を入力してください。');
        return;
      }
      saveKakeiSettings({ gasWebhookUrl: url });
      const statusBox = document.getElementById('kf-gas-status-msg');
      if (statusBox) statusBox.innerHTML = '<span style="color:#2563EB;">🚀 Googleドライブの3フォルダ・スプレッドシート3シート・23時トリガーを自動作成しています...</span>';
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({
            action: 'init_environment',
            apiKey: s.geminiApiKey || '',
            notifyEmail: (emailInput && emailInput.value) || ''
          })
        });
        const data = await res.json();
        if (!data || !data.ok) throw new Error((data && data.error) || '初期構築に失敗しました');
        alert('✅ 初回環境セットアップが完了しました！\n・01_未処理レシート\n・02_処理済みレシート\n・03_エラー隔離レシート\n・3つのシート＆毎日23時トリガー\nがGoogleドライブ上に準備されました。');
        await fetchGasStatus();
      } catch (err) {
        alert('初期構築エラー: ' + err.message);
      }
    }

    async function handleUploadReceipts(files, processImmediately) {
      const s = getKakeiSettings();
      const url = (s.gasWebhookUrl || '').trim();
      if (!url) {
        alert('先にGAS Web App URLを設定して保存してください。');
        return;
      }
      if (!files || files.length === 0) return;
      const statusBox = document.getElementById('kf-gas-status-msg');
      let uploaded = 0;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (statusBox) {
          statusBox.innerHTML = '<span style="color:#2563EB;">📤 レシート画像を未処理フォルダへ送信中 (' + (i + 1) + '/' + files.length + ')...</span>';
        }
        const compressed = await compressImageToBase64(file, 1600);
        const isLast = (i === files.length - 1);
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({
            action: 'upload_receipt',
            fileName: compressed.fileName,
            mimeType: compressed.mimeType,
            imageBase64: compressed.base64,
            apiKey: s.geminiApiKey || '',
            processImmediately: Boolean(processImmediately && isLast)
          })
        });
        const data = await res.json();
        if (!data || !data.ok) {
          throw new Error((data && data.error) || 'アップロード失敗');
        }
        uploaded++;
      }

      if (statusBox) {
        statusBox.innerHTML = '<span style="color:#059669;">✅ ' + uploaded + '枚のレシートをGoogleドライブ「01_未処理レシート」へ格納しました！</span>';
      }
      await fetchGasStatus();
    }

    async function handleRunNow() {
      const s = getKakeiSettings();
      const url = (s.gasWebhookUrl || '').trim();
      if (!url) {
        alert('GAS Web App URLを設定してください。');
        return;
      }
      const statusBox = document.getElementById('kf-gas-status-msg');
      if (statusBox) statusBox.innerHTML = '<span style="color:#2563EB;">🤖 未処理フォルダのレシートをGemini APIで解析しています（最大10枚・数十秒かかります）...</span>';
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ action: 'run_now', apiKey: s.geminiApiKey || '' })
        });
        const data = await res.json();
        if (!data || !data.ok) throw new Error((data && data.error) || '解析エラー');
        await fetchGasStatus();
      } catch (err) {
        if (statusBox) statusBox.innerHTML = '<span style="color:#DC2626;">🚨 解析エラー: ' + err.message + '</span>';
      }
    }

    async function handleResolveStatus(fileId) {
      const s = getKakeiSettings();
      const url = (s.gasWebhookUrl || '').trim();
      if (!url || !fileId) return;
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ action: 'resolve_status', fileId: fileId })
        });
        const data = await res.json();
        if (data && data.ok) {
          await fetchGasStatus();
        }
      } catch (err) {
        alert('ステータス更新エラー: ' + err.message);
      }
    }

    function handleImportToKakeiFlow() {
      if (!lastSyncData || !Array.isArray(lastSyncData.kakeiFlowTransactions)) return;
      const store = getKakeiStore();
      if (!store || !Array.isArray(store.transactions)) {
        alert('KakeiFlowのデータストアが見つかりません。');
        return;
      }

      const existingIds = new Set(store.transactions.map(function (t) { return t.id; }));
      const newTxs = lastSyncData.kakeiFlowTransactions.filter(function (t) {
        return t.amount !== 0 && !existingIds.has(t.id);
      });

      if (newTxs.length === 0) {
        alert('すべてのレシート明細はすでにKakeiFlowへ取り込み済みです（重複スキップ）。');
        return;
      }

      // 支払口座の選択値（セレクトボックス）を反映
      const accountSelect = document.getElementById('kf-gas-import-account');
      const selectedAccId = accountSelect ? accountSelect.value : 'AUTO';

      let accounts = Array.isArray(store.accounts) ? store.accounts.slice() : [];
      const fallbackAcc =
        accounts.find(function (a) { return a.id === 'acc-cash-wallet'; }) ||
        accounts.find(function (a) { return a.type !== 'reserve'; }) ||
        accounts[0];
      const fallbackAccId = fallbackAcc ? fallbackAcc.id : '';
      const addedTxs = [];

      newTxs.forEach(function (rawTx) {
        let resolvedFromId = (selectedAccId && selectedAccId !== 'AUTO') ? selectedAccId : rawTx.fromAccountId;
        if (!accounts.some(function (a) { return a.id === resolvedFromId; })) {
          resolvedFromId = fallbackAccId;
        }

        let finalFromId = resolvedFromId;
        let linkedTarget = undefined;
        // Run shared reserve auto-matching (e.g. ガソリンレシート → ガソリン積立＋支払元)
        if (window.KFStore && typeof window.KFStore.findAutoMatchingReserve === 'function') {
          const matchedRes = window.KFStore.findAutoMatchingReserve(
            accounts,
            rawTx.category,
            rawTx.subCategory,
            rawTx.description
          );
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
          category: rawTx.category,
          subCategory: rawTx.subCategory,
          minorCategory: rawTx.minorCategory,
          description: rawTx.description,
          source: 'ai',
          createdAt: new Date().toISOString()
        };

        // 共通エンジン（KFStore.applyTransactionToAccounts）で残高更新
        if (window.KFStore && typeof window.KFStore.applyTransactionToAccounts === 'function') {
          accounts = window.KFStore.applyTransactionToAccounts(accounts, tx, 1);
        } else {
          for (let i = 0; i < accounts.length; i++) {
            if (accounts[i].id === finalFromId) {
              if (accounts[i].type === 'credit_card') {
                accounts[i].balance = (accounts[i].balance || 0) + tx.amount;
              } else {
                accounts[i].balance = (accounts[i].balance || 0) - tx.amount;
              }
            }
          }
        }
        addedTxs.push(tx);
      });

      store.accounts = accounts;
      store.transactions = addedTxs.concat(store.transactions);
      saveKakeiStore(store);

      modal.style.display = 'none';
      window.dispatchEvent(new CustomEvent('kakeiflow:store-updated', { detail: { addedCount: addedTxs.length } }));
    }

    function renderModal() {
      const s = getKakeiSettings();
      const store = getKakeiStore() || { transactions: [], accounts: [] };
      const existingIds = new Set((store.transactions || []).map(function (t) { return t.id; }));

      const env = (lastSyncData && lastSyncData.environment) || {};

      const summary = (lastSyncData && lastSyncData.summary) || {
        pendingCount: '-',
        totalReceipts: 0,
        normalCount: 0,
        reviewCount: 0,
        errorCount: 0
      };

      const allGasTxs = (lastSyncData && lastSyncData.kakeiFlowTransactions) || [];
      const unimportedTxs = allGasTxs.filter(function (t) { return t.amount !== 0 && !existingIds.has(t.id); });

      const hubTxs = (lastReceiptHubData && Array.isArray(lastReceiptHubData.kakeiFlowTransactions))
        ? lastReceiptHubData.kakeiFlowTransactions.filter(function (t) { return t.amount !== 0 && !existingIds.has(t.id); })
        : [];
      const accNameMap = {};
      (store.accounts || []).forEach(function (a) { accNameMap[a.id] = (a.icon ? a.icon + ' ' : '') + a.name; });
      const hubPreviewHtml = hubTxs.slice(0, 12).map(function (t) {
        const accLabel = accNameMap[t.fromAccountId] || t.fromAccountId || '現金';
        return '<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;padding:4px 0;border-bottom:1px dashed rgba(15,23,42,0.1);">' +
          '<div><strong>' + t.date + '</strong> ' + (t.description || t.storeName) +
          ' <span style="background:#fff;padding:1px 6px;border-radius:6px;font-weight:700;font-size:10px;">' + t.category + '</span>' +
          ' <span style="color:#475569;font-size:10px;">(' + accLabel + ')</span></div>' +
          '<div style="font-weight:900;color:#0F172A;">¥' + Number(t.amount).toLocaleString() + '</div>' +
        '</div>';
      }).join('');

      // レシート（fileId）単位にグルーピングして表示
      const receiptGroupsMap = new Map();
      ((lastSyncData && lastSyncData.items) || []).forEach(function (item) {
        const key = item.fileId || (item.date + '_' + item.storeName);
        if (!receiptGroupsMap.has(key)) {
          receiptGroupsMap.set(key, {
            fileId: item.fileId,
            date: item.date,
            storeName: item.storeName,
            receiptTotal: item.receiptTotal,
            checkStatus: item.checkStatus,
            imageUrl: item.imageUrl,
            calculatedTotal: 0,
            items: []
          });
        }
        const g = receiptGroupsMap.get(key);
        g.calculatedTotal += Number(item.price) || 0;
        if (item.checkStatus === '要確認') g.checkStatus = '要確認';
        g.items.push(item);
      });
      const receiptGroups = Array.from(receiptGroupsMap.values()).reverse();

      const accountsHtml = [{ id: 'AUTO', name: '✨ 店名から自動判定（ハローズ・トライアル・現金）' }]
        .concat((store.accounts || []).filter(function (a) { return a.type !== 'reserve'; }))
        .map(function (a) {
          return '<option value="' + a.id + '">' + (a.icon || '') + ' ' + a.name + '</option>';
        }).join('');

      modal.innerHTML = [
        '<div style="background:#fff;border-radius:24px;max-width:680px;width:100%;padding:20px;box-shadow:0 25px 50px -12px rgba(0,0,0,0.25);margin:20px auto;font-family:inherit;color:#1E293B;">',
          // ヘッダー
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid #E2E8F0;padding-bottom:12px;">',
            '<div style="display:flex;align-items:center;gap:10px;">',
              '<div style="width:38px;height:38px;border-radius:12px;background:linear-gradient(135deg,#FF7717,#F59E0B);color:#fff;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:900;">🧾</div>',
              '<div>',
                '<h3 style="margin:0;font-size:15px;font-weight:900;color:#0F172A;">Googleドライブ自動レシート家計簿（反映確認＆投入）</h3>',
                '<p style="margin:2px 0 0;font-size:11px;color:#64748B;font-weight:600;">毎日23時自動解析・30日後自動削除 ／ 他の人もワンクリックで初回環境構築可能</p>',
              '</div>',
            '</div>',
            '<button id="kf-gas-close-btn" type="button" style="background:#F1F5F9;border:none;border-radius:999px;width:32px;height:32px;font-size:16px;font-weight:900;color:#64748B;cursor:pointer;">✕</button>',
          '</div>',

          // ステータスメッセージ
          '<div id="kf-gas-status-msg" style="margin-top:12px;padding:10px 12px;border-radius:12px;background:#F8FAFC;border:1px solid #E2E8F0;font-size:12px;font-weight:700;">',
            lastSyncData
              ? '<span style="color:#059669;">✅ 最終同期: ' + lastSyncData.syncedAt + '</span>'
              : '<span style="color:#64748B;">💡 「レシートまとめ登録」アプリで確定した明細をここからワンタップで家計簿へ反映できます。</span>',
          '</div>',

          // ★ レシートまとめ登録（共通GAS）からの確定済み明細取り込みカード
          '<div style="margin-top:14px;padding:14px;border-radius:16px;background:linear-gradient(135deg,#EFF6FF 0%,#DBEAFE 100%);border:2px solid #93C5FD;">',
            '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">',
              '<div>',
                '<div style="font-size:13px;font-weight:900;color:#1E3A8A;">🧾 レシートまとめ登録からの確定済み明細</div>',
                '<div id="kf-hub-status-msg" style="font-size:11px;color:#1D4ED8;margin-top:2px;font-weight:700;">',
                  !s.receiptHubOwner
                    ? '👤 下で利用者（ゆうと／さや）を選んで保存してください（自分の分だけ表示）'
                    : lastReceiptHubData
                    ? ('👤 ' + (s.receiptHubOwner === 'yuto' ? 'ゆうと' : 'さや') + 'の未取り込み: ' + hubTxs.length + '件（引き落とし先・カテゴリ反映済み）')
                    : '確認中...',
                '</div>',
              '</div>',
              '<div style="display:flex;gap:6px;">',
                '<button id="kf-hub-refresh-btn" type="button" style="background:#fff;color:#1E40AF;border:1px solid #93C5FD;border-radius:10px;padding:7px 10px;font-size:11px;font-weight:800;cursor:pointer;">🔄 再読込</button>',
                '<button id="kf-hub-import-btn" type="button" ' + (hubTxs.length === 0 ? 'disabled style="background:#94A3B8;color:#fff;border:none;border-radius:10px;padding:7px 12px;font-size:12px;font-weight:900;cursor:not-allowed;"' : 'style="background:#2563EB;color:#fff;border:none;border-radius:10px;padding:7px 14px;font-size:12px;font-weight:900;cursor:pointer;"') + '>📥 ' + hubTxs.length + '件を家計簿へ反映</button>',
              '</div>',
            '</div>',
            hubTxs.length > 0
              ? '<div style="margin-top:8px;background:rgba(255,255,255,0.85);border-radius:10px;padding:8px 10px;max-height:170px;overflow-y:auto;">' + hubPreviewHtml + '</div>'
              : '',
            '<div style="margin-top:8px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;">',
              '<select id="kf-hub-owner-select" style="padding:6px 8px;border-radius:8px;border:1px solid #93C5FD;font-size:11px;font-weight:800;background:#fff;color:#0F172A;">',
                '<option value="">👤 利用者を選択</option>',
                '<option value="yuto"' + (s.receiptHubOwner === 'yuto' ? ' selected' : '') + '>👤 ゆうと</option>',
                '<option value="saya"' + (s.receiptHubOwner === 'saya' ? ' selected' : '') + '>👤 さや</option>',
              '</select>',
              '<input id="kf-hub-passcode-input" type="password" placeholder="レシピ帳と同じ合言葉" value="' + (s.receiptHubPasscode || '') + '" style="flex:1;min-width:120px;padding:6px 8px;border-radius:8px;border:1px solid #93C5FD;font-size:11px;background:#fff;" />',
              '<button id="kf-hub-save-pass-btn" type="button" style="background:#1E40AF;color:#fff;border:none;border-radius:8px;padding:6px 10px;font-size:11px;font-weight:800;cursor:pointer;">保存して再読込</button>',
            '</div>',
          '</div>',

          // ① スマホ写真・カメラから未処理フォルダへ直接投入（Googleフォト連携）
          '<div style="margin-top:14px;padding:14px;border-radius:16px;background:linear-gradient(135deg,#FFF7ED 0%,#FFEDD5 100%);border:2px solid #FDBA74;">',
            '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">',
              '<div>',
                '<div style="font-size:13px;font-weight:900;color:#9A3412;">📸 レシートを未処理フォルダへ入れる（スマホ写真 / Googleフォト対応）</div>',
                '<div style="font-size:11px;color:#C2410C;margin-top:2px;">スマホのカメラ撮影や写真ライブラリ（Googleフォト）から複数枚まとめて未処理フォルダへ送れます</div>',
              '</div>',
            '</div>',
            '<input id="kf-gas-file-input" type="file" accept="image/*" multiple style="display:none;" />',
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;">',
              '<button id="kf-gas-upload-queue-btn" type="button" style="background:#1B2B48;color:#fff;border:none;border-radius:12px;padding:10px;font-size:12px;font-weight:800;cursor:pointer;">📥 写真を選んで未処理フォルダへ保存（23時自動解析）</button>',
              '<button id="kf-gas-upload-now-btn" type="button" style="background:#FF7717;color:#fff;border:none;border-radius:12px;padding:10px;font-size:12px;font-weight:800;cursor:pointer;">⚡ 写真を選んで保存＆今すぐAI解析する</button>',
            '</div>',
          '</div>',

          // ② 処理済み台帳・反映状況サマリーバッジ（正常・要確認・エラー・未処理待機）
          '<div style="margin-top:14px;display:grid;grid-template-columns:repeat(4,1fr);gap:8px;text-align:center;">',
            '<div style="background:#F8FAFC;border:1px solid #CBD5E1;border-radius:12px;padding:8px;">',
              '<div style="font-size:10px;font-weight:800;color:#64748B;">⏳ 未処理フォルダ待機</div>',
              '<div style="font-size:16px;font-weight:900;color:#0F172A;margin-top:2px;">' + summary.pendingCount + '<span style="font-size:11px;margin-left:2px;">枚</span></div>',
            '</div>',
            '<div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:12px;padding:8px;">',
              '<div style="font-size:10px;font-weight:800;color:#065F46;">🟢 正常（1円一致）</div>',
              '<div style="font-size:16px;font-weight:900;color:#059669;margin-top:2px;">' + summary.normalCount + '<span style="font-size:11px;margin-left:2px;">件</span></div>',
            '</div>',
            '<div style="background:#FEF2F2;border:2px solid #FECACA;border-radius:12px;padding:8px;">',
              '<div style="font-size:10px;font-weight:800;color:#991B1B;">🔴 要確認（金額ズレ）</div>',
              '<div style="font-size:16px;font-weight:900;color:#DC2626;margin-top:2px;">' + summary.reviewCount + '<span style="font-size:11px;margin-left:2px;">件</span></div>',
            '</div>',
            '<div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:8px;">',
              '<div style="font-size:10px;font-weight:800;color:#92400E;">🚨 エラー隔離</div>',
              '<div style="font-size:16px;font-weight:900;color:#D97706;margin-top:2px;">' + summary.errorCount + '<span style="font-size:11px;margin-left:2px;">件</span></div>',
            '</div>',
          '</div>',

          // 操作ボタン＆Googleドライブフォルダへの直行リンク
          '<div style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">',
            '<div style="display:flex;gap:6px;flex-wrap:wrap;">',
              '<button id="kf-gas-refresh-btn" type="button" style="background:#F1F5F9;color:#334155;border:1px solid #CBD5E1;border-radius:10px;padding:7px 12px;font-size:11px;font-weight:800;cursor:pointer;">🔄 最新状況を取得</button>',
              '<button id="kf-gas-run-now-btn" type="button" style="background:#059669;color:#fff;border:none;border-radius:10px;padding:7px 12px;font-size:11px;font-weight:800;cursor:pointer;">▶️ 未処理フォルダを今すぐ解析（最大10枚）</button>',
            '</div>',
            '<div style="display:flex;gap:6px;flex-wrap:wrap;font-size:11px;font-weight:800;">',
              env.unprocessedFolderUrl ? '<a href="' + env.unprocessedFolderUrl + '" target="_blank" rel="noreferrer" style="color:#2563EB;text-decoration:none;background:#EFF6FF;padding:5px 8px;border-radius:8px;border:1px solid #BFDBFE;">📁 未処理フォルダ</a>' : '',
              env.errorFolderUrl ? '<a href="' + env.errorFolderUrl + '" target="_blank" rel="noreferrer" style="color:#D97706;text-decoration:none;background:#FFFBEB;padding:5px 8px;border-radius:8px;border:1px solid #FDE68A;">🚨 エラー隔離フォルダ</a>' : '',
              env.spreadsheetUrl ? '<a href="' + env.spreadsheetUrl + '" target="_blank" rel="noreferrer" style="color:#059669;text-decoration:none;background:#ECFDF5;padding:5px 8px;border-radius:8px;border:1px solid #A7F3D0;">📊 スプレッドシート</a>' : '',
            '</div>',
          '</div>',

          // ③ KakeiFlowへのワンタップ取り込みバー
          '<div style="margin-top:14px;padding:12px;border-radius:14px;background:#F0FDF4;border:1px solid #86EFAC;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;">',
            '<div style="font-size:12px;font-weight:800;color:#065F46;">',
              '📥 KakeiFlow未取り込みの明細: <span style="font-size:15px;font-weight:900;color:#047857;">' + unimportedTxs.length + '件</span>',
            '</div>',
            '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">',
              '<select id="kf-gas-import-account" style="background:#fff;border:1px solid #86EFAC;border-radius:8px;padding:6px 8px;font-size:11px;font-weight:700;color:#0F172A;">' + accountsHtml + '</select>',
              '<button id="kf-gas-import-btn" type="button" style="background:#059669;color:#fff;border:none;border-radius:10px;padding:8px 14px;font-size:12px;font-weight:900;cursor:pointer;">KakeiFlowへ一括反映</button>',
            '</div>',
          '</div>',

          // ④ レシート別の明細＆「要確認（薄赤背景 #f4cccc）」確認リスト
          '<div style="margin-top:14px;space-y:8px;">',
            '<div style="font-size:12px;font-weight:900;color:#334155;margin-bottom:6px;">📋 解析済みレシート一覧（「要確認」は薄い赤色で表示）</div>',
            '<div style="max-height:240px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding-right:4px;">',
              receiptGroups.length === 0
                ? '<div style="text-align:center;padding:20px;background:#F8FAFC;border-radius:12px;font-size:12px;color:#94A3B8;font-weight:700;">まだ解析済みのレシートデータはありません</div>'
                : receiptGroups.slice(0, 20).map(function (rg) {
                    const isReview = rg.checkStatus === '要確認';
                    const diff = rg.calculatedTotal - rg.receiptTotal;
                    const diffStr = (diff > 0 ? '+' : '') + diff;
                    const bgStyle = isReview ? 'background:#f4cccc;border:2px solid #EF4444;' : 'background:#F8FAFC;border:1px solid #E2E8F0;';
                    const itemsListHtml = rg.items.map(function (it) {
                      return '<div style="display:flex;justify-content:space-between;font-size:11px;padding:2px 0;border-bottom:1px dashed rgba(0,0,0,0.08);">' +
                        '<span>・' + it.itemName + ' <span style="background:rgba(255,255,255,0.7);padding:1px 6px;border-radius:6px;font-weight:700;font-size:10px;">' + it.category + '</span></span>' +
                        '<span style="font-weight:800;">¥' + Number(it.price).toLocaleString() + '</span>' +
                      '</div>';
                    }).join('');

                    return '<div style="' + bgStyle + 'border-radius:12px;padding:10px;">' +
                      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;">' +
                        '<div style="font-size:12px;font-weight:900;color:#0F172A;">' +
                          (isReview ? '⚠️【要確認】' : '🟢【正常】') + ' ' + rg.date + ' ' + rg.storeName +
                        '</div>' +
                        '<div style="display:flex;align-items:center;gap:6px;">' +
                          '<span style="font-size:11px;font-weight:800;">レシート合計: ¥' + Number(rg.receiptTotal).toLocaleString() + ' / 明細計: ¥' + Number(rg.calculatedTotal).toLocaleString() + (isReview ? ' <strong style="color:#B91C1C;">(ズレ ' + diffStr + '円)</strong>' : '') + '</span>' +
                          (rg.imageUrl ? '<a href="' + rg.imageUrl + '" target="_blank" rel="noreferrer" style="background:#fff;color:#1E293B;border:1px solid #94A3B8;border-radius:6px;padding:3px 7px;font-size:10px;font-weight:800;text-decoration:none;">🖼️ 画像</a>' : '') +
                          (isReview && rg.fileId ? '<button type="button" data-resolve-id="' + rg.fileId + '" style="background:#059669;color:#fff;border:none;border-radius:6px;padding:3px 8px;font-size:10px;font-weight:800;cursor:pointer;">✓ 確認済にする</button>' : '') +
                        '</div>' +
                      '</div>' +
                      '<div style="margin-top:6px;background:rgba(255,255,255,0.65);border-radius:8px;padding:6px 8px;">' + itemsListHtml + '</div>' +
                    '</div>';
                  }).join(''),
            '</div>',
          '</div>',

          // ⑤ 初回起動時セットアップ（自分以外の人が使うときもワンタップでGoogleドライブ＆3シート自動作成）
          '<details style="margin-top:14px;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:14px;padding:10px 12px;">',
            '<summary style="font-size:12px;font-weight:900;color:#1E293B;cursor:pointer;">⚙️ 初回セットアップ・GAS接続設定（他の人が新規で使う場合もこちら）</summary>',
            '<div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;font-size:11px;">',
              '<div style="color:#475569;line-height:1.5;">',
                'スプレッドシートの「拡張機能 ＞ Apps Script」からウェブアプリとしてデプロイしたURLを貼り付け、<strong>「🚀 初回環境を自動作成」</strong>を押すと、その人のGoogleドライブ上に3つのフォルダ（未処理・処理済み・エラー隔離）と3つのシート・毎日23時トリガーが全自動で作られます。',
              '</div>',
              '<div>',
                '<label style="font-weight:800;color:#334155;display:block;margin-bottom:3px;">GAS Web App URL</label>',
                '<input id="kf-gas-url-input" type="url" placeholder="https://script.google.com/macros/s/.../exec" value="' + (s.gasWebhookUrl || '') + '" style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #94A3B8;font-size:12px;" />',
              '</div>',
              '<div>',
                '<label style="font-weight:800;color:#334155;display:block;margin-bottom:3px;">通知先Gmailアドレス（任意・空欄なら実行者のGoogleアカウントに自動設定）</label>',
                '<input id="kf-gas-email-input" type="email" placeholder="example@gmail.com" value="' + ((env && env.notifyEmail && !env.notifyEmail.startsWith('ここに')) ? env.notifyEmail : '') + '" style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #94A3B8;font-size:12px;" />',
              '</div>',
              '<div style="display:flex;gap:8px;margin-top:4px;">',
                '<button id="kf-gas-save-url-btn" type="button" style="flex:1;background:#1B2B48;color:#fff;border:none;border-radius:10px;padding:9px;font-size:12px;font-weight:800;cursor:pointer;">URLを保存して接続</button>',
                '<button id="kf-gas-init-env-btn" type="button" style="flex:1;background:#FF7717;color:#fff;border:none;border-radius:10px;padding:9px;font-size:12px;font-weight:800;cursor:pointer;">🚀 初回環境を自動作成（3フォルダ＋3シート）</button>',
              '</div>',
            '</div>',
          '</details>',
        '</div>'
      ].join('');

      // イベントバインド
      const closeBtn = document.getElementById('kf-gas-close-btn');
      if (closeBtn) closeBtn.onclick = function () { modal.style.display = 'none'; };

      const hubRefreshBtn = document.getElementById('kf-hub-refresh-btn');
      if (hubRefreshBtn) hubRefreshBtn.onclick = fetchReceiptHubPending;

      const hubImportBtn = document.getElementById('kf-hub-import-btn');
      if (hubImportBtn) hubImportBtn.onclick = handleImportFromReceiptHub;

      const hubSavePassBtn = document.getElementById('kf-hub-save-pass-btn');
      if (hubSavePassBtn) {
        hubSavePassBtn.onclick = function () {
          const ownerVal = (document.getElementById('kf-hub-owner-select').value || '').trim();
          const v = (document.getElementById('kf-hub-passcode-input').value || '').trim();
          saveKakeiSettings({ receiptHubOwner: ownerVal, receiptHubPasscode: v });
          fetchReceiptHubPending();
        };
      }

      const fileInput = document.getElementById('kf-gas-file-input');
      let immediateMode = false;

      const queueBtn = document.getElementById('kf-gas-upload-queue-btn');
      if (queueBtn && fileInput) {
        queueBtn.onclick = function () {
          immediateMode = false;
          fileInput.click();
        };
      }

      const nowBtn = document.getElementById('kf-gas-upload-now-btn');
      if (nowBtn && fileInput) {
        nowBtn.onclick = function () {
          immediateMode = true;
          fileInput.click();
        };
      }

      if (fileInput) {
        fileInput.onchange = function (ev) {
          const files = ev.target.files;
          if (files && files.length > 0) {
            handleUploadReceipts(files, immediateMode).catch(function (err) {
              alert('アップロードエラー: ' + err.message);
            });
          }
        };
      }

      const refreshBtn = document.getElementById('kf-gas-refresh-btn');
      if (refreshBtn) refreshBtn.onclick = fetchGasStatus;

      const runNowBtn = document.getElementById('kf-gas-run-now-btn');
      if (runNowBtn) runNowBtn.onclick = handleRunNow;

      const importBtn = document.getElementById('kf-gas-import-btn');
      if (importBtn) importBtn.onclick = handleImportToKakeiFlow;

      const saveUrlBtn = document.getElementById('kf-gas-save-url-btn');
      if (saveUrlBtn) {
        saveUrlBtn.onclick = function () {
          const val = (document.getElementById('kf-gas-url-input').value || '').trim();
          saveKakeiSettings({ gasWebhookUrl: val });
          fetchGasStatus();
        };
      }

      const initEnvBtn = document.getElementById('kf-gas-init-env-btn');
      if (initEnvBtn) initEnvBtn.onclick = handleInitEnvironment;

      // 「確認済にする」ボタンのイベント
      const resolveBtns = modal.querySelectorAll('[data-resolve-id]');
      resolveBtns.forEach(function (btn) {
        btn.onclick = function () {
          const fid = btn.getAttribute('data-resolve-id');
          handleResolveStatus(fid);
        };
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initReceiptSyncUI);
  } else {
    initReceiptSyncUI();
  }
})();
