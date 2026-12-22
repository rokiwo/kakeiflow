/* ==========================================================================
 * KakeiFlow Store, Persistence & Migration Engine
 * - Backward compatible with kakeiflow_store_data_permanent / v6
 *   and kakeiflow_secure_settings_permanent / v6 (used by receipt-gas-sync.js)
 * - Default & one-time migration resets non-fixed transactions (income &
 *   variable expenses) while keeping all fixed cost rules & fixed entries.
 * - Auto-executes monthly fixed costs & automatic credit card withdrawals.
 * ========================================================================== */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(
      require('./cardBilling.js'),
      require('./investments.js'),
      require('./loans.js')
    );
  } else {
    root.KFStore = factory(root.KFCardBilling, root.KFInvestments, root.KFLoans);
  }
})(typeof globalThis !== 'undefined' ? globalThis : window, function (CardBilling, Investments, Loans) {
  'use strict';

  const STORE_KEY_PRIMARY = 'kakeiflow_store_data_permanent';
  const STORE_KEY_LEGACY = 'kakeiflow_store_data_v6';
  const STORE_SEARCH_KEYS = [
    'kakeiflow_store_data_permanent',
    'kakeiflow_store_data_v6',
    'kakeiflow_store_data_v5',
    'kakeiflow_store_data_v4',
    'kakeiflow_store_data_v3',
    'kakeiflow_store_data_v2',
    'kakeiflow_store_data_v1',
    'kakeiflow_store_data'
  ];

  const SETTINGS_KEY_PRIMARY = 'kakeiflow_secure_settings_permanent';
  const SETTINGS_KEY_LEGACY = 'kakeiflow_secure_settings_v6';
  const AUTO_BACKUP_KEY = 'kakeiflow_auto_backups_v1';
  const MAX_AUTO_BACKUPS = 7;
  const IDB_NAME = 'KakeiFlowBackupDB';
  const IDB_STORE = 'kv';
  const SETTINGS_SEARCH_KEYS = [
    'kakeiflow_secure_settings_permanent',
    'kakeiflow_secure_settings_v6',
    'kakeiflow_secure_settings_v5',
    'kakeiflow_secure_settings_v4',
    'kakeiflow_secure_settings'
  ];

  const DEFAULT_CATEGORIES = [
    {
      id: 'cat-food', name: '食費', type: 'expense', color: '#FF7717', icon: '🍽️',
      subCategories: [
        { id: 'sub-food-grocery', name: 'スーパー・食料品', minorTags: ['ハローズ', 'トライアル', '食材', '飲料・お酒'] },
        { id: 'sub-food-nightshift', name: '夜勤おやつ・軽食', minorTags: ['おかし・チョコ', 'カップ麺・パン', 'コーヒー・飲料', 'スイーツ'] },
        { id: 'sub-food-eatingout', name: '外食・ランチ', minorTags: ['ランチ', '夕食', 'テイクアウト'] },
        { id: 'sub-food-cafe', name: 'コンビニ・カフェ', minorTags: ['コンビニ', 'カフェ', '自販機'] }
      ]
    },
    {
      id: 'cat-daily', name: '日用品・家族', type: 'expense', color: '#74BF93', icon: '🧴',
      subCategories: [
        { id: 'sub-daily-consumables', name: 'ドラッグストア・日用品', minorTags: ['消耗品', '洗剤・紙類', 'ネット通販'] },
        { id: 'sub-daily-wife', name: '妻へ', minorTags: ['毎月固定'] }
      ]
    },
    {
      id: 'cat-car', name: '自動車', type: 'expense', color: '#4B5563', icon: '🚗',
      subCategories: [
        { id: 'sub-car-gas', name: 'ガソリン・駐車場', minorTags: ['ガソリン', '駐車場・ETC'] },
        { id: 'sub-car-shaken', name: '車検・整備', minorTags: ['車検積立', 'メンテナンス'] },
        { id: 'sub-car-lease', name: 'リース', minorTags: ['カーリース'] }
      ]
    },
    {
      id: 'cat-utility', name: '水道・光熱費', type: 'expense', color: '#2998D5', icon: '🚰',
      subCategories: [
        { id: 'sub-util-actual', name: '電気・ガス・水道', minorTags: ['電気代', 'ガス代', '水道代'] },
        { id: 'sub-util-save', name: '光熱費積立', minorTags: ['毎月積立'] }
      ]
    },
    {
      id: 'cat-medical', name: '医療・保険', type: 'expense', color: '#E85C90', icon: '🩺',
      subCategories: [
        { id: 'sub-med-hosp', name: '病院・薬', minorTags: ['診察代', '薬代'] },
        { id: 'sub-med-save', name: '積立', minorTags: ['医療・保険積立'] }
      ]
    },
    {
      id: 'cat-work-study', name: '教養・仕事投資', type: 'expense', color: '#6F7CC4', icon: '📘',
      subCategories: [
        { id: 'sub-work-invest', name: '仕事への投資', minorTags: ['ツール・サブスク', '書籍'] },
        { id: 'sub-work-study', name: '自己投資・資格', minorTags: ['参考書', '講座'] }
      ]
    },
    {
      id: 'cat-housing', name: '住宅', type: 'expense', color: '#2E9E6B', icon: '🏠',
      subCategories: [
        { id: 'sub-house-loan', name: 'ローン返済', minorTags: ['住宅ローン'] },
        { id: 'sub-house-mgmt', name: '管理費・積立金', minorTags: ['管理費・修繕積立金'] },
        { id: 'sub-house-tax', name: '固定資産税積立', minorTags: ['固定資産税'] },
        { id: 'sub-house-ins', name: '地震・火災保険', minorTags: ['火災・地震保険'] }
      ]
    },
    {
      id: 'cat-saving-other', name: '貯金・その他積立', type: 'expense', color: '#64748B', icon: '🐖',
      subCategories: [
        { id: 'sub-sav-couple', name: '夫婦貯金', minorTags: ['共通貯金'] },
        { id: 'sub-sav-general', name: '積立', minorTags: ['予備積立'] },
        { id: 'sub-sav-unknown', name: '残高調整', minorTags: ['差額調整'] }
      ]
    },
    {
      id: 'cat-invest', name: '資産形成・投資', type: 'expense', color: '#4F46E5', icon: '📈',
      subCategories: [
        { id: 'sub-inv-nisa', name: 'NISA', minorTags: ['NISA積立'] },
        { id: 'sub-inv-ideco', name: 'iDeCo', minorTags: ['iDeCo掛金'] }
      ]
    },
    {
      id: 'cat-clothes', name: '衣服・美容', type: 'expense', color: '#EC4899', icon: '👕',
      subCategories: [
        { id: 'sub-clothes-wear', name: '衣類・ファッション', minorTags: ['服', '靴', '下着'] },
        { id: 'sub-clothes-beauty', name: '美容・コスメ', minorTags: ['美容院', '化粧品', 'スキンケア'] }
      ]
    },
    {
      id: 'cat-hobby', name: '趣味・娯楽・交際', type: 'expense', color: '#8B5CF6', icon: '🎁',
      subCategories: [
        { id: 'sub-hobby-goods', name: '趣味・雑貨', minorTags: ['書籍', '雑貨', '趣味'] },
        { id: 'sub-hobby-social', name: 'レジャー・交際', minorTags: ['レジャー', 'プレゼント', '手土産'] }
      ]
    },
    {
      id: 'cat-misc', name: 'その他・雑費', type: 'expense', color: '#94A3B8', icon: '📦',
      subCategories: [
        { id: 'sub-misc-other', name: 'その他', minorTags: ['雑費', '手数料'] }
      ]
    },
    {
      id: 'cat-income', name: '収入', type: 'income', color: '#059669', icon: '💴',
      subCategories: [
        { id: 'sub-inc-salary', name: '給与', minorTags: ['月給', '夜勤手当', '賞与'] },
        { id: 'sub-inc-other', name: '臨時収入・ポイント', minorTags: ['キャッシュバック', '残高調整'] }
      ]
    }
  ];

  const PRESET_BANKS = [
    { id: 'acc-bank-minato', name: 'みなと銀行', type: 'bank', icon: '🏦', balance: 0, color: '#059669' },
    { id: 'acc-bank-ja', name: 'JAバンク', type: 'bank', icon: '🏦', balance: 0, color: '#16A34A' },
    { id: 'acc-bank-smbc', name: '三井住友銀行', type: 'bank', icon: '🏦', balance: 0, color: '#047857' }
  ];

  const EXTRA_RECEIPT_CATEGORY_IDS = ['cat-clothes', 'cat-hobby', 'cat-misc'];

  function ensureExtraReceiptCategories(groups) {
    const list = Array.isArray(groups) ? groups.slice() : [];
    const existingIds = new Set(list.map(function (c) { return c && c.id; }));
    const existingNames = new Set(list.map(function (c) { return c && c.name; }));
    const toAdd = DEFAULT_CATEGORIES.filter(function (c) {
      return EXTRA_RECEIPT_CATEGORY_IDS.indexOf(c.id) !== -1 &&
        !existingIds.has(c.id) &&
        !existingNames.has(c.name);
    }).map(function (c) { return JSON.parse(JSON.stringify(c)); });
    if (toAdd.length === 0) return list;
    const incomeIdx = list.findIndex(function (c) { return c && c.type === 'income'; });
    if (incomeIdx >= 0) {
      list.splice.apply(list, [incomeIdx, 0].concat(toAdd));
    } else {
      Array.prototype.push.apply(list, toAdd);
    }
    return list;
  }

  function isExternalInvestmentReserve(accId) {
    return accId === 'acc-res-nisa' || accId === 'acc-res-ideco';
  }

  function createDefaultAccounts() {
    return [
      Object.assign({}, PRESET_BANKS[0]),
      Object.assign({}, PRESET_BANKS[1]),
      Object.assign({}, PRESET_BANKS[2]),
      { id: 'acc-card-main', name: 'クレジットカード', type: 'credit_card', icon: '💳', balance: 0, linkedBankAccountId: 'acc-bank-minato', closingDay: 31, paymentDay: 27, paymentMonthOffset: 1, settledCycles: [], color: '#F59E0B' },
      { id: 'acc-cash-wallet', name: '現金', type: 'cash', icon: '👛', balance: 0, color: '#2563EB' },
      { id: 'acc-emoney-paypay', name: 'PayPay', type: 'emoney', icon: '📱', balance: 0, color: '#EF4444' },
      { id: 'acc-emoney-halows', name: 'ハローズカード', type: 'emoney', icon: '🛒', balance: 0, color: '#16A34A' },
      { id: 'acc-emoney-trial', name: 'トライアルカード', type: 'emoney', icon: '🛒', balance: 0, color: '#0284C7' },
      { id: 'acc-res-nisa', name: 'NISA', type: 'reserve', icon: '📈', balance: 10000, deductBankOnDeposit: true, defaultCategory: '資産形成・投資', defaultSubCategory: 'NISA', color: '#4F46E5' },
      { id: 'acc-res-ideco', name: 'iDeCo', type: 'reserve', icon: '🛡️', balance: 5000, deductBankOnDeposit: true, defaultCategory: '資産形成・投資', defaultSubCategory: 'iDeCo', color: '#059669' },
      { id: 'acc-res-utility', name: '光熱費積立', type: 'reserve', icon: '🚰', balance: 20000, linkedBankAccountId: 'acc-bank-minato', deductBankOnDeposit: false, defaultCategory: '水道・光熱費', defaultSubCategory: '電気・ガス・水道', color: '#2998D5' },
      { id: 'acc-res-medical', name: '医療・保険積立', type: 'reserve', icon: '🩺', balance: 9000, linkedBankAccountId: 'acc-bank-minato', deductBankOnDeposit: false, defaultCategory: '医療・保険', defaultSubCategory: '病院・薬', color: '#E85C90' },
      { id: 'acc-res-shaken', name: '車検積立', type: 'reserve', icon: '🚗', balance: 5000, linkedBankAccountId: 'acc-bank-minato', deductBankOnDeposit: false, defaultCategory: '自動車', defaultSubCategory: '車検・整備', color: '#4B5563' },
      { id: 'acc-res-tax', name: '固定資産税積立', type: 'reserve', icon: '🏠', balance: 7500, linkedBankAccountId: 'acc-bank-minato', deductBankOnDeposit: false, defaultCategory: '住宅', defaultSubCategory: '固定資産税積立', color: '#2E9E6B' },
      { id: 'acc-res-fire-ins', name: '地震・火災保険', type: 'reserve', icon: '🏠', balance: 3000, linkedBankAccountId: 'acc-bank-minato', deductBankOnDeposit: false, defaultCategory: '住宅', defaultSubCategory: '地震・火災保険', color: '#2E9E6B' },
      { id: 'acc-res-couple', name: '夫婦貯金', type: 'reserve', icon: '💑', balance: 35000, linkedBankAccountId: 'acc-bank-minato', deductBankOnDeposit: false, defaultCategory: '貯金・その他積立', defaultSubCategory: '夫婦貯金', color: '#64748B' },
      { id: 'acc-res-other', name: '予備積立', type: 'reserve', icon: '🐖', balance: 5000, linkedBankAccountId: 'acc-bank-minato', deductBankOnDeposit: false, defaultCategory: '貯金・その他積立', defaultSubCategory: '積立', color: '#94A3B8' }
    ];
  }

  function createDefaultRecurringRules(monthStr) {
    const m = monthStr || CardBilling.todayYMD().slice(0, 7);
    return [
      { id: 'rec-1-ideco', name: 'iDeCo', amount: 5000, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', toReserveAccountId: 'acc-res-ideco', category: '資産形成・投資', subCategory: 'iDeCo', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-2-utility', name: '光熱費積立', amount: 20000, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', toReserveAccountId: 'acc-res-utility', category: '水道・光熱費', subCategory: '光熱費積立', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-3-mgmt', name: '管理費・積立金', amount: 23150, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', category: '住宅', subCategory: '管理費・積立金', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-4-loan', name: 'ローン返済', amount: 38864, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', category: '住宅', subCategory: 'ローン返済', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-5-wife', name: '妻へ', amount: 5000, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', category: '日用品・家族', subCategory: '妻へ', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-6-work', name: '仕事への投資', amount: 980, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', category: '教養・仕事投資', subCategory: '仕事への投資', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-7-med-save', name: '医療・保険積立', amount: 9000, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', toReserveAccountId: 'acc-res-medical', category: '医療・保険', subCategory: '積立', minorCategory: '医療・保険積立', lastExecutedMonth: m, isActive: true },
      { id: 'rec-8-nisa', name: 'NISA', amount: 10000, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', toReserveAccountId: 'acc-res-nisa', category: '資産形成・投資', subCategory: 'NISA', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-9-shaken', name: '車検・整備', amount: 5000, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', toReserveAccountId: 'acc-res-shaken', category: '自動車', subCategory: '車検・整備', minorCategory: '車検積立', lastExecutedMonth: m, isActive: true },
      { id: 'rec-10-couple', name: '夫婦貯金', amount: 35000, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', toReserveAccountId: 'acc-res-couple', category: '貯金・その他積立', subCategory: '夫婦貯金', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-11-fire-ins', name: '地震・火災保険', amount: 3000, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', toReserveAccountId: 'acc-res-fire-ins', category: '住宅', subCategory: '地震・火災保険', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-12-lease', name: 'リース', amount: 17820, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', category: '自動車', subCategory: 'リース', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-13-prop-tax', name: '固定資産税積立', amount: 7500, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', toReserveAccountId: 'acc-res-tax', category: '住宅', subCategory: '固定資産税積立', minorCategory: '', lastExecutedMonth: m, isActive: true },
      { id: 'rec-14-other-save', name: '予備積立', amount: 5000, dayOfMonth: 1, fromAccountId: 'acc-bank-minato', toReserveAccountId: 'acc-res-other', category: '貯金・その他積立', subCategory: '積立', minorCategory: '予備積立', lastExecutedMonth: m, isActive: true }
    ];
  }

  /**
   * Default initial transactions: ONLY the 14 fixed recurring costs (no salary / no variable).
   * Stamps `reserveAllocation` on bank-internal reserve deposits and `appliedToAccounts: false`
   * because initial bank balances start at ¥0 (not yet deducted).
   */
  function createDefaultFixedTransactions(rules, monthStr, accounts) {
    const m = monthStr || CardBilling.todayYMD().slice(0, 7);
    const date = m + '-01';
    const accList = Array.isArray(accounts) ? accounts : createDefaultAccounts();
    return (rules || []).filter(function (r) { return r.isActive; }).map(function (r, idx) {
      const targetReserve = r.toReserveAccountId
        ? accList.find(function (a) { return a.id === r.toReserveAccountId; })
        : null;
      const isReserveAlloc = Boolean(
        targetReserve &&
        targetReserve.type === 'reserve' &&
        !isExternalInvestmentReserve(targetReserve.id) &&
        targetReserve.deductBankOnDeposit !== true
      );
      return {
        id: 'tx-fixed-' + m + '-' + r.id,
        type: 'expense',
        date: date,
        amount: r.amount,
        fromAccountId: r.fromAccountId,
        toAccountId: r.toReserveAccountId || undefined,
        reserveAllocation: isReserveAlloc,
        appliedToAccounts: false,
        category: r.category,
        subCategory: r.subCategory || '',
        minorCategory: r.minorCategory || '',
        description: r.name,
        recurringRuleId: r.id,
        source: 'recurring',
        createdAt: new Date(Date.now() - idx * 1000).toISOString()
      };
    });
  }

  function createDefaultStore(now) {
    const today = CardBilling.todayYMD(now);
    const curMonth = today.slice(0, 7);
    const rules = createDefaultRecurringRules(curMonth);
    const accounts = createDefaultAccounts();
    return {
      accounts: accounts,
      transactions: createDefaultFixedTransactions(rules, curMonth, accounts),
      recurringRules: rules,
      categoryGroups: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
      sinkingFunds: [],
      cardSettlements: [],
      investmentAccounts: Investments.defaultInvestmentAccounts(),
      investmentSnapshots: [],
      loans: Loans ? Loans.defaultLoans() : [],
      aggregationStartDate: '',
      profileMode: 'personal',
      migrations: {
        nonFixedResetV2: new Date().toISOString(),
        presetBanksV3: new Date().toISOString(),
        reserveBankLinkV4: new Date().toISOString()
      }
    };
  }

  /**
   * Clean general-purpose starter store for sharing KakeiFlow with other people (?mode=starter).
   * Contains ZERO personal bank names, ZERO personal fixed costs, and starts aggregation from today.
   */
  function createStarterStore(now) {
    const today = CardBilling.todayYMD(now);
    const starterCats = [
      { id: 'cat-food', name: '食費', type: 'expense', color: '#FF7717', icon: '🍽️', subCategories: [{ id: 'sub-food-g', name: 'スーパー・食料品', minorTags: ['食材', '飲料'] }, { id: 'sub-food-o', name: '外食・カフェ', minorTags: ['ランチ', '外食', 'コンビニ'] }] },
      { id: 'cat-daily', name: '日用品', type: 'expense', color: '#74BF93', icon: '🧴', subCategories: [{ id: 'sub-daily-c', name: '消耗品・雑貨', minorTags: ['日用品', 'ネット通販'] }] },
      { id: 'cat-car', name: '交通・車', type: 'expense', color: '#4B5563', icon: '🚗', subCategories: [{ id: 'sub-car-g', name: 'ガソリン・交通費', minorTags: ['ガソリン', '電車・バス', '駐車場'] }] },
      { id: 'cat-utility', name: '水道・光熱費', type: 'expense', color: '#2998D5', icon: '🚰', subCategories: [{ id: 'sub-util-a', name: '電気・ガス・水道', minorTags: ['電気代', 'ガス代', '水道代'] }] },
      { id: 'cat-comm', name: '通信・サブスク', type: 'expense', color: '#6366F1', icon: '📱', subCategories: [{ id: 'sub-comm-p', name: 'スマホ・ネット', minorTags: ['携帯代', 'Wi-Fi', 'サブスク'] }] },
      { id: 'cat-housing', name: '住宅・家賃', type: 'expense', color: '#2E9E6B', icon: '🏠', subCategories: [{ id: 'sub-house-r', name: '家賃・ローン', minorTags: ['家賃', '住宅ローン'] }] },
      { id: 'cat-medical', name: '医療・保険', type: 'expense', color: '#E85C90', icon: '🩺', subCategories: [{ id: 'sub-med-h', name: '病院・薬・保険', minorTags: ['病院', '薬', '保険'] }] },
      { id: 'cat-hobby', name: '趣味・交際費', type: 'expense', color: '#F59E0B', icon: '🎉', subCategories: [{ id: 'sub-hob-g', name: '趣味・レジャー', minorTags: ['趣味', '交際費', '旅行'] }] },
      { id: 'cat-saving-other', name: '貯金・その他', type: 'expense', color: '#64748B', icon: '🐖', subCategories: [{ id: 'sub-sav-g', name: '積立・その他', minorTags: ['積立', 'その他'] }] },
      { id: 'cat-invest', name: '資産形成・投資', type: 'expense', color: '#4F46E5', icon: '📈', subCategories: [{ id: 'sub-inv-n', name: 'NISA・iDeCo', minorTags: ['NISA', 'iDeCo'] }] },
      { id: 'cat-income', name: '収入', type: 'income', color: '#059669', icon: '💴', subCategories: [{ id: 'sub-inc-s', name: '給与・賞与', minorTags: ['給与', '賞与', '臨時収入'] }] }
    ];
    return {
      accounts: [
        { id: 'acc-bank-main', name: 'メイン銀行', type: 'bank', icon: '🏦', balance: 0, color: '#059669' },
        { id: 'acc-card-main', name: 'クレジットカード', type: 'credit_card', icon: '💳', balance: 0, linkedBankAccountId: 'acc-bank-main', closingDay: 31, paymentDay: 27, paymentMonthOffset: 1, settledCycles: [], color: '#F59E0B' },
        { id: 'acc-cash-wallet', name: '現金（財布）', type: 'cash', icon: '👛', balance: 0, color: '#2563EB' },
        { id: 'acc-emoney-paypay', name: 'PayPay', type: 'emoney', icon: '📱', balance: 0, color: '#EF4444' },
        { id: 'acc-res-nisa', name: 'NISA', type: 'reserve', icon: '📈', balance: 0, deductBankOnDeposit: true, defaultCategory: '資産形成・投資', color: '#4F46E5' },
        { id: 'acc-res-ideco', name: 'iDeCo', type: 'reserve', icon: '🛡️', balance: 0, deductBankOnDeposit: true, defaultCategory: '資産形成・投資', color: '#059669' },
        { id: 'acc-res-other', name: '特別費積立', type: 'reserve', icon: '🐖', balance: 0, linkedBankAccountId: 'acc-bank-main', deductBankOnDeposit: false, defaultCategory: '貯金・その他', color: '#64748B' }
      ],
      transactions: [],
      recurringRules: [],
      categoryGroups: starterCats,
      sinkingFunds: [],
      cardSettlements: [],
      investmentAccounts: [
        { id: 'inv-nisa-1', name: 'NISA（積立）', group: 'nisa', mode: 'recurring', linkedRuleId: '', pastMonthsOffset: 0, pastPrincipalOffset: 0, color: '#EA580C', icon: '📈' },
        { id: 'inv-ideco-1', name: 'iDeCo', group: 'ideco', mode: 'recurring', linkedRuleId: '', pastMonthsOffset: 0, pastPrincipalOffset: 0, color: '#059669', icon: '🛡️' }
      ],
      investmentSnapshots: [],
      loans: [],
      aggregationStartDate: today,
      profileMode: 'starter',
      migrations: {
        nonFixedResetV2: new Date().toISOString(),
        presetBanksV3: new Date().toISOString(),
        reserveBankLinkV4: new Date().toISOString()
      }
    };
  }

  function ensureReserveBankLinks(store) {
    const accounts = (store.accounts || []).slice();
    const rules = store.recurringRules || [];
    const fallbackBank = accounts.find(function (a) { return a.type === 'bank'; });
    const fallbackBankId = fallbackBank ? fallbackBank.id : '';

    const nextAccounts = accounts.map(function (acc) {
      if (acc.type !== 'reserve') return acc;
      if (isExternalInvestmentReserve(acc.id)) {
        return Object.assign({}, acc, { deductBankOnDeposit: true });
      }
      const next = Object.assign({}, acc);
      if (typeof next.deductBankOnDeposit !== 'boolean') {
        next.deductBankOnDeposit = false;
      }
      if (typeof next.linkedBankAccountId !== 'string') {
        const matchedRule = rules.find(function (r) { return r && r.toReserveAccountId === acc.id; });
        const ruleSrc = matchedRule && accounts.find(function (a) { return a.id === matchedRule.fromAccountId && a.type === 'bank'; });
        next.linkedBankAccountId = ruleSrc ? ruleSrc.id : fallbackBankId;
      }
      return next;
    });

    return Object.assign({}, store, {
      accounts: nextAccounts,
      migrations: Object.assign({}, store.migrations || {}, {
        reserveBankLinkV4: new Date().toISOString()
      })
    });
  }

  function ensurePresetBanks(store) {
    let accounts = (store.accounts || []).slice();
    let recurringRules = (store.recurringRules || []).slice();
    let transactions = (store.transactions || []).slice();

    // If an untouched placeholder acc-bank-main (balance 0) exists, replace it cleanly with みなと銀行
    const placeholderIdx = accounts.findIndex(function (a) {
      return (
        a.id === 'acc-bank-main' &&
        (a.name === 'メイン銀行' || a.name === '銀行口座') &&
        (Number(a.balance) || 0) === 0
      );
    });
    if (placeholderIdx >= 0 && !accounts.some(function (a) { return a.id === 'acc-bank-minato' || a.name === 'みなと銀行'; })) {
      accounts[placeholderIdx] = Object.assign({}, PRESET_BANKS[0]);
      accounts = accounts.map(function (a) {
        return a.linkedBankAccountId === 'acc-bank-main'
          ? Object.assign({}, a, { linkedBankAccountId: 'acc-bank-minato' })
          : a;
      });
      recurringRules = recurringRules.map(function (r) {
        return r.fromAccountId === 'acc-bank-main'
          ? Object.assign({}, r, { fromAccountId: 'acc-bank-minato' })
          : r;
      });
      transactions = transactions.map(function (t) {
        if (t.fromAccountId === 'acc-bank-main') t = Object.assign({}, t, { fromAccountId: 'acc-bank-minato' });
        if (t.toAccountId === 'acc-bank-main') t = Object.assign({}, t, { toAccountId: 'acc-bank-minato' });
        return t;
      });
    }

    // Add any missing preset banks (みなと銀行, JAバンク, 三井住友銀行) near the top
    const toInsert = [];
    PRESET_BANKS.forEach(function (preset) {
      const exists = accounts.some(function (a) {
        return a.type === 'bank' && (a.id === preset.id || a.name === preset.name);
      });
      if (!exists) toInsert.push(Object.assign({}, preset));
    });
    if (toInsert.length > 0) {
      const firstNonBankIdx = accounts.findIndex(function (a) { return a.type !== 'bank'; });
      if (firstNonBankIdx === -1) {
        accounts = accounts.concat(toInsert);
      } else {
        accounts = accounts.slice(0, firstNonBankIdx).concat(toInsert, accounts.slice(firstNonBankIdx));
      }
    }

    return Object.assign({}, store, {
      accounts: accounts,
      recurringRules: recurringRules,
      transactions: transactions,
      migrations: Object.assign({}, store.migrations || {}, {
        presetBanksV3: new Date().toISOString()
      })
    });
  }

  function isFixedTransaction(tx) {
    if (!tx) return false;
    return tx.source === 'recurring' || Boolean(tx.recurringRuleId);
  }

  /**
   * Returns true if tx is a bank-internal reserve allocation (money stays inside the bank
   * in a labeled bucket and will be counted as actual expense when spent from the reserve).
   * Prevents double-counting monthly reserve allocations + actual reserve spending!
   */
  function isReserveAllocationTx(tx, accounts) {
    if (!tx || tx.type !== 'expense') return false;
    if (tx.reserveAllocation === true) return true;
    if (tx.reserveAllocation === false) return false;
    if (!tx.toAccountId) return false;
    if (isExternalInvestmentReserve(tx.toAccountId)) return false;
    const toAcc = Array.isArray(accounts)
      ? accounts.find(function (a) { return a.id === tx.toAccountId; })
      : null;
    if (toAcc) {
      return toAcc.type === 'reserve' && toAcc.deductBankOnDeposit !== true;
    }
    return String(tx.toAccountId).indexOf('acc-res-') === 0;
  }

  /**
   * Shared auto-matching helper for reserve accounts (used by manual input, AI input, and GAS receipt sync).
   */
  function findAutoMatchingReserve(accounts, category, subCategory, description) {
    const reserves = (accounts || []).filter(function (a) {
      return a && a.type === 'reserve' && !isExternalInvestmentReserve(a.id);
    });
    const hay = ((subCategory || '') + ' ' + (description || '')).toLowerCase();
    for (let i = 0; i < reserves.length; i++) {
      const r = reserves[i];
      const matchCat = (r.autoMatchCategory || '').trim();
      const matchKw = (r.autoMatchKeyword || '').trim().toLowerCase();
      if (!matchCat && !matchKw) continue;
      const catOk = !matchCat || matchCat === category;
      const kwOk = !matchKw || hay.includes(matchKw);
      if (catOk && kwOk) return r;
    }
    return null;
  }

  /**
   * Reset all non-fixed transactions (removes all incomes and variable expenses,
   * preserving fixed cost rules and fixed recurring transactions).
   * Also cleans up orphaned card settledCycles/cardSettlements and folds loan prepayments
   * into baseBalance so loan remaining stays accurate without dangling tx references.
   */
  function resetNonFixedTransactions(store, asOfDateStr) {
    const keptTxs = (store.transactions || []).filter(isFixedTransaction);
    const removedCount = (store.transactions || []).length - keptTxs.length;
    const keptCycleKeys = new Set(
      keptTxs.map(function (t) { return t.settledCycleKey; }).filter(Boolean)
    );

    // Recompute credit card balances & prune orphaned settledCycles
    const accounts = (store.accounts || []).map(function (acc) {
      if (acc.type === 'credit_card') {
        const cleanedCycles = (Array.isArray(acc.settledCycles) ? acc.settledCycles : []).filter(function (ck) {
          return keptCycleKeys.has(ck);
        });
        const cardCopy = Object.assign({}, acc, { settledCycles: cleanedCycles });
        const s = CardBilling.getCardSummary(cardCopy, keptTxs, asOfDateStr);
        cardCopy.balance = s.totalUnsettled;
        return cardCopy;
      }
      return Object.assign({}, acc);
    });

    // Fold existing loan prepayments into baseBalance before clearing prepayment history
    // so current loan remaining balance stays accurate with zero orphaned prepayment tx references
    let nextLoans = store.loans;
    if (Loans && Array.isArray(store.loans)) {
      const curSummary = Loans.getLoanSummary(store);
      nextLoans = curSummary.items.map(function (it) {
        const execKept = Loans.getRuleExecutedLoanStats({ transactions: keptTxs }, it.loan.linkedRuleId);
        return Object.assign({}, it.loan, {
          baseBalance: it.loan.isConfigured ? (it.remaining + execKept.executedTotal) : 0,
          prepayments: []
        });
      });
    }

    return {
      store: Object.assign({}, store, {
        accounts: accounts,
        transactions: keptTxs,
        cardSettlements: [],
        loans: nextLoans,
        migrations: Object.assign({}, store.migrations || {}, {
          nonFixedResetV2: new Date().toISOString()
        })
      }),
      removedCount: removedCount
    };
  }

  /**
   * Apply a transaction delta (+1 for add, -1 for remove) to accounts array.
   * Reserve-bank linking rules:
   *  1) Bank-internal reserve deposit (expense -> reserve with deductBankOnDeposit === false):
   *     DOES NOT deduct from the bank account; only increments the reserve bucket.
   *  2) Spending / withdrawing FROM a bank-internal reserve (expense from reserve):
   *     Deducts from BOTH the reserve bucket AND its linked bank account!
   *  3) External reserves (NISA / iDeCo) or reserves with deductBankOnDeposit === true:
   *     Deducts from bank on deposit as usual.
   */
  function applyTransactionToAccounts(accounts, tx, dir) {
    const d = (Number(tx.amount) || 0) * (dir == null ? 1 : dir);
    const list = accounts || [];
    const toAcc = tx.toAccountId ? list.find(function (a) { return a.id === tx.toAccountId; }) : null;
    const fromAcc = tx.fromAccountId ? list.find(function (a) { return a.id === tx.fromAccountId; }) : null;

    const skipFromDeduction =
      tx.type === 'expense' &&
      (tx.reserveAllocation === true ||
        (tx.reserveAllocation !== false &&
          toAcc &&
          toAcc.type === 'reserve' &&
          !isExternalInvestmentReserve(toAcc.id) &&
          toAcc.deductBankOnDeposit !== true));

    let linkedBankToDeduct = '';
    if (tx.type === 'expense' && fromAcc && fromAcc.type === 'reserve' && !isExternalInvestmentReserve(fromAcc.id)) {
      if (typeof tx.linkedBankAccountId === 'string') {
        linkedBankToDeduct = tx.linkedBankAccountId;
      } else if (fromAcc.linkedBankAccountId) {
        linkedBankToDeduct = fromAcc.linkedBankAccountId;
      }
    }

    return list.map(function (acc) {
      let bal = Number(acc.balance) || 0;

      if (tx.fromAccountId && acc.id === tx.fromAccountId) {
        if (!skipFromDeduction) {
          if (acc.type === 'credit_card') {
            if (tx.type === 'expense' || tx.type === 'transfer') bal += d;
          } else {
            if (tx.type === 'expense' || tx.type === 'transfer') bal -= d;
          }
        }
      }

      if (tx.toAccountId && acc.id === tx.toAccountId) {
        if (acc.type === 'credit_card') {
          if (tx.type === 'transfer') bal = Math.max(0, bal - d);
        } else {
          if (tx.type === 'transfer' || tx.type === 'income' || (tx.type === 'expense' && acc.type === 'reserve')) {
            bal += d;
          }
        }
      }

      if (linkedBankToDeduct && acc.id === linkedBankToDeduct && acc.id !== tx.fromAccountId && acc.id !== tx.toAccountId) {
        if (acc.type === 'credit_card') {
          bal += d;
        } else {
          bal -= d;
        }
      }

      return Object.assign({}, acc, { balance: bal });
    });
  }

  function nextMonthStr(ym) {
    const parts = String(ym || '').split('-').map(Number);
    if (parts.length !== 2 || isNaN(parts[0]) || isNaN(parts[1])) return '';
    const dt = new Date(parts[0], parts[1], 1); // month1 -> next month 0-indexed
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
  }

  /**
   * Auto-register active monthly recurring fixed costs.
   * Also catches up any skipped past months (up to 12 months) if the app was not opened
   * for one or more months, so fixed costs, NISA/iDeCo months, and loan repayments stay accurate.
   */
  function runMonthlyRecurringRules(store, asOfDateStr) {
    const today = asOfDateStr || CardBilling.todayYMD();
    const curMonth = today.slice(0, 7);
    const todayDay = Number(today.slice(8, 10)) || 1;

    let accounts = (store.accounts || []).slice();
    let transactions = (store.transactions || []).slice();
    let executedCount = 0;

    const nextRules = (store.recurringRules || []).map(function (rule) {
      if (!rule || !rule.isActive) return rule;
      if (rule.lastExecutedMonth && rule.lastExecutedMonth >= curMonth) return rule;

      const runDay = Math.min(28, Math.max(1, Number(rule.dayOfMonth) || 1));

      // Build list of candidate months from nextMonth(lastExecutedMonth) .. curMonth (max 12 months)
      const targetMonths = [];
      if (rule.lastExecutedMonth && /^\d{4}-\d{2}$/.test(rule.lastExecutedMonth)) {
        let cursor = nextMonthStr(rule.lastExecutedMonth);
        let guard = 0;
        while (cursor && cursor <= curMonth && guard < 12) {
          targetMonths.push(cursor);
          cursor = nextMonthStr(cursor);
          guard++;
        }
      } else {
        targetMonths.push(curMonth);
      }

      let latestMonthDone = rule.lastExecutedMonth || '';

      targetMonths.forEach(function (ym) {
        if (ym === curMonth && todayDay < runDay) return;
        const scheduledDate = ym + '-' + String(runDay).padStart(2, '0');
        // Respect aggregationStartDate: do not auto-execute fixed costs scheduled before start date
        if (store.aggregationStartDate && scheduledDate < String(store.aggregationStartDate).slice(0, 10)) {
          return;
        }

        // Check if already created for this month for safety
        const exists = transactions.some(function (t) {
          return t.recurringRuleId === rule.id && String(t.date || '').startsWith(ym);
        });
        if (exists) {
          if (!latestMonthDone || ym > latestMonthDone) latestMonthDone = ym;
          return;
        }

        const targetReserve = rule.toReserveAccountId
          ? accounts.find(function (a) { return a.id === rule.toReserveAccountId; })
          : null;
        const isReserveAlloc = Boolean(
          targetReserve &&
          targetReserve.type === 'reserve' &&
          !isExternalInvestmentReserve(targetReserve.id) &&
          targetReserve.deductBankOnDeposit !== true
        );

        const tx = {
          id: 'tx-fixed-' + ym + '-' + rule.id + '-' + Date.now() + '-' + executedCount,
          type: 'expense',
          date: ym + '-' + String(runDay).padStart(2, '0'),
          amount: Number(rule.amount) || 0,
          fromAccountId: rule.fromAccountId,
          toAccountId: rule.toReserveAccountId || undefined,
          reserveAllocation: isReserveAlloc,
          appliedToAccounts: true,
          category: rule.category || 'その他',
          subCategory: rule.subCategory || '',
          minorCategory: rule.minorCategory || '',
          description: rule.name,
          recurringRuleId: rule.id,
          source: 'recurring',
          createdAt: new Date().toISOString()
        };
        accounts = applyTransactionToAccounts(accounts, tx, 1);
        transactions.unshift(tx);
        executedCount++;
        if (!latestMonthDone || ym > latestMonthDone) latestMonthDone = ym;
      });

      return latestMonthDone !== (rule.lastExecutedMonth || '')
        ? Object.assign({}, rule, { lastExecutedMonth: latestMonthDone })
        : rule;
    });

    return {
      store: Object.assign({}, store, {
        accounts: accounts,
        transactions: transactions,
        recurringRules: nextRules
      }),
      executedCount: executedCount
    };
  }

  function normalizeAccount(acc) {
    const base = Object.assign(
      {
        id: 'acc-' + Date.now(),
        name: '口座',
        type: 'bank',
        icon: '🏦',
        balance: 0,
        color: '#059669'
      },
      acc || {}
    );
    base.balance = Number(base.balance) || 0;
    if (base.type === 'credit_card') {
      base.closingDay = Number(base.closingDay) || 31;
      base.paymentDay = Number(base.paymentDay) || 27;
      base.paymentMonthOffset =
        typeof base.paymentMonthOffset === 'number' && !isNaN(base.paymentMonthOffset)
          ? base.paymentMonthOffset
          : 1;
      base.settledCycles = Array.isArray(base.settledCycles) ? base.settledCycles : [];
    }
    return base;
  }

  /**
   * Load store from storage (or defaults), run one-time non-fixed reset migration,
   * run monthly recurring rules, and auto-process due credit card withdrawals.
   *
   * SAFETY GUARANTEE: If existing saved data is found in localStorage, it is ALWAYS
   * loaded and preserved even when `options.starterMode` (?mode=starter) is passed!
   */
  function loadAndInitializeStore(storage, now, options) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const opts = options || {};
    const today = CardBilling.todayYMD(now);
    let rawStore = null;

    if (st) {
      for (let i = 0; i < STORE_SEARCH_KEYS.length; i++) {
        const val = st.getItem(STORE_SEARCH_KEYS[i]);
        if (val) {
          try {
            const parsed = JSON.parse(val);
            if (parsed && (Array.isArray(parsed.accounts) || Array.isArray(parsed.transactions))) {
              rawStore = parsed;
              break;
            }
          } catch (e) {}
        }
      }
    }

    let store;
    let didInitialReset = false;
    let removedNonFixedCount = 0;
    let isFreshStarter = false;

    if (!rawStore) {
      if (opts.starterMode) {
        store = createStarterStore(now);
        isFreshStarter = true;
      } else {
        store = createDefaultStore(now);
      }
    } else {
      const isStarterProfile = rawStore.profileMode === 'starter';
      const def = isStarterProfile ? createStarterStore(now) : createDefaultStore(now);
      const accounts =
        Array.isArray(rawStore.accounts) && rawStore.accounts.length > 0
          ? rawStore.accounts.map(normalizeAccount)
          : def.accounts;

      store = {
        accounts: accounts,
        transactions: Array.isArray(rawStore.transactions) ? rawStore.transactions : [],
        recurringRules: Array.isArray(rawStore.recurringRules)
          ? rawStore.recurringRules
          : def.recurringRules,
        categoryGroups: ensureExtraReceiptCategories(
          Array.isArray(rawStore.categoryGroups) && rawStore.categoryGroups.length > 0
            ? rawStore.categoryGroups
            : def.categoryGroups
        ),
        sinkingFunds: Array.isArray(rawStore.sinkingFunds) ? rawStore.sinkingFunds : [],
        cardSettlements: Array.isArray(rawStore.cardSettlements) ? rawStore.cardSettlements : [],
        investmentAccounts: Investments.normalizeInvestmentAccounts(rawStore),
        investmentSnapshots: Array.isArray(rawStore.investmentSnapshots) ? rawStore.investmentSnapshots : [],
        loans: Loans ? Loans.normalizeLoans(rawStore) : [],
        aggregationStartDate: typeof rawStore.aggregationStartDate === 'string' ? rawStore.aggregationStartDate : '',
        profileMode: rawStore.profileMode || 'personal',
        migrations: Object.assign({}, rawStore.migrations || {})
      };

      // One-time migration: Reset all non-fixed transactions (keep fixed costs!)
      if (!store.migrations.nonFixedResetV2) {
        const res = resetNonFixedTransactions(store, today);
        store = res.store;
        removedNonFixedCount = res.removedCount;
        didInitialReset = removedNonFixedCount > 0;
      }

      // One-time migration: Ensure preset banks (みなと銀行, JAバンク, 三井住友銀行) exist (personal profile only)
      if (!store.migrations.presetBanksV3 && store.profileMode !== 'starter') {
        store = ensurePresetBanks(store);
      }

      // One-time migration: Link bank-internal reserves to their bank accounts & disable bank deduction on deposit
      if (!store.migrations.reserveBankLinkV4) {
        store = ensureReserveBankLinks(store);
      }
    }

    // Ensure monthly fixed costs are registered
    const recRes = runMonthlyRecurringRules(store, today);
    store = recRes.store;

    // Auto-process any due credit card withdrawals on app open
    const cardRes = CardBilling.processCardWithdrawals(store, today);
    store = cardRes.store;

    saveStore(store, st);

    return {
      store: store,
      isFreshStarter: isFreshStarter,
      hadExistingData: Boolean(rawStore),
      didInitialReset: didInitialReset,
      removedNonFixedCount: removedNonFixedCount,
      autoExecutedFixedCount: recRes.executedCount,
      autoCardSettlements: cardRes.settlements
    };
  }

  // ---------- Automatic Local + IndexedDB Backup Engine ----------

  function mirrorToIndexedDB(key, value) {
    if (typeof indexedDB === 'undefined') return;
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = function () {
        try {
          const db = req.result;
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put(value, key);
          tx.oncomplete = function () { try { db.close(); } catch (e) {} };
        } catch (e) {}
      };
    } catch (e) {}
  }

  function tryRecoverFromIndexedDB() {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise(function (resolve) {
      try {
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = function () {
          const db = req.result;
          if (!db.objectStoreNames.contains(IDB_STORE)) {
            db.createObjectStore(IDB_STORE);
          }
        };
        req.onerror = function () { resolve(null); };
        req.onsuccess = function () {
          try {
            const db = req.result;
            const tx = db.transaction(IDB_STORE, 'readonly');
            const getReq = tx.objectStore(IDB_STORE).get('latest_store');
            getReq.onsuccess = function () {
              const val = getReq.result || null;
              try { db.close(); } catch (e) {}
              resolve(val);
            };
            getReq.onerror = function () {
              try { db.close(); } catch (e) {}
              resolve(null);
            };
          } catch (e) {
            resolve(null);
          }
        };
      } catch (e) {
        resolve(null);
      }
    });
  }

  function listAutoBackups(storage) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return [];
    try {
      const raw = st.getItem(AUTO_BACKUP_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  /**
   * Save an automatic restore point (max 7 kept).
   * If `forceLabel` is omitted, saves at most once per calendar day to avoid storage churn.
   */
  function saveAutoBackupSnapshot(store, storage, forceLabel) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st || !store || !Array.isArray(store.accounts)) return false;
    try {
      const today = CardBilling.todayYMD();
      const list = listAutoBackups(st);
      if (!forceLabel && list.length > 0 && list[0].dayKey === today && !list[0].isManualPoint) {
        // Update today's snapshot in-place so latest changes are captured without bloating slots
        list[0] = {
          id: list[0].id,
          dayKey: today,
          savedAt: new Date().toISOString(),
          label: '自動保存（' + today + '）',
          isManualPoint: false,
          txCount: (store.transactions || []).length,
          store: store
        };
      } else {
        list.unshift({
          id: 'autobak-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
          dayKey: today,
          savedAt: new Date().toISOString(),
          label: forceLabel || ('自動保存（' + today + '）'),
          isManualPoint: Boolean(forceLabel),
          txCount: (store.transactions || []).length,
          store: store
        });
      }
      const trimmed = list.slice(0, MAX_AUTO_BACKUPS);
      st.setItem(AUTO_BACKUP_KEY, JSON.stringify(trimmed));
      return true;
    } catch (e) {
      // Storage quota full: trim to last 2 backups and retry once
      try {
        const list = listAutoBackups(st).slice(0, 2);
        st.setItem(AUTO_BACKUP_KEY, JSON.stringify(list));
      } catch (e2) {}
      return false;
    }
  }

  function buildBackupPayload(store, settings, includeSecrets) {
    const safeSettings = Object.assign({}, settings || {});
    if (!includeSecrets) {
      delete safeSettings.geminiApiKey;
    }
    return {
      app: 'KakeiFlow',
      schemaVersion: 2,
      exportedAt: new Date().toISOString(),
      store: store,
      settings: safeSettings
    };
  }

  function parseBackupPayload(parsed, asOfDateStr) {
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('バックアップJSONの形式が不正です');
    }
    // Support both v2 bundle ({ store, settings }) and v1 raw store ({ accounts, transactions })
    const rawStore = (parsed.store && Array.isArray(parsed.store.accounts))
      ? parsed.store
      : (Array.isArray(parsed.accounts) ? parsed : null);
    if (!rawStore) {
      throw new Error('口座データが見つかりません');
    }
    const normalizedStore = normalizeImportedStore(rawStore, asOfDateStr);
    const restoredSettings = (parsed.settings && typeof parsed.settings === 'object') ? parsed.settings : null;
    return {
      store: normalizedStore,
      settings: restoredSettings
    };
  }

  function saveStore(store, storage) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return false;
    try {
      const json = JSON.stringify(store);
      st.setItem(STORE_KEY_PRIMARY, json);
      st.setItem(STORE_KEY_LEGACY, json);
      saveAutoBackupSnapshot(store, st);
      mirrorToIndexedDB('latest_store', store);
      return true;
    } catch (e) {
      return false;
    }
  }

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

  function loadSettings(storage) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const defaultUiPrefs = {
      showNisa: true,
      showIdeco: true,
      showLoans: true,
      showReserves: true,
      showVoiceInput: true
    };
    const def = {
      geminiApiKey: '',
      geminiModel: 'gemini-2.5-flash',
      monthlyBudget: 100000,
      monthlySavingsGoal: 50000,
      gasWebhookUrl: '',
      autoRegisterFixedOnFirst: true,
      lastBackupAt: '',
      starterWelcomeDismissed: false,
      defaultFromAccountId: '',
      defaultToAccountId: '',
      uiPrefs: defaultUiPrefs
    };
    if (!st) return def;
    for (let i = 0; i < SETTINGS_SEARCH_KEYS.length; i++) {
      const parsed = decodeSettings(st.getItem(SETTINGS_SEARCH_KEYS[i]));
      if (parsed && typeof parsed === 'object') {
        const merged = Object.assign({}, def, parsed);
        merged.uiPrefs = Object.assign({}, defaultUiPrefs, (parsed.uiPrefs && typeof parsed.uiPrefs === 'object') ? parsed.uiPrefs : {});
        return merged;
      }
    }
    return def;
  }

  function saveSettings(settings, storage) {
    const st = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!st) return false;
    try {
      const encoded = btoa(encodeURIComponent(JSON.stringify(settings)));
      st.setItem(SETTINGS_KEY_PRIMARY, encoded);
      st.setItem(SETTINGS_KEY_LEGACY, encoded);
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * Collect all years (descending) that have transactions, always including fallbackYear.
   */
  function getAvailableYears(transactions, fallbackYear) {
    const yearSet = new Set();
    const curY = Number(fallbackYear) || new Date().getFullYear();
    yearSet.add(curY);
    (transactions || []).forEach(function (t) {
      if (!t || !t.date) return;
      const m = /^(\d{4})-\d{2}-\d{2}/.exec(String(t.date));
      if (m) {
        const y = Number(m[1]);
        if (y >= 2000 && y <= 2100) yearSet.add(y);
      }
    });
    return Array.from(yearSet).sort(function (a, b) { return b - a; });
  }

  /**
   * Normalize a restored JSON backup store safely without triggering destructive resets.
   */
  function normalizeImportedStore(rawStore, asOfDateStr) {
    const today = asOfDateStr || CardBilling.todayYMD();
    const def = createDefaultStore(new Date(today + 'T00:00:00'));
    const accounts =
      Array.isArray(rawStore.accounts) && rawStore.accounts.length > 0
        ? rawStore.accounts.map(normalizeAccount)
        : def.accounts;

    let store = {
      accounts: accounts,
      transactions: Array.isArray(rawStore.transactions) ? rawStore.transactions : [],
      recurringRules: Array.isArray(rawStore.recurringRules)
        ? rawStore.recurringRules
        : def.recurringRules,
      categoryGroups: ensureExtraReceiptCategories(
        Array.isArray(rawStore.categoryGroups) && rawStore.categoryGroups.length > 0
          ? rawStore.categoryGroups
          : def.categoryGroups
      ),
      sinkingFunds: Array.isArray(rawStore.sinkingFunds) ? rawStore.sinkingFunds : [],
      cardSettlements: Array.isArray(rawStore.cardSettlements) ? rawStore.cardSettlements : [],
      investmentAccounts: Investments.normalizeInvestmentAccounts(rawStore),
      investmentSnapshots: Array.isArray(rawStore.investmentSnapshots) ? rawStore.investmentSnapshots : [],
      loans: Loans ? Loans.normalizeLoans(rawStore) : [],
      aggregationStartDate: typeof rawStore.aggregationStartDate === 'string' ? rawStore.aggregationStartDate : '',
      profileMode: rawStore.profileMode || 'personal',
      migrations: Object.assign(
        { nonFixedResetV2: new Date().toISOString(), presetBanksV3: new Date().toISOString() },
        rawStore.migrations || {}
      )
    };

    if (!store.migrations.reserveBankLinkV4) {
      store = ensureReserveBankLinks(store);
    }

    // Sync card balances cleanly without unexpectedly running past auto-withdrawals during restore
    store.accounts = store.accounts.map(function (a) {
      if (a.type === 'credit_card') {
        return Object.assign({}, a, {
          balance: CardBilling.getCardSummary(a, store.transactions, today).totalUnsettled
        });
      }
      return a;
    });
    return store;
  }

  /**
   * Compute full-year income/expense summary from Jan 1 (YYYY-01-01) to Dec 31 (YYYY-12-31),
   * respecting optional `aggregationStartDate` (YYYY-MM-DD) so pre-start setup entries are excluded.
   * Transfers, excludeFromBudget entries, and bank-internal reserve allocations are separated/excluded
   * from totalExpense so actual spending is never double-counted.
   */
  function computeAnnualSummary(transactions, year, accounts, aggregationStartDate) {
    const yNum = Number(year) || new Date().getFullYear();
    const yStr = String(yNum);
    const startDate = yStr + '-01-01';
    const endDate = yStr + '-12-31';
    const startFilter = aggregationStartDate && /^\d{4}-\d{2}-\d{2}$/.test(String(aggregationStartDate).slice(0, 10))
      ? String(aggregationStartDate).slice(0, 10)
      : '';
    const effectiveStartDate = (startFilter && startFilter > startDate) ? startFilter : startDate;

    let income = 0;
    let fixedExpense = 0;
    let variableExpense = 0;
    let reserveAllocTotal = 0;
    let txCount = 0;
    const catMap = {};
    const months = [];
    for (let m = 1; m <= 12; m++) {
      months.push({
        month: m,
        monthKey: yStr + '-' + (m < 10 ? '0' + m : String(m)),
        income: 0,
        fixedExpense: 0,
        variableExpense: 0,
        reserveAllocTotal: 0,
        totalExpense: 0,
        net: 0,
        count: 0
      });
    }

    (transactions || []).forEach(function (t) {
      if (!t || !t.date || t.excludeFromBudget) return;
      const d = String(t.date).slice(0, 10);
      if (d < effectiveStartDate || d > endDate) return;
      const mIdx = Number(d.slice(5, 7)) - 1;
      if (mIdx < 0 || mIdx > 11) return;
      const amt = Number(t.amount) || 0;
      const mObj = months[mIdx];

      if (t.type === 'income') {
        income += amt;
        mObj.income += amt;
        mObj.count += 1;
        txCount += 1;
      } else if (t.type === 'expense') {
        if (isReserveAllocationTx(t, accounts)) {
          reserveAllocTotal += amt;
          mObj.reserveAllocTotal += amt;
          return;
        }
        if (isFixedTransaction(t)) {
          fixedExpense += amt;
          mObj.fixedExpense += amt;
        } else {
          variableExpense += amt;
          mObj.variableExpense += amt;
        }
        mObj.count += 1;
        txCount += 1;
        const cat = t.category || 'その他';
        catMap[cat] = (catMap[cat] || 0) + amt;
      }
    });

    months.forEach(function (mObj) {
      mObj.totalExpense = mObj.fixedExpense + mObj.variableExpense;
      mObj.net = mObj.income - mObj.totalExpense;
    });

    const totalExpense = fixedExpense + variableExpense;
    const net = income - totalExpense;
    const byCategory = Object.keys(catMap)
      .map(function (k) { return { name: k, amount: catMap[k] }; })
      .filter(function (c) { return c.amount !== 0; })
      .sort(function (a, b) { return b.amount - a.amount; });

    return {
      year: yNum,
      startDate: startDate,
      effectiveStartDate: effectiveStartDate,
      endDate: endDate,
      income: income,
      fixedExpense: fixedExpense,
      variableExpense: variableExpense,
      reserveAllocTotal: reserveAllocTotal,
      totalExpense: totalExpense,
      net: net,
      txCount: txCount,
      months: months,
      byCategory: byCategory
    };
  }

  /**
   * Build a balance discrepancy adjustment transaction when user opts to reflect it in the budget.
   * diff = newBalance - oldBalance:
   * - diff < 0 -> expense (money spent/missing)
   * - diff > 0 -> income (extra money found)
   * Intentionally omits linkedBankAccountId so only the adjusted account changes balance.
   */
  function createBalanceAdjustmentTx(account, oldBalance, newBalance, opts) {
    if (!account) return null;
    const diff = Math.round(Number(newBalance) || 0) - Math.round(Number(oldBalance) || 0);
    if (diff === 0) return null;
    const o = opts || {};
    const date = o.date || CardBilling.todayYMD();
    const isShortage = diff < 0;
    const amount = Math.abs(diff);
    const defaultCat = o.category || '残高調整';
    const defaultDesc = (o.description && String(o.description).trim()) || (account.name + ' 残高誤差調整');
    return {
      id: 'tx-bal-adj-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
      type: isShortage ? 'expense' : 'income',
      date: date,
      amount: amount,
      fromAccountId: isShortage ? account.id : undefined,
      toAccountId: isShortage ? undefined : account.id,
      linkedBankAccountId: '',
      category: defaultCat,
      subCategory: '誤差調整',
      description: defaultDesc,
      source: 'balance-adjust',
      createdAt: new Date().toISOString()
    };
  }

  /**
   * Parse natural Japanese voice transcript into structured household transaction fields.
   * Works 100% offline/client-side without requiring an API key.
   */
  function parseJapaneseAmount(text) {
    if (!text) return { amount: 0, matchedText: '' };
    // Convert full-width digits & symbols to half-width
    const norm = String(text)
      .replace(/[０-９]/g, function (s) { return String.fromCharCode(s.charCodeAt(0) - 0xFEE0); })
      .replace(/[，,]/g, '')
      .replace(/．/g, '.');

    // 1) Decimal 万円 (e.g. 2.5万円 / 1.2万)
    const decMan = /(\d+\.\d+)\s*万(?:円)?/.exec(norm);
    if (decMan) {
      return { amount: Math.round(parseFloat(decMan[1]) * 10000), matchedText: decMan[0] };
    }

    // 2) Compound Japanese numeral with 万/千/百 (Arabic or Kanji digits, e.g. 2万5千円, 三千五百円, 25万円)
    const kanjiDigit = { '〇': 0, '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    function parseSmallChunk(s) {
      if (!s) return 0;
      if (/^\d+$/.test(s)) return Number(s);
      let sum = 0;
      let cur = 0;
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch >= '0' && ch <= '9') {
          cur = cur * 10 + Number(ch);
        } else if (Object.prototype.hasOwnProperty.call(kanjiDigit, ch)) {
          cur = kanjiDigit[ch];
        } else if (ch === '千') {
          sum += (cur || 1) * 1000;
          cur = 0;
        } else if (ch === '百') {
          sum += (cur || 1) * 100;
          cur = 0;
        } else if (ch === '十') {
          sum += (cur || 1) * 10;
          cur = 0;
        }
      }
      return sum + cur;
    }

    const jpUnitRe = /([0-9〇零一二三四五六七八九十百千]+(?:万[0-9〇零一二三四五六七八九十百千]*|[千百][0-9〇零一二三四五六七八九十百]*))(?:円)?/;
    const jpMatch = jpUnitRe.exec(norm);
    if (jpMatch) {
      const token = jpMatch[1];
      let total = 0;
      const manParts = token.split('万');
      if (manParts.length === 2) {
        total += (parseSmallChunk(manParts[0]) || 1) * 10000;
        total += parseSmallChunk(manParts[1]);
      } else {
        total += parseSmallChunk(token);
      }
      if (total > 0) return { amount: total, matchedText: jpMatch[0] };
    }

    // 3) Explicit 円 amount (e.g. 2380円)
    const yenMatch = /(\d+)\s*円/.exec(norm);
    if (yenMatch) {
      return { amount: Number(yenMatch[1]) || 0, matchedText: yenMatch[0] };
    }

    // 4) Fallback: standalone number >= 10
    const numMatch = /(\d{2,8})/.exec(norm);
    if (numMatch) {
      return { amount: Number(numMatch[1]) || 0, matchedText: numMatch[0] };
    }

    return { amount: 0, matchedText: '' };
  }

  function parseVoiceTranscript(rawText, store, todayYMD) {
    const today = todayYMD || CardBilling.todayYMD();
    const todayParsed = CardBilling.parseYMD(today);
    const original = String(rawText || '').trim();
    if (!original) return null;

    // Normalize full-width digits for parsing
    let work = original
      .replace(/[０-９]/g, function (s) { return String.fromCharCode(s.charCodeAt(0) - 0xFEE0); })
      .replace(/[，,]/g, '');

    // 1) Extract Date FIRST (so month/day numbers are never mistaken for yen amount!)
    let date = today;
    const mdMatch = /(\d{1,2})月(\d{1,2})日/.exec(work);
    if (mdMatch) {
      const m = Math.max(1, Math.min(12, Number(mdMatch[1])));
      const d = Math.max(1, Math.min(31, Number(mdMatch[2])));
      const y = todayParsed ? todayParsed.year : new Date().getFullYear();
      date = CardBilling.formatYMD(y, m, CardBilling.clampDay(y, m, d));
      work = work.replace(mdMatch[0], ' ');
    } else if (/一昨日|おととい/.test(work)) {
      const dt = new Date(todayParsed.year, todayParsed.month - 1, todayParsed.day - 2);
      date = CardBilling.formatYMD(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
      work = work.replace(/一昨日|おととい/g, ' ');
    } else if (/昨日|きのう/.test(work)) {
      const dt = new Date(todayParsed.year, todayParsed.month - 1, todayParsed.day - 1);
      date = CardBilling.formatYMD(dt.getFullYear(), dt.getMonth() + 1, dt.getDate());
      work = work.replace(/昨日|きのう/g, ' ');
    } else if (/今日|きょう/.test(work)) {
      work = work.replace(/今日|きょう/g, ' ');
    }

    // 2) Extract Amount
    const amtRes = parseJapaneseAmount(work);
    if (amtRes.matchedText) {
      work = work.replace(amtRes.matchedText, ' ');
    }

    // 3) Detect Transaction Type
    const lower = original.toLowerCase();
    let type = 'expense';
    if (/給料|給与|ボーナス|賞与|収入|臨時収入|キャッシュバック|還付|配当|お小遣いもら/.test(original)) {
      type = 'income';
    } else if (/チャージ|振替|資金移動/.test(original)) {
      type = 'transfer';
    }

    // 4) Match Account (fromAccountId / toAccountId)
    const accounts = (store && Array.isArray(store.accounts)) ? store.accounts : [];
    const nonRes = accounts.filter(function (a) { return a.type !== 'reserve'; });
    let matchedAcc = null;
    let matchedAccToken = '';

    // 4a. Direct match against registered account names (longest name first so ハローズカード beats カード)
    const sortedAccs = nonRes.slice().sort(function (a, b) {
      return String(b.name || '').length - String(a.name || '').length;
    });
    for (let i = 0; i < sortedAccs.length; i++) {
      const acc = sortedAccs[i];
      const nm = String(acc.name || '').trim();
      if (nm && lower.includes(nm.toLowerCase())) {
        matchedAcc = acc;
        matchedAccToken = nm;
        break;
      }
      // Partial bank / card stem match (e.g. みなと, 三井住友, 楽天, ハローズ, トライアル)
      const stem = nm.replace(/銀行|バンク|カード|（.*?）|\(.*?\)/g, '').trim();
      if (stem.length >= 2 && lower.includes(stem.toLowerCase())) {
        // Don't let store name ハローズ override explicit クレジット/現金 if user said ハローズで現金払い
        if (acc.type === 'emoney' && /現金|財布|クレジット|クレカ/.test(original)) continue;
        matchedAcc = acc;
        matchedAccToken = stem;
        break;
      }
    }

    // 4b. Common spoken payment aliases
    if (!matchedAcc) {
      if (/ペイペイ|paypay/.test(lower)) {
        matchedAcc = nonRes.find(function (a) { return /paypay|ペイペイ/i.test(a.name); }) || null;
        matchedAccToken = 'ペイペイ';
      } else if (/クレジット|クレカ|カード払い|カードで|カード/.test(original)) {
        matchedAcc = nonRes.find(function (a) { return a.type === 'credit_card'; }) || null;
        matchedAccToken = 'カード';
      } else if (/現金|財布|げんきん|キャッシュ/.test(original)) {
        matchedAcc = nonRes.find(function (a) { return a.type === 'cash'; }) || null;
        matchedAccToken = '現金';
      } else if (/銀行|口座/.test(original)) {
        matchedAcc = nonRes.find(function (a) { return a.type === 'bank'; }) || null;
        matchedAccToken = '銀行';
      }
    }

    // 5) Match Category & SubCategory against user's categoryGroups + rich Japanese keyword map
    const catGroups = ((store && Array.isArray(store.categoryGroups)) ? store.categoryGroups : []).filter(function (c) {
      return type === 'income' ? c.type === 'income' : c.type !== 'income';
    });
    let matchedCat = '';
    let matchedSub = '';

    // 5a. Direct match against user's minorTags, subCategories, and category names
    for (let i = 0; i < catGroups.length && !matchedCat; i++) {
      const c = catGroups[i];
      const subs = Array.isArray(c.subCategories) ? c.subCategories : [];
      for (let j = 0; j < subs.length && !matchedCat; j++) {
        const sc = subs[j];
        const tags = Array.isArray(sc.minorTags) ? sc.minorTags : [];
        for (let k = 0; k < tags.length; k++) {
          if (tags[k] && lower.includes(String(tags[k]).toLowerCase())) {
            matchedCat = c.name;
            matchedSub = sc.name;
            break;
          }
        }
        if (!matchedCat && sc.name && lower.includes(String(sc.name).toLowerCase())) {
          matchedCat = c.name;
          matchedSub = sc.name;
        }
      }
      if (!matchedCat && c.name && lower.includes(String(c.name).toLowerCase())) {
        matchedCat = c.name;
      }
    }

    // 5b. Built-in Japanese lifestyle keyword fallback
    if (!matchedCat && type === 'expense') {
      const kwRules = [
        { re: /スーパー|ハローズ|トライアル|イオン|業務スーパー|食料|食材|野菜|肉|魚|弁当|パン|お米|米/, catRe: /食費/, subRe: /スーパー|食料/ },
        { re: /コンビニ|セブン|ローソン|ファミマ|カフェ|スタバ|コーヒー|自販機|ジュース|お茶/, catRe: /食費/, subRe: /コンビニ|カフェ/ },
        { re: /ランチ|昼飯|昼食|外食|夕食|ディナー|ラーメン|寿司|マック|焼肉|居酒屋|レストラン|うどん|定食/, catRe: /食費/, subRe: /外食|ランチ/ },
        { re: /おやつ|お菓子|チョコ|スイーツ|アイス|夜勤/, catRe: /食費/, subRe: /おやつ|夜勤/ },
        { re: /ガソリン|給油|エネオス|出光|駐車場|パーキング|高速|etc|洗車|車検|タイヤ|オイル/i, catRe: /自動車|交通|車/, subRe: /ガソリン|車検|交通/ },
        { re: /ドラッグストア|薬局|洗剤|シャンプー|ティッシュ|トイレットペーパー|日用品|消耗品|ダイソー|セリア|100均|アマゾン|amazon|楽天/i, catRe: /日用品/, subRe: /ドラッグ|日用品|消耗品/ },
        { re: /電気代|電気|ガス代|水道代|水道|光熱費/, catRe: /水道|光熱/, subRe: /電気|光熱/ },
        { re: /病院|クリニック|診察|歯医者|歯科|薬|処方箋|整骨院|医療|保険/, catRe: /医療|保険/, subRe: /病院|薬/ },
        { re: /スマホ|携帯|通信|wi-fi|wifi|ネット代|サブスク/i, catRe: /通信|教養|仕事/, subRe: /スマホ|サブスク|ツール/ },
        { re: /本|書籍|参考書|資格|講座|勉強|セミナー/, catRe: /教養|仕事|教育/, subRe: /投資|資格|仕事/ },
        { re: /家賃|ローン|管理費|固定資産税/, catRe: /住宅|家賃/, subRe: /ローン|家賃|管理/ },
        { re: /映画|ゲーム|旅行|ホテル|カラオケ|飲み会|プレゼント|服|美容院|散髪|カット/, catRe: /趣味|交際|日用品/, subRe: /趣味|レジャー/ }
      ];
      for (let i = 0; i < kwRules.length; i++) {
        if (kwRules[i].re.test(original)) {
          const cObj = catGroups.find(function (c) { return kwRules[i].catRe.test(c.name); });
          if (cObj) {
            matchedCat = cObj.name;
            const scObj = (cObj.subCategories || []).find(function (s) { return kwRules[i].subRe.test(s.name); });
            if (scObj) matchedSub = scObj.name;
            break;
          }
        }
      }
    } else if (!matchedCat && type === 'income' && catGroups.length > 0) {
      matchedCat = catGroups[0].name;
      const scObj = (catGroups[0].subCategories || []).find(function (s) {
        return (/給料|給与|ボーナス|賞与/.test(original) ? /給与|賞与/ : /臨時|ポイント|その他/).test(s.name);
      });
      if (scObj) matchedSub = scObj.name;
    }

    // 6) Clean spoken memo/description
    let desc = work
      .replace(/クレジットカード|クレジット払い|クレジット|クレカ払い|クレカ|カード払い|カードで|現金払い|現金で|現金|ペイペイ払い|ペイペイで|ペイペイ|paypay払い|paypayで|paypay/gi, ' ')
      .replace(/で支払った|で払った|払った|支払い|支払った|買った|購入|使った|に入金|入った|もらった/g, ' ')
      .replace(/^[でのをはにが、。・\s]+|[でのをはにが、。・\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!desc) desc = matchedSub || matchedCat || original;

    return {
      rawText: original,
      type: type,
      amount: amtRes.amount,
      date: date,
      category: matchedCat,
      subCategory: matchedSub,
      fromAccountId: type !== 'income' && matchedAcc ? matchedAcc.id : '',
      toAccountId: type === 'income' && matchedAcc ? matchedAcc.id : '',
      accountName: matchedAcc ? matchedAcc.name : matchedAccToken,
      description: desc
    };
  }

  return {
    STORE_KEY_PRIMARY: STORE_KEY_PRIMARY,
    STORE_KEY_LEGACY: STORE_KEY_LEGACY,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    isExternalInvestmentReserve: isExternalInvestmentReserve,
    createDefaultAccounts: createDefaultAccounts,
    createDefaultRecurringRules: createDefaultRecurringRules,
    createDefaultStore: createDefaultStore,
    createStarterStore: createStarterStore,
    isFixedTransaction: isFixedTransaction,
    isReserveAllocationTx: isReserveAllocationTx,
    findAutoMatchingReserve: findAutoMatchingReserve,
    resetNonFixedTransactions: resetNonFixedTransactions,
    applyTransactionToAccounts: applyTransactionToAccounts,
    runMonthlyRecurringRules: runMonthlyRecurringRules,
    normalizeAccount: normalizeAccount,
    normalizeImportedStore: normalizeImportedStore,
    loadAndInitializeStore: loadAndInitializeStore,
    saveStore: saveStore,
    listAutoBackups: listAutoBackups,
    saveAutoBackupSnapshot: saveAutoBackupSnapshot,
    tryRecoverFromIndexedDB: tryRecoverFromIndexedDB,
    buildBackupPayload: buildBackupPayload,
    parseBackupPayload: parseBackupPayload,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    getAvailableYears: getAvailableYears,
    computeAnnualSummary: computeAnnualSummary,
    createBalanceAdjustmentTx: createBalanceAdjustmentTx,
    parseVoiceTranscript: parseVoiceTranscript
  };
});
