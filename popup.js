// User-visible collection caps. Every cap must be paired with a visible notice so
// that a large library never silently loses content (3.3.0 constraint).
const DUPLICATE_GROUP_PAGE_SIZE = 30;
const SMART_COLLECTION_LIMIT = 50;

const state = {
  images: [],
  dimensionFiltered: [],
  filtered: [],
  format: 'all',
  source: 'all',
  selected: new Set(),
  tabId: null,
  tabScope: 'current',
  availableTabs: [],
  tabListRefreshToken: 0,
  selectedTabIds: new Set(),
  pageRecords: [],
  lastScan: null,
  historyScans: new Map(),
  saveAs: false,
  scanId: 0,
  scanPhase: 'idle',
  searchQuery: '',
  sort: 'page',
  originalOnly: false,
  aspectRatio: 'all',
  zipLayout: 'flat',
  conflictAction: 'uniquify',
  namingMode: 'smart', filenameTemplate: '{name}',
  dateFolder: false,
  view: 'page',
  galleryLayout: 'flow', galleryInfo: false,
  gridSize: 'standard',
  downloadFormat: 'files',
  downloadSubmitting: 0,
  hasSubmittedDownload: false,
  taskFilter: 'all',
  taskPageCursor: null,
  taskPageHistory: [],
  taskNextCursor: null,
  taskTotal: 0,
  taskLoadToken: 0,
  libraryScope: 'favorites',
  librarySearch: '',
  libraryRecords: new Map(),
  libraryResults: [],
  duplicateCount: 0,
  dynamicScanPasses: 0,
  scanLimit: 500,
  autoScroll: false,
  dynamicScanTimer: null,
  filterValues: {
    width: { min: null, max: null },
    height: { min: null, max: null },
    size: { min: null, max: null }
  },
  aspectRange: { min: 0.25, max: 5 },
  toastTimer: null,
  pageBatchBusy: false,
  libraryBatchBusy: false,
  downloadJobId: null,
  retryImages: [],
  retryAsZip: false,
  retryOptions: null,
  cancelled: false,
  language: 'zh',
  filterPresets: [],
  selectionPresets: [],
  libraryCollection: '',
  librarySmartCollection: '',
  collections: [],
  preview: null,
  previewList: [],
  previewIndex: -1,
  previewZoom: 1,
  previewObjectUrl: '',
  taskRecords: [],
  taskRecoveryPromise: null,
  taskRefreshTimer: null,
  scanStats: { discovered: 0, duplicates: 0, skipped: 0, dimensionsChecked: 0, dimensionsFailed: 0, dimensionsSkipped: 0, metadataReused: 0, metadataTruncated: 0, partial: false },
  // True when some images never received a size/MIME, so the UI can offer a retry.
  metadataIncomplete: false,
  downloadMetrics: { startedAt: 0, total: 0 },
  librarySelected: new Set(), libraryFormat: 'all', libraryMinWidth: '', libraryMaxWidth: '', libraryMinHeight: '', libraryMaxHeight: '', libraryMinSize: '', libraryMaxSize: '', librarySort: 'updated', storageStats: null,
  libraryRefreshToken: 0,
  libraryDuplicateScope: 'all', duplicateStrategy: 'largest-dimension', similarThreshold: 8, duplicateGroups: [], similarGroups: [], duplicateGroupLimit: DUPLICATE_GROUP_PAGE_SIZE,
  pageRenderLimit: 120,
  libraryRenderLimit: 120,
  scanRules: { includeSelectors: '', excludeSelectors: '', scanCssBackground: true, scanVideoPosters: true, includeIframes: true },
  siteAdapters: [],
  smartCollections: [],
  smartCollectionEditingId: '',
  smartCollectionConfigInvalid: false,
  syncSettings: false,
  themeMode: 'auto',
  compactMode: false,
  videoSniffEnabled: false,
  weiboVideos: MediaCore.createWeiboVideoScope(),
  sniffedVideos: [],
  sniffLoading: false
};

const SMART_COLLECTIONS_VERSION = 1;
const SMART_RANGE_FIELDS = ['width', 'height', 'size', 'aspect'];
const SMART_CONDITION_FIELDS = ['width', 'height', 'size', 'aspect', 'format', 'domain', 'source', 'date'];
const SMART_FORMATS = ['jpeg', 'png', 'webp', 'avif', 'animated', 'video', 'other'];
const SMART_DATE_PRESETS = ['today', 'week', 'month', 'older'];
const SYNC_SETTING_KEYS = ['scanRules', 'siteAdapters', 'smartCollectionsVersion', 'smartCollections', 'scanLimit', 'autoScroll', 'zipLayout', 'conflictAction', 'namingMode', 'filenameTemplate', 'dateFolder', 'tabScope', 'themeMode', 'compactMode'];

function normalizeTextList(value) {
  return [...new Set(String(value || '').split(/[\n,]/).map((item) => item.trim()).filter(Boolean))].slice(0, 40);
}

function normalizeScanRules(value) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    includeSelectors: normalizeTextList(source.includeSelectors).join('\n'),
    excludeSelectors: normalizeTextList(source.excludeSelectors).join('\n'),
    scanCssBackground: source.scanCssBackground !== false,
    scanVideoPosters: source.scanVideoPosters !== false,
    includeIframes: source.includeIframes !== false
  };
}

function normalizeSiteAdapters(value) {
  return (Array.isArray(value) ? value : []).map((item) => ({
    id: String(item?.id || ('adapter-' + Date.now() + '-' + Math.random().toString(36).slice(2))),
    hostPattern: String(item?.hostPattern || '').trim().toLowerCase().slice(0, 160),
    selector: String(item?.selector || '').trim().slice(0, 300),
    attributes: normalizeTextList(item?.attributes).slice(0, 20),
    collectionId: String(item?.collectionId || '').trim(),
    collectionName: String(item?.collectionName || '').trim().slice(0, 60)
  })).filter((item) => item.hostPattern && item.selector).slice(0, 30);
}

function normalizeSmartNumber(value, fallback = null, min = 0, max = Number.MAX_SAFE_INTEGER) {
  if (value === null || value === undefined || value === '') return fallback;
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(min, Math.min(max, number));
}

function smartConditionDefault(field = 'width') {
  if (SMART_RANGE_FIELDS.includes(field)) return { field, min: null, max: null };
  if (field === 'format') return { field, value: 'jpeg' };
  if (field === 'date') return { field, value: 'today' };
  return { field, value: '' };
}

function normalizeSmartCondition(value) {
  const source = value && typeof value === 'object' ? value : {};
  const field = SMART_CONDITION_FIELDS.includes(source.field) ? source.field : 'width';
  if (SMART_RANGE_FIELDS.includes(field)) {
    const limits = field === 'aspect'
      ? { min: 0.05, max: 20 }
      : field === 'size' ? { min: 0, max: 1024 * 1024 } : { min: 0, max: 100000 };
    let min = normalizeSmartNumber(source.min, null, limits.min, limits.max);
    let max = normalizeSmartNumber(source.max, null, limits.min, limits.max);
    if (min !== null && max !== null && min > max) [min, max] = [max, min];
    return { field, min, max };
  }
  if (field === 'format') return { field, value: SMART_FORMATS.includes(String(source.value)) ? String(source.value) : 'other' };
  if (field === 'date') return { field, value: SMART_DATE_PRESETS.includes(String(source.value)) ? String(source.value) : 'today' };
  return { field, value: String(source.value || '').trim().slice(0, 160) };
}

function smartConditionHasValue(condition) {
  const normalized = normalizeSmartCondition(condition);
  if (SMART_RANGE_FIELDS.includes(normalized.field)) return normalized.min !== null || normalized.max !== null;
  if (normalized.field === 'format' || normalized.field === 'date') return true;
  return Boolean(normalized.value);
}

function smartCollectionsConfigSupported(version, rules) {
  const versionSupported = version === undefined || Number(version) === SMART_COLLECTIONS_VERSION;
  const rulesSupported = !Array.isArray(rules) || rules.every((rule) => !rule || rule.version === undefined || Number(rule.version) === SMART_COLLECTIONS_VERSION);
  return versionSupported && rulesSupported;
}

function normalizeSmartCollections(value, options = {}) {
  const limit = Number.isFinite(options.limit) ? options.limit : SMART_COLLECTION_LIMIT;
  return (Array.isArray(value) ? value : []).filter((item) => !item || item.version === undefined || Number(item.version) === SMART_COLLECTIONS_VERSION).map((item) => {
    const conditions = (Array.isArray(item?.conditions) ? item.conditions : [])
      .map(normalizeSmartCondition).filter(smartConditionHasValue).slice(0, 12);
    return {
      id: String(item?.id || ('smart-' + Date.now() + '-' + Math.random().toString(36).slice(2))).trim().slice(0, 100),
      name: String(item?.name || '').trim().replace(/\s+/g, ' ').slice(0, 60),
      enabled: item?.enabled !== false,
      logic: item?.logic === 'OR' ? 'OR' : 'AND',
      conditions,
      version: item?.version === undefined ? SMART_COLLECTIONS_VERSION : Number(item.version),
      createdAt: Number(item?.createdAt) || Date.now(),
      updatedAt: Number(item?.updatedAt) || Date.now()
    };
  }).filter((item) => item.name && item.conditions.length).slice(0, limit);
}

function syncNamingControls() {
  els.namingMode.value = state.namingMode;
  els.filenameTemplate.value = state.filenameTemplate;
  els.filenameTemplate.closest('label').hidden = state.namingMode !== 'custom';
  document.querySelector('#filenameTemplateHint').hidden = state.namingMode !== 'custom';
}

function syncConfigurationPayload() {
  return {
    scanRules: state.scanRules,
    siteAdapters: state.siteAdapters,
    scanLimit: state.scanLimit,
    autoScroll: state.autoScroll,
    zipLayout: state.zipLayout,
    conflictAction: state.conflictAction,
    namingMode: state.namingMode, filenameTemplate: state.filenameTemplate,
    dateFolder: state.dateFolder,
    tabScope: state.tabScope,
    themeMode: state.themeMode,
    compactMode: state.compactMode,
    smartCollectionsVersion: SMART_COLLECTIONS_VERSION,
    smartCollections: state.smartCollections
  };
}

let configurationSaveQueue = Promise.resolve();
function saveRuleConfiguration(changes = {}, options = {}) {
  // Derive, write and publish each operation in order, including background saves.
  const operation = configurationSaveQueue.then(() => persistRuleConfiguration(changes, options));
  configurationSaveQueue = operation.catch(() => false);
  return operation;
}
async function persistRuleConfiguration(changes, options) {
  const host = options.host || document.activeElement?.closest('[data-settings-card], .smart-collection-card, .multi-page-panel, .wb-settings-panel') || document.querySelector('.app-shell');
  const controls = [...document.querySelectorAll('[data-settings-card] :is(button,input,select,textarea), .smart-collection-card :is(button,input,select,textarea), .multi-page-panel :is(button,input,select), .wb-settings-panel :is(button,input,select)')];
  const disabled = controls.map((control) => control.disabled);
  controls.forEach((control) => { control.disabled = true; });
  try {
    const patch = typeof changes === 'function' ? changes(state) : changes;
    const payload = { ...syncConfigurationPayload(), syncSettings: state.syncSettings, ...patch };
    const retry = options.retry || (async () => { if (await saveRuleConfiguration(changes, { host })) showToast(t('syncSaved'), { kind: 'success' }); });
    if (!await safeStorageSet({ ...payload, ...options.local })) {
      WorkbenchUI.formNotice(host, WorkbenchUI.label(state.language, 'configSaveFailed'), retry, state.language);
      return false;
    }
    // Local persistence is authoritative. Cloud sync failure cannot revert it.
    Object.assign(state, patch);
    if (patch.syncSettings !== undefined && els.syncSettings) els.syncSettings.checked = patch.syncSettings;
    if (payload.syncSettings && chrome.storage.sync?.set) {
      try { const { syncSettings, ...synced } = payload; await chrome.storage.sync.set(synced); }
      catch {
        WorkbenchUI.formNotice(host, WorkbenchUI.label(state.language, 'configSyncFailed'), () => saveRuleConfiguration({}, { host }), state.language);
        return true;
      }
    }
    WorkbenchUI.clearFormNotice(host);
    return true;
  } finally { controls.forEach((control, index) => { control.disabled = disabled[index]; }); }
}

let filterRenderFrame = null;
let libraryRefreshTimer = null;
let eventsBound = false;
let languageTouched = false;
let previewLoadToken = 0;
let interactionReady = false;
let batchDialogResolver = null;
let batchDialogSubmit = null;
let batchDialogSubmitting = false;
let batchDialogAction = '';
let batchDialogReturnFocus = null;
let browserTextScaleTabId = null;
let browserTextZoomFactor = 1;
let browserDefaultTextScale = 1;
let browserTextScaleRequestId = 0;

function measureDefaultWebFontSize() {
  // `medium` is resolved by Chrome using the browser's standard web-font
  // preference. The probe is removed immediately and does not read page data.
  const probe = document.createElement('span');
  probe.textContent = 'M';
  probe.className = 'text-scale-probe';
  document.documentElement.append(probe);
  const fontSize = Number.parseFloat(getComputedStyle(probe).fontSize);
  probe.remove();
  return Number.isFinite(fontSize) && fontSize > 0 ? fontSize : null;
}

function readExtensionDefaultTextScale() {
  const fontSize = measureDefaultWebFontSize();
  return Number.isFinite(fontSize) && fontSize > 0 ? fontSize / 16 : 1;
}

async function readBrowserDefaultTextScale(tabId = null) {
  if (tabId && chrome.scripting?.executeScript) {
    try {
      const results = await withTimeout(
        () => chrome.scripting.executeScript({ target: { tabId }, func: measureDefaultWebFontSize }),
        1200,
        t('timeoutFontSize')
      );
      const pageFontSize = Number(results?.[0]?.result);
      if (Number.isFinite(pageFontSize) && pageFontSize > 0) return pageFontSize / 16;
    } catch {
      // chrome:// pages and restricted frames cannot be scripted; use the
      // extension page's browser default as a safe fallback.
    }
  }
  return readExtensionDefaultTextScale();
}

let lastInitNotice = 0;
function blockInteractionDuringInit(event) {
  if (interactionReady || !event.target.closest?.('button, input, select, textarea')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  // 3.7.0：就绪前吞掉交互会让面板看起来“点不动”。给出可见提示并标注忙碌态，
  // 把无声失败变成可解释的短暂等待；节流避免连续按键刷屏。
  const now = Date.now();
  if (now - lastInitNotice > 1500) {
    lastInitNotice = now;
    showToast(t('initInterrupted'));
  }
}

document.addEventListener('click', blockInteractionDuringInit, true);
document.addEventListener('change', blockInteractionDuringInit, true);
document.addEventListener('input', blockInteractionDuringInit, true);
document.addEventListener('keydown', blockInteractionDuringInit, true);

// 3.7.0：统一释放初始化闸门——去掉 aria-busy、淡出遮罩并标记交互就绪。
function markInteractionReady() {
  if (interactionReady) return;
  interactionReady = true;
  document.body.setAttribute('aria-busy', 'false');
  if (els.initGate) {
    els.initGate.hidden = true;
    setText(els.initGateLabel, '');
  }
}

const ONBOARDING_STORAGE_KEY = 'onboardingDismissed';

// Stable navigation keeps empty views discoverable and keyboard-accessible.
async function updateViewTabsAvailability() {
  for (const button of [els.libraryViewButton, els.historyViewButton, els.taskViewButton]) if (button) button.hidden = false;
}

// Show the three-step hint once, on the first ever open. Storage failures must
// never block the scan, so show the hint optimistically and only persist on close.
async function maybeShowOnboarding() {
  if (!els.onboardingHint) return;
  try {
    const stored = await chrome.storage.local.get({ [ONBOARDING_STORAGE_KEY]: false });
    if (stored?.[ONBOARDING_STORAGE_KEY]) return;
  } catch {
    // No stored preference: treat as a first run.
  }
  setText(els.onboardingTitle, t('onboardingTitle'));
  setText(els.onboardingSteps, t('onboardingSteps'));
  if (els.onboardingClose) els.onboardingClose.setAttribute('aria-label', t('onboardingDismiss'));
  els.onboardingHint.hidden = false;
}

function dismissOnboarding() {
  if (els.onboardingHint) els.onboardingHint.hidden = true;
  try { void chrome.storage.local.set({ [ONBOARDING_STORAGE_KEY]: true }); } catch { /* non-critical */ }
}

function applyBrowserTextScale(zoomFactor = 1) {
  const tabZoom = Number(zoomFactor);
  const zoomScale = Number.isFinite(tabZoom) && tabZoom > 0 ? tabZoom : 1;
  browserTextZoomFactor = zoomScale;
  const defaultScale = Number.isFinite(browserDefaultTextScale) && browserDefaultTextScale > 0 ? browserDefaultTextScale : 1;
  const scale = Math.max(0.5, Math.min(3, defaultScale * zoomScale));
  document.documentElement.style.setProperty('--browser-text-scale', scale.toFixed(3));
  document.documentElement.toggleAttribute('data-large-type', scale > 1.25);
}

async function syncBrowserTextScale(tabId = null) {
  applyBrowserTextScale(browserTextZoomFactor);
  if (!chrome.tabs?.getZoom) return;
  let targetTabId = tabId;
  if (!targetTabId) {
    const tabs = await withTimeout(
      () => chrome.tabs.query({ active: true, currentWindow: true }),
      1500,
      t('timeoutZoom')
    );
    targetTabId = tabs[0]?.id;
  }
  if (!targetTabId) return;
  browserTextScaleTabId = targetTabId;
  const requestId = ++browserTextScaleRequestId;
  const defaultScalePromise = readBrowserDefaultTextScale(targetTabId);
  let zoomFactor = browserTextZoomFactor;
  try {
    zoomFactor = await withTimeout(
      () => chrome.tabs.getZoom(targetTabId),
      1500,
      t('timeoutZoom')
    );
  } catch {
    // Keep the last known zoom when the active page is protected or closing.
  }
  const defaultScale = await defaultScalePromise.catch(() => 1);
  if (requestId !== browserTextScaleRequestId) return;
  browserDefaultTextScale = defaultScale;
  applyBrowserTextScale(zoomFactor);
}

function withTimeout(task, timeoutMs, timeoutMessage) {
  let timer;
  const operation = Promise.resolve().then(() => (typeof task === 'function' ? task() : task));
  const timeout = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
  });
  return Promise.race([operation, timeout]).finally(() => clearTimeout(timer));
}

function tabCanBeScanned(tab) {
  return Boolean(tab?.id && /^(https?:|file:)/i.test(String(tab.url || '')));
}

function tabLabel(tab) {
  return String(tab?.title || tab?.url || t('unnamedPage')).trim() || t('unnamedPage');
}

function targetTabsForScope(tabs = state.availableTabs, scope = state.tabScope) {
  const available = (Array.isArray(tabs) ? tabs : []).filter((tab) => tab?.id);
  const active = available.find((tab) => tab.active) || available[0];
  if (scope === 'window') return available;
  if (scope === 'selected') return available.filter((tab) => state.selectedTabIds.has(tab.id));
  return active ? [active] : [];
}

function updateMultiPageSummary() {
  if (!els.multiPageStatus) return;
  const targets = targetTabsForScope();
  const labels = {
    current: t('currentTabScope'),
    selected: t('selectedTabsScope', { count: targets.length }),
    window: t('windowTabsScope', { count: targets.length })
  };
  els.multiPageStatus.textContent = labels[state.tabScope] || labels.current;
  if (els.multiPageHint) els.multiPageHint.textContent = state.tabScope === 'current' ? t('multiPageCurrentHint') : t('multiPageSelectHint', { count: targets.length });
  // Protected tabs are reported as skipped by scanPage; one such tab should
  // not prevent the other usable tabs in a window from being collected.
  if (els.scanMultiPage) els.scanMultiPage.disabled = !targets.length;
}

function renderTabList() {
  if (!els.tabSelectionList) return;
  els.tabSelectionList.replaceChildren();
  const tabs = [...state.availableTabs].sort((left, right) => Number(right.active) - Number(left.active) || left.index - right.index);
  if (!tabs.length) {
    const empty = document.createElement('p');
    empty.className = 'tab-selection-empty';
    empty.textContent = t('noTabs');
    els.tabSelectionList.append(empty);
    updateMultiPageSummary();
    return;
  }
  tabs.forEach((tab) => {
    const label = document.createElement('label');
    label.className = `tab-selection-item${tab.active ? ' active' : ''}`;
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = state.selectedTabIds.has(tab.id);
    checkbox.disabled = !tabCanBeScanned(tab);
    checkbox.setAttribute('aria-label', tabLabel(tab));
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) state.selectedTabIds.add(tab.id);
      else state.selectedTabIds.delete(tab.id);
      void safeStorageSet({ selectedTabIds: [...state.selectedTabIds] });
      updateMultiPageSummary();
    });
    const copy = document.createElement('span');
    copy.className = 'tab-selection-copy';
    const title = document.createElement('strong');
    title.textContent = tabLabel(tab);
    const url = document.createElement('small');
    url.textContent = tab.url || t('protectedPage');
    copy.append(title, url);
    if (tab.active) {
      const badge = document.createElement('em');
      badge.textContent = t('activeTab');
      copy.append(badge);
    }
    label.append(checkbox, copy);
    els.tabSelectionList.append(label);
  });
  updateMultiPageSummary();
}

async function refreshTabList() {
  if (!chrome.tabs?.query) return;
  const refreshToken = ++state.tabListRefreshToken;
  try {
    const tabs = await withTimeout(() => chrome.tabs.query({ currentWindow: true }), 2000, t('timeoutTabList'));
    if (refreshToken !== state.tabListRefreshToken) return;
    state.availableTabs = (Array.isArray(tabs) ? tabs : []).filter((tab) => tab?.id);
    const availableIds = new Set(state.availableTabs.map((tab) => tab.id));
    state.selectedTabIds = new Set([...state.selectedTabIds].filter((id) => availableIds.has(id)));
    const active = state.availableTabs.find((tab) => tab.active);
    if (!state.selectedTabIds.size && active?.id) state.selectedTabIds.add(active.id);
    renderTabList();
  } catch {
    if (refreshToken !== state.tabListRefreshToken) return;
    state.availableTabs = [];
    renderTabList();
  }
}

async function getTabsForScan(scope = state.tabScope) {
  await refreshTabList();
  const targets = targetTabsForScope(state.availableTabs, scope);
  if (!targets.length) throw new Error(t(scope === 'selected' ? 'selectTabsFirst' : 'noActiveTab'));
  return targets;
}

function safeStorageSet(values) {
  try {
    return Promise.resolve(chrome.storage.local.set(values)).then(() => true, () => false);
  } catch {
    return Promise.resolve(false);
  }
}

function notifyCollectionsChanged() {
  try { Promise.resolve(chrome.runtime.sendMessage({ type: 'collectionsChanged' })).catch(() => {}); } catch { /* Best effort only. */ }
}

function applyAppearance() {
  const theme = ['auto', 'light', 'dark'].includes(state.themeMode) ? state.themeMode : 'auto';
  document.documentElement.dataset.theme = theme === 'auto' ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme;
  document.documentElement.dataset.compact = state.compactMode ? 'true' : 'false';
}

const $ = (selector) => document.querySelector(selector);
const on = (element, eventName, handler, options) => element?.addEventListener(eventName, handler, options);
const setText = (element, value) => { if (element) element.textContent = value; };
// Tab buttons keep an icon, a label and (for the library) a count badge. Replacing
// the whole button text used to drop the icon and collapse the label into the
// badge grid cell, so update only the label node.
const setViewTabLabel = (button, label) => {
  if (!button) return;
  const labelNode = button.querySelector('.view-tab-text');
  if (labelNode) { labelNode.textContent = label; return; }
  const badge = button.querySelector('#favoriteCount');
  button.textContent = label;
  if (badge) button.append(document.createTextNode(' '), badge);
};
const els = {
  initGate: $('#initGate'), initGateLabel: $('#initGateLabel'),
  refresh: $('#refreshButton'),
  scanStatus: $('#scanStatus'),
  pageTitle: $('#pageTitle'), pageUrl: $('#pageUrl'), pageIcon: $('#pageIcon'), scanStats: $('#scanStats'), retryMetadata: $('#retryMetadata'), scopeIndicator: $('#scopeIndicator'), multiPagePanel: $('#multiPagePanel'), multiPageEyebrow: $('#multiPageEyebrow'), multiPageTitle: $('#multiPageTitle'), multiPageScopeLabel: $('#multiPageScopeLabel'), multiPageScope: $('#multiPageScope'), multiPageStatus: $('#multiPageStatus'), multiPageHint: $('#multiPageHint'), tabSelectionList: $('#tabSelectionList'), selectAllTabs: $('#selectAllTabs'), clearSelectedTabs: $('#clearSelectedTabs'), scanMultiPage: $('#scanMultiPage'),
  minWidth: $('#minWidth'), maxWidth: $('#maxWidth'), minHeight: $('#minHeight'), maxHeight: $('#maxHeight'),
  widthValue: $('#widthValue'), heightValue: $('#heightValue'), widthTrack: $('#widthTrack'), heightTrack: $('#heightTrack'),
  widthEditor: $('#widthEditor'), heightEditor: $('#heightEditor'),
  widthMinValue: $('#widthMinValue'), widthMaxValue: $('#widthMaxValue'), heightMinValue: $('#heightMinValue'), heightMaxValue: $('#heightMaxValue'),
  sizeValue: $('#sizeValue'), sizeTrack: $('#sizeTrack'), minSize: $('#minSize'), maxSize: $('#maxSize'), sizeEditor: $('#sizeEditor'), sizeMinValue: $('#sizeMinValue'), sizeMaxValue: $('#sizeMaxValue'),
  aspectVisualTabs: [...document.querySelectorAll('.aspect-visual-tab')], minAspect: $('#minAspect'), maxAspect: $('#maxAspect'), aspectTrack: $('#aspectTrack'), aspectRangeValue: $('#aspectRangeValue'),
  filterPanel: $('#filterPanel'), filterActiveCount: $('#filterActiveCount'), filterEyebrow: $('#filterEyebrow'), filterTitle: $('#filterTitle'), clearFilters: $('#clearFilters'), selectAll: $('#selectAll'), resultCount: $('#resultCount'), resultsTitle: $('#resultsTitle'), resultsEyebrow: $('#resultsEyebrow'), selectionToolsLabel: $('#selectionToolsLabel'), downloadOptionsLabel: $('#downloadOptionsLabel'), downloadEyebrow: $('#downloadEyebrow'), scanActionLabel: document.querySelector('.scan-action-label'),
  selectedSummary: $('#selectedSummary'), searchInput: $('#searchInput'), sortSelect: $('#sortSelect'), shortcutHint: $('#shortcutHint'),
  originalOnly: $('#originalOnly'), aspectRatio: $('#aspectRatio'), scanLimit: $('#scanLimit'), zipLayout: $('#zipLayout'), conflictAction: $('#conflictAction'), namingMode: $('#namingMode'), filenameTemplate: $('#filenameTemplate'), dateFolder: $('#dateFolder'), sourceTabs: [...document.querySelectorAll('[data-source]')], exportMarkdown: $('#exportMarkdown'), exportHtml: $('#exportHtml'), exportContactSheet: $('#exportContactSheet'),
  pageView: $('#pageView'), pageViewButton: $('#pageViewButton'), libraryViewButton: $('#libraryViewButton'), historyViewButton: $('#historyViewButton'), taskViewButton: $('#taskViewButton'), settingsViewButton: $('#settingsViewButton'),
  libraryView: $('#libraryView'), favoriteCount: $('#favoriteCount'), refreshLibrary: $('#refreshLibrary'), libraryExactLabel: $('#libraryExactLabel'), libraryExportLabel: $('#libraryExportLabel'), libraryCleanupLabel: $('#libraryCleanupLabel'), libraryScope: $('#libraryScope'), libraryDuplicateScope: $('#libraryDuplicateScope'), duplicateStrategy: $('#duplicateStrategy'), similarThreshold: $('#similarThreshold'), duplicateGroupList: $('#duplicateGroupList'), cleanupInvalid: $('#cleanupInvalid'), cleanupUnfavorited: $('#cleanupUnfavorited'), cleanupDuplicates: $('#cleanupDuplicates'), librarySmartCollection: $('#librarySmartCollection'), syncPageFilters: $('#syncPageFilters'), reapplySmartCollections: $('#reapplySmartCollections'), newSmartCollection: $('#newSmartCollection'), smartCollectionTitle: $('#smartCollectionTitle'), smartCollectionHint: $('#smartCollectionHint'), smartCollectionEditor: $('#smartCollectionEditor'), smartCollectionName: $('#smartCollectionName'), smartCollectionLogic: $('#smartCollectionLogic'), smartRuleNameLabel: $('#smartRuleNameLabel'), smartRuleLogicLabel: $('#smartRuleLogicLabel'), smartConditionsLabel: $('#smartConditionsLabel'), addSmartCondition: $('#addSmartCondition'), smartConditionList: $('#smartConditionList'), smartRulePreview: $('#smartRulePreview'), cancelSmartCollection: $('#cancelSmartCollection'), saveSmartCollection: $('#saveSmartCollection'), smartCollectionList: $('#smartCollectionList'), smartCollectionEmpty: $('#smartCollectionEmpty'),
  librarySearch: $('#librarySearch'), libraryCollection: $('#libraryCollection'), librarySummary: $('#librarySummary'), libraryGrid: $('#libraryGrid'), libraryEmpty: $('#libraryEmpty'), newCollection: $('#newCollection'), exportLibrary: $('#exportLibrary'), exportLibraryResultsJson: $('#exportLibraryResultsJson'), exportLibraryResultsCsv: $('#exportLibraryResultsCsv'), exportLibraryMarkdown: $('#exportLibraryMarkdown'), exportLibraryHtml: $('#exportLibraryHtml'), exportLibraryContactSheet: $('#exportLibraryContactSheet'), importLibrary: $('#importLibrary'), importLibraryFile: $('#importLibraryFile'), libraryBatchToolbar: $('#libraryBatchToolbar'), selectAllLibrary: $('#selectAllLibrary'), selectLoadedLibrary: $('#selectLoadedLibrary'), librarySelectedSummary: $('#librarySelectedSummary'), invertLibrarySelection: $('#invertLibrarySelection'), clearLibrarySelection: $('#clearLibrarySelection'), bulkFavorite: $('#bulkFavorite'), bulkTag: $('#bulkTag'), bulkRemoveTag: $('#bulkRemoveTag'), bulkCollection: $('#bulkCollection'), bulkDelete: $('#bulkDelete'), libraryFormat: $('#libraryFormat'), libraryMinWidth: $('#libraryMinWidth'), libraryMaxWidth: $('#libraryMaxWidth'), libraryMinHeight: $('#libraryMinHeight'), libraryMaxHeight: $('#libraryMaxHeight'), libraryMinSize: $('#libraryMinSize'), libraryMaxSize: $('#libraryMaxSize'), librarySort: $('#librarySort'),
  libraryMinSizeRange: $('#libraryMinSizeRange'), libraryMaxSizeRange: $('#libraryMaxSizeRange'), librarySizeTrack: $('#librarySizeTrack'), librarySizeRangeValue: $('#librarySizeRangeValue'), librarySizeDistribution: $('#librarySizeDistribution'), librarySizePresets: $('#librarySizePresets'), libraryMinAspectRange: $('#libraryMinAspectRange'), libraryMaxAspectRange: $('#libraryMaxAspectRange'), libraryAspectTrack: $('#libraryAspectTrack'), libraryAspectRangeValue: $('#libraryAspectRangeValue'), libraryAspectDistribution: $('#libraryAspectDistribution'), libraryAspectPresets: $('#libraryAspectPresets'),
  historyView: $('#historyView'), clearHistory: $('#clearHistory'), refreshHistory: $('#refreshHistory'), scanHistory: $('#scanHistory'),
  downloadHistory: $('#downloadHistory'), historyEmpty: $('#historyEmpty'),
  taskView: $('#taskView'), refreshTasks: $('#refreshTasks'), retryAllTasks: $('#retryAllTasks'), exportFailureReport: $('#exportFailureReport'), taskSummary: $('#taskSummary'), taskList: $('#taskList'), taskEmpty: $('#taskEmpty'), settingsView: $('#settingsView'), settingsViewButton: $('#settingsViewButton'), refreshStorage: $('#refreshStorage'), storageStats: $('#storageStats'), clearLibrary: $('#clearLibrary'), resetSettings: $('#resetSettings'), themeMode: $('#themeMode'), compactMode: $('#compactMode'), openShortcuts: $('#openShortcuts'), shortcutStatus: $('#shortcutStatus'), appearanceTitle: $('#appearanceTitle'), themeModeLabel: $('#themeModeLabel'), compactModeLabel: $('#compactModeLabel'), compactModeHint: $('#compactModeHint'),
  exportJson: $('#exportJson'), exportCsv: $('#exportCsv'),
  includeSelectors: $('#includeSelectors'), excludeSelectors: $('#excludeSelectors'), scanCssBackground: $('#scanCssBackground'), scanVideoPosters: $('#scanVideoPosters'), includeIframes: $('#includeIframes'), saveScanRules: $('#saveScanRules'), adapterHost: $('#adapterHost'), adapterSelector: $('#adapterSelector'), adapterAttributes: $('#adapterAttributes'), adapterCollection: $('#adapterCollection'), saveSiteAdapter: $('#saveSiteAdapter'), clearSiteAdapter: $('#clearSiteAdapter'), siteAdapterList: $('#siteAdapterList'), syncSettings: $('#syncSettings'), saveSyncSettings: $('#saveSyncSettings'), exportScanConfig: $('#exportScanConfig'), importScanConfig: $('#importScanConfig'), importScanConfigFile: $('#importScanConfigFile'),
  formatTabs: [...document.querySelectorAll('[data-format]')],
  videoQuickFilter: $('#videoQuickFilter'), videoQuickLabel: $('#videoQuickLabel'), videoQuickCount: $('#videoQuickCount'),
  videoSniffPanel: $('#videoSniffPanel'), videoSniffEyebrow: $('#videoSniffEyebrow'), videoSniffTitle: $('#videoSniffTitle'), videoSniffStatus: $('#videoSniffStatus'), videoSniffHint: $('#videoSniffHint'), videoSniffToggle: $('#videoSniffToggle'), videoSniffRefresh: $('#videoSniffRefresh'), videoSniffClear: $('#videoSniffClear'), videoSniffCount: $('#videoSniffCount'), sniffedVideoList: $('#sniffedVideoList'), sniffedVideoEmpty: $('#sniffedVideoEmpty'), enableVideoSniff: $('#enableVideoSniff'), videoSettingsTitle: $('#videoSettingsTitle'), videoScopeHint: $('#videoScopeHint'), videoSniffSettingLabel: $('#videoSniffSettingLabel'), videoSniffSettingHint: $('#videoSniffSettingHint'),
  grid: $('#imageGrid'), empty: $('#emptyState'), emptyClearFilters: $('#emptyClearFilters'), loading: $('#loadingState'), loadingLabel: $('#loadingLabel'), error: $('#errorState'),
  loadMoreImages: $('#loadMoreImages'), loadMoreLibrary: $('#loadMoreLibrary'),
  saveAs: $('#saveAs'), download: $('#downloadButton'),
  onboardingHint: $('#onboardingHint'), onboardingTitle: $('#onboardingTitle'), onboardingSteps: $('#onboardingSteps'), onboardingClose: $('#onboardingClose'),
  downloadProgress: $('#downloadProgress'), progressLabel: $('#progressLabel'), progressValue: $('#progressValue'),
  progressBar: $('#progressBar'), progressDetail: $('#progressDetail'), progressMetrics: $('#progressMetrics'), cancelButton: $('#cancelButton'), retryButton: $('#retryButton'),
  retryCount: $('#retryCount'), toast: $('#toast'), language: $('#languageButton'), filterPreset: $('#filterPreset'), saveFilterPreset: $('#saveFilterPreset'), deleteFilterPreset: $('#deleteFilterPreset'), selectionPreset: $('#selectionPreset'), saveSelectionPreset: $('#saveSelectionPreset'), invertSelection: $('#invertSelection'), previewModal: $('#previewModal'), previewImage: $('#previewImage'), previewVideo: $('#previewVideo'), previewAnimatedBadge: $('#previewAnimatedBadge'), previewError: $('#previewError'), previewErrorText: $('#previewErrorText'), previewErrorDetail: $('#previewErrorDetail'), previewCopyCandidates: $('#previewCopyCandidates'), previewOpenSource: $('#previewOpenSource'), previewDownload: $('#previewDownload'), previewEditTags: $('#previewEditTags'), previewCollectionSelect: $('#previewCollectionSelect'), previewDetailsList: $('#previewDetailsList'), previewCandidates: $('#previewCandidates'), retryPreview: $('#retryPreview'), openPreviewPage: $('#openPreviewPage'), previewTitle: $('#previewTitle'), previewMeta: $('#previewMeta'), closePreview: $('#closePreview'), copyImageUrl: $('#copyImageUrl'), openImageUrl: $('#openImageUrl'), previewPrevious: $('#previewPrevious'), previewNext: $('#previewNext'), previewPosition: $('#previewPosition'), copyFilteredUrls: $('#copyFilteredUrls'), pageFavoriteSelected: $('#pageFavoriteSelected'), pageTagSelected: $('#pageTagSelected'), pageArchiveSelected: $('#pageArchiveSelected'), batchActionModal: $('#batchActionModal'), batchActionForm: $('#batchActionForm'), batchActionClose: $('#batchActionClose'), batchActionTitle: $('#batchActionTitle'), batchActionDescription: $('#batchActionDescription'), batchActionTagField: $('#batchActionTagField'), batchActionTagLabel: $('#batchActionTagLabel'), batchActionTagInput: $('#batchActionTagInput'), batchActionCollectionField: $('#batchActionCollectionField'), batchActionCollectionLabel: $('#batchActionCollectionLabel'), batchActionCollectionSelect: $('#batchActionCollectionSelect'), batchActionError: $('#batchActionError'), batchActionCancel: $('#batchActionCancel'), batchActionConfirm: $('#batchActionConfirm'), zoomIn: $('#zoomIn'), zoomOut: $('#zoomOut'), zoomReset: $('#zoomReset'), zoomValue: $('#zoomValue')
};

// 3.4.1: a failure raised outside init() — inside a listener or a detached promise —
// used to leave the panel silently inert: the automatic scan never ran and the
// preview never loaded, with nothing shown to explain why. Route the first startup
// failure through the same visible path as an init error.
function reportStartupFailure(error) {
  if (interactionReady) return;
  const normalized = error instanceof Error ? error : new Error(String(error?.message || error || 'unknown startup failure'));
  console.error('[Image Collector] startup failure', normalized);
  handleInitError(normalized);
}
window.addEventListener('error', (event) => reportStartupFailure(event.error || event.message));
window.addEventListener('unhandledrejection', (event) => reportStartupFailure(event.reason));

document.addEventListener('DOMContentLoaded', () => {
  init().catch(handleInitError);
});

function handleShortcutCommand(command) {
  if (!interactionReady) return false;
  if (command === 'open-collector') {
    switchView('page');
    return true;
  }
  if (command === 'scan-current-page') {
    state.tabScope = 'current';
    if (els.multiPageScope) els.multiPageScope.value = 'current';
    void scanPage();
    return true;
  }
  if (command === 'scan-selected-tabs') {
    state.tabScope = 'selected';
    if (els.multiPageScope) els.multiPageScope.value = 'selected';
    void scanPage();
    return true;
  }
  return false;
}

async function consumePendingShortcut() {
  try {
    const stored = await chrome.storage.local.get({ pendingShortcut: null });
    const pending = stored?.pendingShortcut;
    if (!pending || !['open-collector', 'scan-current-page', 'scan-selected-tabs'].includes(pending.command)) return null;
    if (Date.now() - Number(pending.createdAt || 0) > 15000) {
      await chrome.storage.local.remove('pendingShortcut');
      return null;
    }
    await chrome.storage.local.remove('pendingShortcut');
    return pending.command;
  } catch {
    return null;
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'xMediaDetected' && _sender.tab?.id === state.tabId && interactionReady && state.view === 'page' && state.tabScope === 'current') {
    const tabId = state.tabId;
    clearTimeout(state.xMediaRefreshTimer);
    state.xMediaRefreshTimer = setTimeout(() => {
      state.xMediaRefreshTimer = null;
      if (state.tabId === tabId && state.view === 'page') void scanPage({ quiet: true });
    }, 500);
  }
  if (message?.type === 'downloadProgress' && message.jobId === state.downloadJobId) updateDownloadProgress(message);
  if (['downloadProgress', 'downloadTaskChanged'].includes(message?.type) && state.view === 'tasks') scheduleTaskRefresh();
  if (message?.type === 'downloadTaskChanged' && message.jobId === state.downloadJobId) void refreshCurrentDownloadTask();
  // A background action with no visible surface failed; say so instead of staying silent.
  if (message?.type === 'diagnostic') showToast(t('actionDidNotComplete'));
  if (message?.type === 'shortcut') {
    sendResponse({ handled: handleShortcutCommand(message.command) });
  }
});

// A side panel stays open while the user changes tabs. Keep the current-page
// view in sync with the active tab instead of requiring a manual refresh.
chrome.tabs?.onActivated?.addListener((activeInfo) => {
  state.pageScopeDirty = true;
  if (activeInfo?.tabId) browserTextScaleTabId = activeInfo.tabId;
  refreshTabList().catch(() => {});
  syncBrowserTextScale(activeInfo?.tabId).catch(() => {});
  if (interactionReady && state.view === 'page' && state.tabScope === 'current') scanPage();
});
chrome.tabs?.onUpdated?.addListener((tabId, changeInfo) => {
  if (tabId === state.tabId && changeInfo.url) {
    state.pageScopeDirty = true;
    if (state.view === 'page' && state.tabScope === 'current' && state.preview && els.batchActionModal.hidden) closePreview();
  }
  if (changeInfo.status === 'complete' || changeInfo.status === 'loading') refreshTabList().catch(() => {});
  if (tabId === browserTextScaleTabId && changeInfo.status === 'complete') syncBrowserTextScale(tabId).catch(() => {});
  if (interactionReady && tabId === state.tabId && (changeInfo.status === 'complete' || changeInfo.url) && state.view === 'page' && state.tabScope === 'current') scanPage();
});
chrome.tabs?.onRemoved?.addListener((tabId) => {
  state.weiboVideos.remove(tabId);
  refreshTabList().catch(() => {});
});
chrome.tabs?.onZoomChange?.addListener((changeInfo) => {
  if (changeInfo?.tabId === browserTextScaleTabId) applyBrowserTextScale(changeInfo.newZoomFactor);
});

function handleInitError(error) {
  // An unexpected startup error must never leave the default spinner running
  // forever. Keep the popup interactive and expose a useful retry path.
  try {
    markInteractionReady();
    setLoading(false);
    if (els.refresh) els.refresh.disabled = false;
    if (els.error) {
      els.error.hidden = false;
      els.error.textContent = `${t('scanFailedPrefix')}${error?.message || t('pageAccessError')}`;
    }
    setScanStatusText(t('scanFailed'), 'failed');
  } catch {
    // There is no safe UI fallback if the DOM itself is unavailable.
  }
}

async function init() {
  // Render a usable default immediately while settings are loading. The
  // controls are bound immediately so the popup never presents dead controls.
  initWorkbench();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (state.themeMode === 'auto') applyAppearance(); });
  bindEvents();
  applyLanguage();
  window.addEventListener('resize', () => { updateSearchPlaceholder(); });
  window.addEventListener('collector-library-changed', () => scheduleLibraryRefresh());
  syncBrowserTextScale().catch(() => {});

  const defaults = { galleryLayout: 'flow', galleryInfo: false, gridSize: 'standard', filters: {}, saveAs: false, searchQuery: '', sort: 'page', originalOnly: false, aspectRatio: 'all', zipLayout: 'flat', conflictAction: 'uniquify', namingMode: null, filenameTemplate: '{name}', dateFolder: false, language: null, filterPresets: [], selectionPresets: [], scanLimit: 500, autoScroll: false, tabScope: 'current', selectedTabIds: [], themeMode: 'auto', compactMode: false, scanRules: normalizeScanRules(), siteAdapters: [], smartCollectionsVersion: SMART_COLLECTIONS_VERSION, smartCollections: [], syncSettings: false };
  let saved = defaults;
  try {
    saved = (await withTimeout(() => chrome.storage.local.get(defaults), 1500, t('timeoutSettings'))) || defaults;
  } catch {
    // Settings are optional. Continue with defaults so the page scan remains usable.
  }
  let synced = {};
  if (saved.syncSettings && chrome.storage.sync?.get) {
    try {
      synced = await withTimeout(() => chrome.storage.sync.get(SYNC_SETTING_KEYS), 1200, t('timeoutSyncSettings'));
    } catch {
      synced = {};
    }
  }
  const configuration = { ...saved, ...(synced || {}) };
  const userChangedLanguage = languageTouched;
  const savedFilters = saved.filters && typeof saved.filters === 'object' ? saved.filters : {};
  state.saveAs = typeof saved.saveAs === 'boolean' ? saved.saveAs : false;
  state.searchQuery = typeof saved.searchQuery === 'string' ? saved.searchQuery : '';
  state.sort = ['page', 'width-desc', 'height-desc', 'area-desc', 'name-asc'].includes(saved.sort) ? saved.sort : 'page';
  state.originalOnly = Boolean(saved.originalOnly);
  state.aspectRatio = ['all', 'landscape', 'portrait', 'square'].includes(saved.aspectRatio) ? saved.aspectRatio : 'all';
  state.zipLayout = ['flat', 'domain', 'format', 'domain-format', 'page', 'date', 'domain-page', 'domain-date'].includes(configuration.zipLayout) ? configuration.zipLayout : 'flat';
  state.conflictAction = ['uniquify', 'overwrite', 'prompt'].includes(configuration.conflictAction) ? configuration.conflictAction : 'uniquify';
  state.namingMode = MediaCore.namingMode(synced?.filenameTemplate && !synced.namingMode ? synced : configuration);
  state.filenameTemplate = typeof configuration.filenameTemplate === 'string' && configuration.filenameTemplate.trim() ? configuration.filenameTemplate : '{name}';
  state.dateFolder = Boolean(configuration.dateFolder);
  // Opening the collector always starts on the active page, even when local
  // or synced settings remember an earlier multi-tab scan. Explicit shortcuts
  // can still select a different scope below.
  state.tabScope = 'current';
  state.selectedTabIds = new Set((Array.isArray(saved.selectedTabIds) ? saved.selectedTabIds : []).map(Number).filter((id) => Number.isInteger(id) && id > 0));
  state.themeMode = ['auto', 'light', 'dark'].includes(configuration.themeMode) ? configuration.themeMode : 'auto';
  state.compactMode = Boolean(configuration.compactMode);
  state.galleryLayout = saved.galleryLayout === 'square' ? 'square' : 'flow';
  state.galleryInfo = saved.galleryInfo === true;
  state.gridSize = WorkbenchCore.normalizeGridSize(saved.gridSize);
  if (!userChangedLanguage) state.language = saved.language === 'en' || saved.language === 'zh' ? saved.language : detectLanguage();
  state.filterPresets = Array.isArray(saved.filterPresets) ? saved.filterPresets : [];
  state.selectionPresets = Array.isArray(saved.selectionPresets) ? saved.selectionPresets : [];
  state.scanLimit = [0, 200, 500, 1000].includes(Number(configuration.scanLimit)) ? Number(configuration.scanLimit) : 500;
  state.autoScroll = Boolean(configuration.autoScroll);
  state.scanRules = normalizeScanRules(configuration.scanRules);
  state.siteAdapters = normalizeSiteAdapters(configuration.siteAdapters);
  state.smartCollectionConfigInvalid = !smartCollectionsConfigSupported(configuration.smartCollectionsVersion, configuration.smartCollections);
  state.smartCollections = state.smartCollectionConfigInvalid ? [] : normalizeSmartCollections(configuration.smartCollections);
  state.syncSettings = Boolean(saved.syncSettings);
  state.filterValues = {
    width: { min: normalizeLimit(savedFilters.minWidth), max: normalizeLimit(savedFilters.maxWidth) },
    height: { min: normalizeLimit(savedFilters.minHeight), max: normalizeLimit(savedFilters.maxHeight) },
    size: { min: normalizeLimit(savedFilters.minSize), max: normalizeLimit(savedFilters.maxSize) }
  };
  state.aspectRange = {
    min: Math.max(0.25, Math.min(5, Number(savedFilters.minAspect) || 0.25)),
    max: Math.max(0.25, Math.min(5, Number(savedFilters.maxAspect) || 5))
  };
  if (state.aspectRange.min > state.aspectRange.max) state.aspectRange.max = state.aspectRange.min;
  for (const axis of ['width', 'height']) {
    const limits = state.filterValues[axis];
    if (limits.min !== null && limits.max !== null && limits.min > limits.max) limits.max = limits.min;
  }
  if (els.saveAs) els.saveAs.checked = state.saveAs;
  if (els.searchInput) els.searchInput.value = state.searchQuery;
  if (els.sortSelect) els.sortSelect.value = state.sort;
  if (els.originalOnly) els.originalOnly.checked = state.originalOnly;
  if (els.aspectRatio) els.aspectRatio.value = state.aspectRatio;
  if (els.zipLayout) els.zipLayout.value = state.zipLayout;
  if (els.conflictAction) els.conflictAction.value = state.conflictAction;
  syncNamingControls();
  if (els.dateFolder) els.dateFolder.checked = state.dateFolder;
  if (els.multiPageScope) els.multiPageScope.value = state.tabScope;
  if (els.themeMode) els.themeMode.value = state.themeMode;
  if (els.compactMode) els.compactMode.checked = state.compactMode;
  if (els.scanLimit) els.scanLimit.value = String(state.scanLimit);
  if (els.autoScroll) els.autoScroll.checked = state.autoScroll;
  if (els.includeSelectors) els.includeSelectors.value = state.scanRules.includeSelectors;
  if (els.excludeSelectors) els.excludeSelectors.value = state.scanRules.excludeSelectors;
  if (els.scanCssBackground) els.scanCssBackground.checked = state.scanRules.scanCssBackground;
  if (els.scanVideoPosters) els.scanVideoPosters.checked = state.scanRules.scanVideoPosters;
  if (els.includeIframes) els.includeIframes.checked = state.scanRules.includeIframes;
  if (els.syncSettings) els.syncSettings.checked = state.syncSettings;
  applyAppearance();
  applyLanguage();
  // First-run onboarding is local-only and must not delay the scan.
  void maybeShowOnboarding();
  // A pending shortcut decides the scan scope, so it is the only await left
  // before the scan starts. Everything else below is secondary to first paint.
  const pendingShortcut = await consumePendingShortcut();
  if (pendingShortcut === 'scan-current-page') {
    state.tabScope = 'current';
    if (els.multiPageScope) els.multiPageScope.value = 'current';
  } else if (pendingShortcut === 'scan-selected-tabs') {
    state.tabScope = 'selected';
    if (els.multiPageScope) els.multiPageScope.value = 'selected';
  } else if (pendingShortcut === 'open-collector') {
    switchView('page');
  }
  // Release the gate and show the real scan phase before any secondary work.
  // Previously the gate waited on tab-list, preset, adapter and library reads,
  // so first paint showed only "preparing" while nothing was being scanned.
  markInteractionReady();
  const scan = scanPage().catch(handleInitError);
  void recoverTaskState();
  // Video sniffing state is secondary; load it without delaying first paint.
  void loadVideoSniffState().catch(() => {});
  // Library, preset and adapter rendering are all secondary to the current-page
  // results; start them after the scan is in flight so they never hold up first paint.
  void refreshLibraryData().then(() => { void updateViewTabsAvailability(); });
  void updateViewTabsAvailability();
  renderPresets();
  renderSmartCollectionManager();
  renderSiteAdapters();
  if (state.smartCollectionConfigInvalid) showToast(t('smartRuleVersionUnsupported'));
  await scan;
}

function bindEvents() {
  if (eventsBound) return;
  eventsBound = true;
  on(els.pageViewButton, 'click', () => switchView('page'));
  on(els.libraryViewButton, 'click', () => switchView('library'));
  on(els.historyViewButton, 'click', () => switchView('history'));
  on(els.taskViewButton, 'click', () => switchView('tasks'));
  on(els.settingsViewButton, 'click', () => switchView('settings'));
  on(els.multiPageScope, 'change', async () => {
    state.tabScope = ['current', 'selected', 'window'].includes(els.multiPageScope.value) ? els.multiPageScope.value : 'current';
    await safeStorageSet({ tabScope: state.tabScope });
    renderTabList();
    updateMultiPageSummary();
  });
  on(els.selectAllTabs, 'click', () => {
    state.selectedTabIds = new Set(state.availableTabs.map((tab) => tab.id).filter(Boolean));
    void safeStorageSet({ selectedTabIds: [...state.selectedTabIds] });
    renderTabList();
  });
  on(els.clearSelectedTabs, 'click', () => {
    state.selectedTabIds.clear();
    void safeStorageSet({ selectedTabIds: [] });
    renderTabList();
  });
  on(els.scanMultiPage, 'click', () => scanPage());
  on(els.language, 'click', async () => {
    languageTouched = true;
    state.language = state.language === 'zh' ? 'en' : 'zh';
    applyLanguage();
    render();
    updateScanStats();
    updateDownloadMetrics({ phase: 'running', completed: 0, total: state.downloadMetrics.total });
    renderLibrary();
    loadHistory();
    loadTasks();
    if (state.view === 'settings') loadStorageStats();
    // Update the UI first. Storage and service-worker persistence are
    // best-effort and must not prevent a language switch.
    await safeStorageSet({ language: state.language });
    try { Promise.resolve(chrome.runtime.sendMessage({ type: 'languageChanged', language: state.language })).catch(() => {}); } catch {}
  });
  on(els.refreshLibrary, 'click', refreshLibraryData);
  on(els.libraryScope, 'change', () => {
    state.libraryScope = els.libraryScope.value;
    refreshLibraryData();
  });
  on(els.libraryDuplicateScope, 'change', () => { state.libraryDuplicateScope = els.libraryDuplicateScope.value; refreshLibraryData(); });
  on(els.duplicateStrategy, 'change', () => { state.duplicateStrategy = els.duplicateStrategy.value; refreshLibraryData(); });
  on(els.similarThreshold, 'input', () => { state.similarThreshold = MediaCore.normalizeSimilarityThreshold(els.similarThreshold.value); refreshLibraryData(); });
  on(els.cleanupInvalid, 'click', () => cleanupLibraryMode('invalid'));
  on(els.cleanupUnfavorited, 'click', () => cleanupLibraryMode('unfavorited'));
  on(els.cleanupDuplicates, 'click', () => cleanupLibraryMode('duplicates'));
  on(els.librarySmartCollection, 'change', () => {
    state.librarySmartCollection = els.librarySmartCollection.value;
    refreshLibraryData();
  });
  on(els.newSmartCollection, 'click', () => openSmartCollectionEditor());
  on(els.syncPageFilters, 'click', syncPageFiltersToLibrary);
  on(els.cancelSmartCollection, 'click', closeSmartCollectionEditor);
  on(els.saveSmartCollection, 'click', saveSmartCollection);
  on(els.addSmartCondition, 'click', () => {
    if (!els.smartConditionList) return;
    addSmartConditionRow(smartConditionDefault('width'));
    updateSmartRulePreview();
  });
  on(els.smartConditionList, 'input', updateSmartRulePreview);
  on(els.smartConditionList, 'change', (event) => {
    if (event.target.matches('[data-smart-field]')) {
      const row = event.target.closest('.smart-condition-row');
      if (row) renderSmartConditionRow(row, smartConditionDefault(event.target.value));
    }
    updateSmartRulePreview();
  });
  on(els.smartConditionList, 'click', (event) => {
    const remove = event.target.closest('[data-remove-smart-condition]');
    if (!remove) return;
    remove.closest('.smart-condition-row')?.remove();
    if (!els.smartConditionList.children.length) addSmartConditionRow(smartConditionDefault('width'));
    updateSmartRulePreview();
  });
  on(els.smartCollectionList, 'click', handleSmartCollectionListClick);
  on(els.reapplySmartCollections, 'click', async () => {
    await refreshLibraryData();
    showToast(t('smartCollectionsReapplied'), { kind: 'success' });
  });
  on(els.libraryCollection, 'change', () => {
    state.libraryCollection = els.libraryCollection.value;
    refreshLibraryData();
  });
  const syncLibraryFilters = () => {
    state.libraryFormat = els.libraryFormat.value; state.libraryMinWidth = els.libraryMinWidth.value; state.libraryMaxWidth = els.libraryMaxWidth.value; state.libraryMinHeight = els.libraryMinHeight.value; state.libraryMaxHeight = els.libraryMaxHeight.value; state.libraryMinSize = els.libraryMinSize.value; state.libraryMaxSize = els.libraryMaxSize.value; state.librarySort = els.librarySort.value; scheduleLibraryRefresh();
  };
  [els.libraryFormat, els.libraryMinWidth, els.libraryMaxWidth, els.libraryMinHeight, els.libraryMaxHeight, els.libraryMinSize, els.libraryMaxSize, els.librarySort].forEach((control) => on(control, 'input', syncLibraryFilters));
  on(els.librarySort, 'change', syncLibraryFilters);
  on(els.libraryMinSizeRange, 'input', (event) => syncLibraryMetricRange('size', event));
  on(els.libraryMaxSizeRange, 'input', (event) => syncLibraryMetricRange('size', event));
  on(els.libraryMinAspectRange, 'input', (event) => syncLibraryMetricRange('aspect', event));
  on(els.libraryMaxAspectRange, 'input', (event) => syncLibraryMetricRange('aspect', event));
  on(els.libraryMinSize, 'change', () => syncLibraryNumericSizeRange());
  on(els.libraryMaxSize, 'change', () => syncLibraryNumericSizeRange());
  [...document.querySelectorAll('[data-library-preset]')].forEach((button) => on(button, 'click', () => applyLibraryMetricPreset(button.dataset.libraryPreset)));
  on(els.loadMoreImages, 'click', () => { state.pageRenderLimit += 120; render(); });
  on(els.loadMoreLibrary, 'click', () => { state.libraryRenderLimit += 120; renderLibrary(); });
  on(els.selectAllLibrary, 'change', () => {
    if (els.selectAllLibrary.checked) state.libraryResults.forEach((record) => state.librarySelected.add(record.url));
    else state.libraryResults.forEach((record) => state.librarySelected.delete(record.url));
    renderLibrary();
  });
  on(els.selectLoadedLibrary, 'click', () => { state.libraryResults.slice(0, state.libraryRenderLimit).forEach((record) => state.librarySelected.add(record.url)); renderLibrary(); });
  on(els.bulkFavorite, 'click', () => bulkUpdateLibrary('favorite'));
  on(els.bulkTag, 'click', () => bulkUpdateLibrary('tag'));
  on(els.bulkRemoveTag, 'click', () => bulkUpdateLibrary('remove-tag'));
  on(els.bulkCollection, 'click', () => bulkUpdateLibrary('collection'));
  on(els.bulkDelete, 'click', () => bulkUpdateLibrary('delete'));
  on(els.invertLibrarySelection, 'click', invertLibrarySelection);
  on(els.clearLibrarySelection, 'click', clearLibrarySelection);
  on(els.exportLibraryResultsJson, 'click', () => exportLibraryResults('json'));
  on(els.exportLibraryResultsCsv, 'click', () => exportLibraryResults('csv'));
  on(els.exportLibraryMarkdown, 'click', () => exportLibraryResults('markdown'));
  on(els.exportLibraryHtml, 'click', () => exportLibraryResults('html'));
  on(els.exportLibraryContactSheet, 'click', () => exportLibraryResults('contact-sheet'));
  on(els.librarySearch, 'input', () => {
    state.librarySearch = els.librarySearch.value.trim();
    scheduleLibraryRefresh();
  });
  on(els.refreshHistory, 'click', loadHistory);
  on(els.scanHistory, 'click', handleScanHistoryAction);
  on(els.refreshTasks, 'click', loadTasks);
  on(els.retryAllTasks, 'click', retryAllTasks);
  on(els.exportFailureReport, 'click', exportFailureReport);
  on(els.refreshStorage, 'click', loadStorageStats);
  on(els.clearLibrary, 'click', clearLocalLibrary);
  on(els.resetSettings, 'click', resetExtensionSettings);
  on(els.scanLimit, 'change', async () => { state.scanLimit = Number(els.scanLimit.value) || 0; await saveRuleConfiguration(); });
  on(els.autoScroll, 'change', async () => { state.autoScroll = els.autoScroll.checked; await saveRuleConfiguration(); });
  on(els.saveScanRules, 'click', saveScanRules);
  on(els.saveSiteAdapter, 'click', saveSiteAdapter);
  on(els.clearSiteAdapter, 'click', clearSiteAdapterForm);
  for (const field of [els.adapterHost, els.adapterSelector, els.smartCollectionName, els.smartConditionList]) on(field, 'input', () => WorkbenchUI.clearFieldError(field));
  on(els.syncSettings, 'change', async () => {
    const syncSettings = Boolean(els.syncSettings.checked);
    if (await saveRuleConfiguration({ syncSettings })) showToast(t(syncSettings ? 'syncEnabled' : 'syncDisabled'), { kind: 'success' });
  });
  on(els.saveSyncSettings, 'click', async () => { if (await saveRuleConfiguration()) showToast(t('syncSaved'), { kind: 'success' }); });
  on(els.newCollection, 'click', createNewCollection);
  on(els.exportLibrary, 'click', exportLibraryData);
  on(els.importLibrary, 'click', () => els.importLibraryFile?.click());
  on(els.importLibraryFile, 'change', importLibraryData);
  on(els.clearHistory, 'click', async () => {
    if (!await confirmUIAction(t('clearHistoryConfirm'), () => ImageCollectorDB.clearHistory())) return;
    recentPreviewUrls.clear();
    await loadHistory();
    showToast(t('historyCleared'), { kind: 'success' });
  });
  on(els.retryMetadata, 'click', () => retryMissingMetadata());
  on(els.scopeIndicator, 'click', () => {
    if (!els.multiPagePanel) return;
    showCaptureTools();
    els.multiPagePanel.open = true;
    els.multiPagePanel.scrollIntoView({ block: 'nearest' });
  });
  on(els.refresh, 'click', scanPage);
  on(els.clearFilters, 'click', clearAllFilters);
  on(els.emptyClearFilters, 'click', clearAllFilters);
  on(els.filterPreset, 'change', applyFilterPreset);
  on(els.saveFilterPreset, 'click', saveFilterPreset);
  on(els.deleteFilterPreset, 'click', deleteFilterPreset);
  on(els.minWidth, 'input', () => handleRangeInput('width', 'min'));
  on(els.maxWidth, 'input', () => handleRangeInput('width', 'max'));
  on(els.minHeight, 'input', () => handleRangeInput('height', 'min'));
  on(els.maxHeight, 'input', () => handleRangeInput('height', 'max'));
  on(els.minSize, 'input', () => handleRangeInput('size', 'min'));
  on(els.maxSize, 'input', () => handleRangeInput('size', 'max'));
  for (const axis of ['width', 'height', 'size']) {
    const valueButton = els[`${axis}Value`];
    const track = els[`${axis}Track`];
    const editor = els[`${axis}Editor`];
    on(valueButton, 'click', () => toggleDimensionEditor(axis));
    on(valueButton, 'keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      toggleDimensionEditor(axis);
    });
    on(track, 'click', (event) => setDimensionFromTrack(axis, event));
    on(els[`${axis}MinValue`], 'change', () => applyDimensionEditor(axis, 'min'));
    on(els[`${axis}MaxValue`], 'change', () => applyDimensionEditor(axis, 'max'));
    on(els[`${axis}MinValue`], 'keydown', (event) => { if (event.key === 'Enter') applyDimensionEditor(axis, 'min'); });
    on(els[`${axis}MaxValue`], 'keydown', (event) => { if (event.key === 'Enter') applyDimensionEditor(axis, 'max'); });
    on(editor, 'click', (event) => event.stopPropagation());
  }
  on(els.minAspect, 'input', () => handleAspectRangeInput('min'));
  on(els.maxAspect, 'input', () => handleAspectRangeInput('max'));
  on(els.aspectTrack, 'click', setAspectFromTrack);
  els.aspectVisualTabs.forEach((tab) => on(tab, 'click', () => {
    state.aspectRatio = tab.dataset.aspect || 'all';
    if (els.aspectRatio) els.aspectRatio.value = state.aspectRatio;
    safeStorageSet({ aspectRatio: state.aspectRatio });
    updateAspectUI();
    applyFilters();
  }));
  on(document, 'click', (event) => {
    if (event.target.closest('.dimension-slider')) return;
    closeDimensionEditors();
  });
  on(document, 'click', (event) => {
    if (event.target.closest('.dimension-slider')) return;
    if (els.sizeEditor) {
      els.sizeEditor.hidden = true;
      els.sizeValue?.setAttribute('aria-expanded', 'false');
    }
  });
  on(els.searchInput, 'input', () => {
    state.searchQuery = els.searchInput.value.trim();
    chrome.storage.local.set({ searchQuery: state.searchQuery });
    scheduleApplyFilters();
  });
  on(els.sortSelect, 'change', () => {
    state.sort = els.sortSelect.value;
    chrome.storage.local.set({ sort: state.sort });
    applyFilters();
  });
  on(els.originalOnly, 'change', () => {
    state.originalOnly = els.originalOnly.checked;
    chrome.storage.local.set({ originalOnly: state.originalOnly });
    applyFilters();
  });
  on(els.aspectRatio, 'change', () => {
    state.aspectRatio = ['all', 'landscape', 'portrait', 'square'].includes(els.aspectRatio.value) ? els.aspectRatio.value : 'all';
    safeStorageSet({ aspectRatio: state.aspectRatio });
    updateAspectUI();
    applyFilters();
  });
  on(els.zipLayout, 'change', () => {
    state.zipLayout = els.zipLayout.value;
    saveRuleConfiguration();
  });
  on(els.conflictAction, 'change', () => {
    state.conflictAction = ['uniquify', 'overwrite', 'prompt'].includes(els.conflictAction.value) ? els.conflictAction.value : 'uniquify';
    els.conflictAction.value = state.conflictAction;
    saveRuleConfiguration();
  });
  on(els.namingMode, 'change', () => {
    state.namingMode = els.namingMode.value;
    syncNamingControls();
    saveRuleConfiguration();
  });
  on(els.filenameTemplate, 'change', () => {
    state.filenameTemplate = els.filenameTemplate.value.trim() || '{name}';
    els.filenameTemplate.value = state.filenameTemplate;
    saveRuleConfiguration();
  });
  on(els.dateFolder, 'change', () => {
    state.dateFolder = els.dateFolder.checked;
    saveRuleConfiguration();
  });
  on(els.themeMode, 'change', async () => {
    state.themeMode = ['auto', 'light', 'dark'].includes(els.themeMode.value) ? els.themeMode.value : 'auto';
    applyAppearance();
    await saveRuleConfiguration();
  });
  on(els.compactMode, 'change', async () => {
    state.compactMode = Boolean(els.compactMode.checked);
    applyAppearance();
    await saveRuleConfiguration();
  });
  on(els.videoSniffToggle, 'click', toggleVideoSniffing);
  on(els.videoSniffRefresh, 'click', () => loadSniffedVideos());
  on(els.videoSniffClear, 'click', clearSniffedVideos);
  on(els.enableVideoSniff, 'change', async () => {
    const enabled = Boolean(els.enableVideoSniff.checked);
    try {
      const response = await chrome.runtime.sendMessage({ type: 'setVideoSniffing', enabled });
      state.videoSniffEnabled = Boolean(response?.enabled);
      renderVideoSniffPanel();
    } catch { /* ignore */ }
  });
  on(els.openShortcuts, 'click', () => chrome.tabs.create({ url: 'chrome://extensions/shortcuts' }));
  on(els.exportScanConfig, 'click', exportScanConfiguration);
  on(els.importScanConfig, 'click', () => els.importScanConfigFile?.click());
  on(els.importScanConfigFile, 'change', importScanConfiguration);
  els.formatTabs.forEach((tab) => on(tab, 'click', () => {
    state.format = tab.dataset.format || 'all';
    applyFilters();
  }));
  // Always-visible video shortcut: toggles between "video only" and "all".
  on(els.videoQuickFilter, 'click', () => {
    state.quickAsset = '';
    state.format = state.format === 'video' ? 'all' : 'video';
    applyFilters();
  });
  els.sourceTabs.forEach((tab) => on(tab, 'click', () => {
    state.source = tab.dataset.source || 'all';
    renderSourceTabs();
    applyFilters();
  }));
  on(els.selectAll, 'change', () => {
    if (els.selectAll.checked) state.filtered.forEach((image) => state.selected.add(image.id));
    else state.filtered.forEach((image) => state.selected.delete(image.id));
    render();
  });
  on(els.invertSelection, 'click', () => {
    state.filtered.forEach((image) => state.selected[state.selected.has(image.id) ? 'delete' : 'add'](image.id));
    render();
  });
  on(els.selectionPreset, 'change', applySelectionPreset);
  on(els.saveSelectionPreset, 'click', saveSelectionPreset);
  on(els.saveAs, 'change', async () => {
    state.saveAs = els.saveAs.checked;
    await chrome.storage.local.set({ saveAs: state.saveAs });
  });
  on(els.retryButton, 'click', () => {
    if (state.retryImages.length) downloadImages([...state.retryImages], state.retryAsZip, state.retryOptions);
  });
  on(els.cancelButton, 'click', async () => {
    if (!state.downloadJobId) return;
    state.cancelled = true;
    els.cancelButton.hidden = true;
    try { await chrome.runtime.sendMessage({ type: 'cancelDownload', jobId: state.downloadJobId }); } catch { /* The worker may finish at the same time. */ }
    updateDownloadProgress({ phase: 'cancelled', percent: 100, detail: t('cancelling') });
  });
  on(els.exportJson, 'click', () => exportImages('json'));
  on(els.exportCsv, 'click', () => exportImages('csv'));
  on(els.exportMarkdown, 'click', () => exportImages('markdown'));
  on(els.exportHtml, 'click', () => exportImages('html'));
  on(els.exportContactSheet, 'click', () => exportImages('contact-sheet'));
  on(els.onboardingClose, 'click', dismissOnboarding);
  on(els.copyFilteredUrls, 'click', copyFilteredImageUrls);
  on(els.pageFavoriteSelected, 'click', () => bulkUpdateCurrentPage('favorite'));
  on(els.pageTagSelected, 'click', () => bulkUpdateCurrentPage('tag'));
  on(els.pageArchiveSelected, 'click', () => bulkUpdateCurrentPage('collection'));
  on(els.batchActionForm, 'submit', (event) => { event.preventDefault(); confirmBatchActionDialog(); });
  on(els.batchActionCancel, 'click', () => closeBatchActionDialog());
  on(els.batchActionClose, 'click', () => closeBatchActionDialog());
  // Input dialogs require an explicit cancel action; the backdrop never discards input.
  on(els.batchActionTagInput, 'input', clearBatchActionError);
  on(els.batchActionCollectionSelect, 'change', clearBatchActionError);
  on(els.closePreview, 'click', closePreview);
  on(els.previewModal, 'click', (event) => { if (event.target.matches('[data-close-preview]')) closePreview(); });
  on(els.copyImageUrl, 'click', copyPreviewUrl);
  on(els.openImageUrl, 'click', () => { const url = previewCandidates(state.preview)[0]; if (url) chrome.tabs.create({ url }); });
  on(els.previewCopyCandidates, 'click', copyPreviewCandidates);
  on(els.previewOpenSource, 'click', () => { const url = state.preview?.frameUrl || state.preview?.pageUrl; if (url) chrome.tabs.create({ url }); });
  on(els.previewDownload, 'click', () => { if (state.preview) downloadImages([state.preview], false); });
  on(els.previewEditTags, 'click', async () => { if (!state.preview) return; const image = state.preview; await openBatchActionDialog('tag', 1, { submit: async ({ tag }) => { if (!await updateImageMembership(image, { addTags: [tag] })) throw new Error('tag-save'); } }); });
  on(els.previewCollectionSelect, 'change', () => { if (state.preview) updateImageMembership(state.preview, { addCollectionIds: [els.previewCollectionSelect.value] }); });
  on(els.retryPreview, 'click', () => { if (state.preview) loadPreviewWithFallback(state.preview, { retry: true }); });
  on(els.openPreviewPage, 'click', () => {
    const url = state.preview ? previewCandidates(state.preview, true)[0] : '';
    if (url) chrome.tabs.create({ url });
  });
  on(els.previewPrevious, 'click', () => navigatePreview(-1));
  on(els.previewNext, 'click', () => navigatePreview(1));
  on(els.zoomIn, 'click', () => changePreviewZoom(.25));
  on(els.zoomOut, 'click', () => changePreviewZoom(-.25));
  on(els.zoomReset, 'click', () => { state.previewZoom = 1; updatePreviewZoom(); });
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (!els.batchActionModal.hidden) {
      if (event.key === 'Escape') { event.preventDefault(); closeBatchActionDialog(); }
      else if (event.key === 'Tab') trapBatchActionFocus(event);
      return;
    }
    if (galleryTrigger) {
      if (event.key === 'Escape') { event.preventDefault(); closeGalleryDialog(); }
      else if (event.key === 'Tab') trapDialogFocus(document.querySelector('#galleryDialog'), event);
      return;
    }
    if (els.previewModal.hidden) return;
    if (event.key === 'Escape') { event.preventDefault(); closePreview(); return; }
    if (event.key === 'Tab') { trapPreviewFocus(event); return; }
    if (event.target.closest('input, select, textarea, video, summary')) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); navigatePreview(-1); return; }
    if (event.key === 'ArrowRight') { event.preventDefault(); navigatePreview(1); }
  });
  document.addEventListener('keydown', (event) => {
    // 3.7.0：这些快捷键是“当前页面”视图专用。此前在素材库/历史/任务/设置页按
    // ⌘A 或 / 会点到隐藏的页面控件并把用户意外切回页面视图，属于跨视图误操作。
    if (state.view !== 'page') return;
    if (galleryTrigger || !els.previewModal.hidden || !els.batchActionModal.hidden) return;
    if (event.target.matches('input, textarea, select')) return;
    const key = event.key.toLowerCase();
    if ((event.metaKey || event.ctrlKey) && key === 'a') { event.preventDefault(); els.selectAll.click(); return; }
    if (key === 'i') { event.preventDefault(); els.invertSelection.click(); return; }
    if (key === '/') { event.preventDefault(); showGallerySearch(els.searchInput); return; }
    if (key === 'r') { event.preventDefault(); scanPage(); }
  });
}

async function refreshLibraryData() {
  const refreshToken = ++state.libraryRefreshToken;
  try {
    const [records, collections] = await Promise.all([ImageCollectorDB.listImages(), ImageCollectorDB.listCollections()]);
    if (refreshToken !== state.libraryRefreshToken) return;
    updateLibraryMetricLimits(records);
    state.collections = collections;
    state.libraryRecords = new Map(records.map((record) => [record.url, record]));
    const previewKind = MediaCore.mediaKind(state.preview);
    let categoryChanged = false;
    for (const item of state.images) {
      const animated = state.libraryRecords.get(item.url)?.animated;
      if (animated === true && !item.animated) {
        item.animated = true;
        categoryChanged = true;
      }
    }
    if (categoryChanged) applyFilters();
    if (state.preview) {
      const latest = state.libraryRecords.get(state.preview.url);
      if (latest?.animated && !els.previewModal.hidden && previewKind !== 'animated') {
        state.preview.animated = true;
        updatePreviewLabels(state.preview);
        globalThis.CollectorWorkflows?.previewChanged(state.preview);
      }
      if (latest && JSON.stringify([state.preview.tags, state.preview.collectionIds]) !== JSON.stringify([latest.tags, latest.collectionIds])) {
        state.preview = { ...state.preview, tags: latest.tags, collectionIds: latest.collectionIds };
        if (!els.previewModal.hidden) renderPreviewDetails(state.preview);
      }
    }
    const commonLibraryFilters = libraryFilterCriteria();
    try {
      state.duplicateGroups = state.libraryDuplicateScope === 'duplicates' ? await ImageCollectorDB.listDuplicateGroups(state.duplicateStrategy, records) : [];
      state.similarGroups = state.libraryDuplicateScope === 'similar' ? await ImageCollectorDB.listSimilarGroups(state.similarThreshold, records) : [];
    } catch { state.duplicateGroups = []; state.similarGroups = []; }
    if (refreshToken !== state.libraryRefreshToken) return;
    const duplicateUrls = new Set(state.duplicateGroups.flatMap((group) => group.items.map((item) => item.url)));
    const similarUrls = new Set(state.similarGroups.flatMap((group) => group.items.map((item) => item.url)));
    state.libraryResults = records.filter((record) => {
      if (state.libraryScope === 'favorites' && !record.favorite) return false;
      if (state.libraryDuplicateScope === 'duplicates' && !duplicateUrls.has(record.url)) return false;
      if (state.libraryDuplicateScope === 'similar' && !similarUrls.has(record.url)) return false;
      if (state.libraryDuplicateScope === 'invalid' && record.valid !== false) return false;
      if (!matchesSmartCollection(record, state.librarySmartCollection)) return false;
      if (state.libraryCollection === '__uncategorized' && record.collectionIds?.length) return false;
      if (state.libraryCollection && state.libraryCollection !== '__uncategorized' && !record.collectionIds?.includes(state.libraryCollection)) return false;
      if (state.libraryFormat !== 'all' && MediaCore.formatCategory(record) !== state.libraryFormat) return false;
      if (!matchesSharedMetricFilters(record, commonLibraryFilters)) return false;
      if (!state.librarySearch) return true;
      const query = state.librarySearch.toLowerCase();
      return [record.url, record.domain, record.format, mediaTitle(record), ...record.tags]
        .join(' ').toLowerCase().includes(query);
    }).sort((left, right) => {
      if (state.librarySort === 'width') return (right.width || 0) - (left.width || 0);
      if (state.librarySort === 'height') return (right.height || 0) - (left.height || 0);
      if (state.librarySort === 'size') return (right.size || 0) - (left.size || 0);
      return (right.updatedAt || 0) - (left.updatedAt || 0);
    });
    // Filters never clear selection; prune only resources actually removed from storage.
    state.librarySelected.forEach((url) => { if (!state.libraryRecords.has(url)) state.librarySelected.delete(url); });
    const favoriteTotal = records.filter((record) => record.favorite).length;
    els.favoriteCount.hidden = !favoriteTotal;
    els.favoriteCount.textContent = favoriteTotal > 999 ? '999+' : String(favoriteTotal);
    els.favoriteCount.title = String(favoriteTotal);
    els.libraryScope.value = state.libraryScope;
    renderSmartCollectionOptions(records);
    els.librarySmartCollection.value = state.librarySmartCollection;
    renderCollectionOptions();
    els.libraryCollection.value = state.libraryCollection;
    els.libraryFormat.value = state.libraryFormat; els.libraryMinWidth.value = state.libraryMinWidth; els.libraryMaxWidth.value = state.libraryMaxWidth; els.libraryMinHeight.value = state.libraryMinHeight; els.libraryMaxHeight.value = state.libraryMaxHeight; els.libraryMinSize.value = state.libraryMinSize; els.libraryMaxSize.value = state.libraryMaxSize; els.librarySort.value = state.librarySort;
    els.librarySearch.value = state.librarySearch;
    if (els.libraryDuplicateScope) els.libraryDuplicateScope.value = state.libraryDuplicateScope;
    if (els.duplicateStrategy) els.duplicateStrategy.value = state.duplicateStrategy;
    if (els.similarThreshold) els.similarThreshold.value = String(state.similarThreshold);
    renderDuplicateGroups();
    renderLibrary();
    if (!els.smartCollectionEditor?.hidden) updateSmartRulePreview();
    if (state.view === 'page') render();
  } catch {
    if (refreshToken !== state.libraryRefreshToken) return;
    state.libraryRecords = new Map();
    state.libraryResults = [];
    els.favoriteCount.hidden = true;
    els.favoriteCount.textContent = '0';
    if (state.view === 'library') {
      els.librarySummary.textContent = t('storageUnavailable');
      els.libraryGrid.replaceChildren();
      els.libraryEmpty.hidden = false;
    }
  }
}

function renderDuplicateGroups() {
  if (!els.duplicateGroupList) return;
  els.duplicateGroupList.replaceChildren();
  const groups = state.libraryDuplicateScope === 'similar' ? state.similarGroups : state.duplicateGroups;
  els.duplicateGroupList.hidden = !groups.length || state.libraryDuplicateScope === 'all';
  const visibleGroups = groups.slice(0, state.duplicateGroupLimit);
  visibleGroups.forEach((group, index) => {
    const section = document.createElement('section'); section.className = 'duplicate-group';
    const heading = document.createElement('strong'); heading.textContent = `${state.libraryDuplicateScope === 'similar' ? t('similarGroupLabel') : t('duplicateGroupLabel')} ${index + 1} · ${t('groupImageCount', { count: group.items.length })}`;
    section.append(heading);
    group.items.forEach((item) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'duplicate-item'; button.textContent = `${item.width || 0}×${item.height || 0} · ${fileName(item.url)}${group.keeper === item.url ? ' · ' + t('keepMarker') : ''}`;
      button.addEventListener('click', () => openPreview(item)); section.append(button);
    });
    els.duplicateGroupList.append(section);
  });
  // Never hide groups without saying so: the previous bare 30-group cap silently
  // dropped the rest on large libraries.
  const hiddenGroups = groups.length - visibleGroups.length;
  if (hiddenGroups > 0) {
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'load-more-button';
    more.textContent = `${t('loadMore', { count: Math.min(DUPLICATE_GROUP_PAGE_SIZE, hiddenGroups) })} · ${t('duplicateGroupsHidden', { count: hiddenGroups })}`;
    more.addEventListener('click', () => {
      state.duplicateGroupLimit += DUPLICATE_GROUP_PAGE_SIZE;
      renderDuplicateGroups();
    });
    els.duplicateGroupList.append(more);
  }
}

async function cleanupLibraryMode(mode) {
  const labels = { invalid: t('cleanupInvalidLabel'), unfavorited: t('cleanupUnfavoritedLabel'), duplicates: t('cleanupDuplicatesLabel') };
  let result;
  if (!await confirmUIAction(t('cleanupConfirm', { label: labels[mode] || mode }), async () => {
    result = await ImageCollectorDB.cleanupImages(mode, state.duplicateStrategy);
  })) return;
  try {
    state.librarySelected.clear(); await refreshLibraryData(); showToast(t('cleanupDone', { count: result.count || 0 }), { kind: 'success' });
  } catch { showToast(t('bulkActionFailed')); }
}

function updateLibraryMetricLimits(records) {
  if (!els.libraryMinSizeRange || !els.libraryMaxSizeRange) return;
  const oldMax = Number(els.libraryMaxSizeRange.max) || 1024;
  const wasUnlimited = Number(els.libraryMaxSizeRange.value) >= oldMax;
  const largest = records.reduce((max, record) => Math.max(max, Number(record.size) / 1024), 1024);
  const nextMax = Math.max(1024, Math.ceil(largest / 100) * 100);
  els.libraryMinSizeRange.max = String(nextMax);
  els.libraryMaxSizeRange.max = String(nextMax);
  const numericMin = Number(state.libraryMinSize);
  const numericMax = Number(state.libraryMaxSize);
  els.libraryMinSizeRange.value = state.libraryMinSize ? String(Math.min(numericMin, nextMax)) : els.libraryMinSizeRange.value;
  if (state.libraryMaxSize) els.libraryMaxSizeRange.value = String(Math.min(numericMax, nextMax));
  else if (wasUnlimited) els.libraryMaxSizeRange.value = String(nextMax);
  if (Number(els.libraryMinSizeRange.value) > nextMax) els.libraryMinSizeRange.value = String(nextMax);
  syncLibraryMetricRange('size', null, false);
  syncLibraryMetricRange('aspect', null, false);
  renderLibraryMetricDistribution(records);
}

function syncLibraryNumericSizeRange() {
  if (!els.libraryMinSizeRange || !els.libraryMaxSizeRange) return;
  const max = Number(els.libraryMaxSizeRange.max) || 1024;
  const min = Math.max(0, Math.min(max, Number(els.libraryMinSize.value) || 0));
  const upper = Math.max(min, Math.min(max, Number(els.libraryMaxSize.value) || max));
  els.libraryMinSizeRange.value = String(min);
  els.libraryMaxSizeRange.value = String(upper);
  syncLibraryMetricRange('size');
}

function renderRangeDistribution(container, buckets, total) {
  if (!container) return;
  container.replaceChildren();
  const peak = Math.max(1, ...buckets.map((bucket) => bucket.count));
  buckets.forEach((bucket) => {
    const item = document.createElement('div'); item.className = 'range-distribution-item'; item.title = bucket.label + ': ' + bucket.count;
    const bar = document.createElement('span'); bar.className = 'range-distribution-bar'; bar.style.height = String(Math.max(8, Math.round((bucket.count / peak) * 100))) + '%';
    const label = document.createElement('small'); label.textContent = bucket.label;
    const count = document.createElement('em'); count.textContent = String(bucket.count);
    item.append(bar, label, count); container.append(item);
  });
  container.setAttribute('aria-label', t('distributionSummary', { count: total }));
}

function renderLibraryMetricDistribution(records = [...state.libraryRecords.values()]) {
  const sizeBuckets = [
    { label: t('sizeUnder100'), count: 0 },
    { label: t('size100To1M'), count: 0 },
    { label: t('sizeOver1M'), count: 0 },
    { label: t('sizeUnknown'), count: 0 }
  ];
  const aspectBuckets = [
    { label: t('landscapeShort'), count: 0 },
    { label: t('portraitShort'), count: 0 },
    { label: t('squareShort'), count: 0 },
    { label: t('aspectUnknown'), count: 0 }
  ];
  records.forEach((record) => {
    const sizeKb = (Number(record.size) || 0) / 1024;
    if (!sizeKb) sizeBuckets[3].count += 1;
    else if (sizeKb < 100) sizeBuckets[0].count += 1;
    else if (sizeKb <= 1024) sizeBuckets[1].count += 1;
    else sizeBuckets[2].count += 1;
    const ratio = record.width && record.height ? record.width / record.height : 0;
    if (!ratio) aspectBuckets[3].count += 1;
    else if (aspectCategory(ratio) === 'landscape') aspectBuckets[0].count += 1;
    else if (aspectCategory(ratio) === 'portrait') aspectBuckets[1].count += 1;
    else aspectBuckets[2].count += 1;
  });
  renderRangeDistribution(els.librarySizeDistribution, sizeBuckets, records.length);
  renderRangeDistribution(els.libraryAspectDistribution, aspectBuckets, records.length);
}

function applyLibraryMetricPreset(preset) {
  if (!preset) return;
  if (preset === 'size-small') {
    els.libraryMinSizeRange.value = '0'; els.libraryMaxSizeRange.value = '99';
  } else if (preset === 'size-medium') {
    els.libraryMinSizeRange.value = '100'; els.libraryMaxSizeRange.value = '1024';
  } else if (preset === 'aspect-landscape') {
    els.libraryMinAspectRange.value = '1.05'; els.libraryMaxAspectRange.value = '5';
  } else if (preset === 'aspect-portrait') {
    els.libraryMinAspectRange.value = '0.25'; els.libraryMaxAspectRange.value = '0.95';
  } else if (preset === 'aspect-square') {
    els.libraryMinAspectRange.value = '0.96'; els.libraryMaxAspectRange.value = '1.04';
  }
  syncLibraryMetricRange('size', null, false);
  syncLibraryMetricRange('aspect', null, false);
  scheduleLibraryRefresh();
}

function scheduleLibraryRefresh() {
  clearTimeout(libraryRefreshTimer);
  state.libraryRenderLimit = 120;
  state.duplicateGroupLimit = DUPLICATE_GROUP_PAGE_SIZE;
  libraryRefreshTimer = setTimeout(() => {
    libraryRefreshTimer = null;
    refreshLibraryData();
  }, 160);
}

function renderCollectionOptions() {
  if (!els.libraryCollection) return;
  const current = state.libraryCollection;
  els.libraryCollection.replaceChildren();
  const all = document.createElement('option'); all.value = ''; all.textContent = t('allCollections'); els.libraryCollection.append(all);
  const uncategorized = document.createElement('option'); uncategorized.value = '__uncategorized'; uncategorized.textContent = t('uncategorized'); els.libraryCollection.append(uncategorized);
  state.collections.forEach((collection) => {
    const option = document.createElement('option'); option.value = collection.id; option.textContent = collection.name; els.libraryCollection.append(option);
  });
  els.libraryCollection.value = [...els.libraryCollection.options].some((option) => option.value === current) ? current : '';
  renderAdapterCollectionOptions();
}

function renderAdapterCollectionOptions() {
  if (!els.adapterCollection) return;
  const current = els.adapterCollection.value;
  els.adapterCollection.replaceChildren(new Option(t('noAutoArchive'), ''));
  state.collections.forEach((collection) => els.adapterCollection.append(new Option(collection.name, collection.id)));
  els.adapterCollection.value = [...els.adapterCollection.options].some((option) => option.value === current) ? current : '';
}

function clearSiteAdapterForm() {
  document.querySelector('#siteResult').textContent = '';
  [els.adapterHost, els.adapterSelector].forEach(WorkbenchUI.clearFieldError);
  [els.adapterHost, els.adapterSelector, els.adapterAttributes].forEach((input) => { if (input) input.value = ''; });
  if (els.adapterCollection) els.adapterCollection.value = '';
}

function renderSiteAdapters() {
  if (!els.siteAdapterList) return;
  renderAdapterCollectionOptions();
  els.siteAdapterList.replaceChildren();
  if (!state.siteAdapters.length) {
    const empty = document.createElement('div'); empty.className = 'site-adapter-empty'; empty.textContent = t('noSiteAdapters'); els.siteAdapterList.append(empty); return;
  }
  state.siteAdapters.forEach((adapter) => {
    const item = document.createElement('div'); item.className = 'site-adapter-item';
    const copy = document.createElement('div'); copy.className = 'site-adapter-copy';
    const title = document.createElement('strong'); title.textContent = adapter.hostPattern;
    const collection = state.collections.find((entry) => entry.id === adapter.collectionId);
    const collectionLabel = collection?.name || adapter.collectionName;
    const detail = document.createElement('span'); detail.textContent = adapter.selector + (collectionLabel ? ' · ' + t('autoArchive') + ': ' + collectionLabel : '');
    copy.append(title, detail);
    const remove = document.createElement('button'); remove.type = 'button'; remove.replaceChildren(WorkbenchUI.icon('close')); remove.title = t('removeSiteAdapter'); remove.setAttribute('aria-label', t('removeSiteAdapter'));
    remove.addEventListener('click', async () => {
      const changes = () => ({ siteAdapters: state.siteAdapters.filter((entry) => entry.id !== adapter.id) });
      if (await saveRuleConfiguration(changes, { host: document.querySelector('[data-settings-card="sites"]'), retry: () => remove.click() })) { renderSiteAdapters(); showToast(t('siteAdapterRemoved'), { kind: 'success' }); }
    });
    item.append(copy, remove); els.siteAdapterList.append(item);
  });
}

async function saveScanRules() {
  const scanRules = normalizeScanRules({
    includeSelectors: els.includeSelectors?.value, excludeSelectors: els.excludeSelectors?.value,
    scanCssBackground: els.scanCssBackground?.checked, scanVideoPosters: els.scanVideoPosters?.checked, includeIframes: els.includeIframes?.checked
  });
  if (await saveRuleConfiguration({ scanRules }, { host: document.querySelector('[data-settings-card="rules"]'), retry: saveScanRules })) {
    showToast(t('scanRulesSaved'), { kind: 'success' }); await scanPage();
  }
}

function exportScanConfiguration() {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    settings: syncConfigurationPayload()
  };
  const filename = 'image-collector-scan-config-' + dateStamp() + '.json';
  downloadTextFile(JSON.stringify(payload, null, 2), filename, 'application/json');
  showToast(t('scanConfigExported'), { kind: 'success' });
}

async function importScanConfiguration(event, retainedFile = null) {
  const file = retainedFile || event?.target.files?.[0];
  if (event) event.target.value = '';
  const host = document.querySelector('[data-settings-card="migration"]');
  if (!file) return;
  try {
    const payload = JSON.parse(await file.text());
    if (!payload || typeof payload !== 'object' || ![1, 2].includes(Number(payload.version || 1)) || !payload.settings || typeof payload.settings !== 'object') {
      throw new Error('Invalid scan configuration');
    }
    const ruleVersion = payload.settings.smartCollectionsVersion;
    if (ruleVersion !== undefined && Number(ruleVersion) !== SMART_COLLECTIONS_VERSION) {
      throw new Error('Unsupported smart collection rule version');
    }
    const settings = payload.settings;
    if (!smartCollectionsConfigSupported(settings.smartCollectionsVersion, settings.smartCollections)) {
      throw new Error('Unsupported smart collection rule version');
    }
    const scanRules = normalizeScanRules(settings.scanRules);
    const siteAdapters = normalizeSiteAdapters(settings.siteAdapters);
    // Count the cap separately from invalid entries so the truncation notice is exact.
    const incomingSmartCollections = normalizeSmartCollections(settings.smartCollections, { limit: Number.MAX_SAFE_INTEGER });
    const smartCollections = incomingSmartCollections.slice(0, SMART_COLLECTION_LIMIT);
    const smartCollectionsDropped = incomingSmartCollections.length - smartCollections.length;
    const scanLimit = [0, 200, 500, 1000].includes(Number(settings.scanLimit)) ? Number(settings.scanLimit) : 500;
    const autoScroll = Boolean(settings.autoScroll);
    const zipLayout = ['flat', 'domain', 'format', 'domain-format', 'page', 'date', 'domain-page', 'domain-date'].includes(settings.zipLayout) ? settings.zipLayout : 'flat';
    const conflictAction = ['uniquify', 'overwrite', 'prompt'].includes(settings.conflictAction) ? settings.conflictAction : 'uniquify';
    const filenameTemplate = typeof settings.filenameTemplate === 'string' && settings.filenameTemplate.trim() ? settings.filenameTemplate.trim() : '{name}';
    const dateFolder = Boolean(settings.dateFolder);
    const tabScope = ['current', 'selected', 'window'].includes(settings.tabScope) ? settings.tabScope : 'current';
    const themeMode = ['auto', 'light', 'dark'].includes(settings.themeMode) ? settings.themeMode : 'auto';
    const compactMode = Boolean(settings.compactMode);
    if (!await saveRuleConfiguration({ scanRules, siteAdapters, smartCollections, scanLimit, autoScroll, zipLayout, conflictAction, namingMode: MediaCore.namingMode(settings), filenameTemplate, dateFolder, tabScope, themeMode, compactMode }, { host, retry: () => importScanConfiguration(null, file) })) return;
    if (els.scanLimit) els.scanLimit.value = String(state.scanLimit);
    if (els.autoScroll) els.autoScroll.checked = state.autoScroll;
    if (els.zipLayout) els.zipLayout.value = state.zipLayout;
    if (els.conflictAction) els.conflictAction.value = state.conflictAction;
    syncNamingControls();
    if (els.dateFolder) els.dateFolder.checked = state.dateFolder;
    if (els.multiPageScope) els.multiPageScope.value = state.tabScope;
    if (els.themeMode) els.themeMode.value = state.themeMode;
    if (els.compactMode) els.compactMode.checked = state.compactMode;
    applyAppearance();
    if (els.includeSelectors) els.includeSelectors.value = state.scanRules.includeSelectors;
    if (els.excludeSelectors) els.excludeSelectors.value = state.scanRules.excludeSelectors;
    if (els.scanCssBackground) els.scanCssBackground.checked = state.scanRules.scanCssBackground;
    if (els.scanVideoPosters) els.scanVideoPosters.checked = state.scanRules.scanVideoPosters;
    if (els.includeIframes) els.includeIframes.checked = state.scanRules.includeIframes;
    renderSmartCollectionManager();
    renderSiteAdapters();
    showToast(smartCollectionsDropped > 0
      ? `${t('scanConfigImported')} · ${t('smartCollectionLimitTruncated', { count: smartCollectionsDropped })}`
      : t('scanConfigImported'), { kind: smartCollectionsDropped > 0 ? 'info' : 'success' });
    await scanPage();
  } catch {
    WorkbenchUI.formNotice(host, t('scanConfigImportFailed'), () => importScanConfiguration(null, file), state.language);
  }
}

async function saveSiteAdapter() {
  const hostPattern = String(els.adapterHost?.value || '').trim().toLowerCase();
  const selector = String(els.adapterSelector?.value || '').trim();
  for (const field of [els.adapterHost, els.adapterSelector]) WorkbenchUI.clearFieldError(field);
  if (!hostPattern || !selector) {
    if (!hostPattern) WorkbenchUI.fieldError(els.adapterHost, t('siteAdapterRequired'));
    if (!selector) WorkbenchUI.fieldError(els.adapterSelector, t('siteAdapterRequired'));
    (!hostPattern ? els.adapterHost : els.adapterSelector)?.focus(); return;
  }
  try { document.querySelector(selector); }
  catch { WorkbenchUI.fieldError(els.adapterSelector, t('siteAdapterRequired')); els.adapterSelector.focus(); return; }
  const existingIndex = state.siteAdapters.findIndex((entry) => entry.hostPattern === hostPattern.slice(0, 160) && entry.selector === selector.slice(0, 300));
  if (existingIndex < 0 && state.siteAdapters.length >= 30) { WorkbenchUI.fieldError(els.adapterHost, t('siteAdapterLimit')); return; }
  const collection = state.collections.find((entry) => entry.id === String(els.adapterCollection?.value || ''));
  const adapter = {
    id: existingIndex >= 0 ? state.siteAdapters[existingIndex].id : 'adapter-' + Date.now() + '-' + Math.random().toString(36).slice(2),
    hostPattern: hostPattern.slice(0, 160), selector: selector.slice(0, 300),
    attributes: normalizeTextList(els.adapterAttributes?.value).slice(0, 20),
    collectionId: String(els.adapterCollection?.value || ''), collectionName: collection?.name || ''
  };
  const nextAdapters = [...state.siteAdapters];
  if (existingIndex >= 0) nextAdapters[existingIndex] = adapter; else nextAdapters.push(adapter);
  const siteAdapters = normalizeSiteAdapters(nextAdapters);
  if (await saveRuleConfiguration({ siteAdapters }, { host: document.querySelector('[data-settings-card="sites"]'), retry: saveSiteAdapter })) { clearSiteAdapterForm(); renderSiteAdapters(); showToast(t('siteAdapterSaved'), { kind: 'success' }); await scanPage(); }
}

function renderSmartCollectionOptions(records = [...state.libraryRecords.values()]) {
  if (!els.librarySmartCollection) return;
  const current = state.librarySmartCollection;
  els.librarySmartCollection.replaceChildren(new Option(t('smartCollections'), ''));
  const addGroup = (label, items) => {
    if (!items.length) return;
    const group = document.createElement('optgroup');
    group.label = label;
    items.forEach(([value, text]) => group.append(new Option(text, value)));
    els.librarySmartCollection.append(group);
  };
  addGroup(t('smartDimensions'), [['smart:landscape', t('landscape')], ['smart:portrait', t('portrait')], ['smart:square', t('square')], ['smart:large', t('smartLarge')]]);
  const formats = [...new Set(records.map((record) => MediaCore.formatCategory(record)))].filter((format) => format !== 'other');
  addGroup(t('smartFormats'), formats.map((format) => [`smart:format:${format}`, formatLabel(format)]));
  const domains = [...new Set(records.map((record) => record.domain).filter(Boolean))].sort().slice(0, 12);
  addGroup(t('smartSites'), domains.map((domain) => [`smart:domain:${domain}`, domain]));
  addGroup(t('smartDates'), [['smart:today', t('smartToday')], ['smart:week', t('smartWeek')], ['smart:month', t('smartMonth')], ['smart:older', t('smartOlder')]]);
  addGroup(t('customSmartCollections'), state.smartCollections.map((rule) => [`rule:${rule.id}`, rule.enabled ? rule.name : t('disabledSmartCollection', { name: rule.name })]));
  [...els.librarySmartCollection.options].forEach((option) => {
    if (option.value.startsWith('rule:')) {
      const rule = state.smartCollections.find((item) => 'rule:' + item.id === option.value);
      option.disabled = Boolean(rule && !rule.enabled);
    }
  });
  els.librarySmartCollection.value = [...els.librarySmartCollection.options].some((option) => option.value === current) ? current : '';
  if (!els.librarySmartCollection.value && current) state.librarySmartCollection = '';
}

function matchesSmartCollection(record, value) {
  if (!value) return true;
  const ratio = record.width && record.height ? record.width / record.height : 0;
  if (value === 'smart:landscape') return aspectCategory(ratio) === 'landscape';
  if (value === 'smart:portrait') return aspectCategory(ratio) === 'portrait';
  if (value === 'smart:square') return aspectCategory(ratio) === 'square';
  if (value === 'smart:large') return (record.width >= 1920 && record.height >= 1080) || (record.width * record.height >= 2073600);
  if (value.startsWith('smart:format:')) return MediaCore.formatCategory(record) === value.slice(13);
  if (value.startsWith('smart:domain:')) return record.domain === value.slice(13);
  const age = Date.now() - (Number(record.updatedAt) || 0);
  if (value === 'smart:today') return age < 86400000;
  if (value === 'smart:week') return age < 7 * 86400000;
  if (value === 'smart:month') return age < 31 * 86400000;
  if (value === 'smart:older') return age >= 31 * 86400000;
  if (value.startsWith('rule:')) {
    const rule = state.smartCollections.find((item) => 'rule:' + item.id === value);
    return !rule || !rule.enabled || matchesSmartRule(record, rule);
  }
  return true;
}

function smartRangeMatches(value, min, max) {
  if (min === null && max === null) return true;
  if (!Number.isFinite(value) || value <= 0) return false;
  return (min === null || value >= min) && (max === null || value <= max);
}

function smartConditionMatches(record, condition) {
  const normalized = normalizeSmartCondition(condition);
  if (!smartConditionHasValue(normalized)) return false;
  if (SMART_RANGE_FIELDS.includes(normalized.field)) {
    let value = 0;
    if (normalized.field === 'width') value = Number(record.width) || 0;
    if (normalized.field === 'height') value = Number(record.height) || 0;
    if (normalized.field === 'size') value = (Number(record.size) || 0) / 1024;
    if (normalized.field === 'aspect') value = record.width && record.height ? record.width / record.height : 0;
    return smartRangeMatches(value, normalized.min, normalized.max);
  }
  if (normalized.field === 'format') return MediaCore.formatCategory(record) === normalized.value;
  if (normalized.field === 'domain') return String(record.domain || '').toLowerCase().includes(normalized.value.toLowerCase());
  if (normalized.field === 'source') return sourceCategory(record.source) === sourceCategory(normalized.value);
  if (normalized.field === 'date') {
    const age = Date.now() - (Number(record.updatedAt) || 0);
    if (normalized.value === 'today') return age < 86400000;
    if (normalized.value === 'week') return age < 7 * 86400000;
    if (normalized.value === 'month') return age < 31 * 86400000;
    return age >= 31 * 86400000;
  }
  return true;
}

function matchesSmartRule(record, rule) {
  const conditions = (rule?.conditions || []).map(normalizeSmartCondition);
  if (!conditions.length) return true;
  return rule.logic === 'OR'
    ? conditions.some((condition) => smartConditionMatches(record, condition))
    : conditions.every((condition) => smartConditionMatches(record, condition));
}

function smartFieldLabel(field) {
  return {
    width: t('width'), height: t('height'), size: t('fileSize'), aspect: t('aspectRatio'),
    format: t('format'), domain: t('domain'), source: t('sourceFilter'), date: t('dateAdded')
  }[field] || field;
}

function smartConditionUnit(field) {
  if (field === 'width' || field === 'height') return 'px';
  if (field === 'size') return 'KB';
  if (field === 'aspect') return ': 1';
  return '';
}

function renderSmartConditionRow(row, condition) {
  if (!row) return;
  const fieldSelect = row.querySelector('[data-smart-field]');
  if (fieldSelect) fieldSelect.value = condition.field;
  row.querySelector('.smart-condition-editor')?.remove();
  const editor = document.createElement('div');
  editor.className = 'smart-condition-editor';
  if (SMART_RANGE_FIELDS.includes(condition.field)) {
    const min = document.createElement('input');
    min.type = 'number'; min.min = condition.field === 'aspect' ? '0.05' : '0'; min.step = condition.field === 'aspect' ? '0.05' : '1';
    min.placeholder = t('smartMin'); min.value = condition.min === null ? '' : String(condition.min); min.dataset.smartMin = 'true';
    const max = document.createElement('input');
    max.type = 'number'; max.min = condition.field === 'aspect' ? '0.05' : '0'; max.step = condition.field === 'aspect' ? '0.05' : '1';
    max.placeholder = t('smartMax'); max.value = condition.max === null ? '' : String(condition.max); max.dataset.smartMax = 'true';
    editor.append(min, document.createTextNode('–'), max);
    const unit = smartConditionUnit(condition.field);
    if (unit) editor.append(Object.assign(document.createElement('span'), { className: 'smart-unit', textContent: unit }));
  } else if (condition.field === 'format') {
    const select = document.createElement('select'); select.dataset.smartValue = 'true';
    SMART_FORMATS.forEach((format) => select.append(new Option(formatLabel(format), format)));
    select.value = condition.value; editor.append(select);
  } else if (condition.field === 'date') {
    const select = document.createElement('select'); select.dataset.smartValue = 'true';
    [['today', t('smartToday')], ['week', t('smartWeek')], ['month', t('smartMonth')], ['older', t('smartOlder')]].forEach(([value, label]) => select.append(new Option(label, value)));
    select.value = condition.value; editor.append(select);
  } else if (condition.field === 'source') {
    const select = document.createElement('select'); select.dataset.smartValue = 'true';
    [['IMG', 'IMG'], ['CSS', 'CSS'], ['VIDEO', 'VIDEO'], ['RULE', t('sourceRule')], ['other', t('other')]].forEach(([value, label]) => select.append(new Option(label, value)));
    select.value = condition.value || 'IMG'; editor.append(select);
  } else {
    const input = document.createElement('input'); input.type = 'text'; input.dataset.smartValue = 'true'; input.value = condition.value || '';
    input.placeholder = condition.field === 'domain' ? t('smartDomainPlaceholder') : t('smartSourcePlaceholder'); editor.append(input);
  }
  const remove = row.querySelector('[data-remove-smart-condition]');
  if (remove) row.insertBefore(editor, remove);
  else row.append(editor);
}

function addSmartConditionRow(condition = smartConditionDefault('width')) {
  if (!els.smartConditionList) return;
  const row = document.createElement('div'); row.className = 'smart-condition-row';
  const select = document.createElement('select'); select.dataset.smartField = 'true'; select.setAttribute('aria-label', t('smartConditionField'));
  SMART_CONDITION_FIELDS.forEach((field) => select.append(new Option(smartFieldLabel(field), field)));
  row.append(select);
  const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'smart-condition-remove'; remove.dataset.removeSmartCondition = 'true'; remove.replaceChildren(WorkbenchUI.icon('close')); remove.title = t('removeCondition'); remove.setAttribute('aria-label', t('removeCondition'));
  row.append(remove);
  els.smartConditionList.append(row);
  renderSmartConditionRow(row, normalizeSmartCondition(condition));
}

function readSmartConditionRows() {
  return [...(els.smartConditionList?.querySelectorAll('.smart-condition-row') || [])].map((row) => {
    const field = row.querySelector('[data-smart-field]')?.value || 'width';
    if (SMART_RANGE_FIELDS.includes(field)) {
      return normalizeSmartCondition({ field, min: row.querySelector('[data-smart-min]')?.value, max: row.querySelector('[data-smart-max]')?.value });
    }
    return normalizeSmartCondition({ field, value: row.querySelector('[data-smart-value]')?.value || '' });
  }).filter(smartConditionHasValue);
}

function smartRuleFromEditor() {
  return {
    name: String(els.smartCollectionName?.value || '').trim().replace(/\s+/g, ' ').slice(0, 60),
    logic: els.smartCollectionLogic?.value === 'OR' ? 'OR' : 'AND',
    conditions: readSmartConditionRows()
  };
}

function smartConditionSummary(condition) {
  const normalized = normalizeSmartCondition(condition);
  if (SMART_RANGE_FIELDS.includes(normalized.field)) {
    const min = normalized.min === null ? t('unlimited') : String(normalized.min);
    const max = normalized.max === null ? t('unlimited') : String(normalized.max);
    return smartFieldLabel(normalized.field) + ': ' + min + ' – ' + max + ' ' + smartConditionUnit(normalized.field);
  }
  if (normalized.field === 'format') return smartFieldLabel(normalized.field) + ': ' + normalized.value.toUpperCase();
  if (normalized.field === 'date') return smartFieldLabel(normalized.field) + ': ' + ({ today: t('smartToday'), week: t('smartWeek'), month: t('smartMonth'), older: t('smartOlder') }[normalized.value] || normalized.value);
  return smartFieldLabel(normalized.field) + ': ' + (normalized.value || t('smartAnyValue'));
}

function updateSmartRulePreview() {
  if (!els.smartRulePreview || els.smartCollectionEditor?.hidden) return;
  const draft = smartRuleFromEditor();
  const records = [...state.libraryRecords.values()];
  const count = draft.conditions.length ? records.filter((record) => matchesSmartRule(record, draft)).length : 0;
  const sample = records.filter((record) => draft.conditions.length && matchesSmartRule(record, draft)).slice(0, 3).map((record) => fileName(record.url));
  els.smartRulePreview.textContent = t('smartRulePreview', { count }) + (sample.length ? ' · ' + sample.join(', ') : '');
}

function openSmartCollectionEditor(rule = null) {
  if (!els.smartCollectionEditor) return;
  [els.smartCollectionName, els.smartConditionList].forEach(WorkbenchUI.clearFieldError);
  state.smartCollectionEditingId = rule?.id || '';
  els.smartCollectionEditor.hidden = false;
  els.smartCollectionName.value = rule?.name || '';
  els.smartCollectionLogic.value = rule?.logic === 'OR' ? 'OR' : 'AND';
  els.smartConditionList.replaceChildren();
  (rule?.conditions?.length ? rule.conditions : [smartConditionDefault('width')]).forEach(addSmartConditionRow);
  updateSmartRulePreview();
  els.smartCollectionName.focus();
}

function closeSmartCollectionEditor() {
  if (!els.smartCollectionEditor) return;
  [els.smartCollectionName, els.smartConditionList].forEach(WorkbenchUI.clearFieldError);
  els.smartCollectionEditor.hidden = true;
  state.smartCollectionEditingId = '';
  els.smartConditionList?.replaceChildren();
}

async function saveSmartCollection() {
  const draft = smartRuleFromEditor();
  WorkbenchUI.clearFieldError(els.smartCollectionName); WorkbenchUI.clearFieldError(els.smartConditionList);
  if (!draft.name) { WorkbenchUI.fieldError(els.smartCollectionName, t('smartRuleNameRequired')); els.smartCollectionName.focus(); return; }
  if (!draft.conditions.length) { WorkbenchUI.fieldError(els.smartConditionList, t('smartConditionRequired')); els.smartConditionList.focus(); return; }
  const now = Date.now();
  const existing = state.smartCollections.find((rule) => rule.id === state.smartCollectionEditingId);
  if (!existing && state.smartCollections.length >= SMART_COLLECTION_LIMIT) {
    WorkbenchUI.fieldError(els.smartCollectionName, t('smartCollectionLimit', { count: SMART_COLLECTION_LIMIT }));
    return;
  }
  const rule = normalizeSmartCollections([{
    ...(existing || {}), ...draft, id: existing?.id || ('smart-' + now + '-' + Math.random().toString(36).slice(2)),
    enabled: existing?.enabled !== false, version: SMART_COLLECTIONS_VERSION,
    createdAt: existing?.createdAt || now, updatedAt: now
  }])[0];
  if (!rule) { WorkbenchUI.fieldError(els.smartCollectionName, t('smartRuleSaveFailed')); return; }
  const smartCollections = existing ? state.smartCollections.map((item) => item.id === existing.id ? rule : item) : [...state.smartCollections, rule];
  if (!await saveRuleConfiguration({ smartCollections }, { host: document.querySelector('.smart-collection-card'), retry: saveSmartCollection })) return;
  closeSmartCollectionEditor();
  renderSmartCollectionManager();
  await refreshLibraryData();
  showToast(t('smartRuleSaved'), { kind: 'success' });
}

function renderSmartCollectionManager() {
  if (!els.smartCollectionList) return;
  const focused = document.activeElement;
  const focusedItem = focused?.closest('[data-smart-id]');
  const restoreFocus = els.smartCollectionList.contains(focused);
  const focusedIndex = [...els.smartCollectionList.children].indexOf(focusedItem);
  const focusedAction = focused?.dataset.smartAction;
  els.smartCollectionList.replaceChildren();
  els.smartCollectionEmpty.hidden = state.smartCollections.length > 0;
  state.smartCollections.forEach((rule) => {
    const item = document.createElement('div'); item.className = 'smart-collection-item' + (rule.enabled ? '' : ' disabled'); item.dataset.smartId = rule.id;
    const copy = document.createElement('div'); copy.className = 'smart-collection-copy';
    const title = document.createElement('strong'); title.textContent = rule.name;
    const detail = document.createElement('span'); detail.textContent = (rule.logic === 'OR' ? t('smartOr') : t('smartAnd')) + ' · ' + rule.conditions.map(smartConditionSummary).join(' · ');
    copy.append(title, detail);
    const actions = document.createElement('div'); actions.className = 'smart-collection-item-actions';
    const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = 'smart-rule-action'; toggle.dataset.smartAction = 'toggle'; toggle.replaceChildren(WorkbenchUI.icon(rule.enabled ? 'enabled' : 'disabled')); toggle.title = rule.enabled ? t('disableSmartCollection') : t('enableSmartCollection'); toggle.setAttribute('aria-label', toggle.title); toggle.setAttribute('aria-pressed', rule.enabled ? 'true' : 'false');
    const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'smart-rule-action'; edit.dataset.smartAction = 'edit'; edit.replaceChildren(WorkbenchUI.icon('edit')); edit.title = t('editSmartCollection'); edit.setAttribute('aria-label', edit.title);
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'smart-rule-action danger'; remove.dataset.smartAction = 'delete'; remove.replaceChildren(WorkbenchUI.icon('close')); remove.title = t('deleteSmartCollection'); remove.setAttribute('aria-label', remove.title);
    actions.append(toggle, edit, remove); item.append(copy, actions); els.smartCollectionList.append(item);
  });
  if (restoreFocus) {
    const items = [...els.smartCollectionList.children];
    const item = items.find((node) => node.dataset.smartId === focusedItem?.dataset.smartId) || items[Math.min(focusedIndex, items.length - 1)];
    restoreInteractionFocus(item?.querySelector(`[data-smart-action="${focusedAction}"]`), els.newSmartCollection);
  }
}

async function handleSmartCollectionListClick(event) {
  const actionButton = event.target.closest('[data-smart-action]');
  const item = event.target.closest('[data-smart-id]');
  if (!actionButton || !item) return;
  const rule = state.smartCollections.find((entry) => entry.id === item.dataset.smartId);
  if (!rule) return;
  const action = actionButton.dataset.smartAction;
  if (action === 'edit') { openSmartCollectionEditor(rule); return; }
  let changes = () => ({ smartCollections: state.smartCollections });
  if (action === 'delete') {
    changes = () => ({ smartCollections: state.smartCollections.filter((entry) => entry.id !== rule.id) });
  } else if (action === 'toggle') {
    changes = () => ({ smartCollections: state.smartCollections.map((entry) => entry.id === rule.id ? { ...entry, enabled: !entry.enabled, updatedAt: Date.now() } : entry) });
  }
  const host = document.querySelector('.smart-collection-card');
  const save = () => saveRuleConfiguration(changes, { host, retry: () => handleSmartCollectionListClick(event) });
  const saved = action === 'delete'
    ? await confirmUIAction(t('deleteSmartCollectionConfirm'), async () => {
      if (!await save()) throw new Error('Configuration save failed');
    })
    : await save();
  if (saved) {
    if (action === 'delete' && state.librarySmartCollection === 'rule:' + rule.id) state.librarySmartCollection = '';
    renderSmartCollectionManager();
    await refreshLibraryData();
    showToast(action === 'delete' ? t('smartRuleDeleted') : t('smartRuleUpdated'), { kind: 'success' });
  }
}

async function loadVideoSniffState() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'getVideoSniffState' });
    state.videoSniffEnabled = Boolean(response?.enabled);
  } catch { state.videoSniffEnabled = false; }
  if (els.enableVideoSniff) els.enableVideoSniff.checked = state.videoSniffEnabled;
  renderVideoSniffPanel();
}

async function toggleVideoSniffing() {
  try {
    const response = await chrome.runtime.sendMessage({ type: 'setVideoSniffing', enabled: !state.videoSniffEnabled });
    state.videoSniffEnabled = Boolean(response?.enabled);
  } catch { /* keep current state */ }
  if (els.enableVideoSniff) els.enableVideoSniff.checked = state.videoSniffEnabled;
  renderVideoSniffPanel();
  showToast(t(state.videoSniffEnabled ? 'videoSniffEnabled' : 'videoSniffDisabled'), { kind: 'success' });
}

async function loadSniffedVideos(tabs = state.pageRecords.length ? state.pageRecords.map((page) => ({ id: page.tabId, url: page.pageUrl })) : [{ id: state.tabId }]) {
  const scanId = state.scanId;
  const tabId = state.tabId;
  const requestId = (state.sniffRequestId || 0) + 1;
  state.sniffRequestId = requestId;
  state.sniffLoading = true;
  state.sniffedVideos = [];
  renderVideoSniffPanel();
  const current = () => scanId === state.scanId && tabId === state.tabId && requestId === state.sniffRequestId;
  try {
    const ids = [...new Set(tabs.map((tab) => tab.id).filter((id) => Number.isInteger(id) && id >= 0))];
    const responses = await Promise.all(ids.map((id) => chrome.runtime.sendMessage({ type: 'getSniffedVideos', tabId: id })));
    if (!current()) return;
    const pages = new Map(tabs.map((tab) => [tab.id, tab.url]));
    state.sniffedVideos = responses.flatMap((response, index) => {
      const id = ids[index], pageUrl = pages.get(id);
      const videos = (Array.isArray(response?.videos) ? response.videos : []).filter(video => video.tabId === id &&
        (!video.pageUrl || !pageUrl || video.pageUrl.split('#')[0] === pageUrl.split('#')[0]));
      return pageUrl ? state.weiboVideos.filter(id, pageUrl, videos) : videos;
    });
  } catch { if (current()) state.sniffedVideos = []; }
  if (!current()) return;
  state.sniffLoading = false;
  mergeSniffedVideosIntoResults();
  renderVideoSniffPanel();
}

// 3.7.1：把网络嗅探到的视频作为一级资源合并进结果池，使其像图片一样出现在
// 结果网格中、可用“视频”格式筛选、可勾选下载。按 URL 去重，避免与 L1 DOM
// 扫描重复；带 videoSniffed 标记的记录会被跳过尺寸/MIME 探测（视频无法用
// <img> 探测），下载时按真实 kind 分流到直链或流媒体链路。
function mergeSniffedVideosIntoResults() {
  if (!Array.isArray(state.images) || !Array.isArray(state.sniffedVideos) || !state.sniffedVideos.length) return;
  const existing = new Set(state.images.map((image) => image.url));
  const clips = new Set(state.images.map(image => MediaCore.xClipKey(image.url)).filter(Boolean));
  const scopedTabs = new Set(state.images.filter(image => image.xPostMedia).map(image => image.tabId));
  const additions = [];
  for (const video of state.sniffedVideos) {
    if (!video?.url || existing.has(video.url) || scopedTabs.has(video.tabId)) continue;
    const clip = MediaCore.xClipKey(video.url);
    if (clip && clips.has(clip)) continue;
    if (clip) clips.add(clip);
    existing.add(video.url);
    const format = video.kind === 'manifest'
      ? (/mpl|dash|\.mpd/i.test(video.format || '') ? 'mpd' : 'm3u8')
      : (VIDEO_FORMATS.includes(String(video.format || '').toLowerCase()) ? String(video.format).toLowerCase() : 'video');
    additions.push({
      id: `sniff-${video.tabId || 0}-${video.url}`,
      url: video.url,
      displayUrl: video.url,
      width: 0,
      height: 0,
      source: 'VIDEO',
      alt: sniffPlatformLabel(video),
      frameUrl: video.pageUrl || '',
      pageUrl: video.pageUrl || '',
      candidateUrls: [video.url],
      originalCandidates: [video.url],
      sourceElement: '',
      iframe: false,
      cacheState: 'unknown',
      format,
      mime: video.contentType || '',
      original: true,
      dimensionsResolved: true,
      quality: 5600,
      videoSniffed: true,
      sniffKind: video.kind || 'unknown',
      sniffPlatform: video.platform || '',
      index: state.images.length + additions.length,
      element: null
    });
  }
  if (!additions.length) return;
  state.images = [...state.images, ...additions];
}

async function clearSniffedVideos() {
  try { await chrome.runtime.sendMessage({ type: 'clearSniffedVideos', tabId: state.tabId }); } catch { /* ignore */ }
  state.sniffedVideos = [];
  renderVideoSniffPanel();
}

function sniffPlatformLabel(video) {
  const key = { weibo: 'sniffPlatformWeibo', instagram: 'sniffPlatformInstagram', twitter: 'sniffPlatformTwitter', facebook: 'sniffPlatformFacebook' }[video?.platform];
  return key ? t(key) : t('sniffPlatformOther');
}

function sniffKindLabel(video) {
  if (video?.kind === 'manifest') return t('sniffKindManifest');
  if (video?.kind === 'direct') return t('sniffKindDirect');
  return t('sniffKindUnknown');
}

function renderVideoSniffPanel() {
  setText(els.videoSniffStatus, t(state.videoSniffEnabled ? 'videoSniffEnabled' : 'videoSniffDisabled'));
  setText(els.videoSniffToggle, t(state.videoSniffEnabled ? 'disableVideoSniff' : 'enableVideoSniff'));
  const count = state.sniffedVideos.length;
  if (els.videoSniffCount) {
    els.videoSniffCount.hidden = !state.sniffLoading && count === 0;
    els.videoSniffCount.textContent = state.sniffLoading ? t('sniffLoading') : t('sniffedVideoCount', { count });
  }
  if (els.sniffedVideoEmpty) els.sniffedVideoEmpty.hidden = state.sniffLoading || count > 0;
  if (!els.sniffedVideoList) return;
  els.sniffedVideoList.replaceChildren();
  const fragment = document.createDocumentFragment();
  for (const video of state.sniffedVideos.slice(0, 100)) {
    const row = document.createElement('div');
    row.className = 'sniffed-video-item';
    const meta = document.createElement('div');
    meta.className = 'sniffed-video-meta';
    const badges = document.createElement('span');
    badges.className = 'sniffed-video-badges';
    const platform = document.createElement('span');
    platform.className = 'sniff-badge sniff-badge-platform';
    platform.textContent = sniffPlatformLabel(video);
    const kind = document.createElement('span');
    kind.className = 'sniff-badge sniff-badge-kind';
    kind.textContent = sniffKindLabel(video);
    badges.append(platform, kind);
    const url = document.createElement('span');
    url.className = 'sniffed-video-url';
    url.textContent = video.url;
    url.title = video.url;
    meta.append(badges, url);
    const download = document.createElement('button');
    download.type = 'button';
    download.className = 'sniff-download-button';
    download.textContent = t('sniffDownload');
    download.setAttribute('aria-label', t('sniffDownload'));
    download.addEventListener('click', () => downloadSniffedVideo(video));
    row.append(meta, download);
    fragment.append(row);
  }
  els.sniffedVideoList.append(fragment);
}

function activeDownloadOptions(overrides) {
  return MediaCore.downloadOptions(overrides || { ...state.outputPreferences, saveAs: state.saveAs, zipLayout: state.zipLayout, conflictAction: state.conflictAction, namingMode: state.namingMode, filenameTemplate: state.filenameTemplate, dateFolder: state.dateFolder, language: state.language });
}

async function downloadSniffedVideo(video, overrides = null) {
  const settings = activeDownloadOptions(overrides);
  const jobId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  state.downloadJobId = jobId;
  state.hasSubmittedDownload = true;
  try {
    const response = await chrome.runtime.sendMessage({
      type: 'downloadStream',
      media: { ...MediaCore.downloadDescriptor(video), contentType: video.contentType || video.mime || '' },
      ...settings,
      jobId
    });
    if (!response?.ok) throw new Error(response?.error || t('sniffDownloadFailed'));
    showToast(t('sniffDownloadStarted'), { kind: 'success' });
  } catch (error) {
    showToast(error?.message || t('sniffDownloadFailed'));
  }
}

function switchView(view) {
  closeGalleryDialog();
  const previousView = document.getElementById(state.view === 'tasks' ? 'taskView' : state.view + 'View');
  if (previousView) viewScrollPositions.set(state.view, previousView.scrollTop);
  state.view = view;
  const isPage = view === 'page';
  const isLibrary = view === 'library';
  const isTasks = view === 'tasks';
  const isSettings = view === 'settings';
  els.pageView.hidden = !isPage;
  if (els.multiPagePanel) els.multiPagePanel.hidden = !isPage;
  els.libraryView.hidden = !isLibrary;
  els.historyView.hidden = isPage || isLibrary || isTasks || isSettings;
  els.taskView.hidden = !isTasks;
  els.settingsView.hidden = !isSettings;
  [[els.pageViewButton, isPage], [els.libraryViewButton, isLibrary], [els.historyViewButton, view === 'history'], [els.taskViewButton, isTasks], [els.settingsViewButton, isSettings]].forEach(([button, active]) => {
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', active ? 'true' : 'false');
    button.tabIndex = active ? 0 : -1;
  });
  if (isPage && state.pageScopeDirty && interactionReady && state.tabScope === 'current') void scanPage();
  if (isLibrary) refreshLibraryData();
  if (view === 'history') loadHistory();
  if (isTasks) loadTasks();
  if (isSettings) loadStorageStats();
  const currentView = document.getElementById(view === 'tasks' ? 'taskView' : view + 'View');
  if (currentView) currentView.scrollTop = viewScrollPositions.get(view) || 0;
  updateWorkbench();
}

async function copyFilteredImageUrls() {
  const images = selectedImages().length ? selectedImages() : state.filtered;
  const urls = [...new Set(images.map((image) => previewCandidates(image)[0]).filter(Boolean))];
  if (!urls.length) { showToast(t('noUrlsToCopy')); return; }
  try {
    await navigator.clipboard.writeText(urls.join('\n'));
    showToast(t('urlsCopied', { count: urls.length }), { kind: 'success' });
  } catch {
    showToast(t('copyFailed'));
  }
}

function clearBatchActionError() {
  if (!els.batchActionError) return;
  els.batchActionError.hidden = true;
  els.batchActionError.textContent = '';
  els.batchActionTagInput?.removeAttribute('aria-invalid');
  els.batchActionCollectionSelect?.removeAttribute('aria-invalid');
}

function showBatchActionError(message) {
  if (!els.batchActionError) return;
  els.batchActionError.hidden = false;
  els.batchActionError.textContent = message;
  (['tag', 'text'].includes(batchDialogAction) ? els.batchActionTagInput : els.batchActionCollectionSelect)?.setAttribute('aria-invalid', 'true');
}

function closeBatchActionDialog(result = null) {
  if (!els.batchActionModal || els.batchActionModal.hidden || batchDialogSubmitting) return;
  const resolve = batchDialogResolver;
  const returnFocus = batchDialogReturnFocus;
  batchDialogResolver = null;
  batchDialogSubmit = null;
  batchDialogAction = '';
  batchDialogReturnFocus = null;
  els.batchActionModal.hidden = true;
  syncModalPresentation();
  clearBatchActionError();
  restoreInteractionFocus(returnFocus);
  if (resolve) resolve(result);
}

function openBatchActionDialog(action, count, options = {}) {
  if (!els.batchActionModal || batchDialogSubmitting) return Promise.resolve(null);
  closeBatchActionDialog();
  batchDialogAction = action;
  batchDialogSubmit = options.submit || null;
  batchDialogReturnFocus = document.activeElement;
  setText(els.batchActionTitle, options.title || (action === 'tag' ? t('pageTagDialogTitle') : t('pageArchiveDialogTitle')));
  setText(els.batchActionDescription, options.description ?? t('batchDialogSelected', { count }));
  setText(els.batchActionTagLabel, options.title || t('batchDialogTagLabel'));
  setText(els.batchActionCollectionLabel, t('batchDialogCollectionLabel'));
  setText(els.batchActionCancel, t('batchDialogCancel'));
  setText(els.batchActionConfirm, t('batchDialogConfirm'));
  els.batchActionConfirm.classList.toggle('danger', action === 'confirm');
  els.batchActionTagField.hidden = !['tag', 'text'].includes(action);
  els.batchActionTagInput.maxLength = action === 'tag' ? 40 : 1024;
  els.batchActionCollectionField.hidden = action !== 'collection';
  els.batchActionTagInput.value = '';
  els.batchActionTagInput.placeholder = action === 'tag' ? t('batchDialogTagPlaceholder') : '';
  els.batchActionCollectionSelect.replaceChildren();
  if (action === 'collection') {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = t('batchDialogChooseCollection');
    placeholder.disabled = true;
    placeholder.selected = true;
    els.batchActionCollectionSelect.append(placeholder);
    state.collections.forEach((collection) => {
      const option = document.createElement('option');
      option.value = collection.id;
      option.textContent = collection.name;
      els.batchActionCollectionSelect.append(option);
    });
  }
  clearBatchActionError();
  els.batchActionModal.hidden = false;
  syncModalPresentation();
  requestAnimationFrame(() => {
    if (els.batchActionModal.hidden || batchDialogAction !== action) return;
    if (action === 'confirm') els.batchActionCancel.focus();
    else if (['tag', 'text'].includes(action)) els.batchActionTagInput.focus();
    else els.batchActionCollectionSelect.focus();
  });
  return new Promise((resolve) => { batchDialogResolver = resolve; });
}

async function confirmUIAction(description, submit = null) {
  return await openBatchActionDialog('confirm', 0, { title: t('batchDialogConfirm'), description, submit }) === true;
}

async function promptUIValue(title, description = '', submit = null) {
  const result = await openBatchActionDialog('text', 0, { title, description, submit: submit ? ({ value }) => submit(value) : null });
  return result?.value ?? null;
}

function trapBatchActionFocus(event) {
  trapDialogFocus(els.batchActionModal, event);
}

async function confirmBatchActionDialog() {
  if (!batchDialogResolver || batchDialogSubmitting) return;
  let result;
  if (batchDialogAction === 'confirm') result = true;
  else if (['text', 'tag'].includes(batchDialogAction)) {
    const value = els.batchActionTagInput.value.trim();
    if (!value) { showBatchActionError(WorkbenchUI.label(state.language, 'inputRequired')); els.batchActionTagInput.focus(); return; }
    result = batchDialogAction === 'tag' ? { tag: value.slice(0, 40) } : { value };
  } else if (batchDialogAction === 'collection') {
    const collection = state.collections.find((item) => item.id === els.batchActionCollectionSelect.value);
    if (!collection) { showBatchActionError(t('batchDialogCollectionRequired')); els.batchActionCollectionSelect.focus(); return; }
    result = { collection };
  } else return;
  if (batchDialogSubmit) {
    batchDialogSubmitting = true;
    els.batchActionForm.setAttribute('aria-busy', 'true');
    const controls = [...els.batchActionModal.querySelectorAll('button, input, select')];
    const disabled = controls.map((control) => control.disabled);
    controls.forEach((control) => { control.disabled = true; });
    let succeeded = false;
    try { await batchDialogSubmit(result); succeeded = true; }
    catch { showBatchActionError(WorkbenchUI.label(state.language, batchDialogAction === 'confirm' ? 'actionFailed' : 'submitFailed')); }
    finally {
      controls.forEach((control, index) => { control.disabled = disabled[index]; });
      batchDialogSubmitting = false;
      els.batchActionForm.setAttribute('aria-busy', 'false');
    }
    if (!succeeded) { (els.batchActionTagField.hidden ? els.batchActionCancel : els.batchActionTagInput).focus(); return; }
  }
  closeBatchActionDialog(result);
}

async function bulkUpdateCurrentPage(action) {
  if (state.pageBatchBusy) return;
  const images = selectedImages();
  if (!images.length) { showToast(t('selectPageImages')); return; }
  const urls = [...new Set(images.map((image) => image.url).filter(Boolean))];
  state.pageBatchBusy = true;
  render();
  try {
    let updates;
    if (action === 'favorite') {
      updates = { favorite: true };
    } else if (action === 'tag') {
      const result = await openBatchActionDialog('tag', urls.length, { submit: ({ tag }) => ImageCollectorDB.updateImageMembership(images, { addTags: [tag] }, { upsert: true }) });
      if (!result) return;
    } else if (action === 'collection') {
      state.collections = await ImageCollectorDB.listCollections();
      if (!state.collections.length) { showToast(t('createCollectionFirst')); return; }
      const result = await openBatchActionDialog('collection', urls.length, { submit: ({ collection }) => ImageCollectorDB.updateImageMembership(images, { addCollectionIds: [collection.id] }, { upsert: true }) });
      if (!result) return;
    } else {
      return;
    }
    if (updates) await ImageCollectorDB.bulkUpsertAndUpdateImages(images, updates);
    if (action === 'favorite') {
      showToast(t('pageFavoriteDone', { count: urls.length }), { kind: 'success' });
    } else if (action === 'tag') {
      showToast(t('pageTagDone', { count: urls.length }), { kind: 'success' });
    } else if (action === 'collection') {
      showToast(t('pageArchiveDone', { count: urls.length }), { kind: 'success' });
    }
    await refreshLibraryData();
    render();
  } catch {
    showToast(t('pageBatchFailed'));
  } finally {
    state.pageBatchBusy = false;
    render();
  }
}

async function persistScanRecord(scanId, metadata = {}) {
  try {
    const tabs = Array.isArray(metadata.tabs) ? metadata.tabs : [];
    const siteHosts = [...new Set(tabs.map((tab) => {
      try { return new URL(tab.url || '').hostname.replace(/^www\./, ''); } catch { return ''; }
    }).filter(Boolean))];
    await ImageCollectorDB.saveScan(state.images, {
      pageUrl: tabs.length === 1 ? (tabs[0].url || '') : '',
      pageTitle: tabs.length === 1 ? (tabs[0].title || '') : t('multiPageResultTitle', { count: tabs.length }),
      duplicateCount: state.duplicateCount,
      scope: state.tabScope,
      siteHost: siteHosts.join(', '),
      pages: state.pageRecords,
      filters: currentFilterPreset(),
      newCount: metadata.delta?.newCount || 0,
      changedCount: metadata.delta?.changedCount || 0,
      removedCount: metadata.delta?.removedCount || 0,
      incremental: Boolean(metadata.previousScan),
      reuseUrls: [...(metadata.reusableUrls || [])]
    });
    for (const page of tabs) await archiveImagesBySiteAdapters(state.images, page.url || '');
    if (scanId === state.scanId) await refreshLibraryData();
  } catch {
    // Scanning remains available when IndexedDB is blocked or unavailable.
  }
}

function createLibraryCard(record) {
  const card = document.createElement('article');
  card.dataset.url = record.url;
  card.className = 'library-card';
  const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.className = 'library-card-check'; checkbox.checked = state.librarySelected.has(record.url); checkbox.setAttribute('aria-label', mediaText(record, 'select', { dimensions: fileName(record.url) }));
  checkbox.addEventListener('click', (event) => event.stopPropagation());
  checkbox.addEventListener('change', () => setGallerySelection(record, true, checkbox.checked));
  const wrap = document.createElement('div'); wrap.className = 'thumbnail-wrap';
  markAnimatedThumbnail(wrap, record);
  const thumbnail = createThumbnailElement(record);
  loadThumbnailWithFallback(record, thumbnail, wrap);
  thumbnail.addEventListener('click', (event) => { event.stopPropagation(); openPreview(record); });
  wrap.append(thumbnail);
  const actions = document.createElement('div'); actions.className = 'library-card-actions';
  const favorite = document.createElement('button'); favorite.type = 'button'; favorite.className = `library-favorite${record.favorite ? ' active' : ''}`; favorite.replaceChildren(WorkbenchUI.icon('star')); favorite.title = record.favorite ? t('removeFavorite') : mediaText(record, 'favorite'); favorite.setAttribute('aria-label', favorite.title); favorite.setAttribute('aria-pressed', record.favorite ? 'true' : 'false');
  favorite.addEventListener('click', async () => { await toggleFavorite(record); });
  const download = document.createElement('button'); download.type = 'button'; download.replaceChildren(WorkbenchUI.icon('tasks')); download.title = mediaText(record, 'download'); download.setAttribute('aria-label', download.title);
  download.addEventListener('click', () => downloadImages([record], false));
  actions.append(favorite, download);
  const meta = document.createElement('div'); meta.className = 'card-meta';
  const sizeRow = document.createElement('div'); sizeRow.className = 'card-size-row';
  const size = document.createElement('span'); size.className = 'card-size'; size.textContent = record.width && record.height ? `${record.width} × ${record.height}` : t('unknownSize');
  const format = document.createElement('span'); format.className = 'format-badge'; format.textContent = formatLabel(record.format);
  sizeRow.append(size, format);
  const name = document.createElement('span'); name.className = 'card-name'; name.textContent = fileName(record.url); name.title = record.url;
  meta.append(sizeRow, name);
  globalThis.CollectorWorkflows?.decorate(meta, record);
  const tags = document.createElement('div'); tags.className = 'tag-list';
  record.tags.forEach((tag) => {
    const chip = document.createElement('button'); chip.type = 'button'; chip.className = 'tag-chip'; chip.textContent = tag; chip.title = t('removeTag', { tag });
    chip.addEventListener('click', async () => {
      await updateImageMembership(record, { removeTags: [tag] });
    });
    tags.append(chip);
  });
  const collectionSelect = document.createElement('select'); collectionSelect.className = 'card-collection'; collectionSelect.title = t('chooseCollection'); collectionSelect.setAttribute('aria-label', t('chooseCollection'));
  const noCollection = document.createElement('option'); noCollection.value = ''; noCollection.textContent = t('uncategorized'); collectionSelect.append(noCollection);
  state.collections.forEach((collection) => { const option = document.createElement('option'); option.value = collection.id; option.textContent = collection.name; collectionSelect.append(option); });
  collectionSelect.value = record.collectionIds?.[0] || '';
  collectionSelect.addEventListener('change', async () => {
    await updateImageMembership(record, { collectionIds: collectionSelect.value ? [collectionSelect.value] : [] });
  });
  const editor = document.createElement('label'); editor.className = 'tag-editor'; editor.title = t('addTag');
  const input = document.createElement('input'); input.type = 'text'; input.maxLength = 30; input.placeholder = t('addTag'); input.setAttribute('aria-label', t('addTag'));
  const add = document.createElement('button'); add.type = 'button'; add.replaceChildren(WorkbenchUI.icon('plus')); add.setAttribute('aria-label', t('addTag'));
  const addTag = async () => {
    const tag = input.value.trim();
    if (!tag) return;
    const submitted = input.value;
    const saved = await updateImageMembership(record, { addTags: [tag] });
    const currentCard = [...els.libraryGrid.querySelectorAll('.wb-resource-card')].find((node) => node.dataset.resourceUrl === record.url);
    const currentInput = currentCard?.querySelector('.tag-editor input');
    if (saved && currentInput?.value === submitted) currentInput.value = '';
  };
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); addTag(); } });
  add.addEventListener('click', addTag);
  editor.append(input, add);
  card.append(checkbox, wrap, actions, meta, tags, collectionSelect, editor);
  decorateResourceCard(card, record, true);
  return card;
}

function renderLibrary() {
  if (!els.libraryGrid) return;
  const savedFocus = rememberResourceFocus(els.libraryGrid);
  const results = state.libraryResults;
  els.librarySummary.textContent = state.language === 'en'
    ? `${results.length} ${t('images')}${state.libraryScope === 'favorites' ? ` · ${t('favorites')}` : ''}`
    : `${results.length} ${t('images')}${state.libraryScope === 'favorites' ? ` · ${t('favorites')}` : ''}`;
  const selectedCount = state.librarySelected.size;
  els.libraryBatchToolbar.hidden = results.length === 0 && selectedCount === 0;
  els.librarySelectedSummary.textContent = `${t('selected')} ${selectedCount}`;
  els.selectAllLibrary.checked = results.length > 0 && results.every((record) => state.librarySelected.has(record.url));
  els.invertLibrarySelection.disabled = results.length === 0 || state.libraryBatchBusy;
  els.clearLibrarySelection.disabled = selectedCount === 0 || state.libraryBatchBusy;
  els.bulkFavorite.disabled = selectedCount === 0 || state.libraryBatchBusy;
  els.bulkTag.disabled = selectedCount === 0 || state.libraryBatchBusy;
  els.bulkCollection.disabled = selectedCount === 0 || state.libraryBatchBusy;
  els.bulkDelete.disabled = selectedCount === 0 || state.libraryBatchBusy;
  els.libraryEmpty.hidden = results.length !== 0;
  const visibleResults = results.slice(0, state.libraryRenderLimit);
  reconcileResourceGrid(els.libraryGrid, visibleResults, true);
  if (els.loadMoreLibrary) {
    els.loadMoreLibrary.hidden = visibleResults.length >= results.length;
    els.loadMoreLibrary.textContent = t('loadMore', { count: Math.min(120, results.length - visibleResults.length) });
  }
  restoreResourceFocus(els.libraryGrid, savedFocus);
  updateWorkbench();
}

function invertLibrarySelection() {
  if (state.libraryBatchBusy) return;
  state.libraryResults.forEach((record) => {
    if (state.librarySelected.has(record.url)) state.librarySelected.delete(record.url);
    else state.librarySelected.add(record.url);
  });
  renderLibrary();
}

function clearLibrarySelection() {
  if (state.libraryBatchBusy) return;
  state.librarySelected.clear();
  renderLibrary();
}

async function toggleFavorite(image) {
  try {
    const record = await ImageCollectorDB.toggleFavorite(image.url);
    state.libraryRecords.set(record.url, record);
    await refreshLibraryData();
    showToast(record.favorite ? t('favoriteAdded') : t('favoriteRemoved'), { kind: 'success' });
  } catch { showToast(t('favoriteFailed')); }
}

async function updateImageMembership(record, changes) {
  try {
    const [updated] = await ImageCollectorDB.updateImageMembership([record], changes, { upsert: true });
    if (updated) state.libraryRecords.set(updated.url, updated);
    await refreshLibraryData();
    showToast(t(changes.addTags || changes.removeTags ? 'tagUpdated' : 'collectionUpdated'), { kind: 'success' });
    return true;
  } catch { showToast(t(changes.addTags || changes.removeTags ? 'tagSaveFailed' : 'collectionUpdateFailed')); return false; }
}

async function bulkUpdateLibrary(action) {
  if (state.libraryBatchBusy) return;
  const urls = [...state.librarySelected];
  if (!urls.length) { showToast(t('selectBeforeAction')); return; }
  state.libraryBatchBusy = true;
  renderLibrary();
  try {
    if (action === 'favorite') {
      await ImageCollectorDB.bulkUpdateImages(urls, { favorite: true });
      showToast(t('bulkFavoriteDone'), { kind: 'success' });
    } else if (action === 'tag') {
      const tag = await promptUIValue(t('bulkTagPrompt'), t('batchDialogSelected', { count: urls.length }), (value) => ImageCollectorDB.updateImageMembership(urls.map((url) => ({ url })), { addTags: [value.slice(0, 40)] }));
      if (!tag) return;
      showToast(t('bulkTagDone'), { kind: 'success' });
    } else if (action === 'remove-tag') {
      const tag = await promptUIValue(t('removeTagPrompt'), t('batchDialogSelected', { count: urls.length }), (value) => ImageCollectorDB.updateImageMembership(urls.map((url) => ({ url })), { removeTags: [value] }));
      if (!tag) return;
      showToast(t('bulkRemoveTagDone'), { kind: 'success' });
    } else if (action === 'collection') {
      state.collections = await ImageCollectorDB.listCollections();
      if (!state.collections.length) { showToast(t('createCollectionFirst')); return; }
      const result = await openBatchActionDialog('collection', urls.length, { submit: ({ collection }) => ImageCollectorDB.updateImageMembership(urls.map((url) => ({ url })), { addCollectionIds: [collection.id] }) });
      if (!result) return;
      showToast(t('bulkCollectionDone'), { kind: 'success' });
    } else if (action === 'delete') {
      const visible = new Set(state.libraryResults.map((record) => record.url));
      const hidden = urls.filter((url) => !visible.has(url)).length;
      if (!await confirmUIAction(t('bulkDeleteCountConfirm', { count: urls.length, hidden }), () => ImageCollectorDB.deleteImages(urls))) return;
      state.librarySelected.clear(); showToast(t('bulkDeleteDone'), { kind: 'success' });
    }
    await refreshLibraryData();
  } catch { showToast(t('bulkActionFailed')); }
  finally {
    state.libraryBatchBusy = false;
    renderLibrary();
  }
}

async function loadStorageStats() {
  try {
    state.storageStats = await ImageCollectorDB.getStorageStats();
    const stats = state.storageStats;
    els.storageStats.textContent = String(stats.images) + ' ' + t('images') + ' · ' + String(stats.favorites) + ' ' + t('favorites') + ' · ' + String(stats.cachedImages || 0) + ' ' + t('cachedImages') + ' · ' + formatBytes(stats.cacheBytes || 0) + ' ' + t('cachedStorage') + ' · ' + String(stats.collections) + ' ' + t('collections') + ' · ' + formatBytes(stats.bytes);
    const cacheWrite = ImageCollectorDB.getCacheWriteState?.() || { failures: 0, lastReason: '' };
    const cacheNoticeText = cacheWriteFailureText(cacheWrite);
    if (cacheNoticeText) els.storageStats.textContent += ' · ' + cacheNoticeText;
  } catch { els.storageStats.textContent = t('storageUnavailable'); }
}

async function clearLocalLibrary() {
  if (!await confirmUIAction(t('clearLibraryConfirm'), () => ImageCollectorDB.clearLibrary())) return;
  try { state.librarySelected.clear(); await refreshLibraryData(); await loadStorageStats(); showToast(t('libraryCleared'), { kind: 'success' }); } catch { showToast(t('clearLibraryFailed')); }
}

async function resetExtensionSettings() {
  if (!await confirmUIAction(t('resetSettingsConfirm'), () => chrome.storage.local.clear())) return;
  showToast(t('settingsReset'), { kind: 'success' });
  setTimeout(() => window.location.reload(), 250);
}

async function createNewCollection() {
  let collection;
  const name = await promptUIValue(t('newCollectionPrompt'), '', async (value) => { collection = await ImageCollectorDB.createCollection(value); });
  if (!name || !collection) return;
  state.libraryCollection = collection.id;
  await refreshLibraryData();
  notifyCollectionsChanged();
  showToast(t('collectionCreated'), { kind: 'success' });
}

async function exportLibraryData() {
  try {
    const data = await ImageCollectorDB.exportLibrary();
    downloadTextFile(JSON.stringify(data, null, 2), `image-collector-library-${dateStamp()}.json`, 'application/json');
    showToast(t('libraryExported'), { kind: 'success' });
  } catch { showToast(t('libraryExportFailed')); }
}

function exportLibraryResults(type) {
  if (!state.libraryResults.length) { showToast(t('libraryResultsEmpty')); return; }
  const records = state.libraryResults.map((record) => exportRecord(record, true));
  void exportGalleryRecords(records, type, 'image-collector-filtered', t('libraryResultsExported'));
}

function importLibraryData(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const data = JSON.parse(String(reader.result || '{}'));
      const result = await ImageCollectorDB.importLibrary(data);
      await refreshLibraryData();
      notifyCollectionsChanged();
      showToast(`${t('libraryImported')} ${result.images || 0}`, { kind: 'success' });
    } catch { showToast(t('libraryImportFailed')); }
  };
  reader.onerror = () => showToast(t('libraryImportFailed'));
  reader.readAsText(file);
}

function exportRecord(image, includeLibraryFields = false) {
  const record = {
    name: fileName(image?.url),
    url: image?.url || '',
    displayUrl: image?.displayUrl || '',
    originalUrl: image?.originalUrl || '',
    originalCandidates: Array.isArray(image?.originalCandidates) ? image.originalCandidates.slice(0, 12) : [],
    width: image?.width || 0,
    height: image?.height || 0,
    format: image?.format || 'other',
    mime: image?.mime || '',
    size: image?.size || 0,
    source: image?.source || '',
    frameUrl: image?.frameUrl || '',
    pageUrl: image?.pageUrl || image?.frameUrl || '',
    pageTitle: image?.pageTitle || '',
    favorite: Boolean(image?.favorite),
    tags: Array.isArray(image?.tags) ? image.tags : [],
    collectionIds: Array.isArray(image?.collectionIds) ? image.collectionIds : [],
    updatedAt: image?.updatedAt || 0
  };
  if (!includeLibraryFields) {
    delete record.favorite;
    delete record.tags;
    delete record.collectionIds;
    delete record.updatedAt;
  }
  return record;
}

function exportGalleryTitle(records, fallback = 'Image Collector') {
  const pages = [...new Set(records.map((record) => record.pageTitle).filter(Boolean))];
  return pages.length === 1 ? pages[0] : fallback;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
}

function exportUrl(value) {
  const url = String(value || '').trim();
  return /^(?:https?:|data:image\/|blob:)/i.test(url) ? url : '';
}

function markdownLabel(record) {
  const dimensions = record.width && record.height ? ` — ${record.width} × ${record.height}px` : '';
  return `${String(record.name || 'image').replace(/[\\[\]]/g, '\\$&')}${dimensions}`;
}

function toMarkdownGallery(records, title) {
  const countLabel = t('galleryImageCount', { count: records.length });
  const lines = [`# ${title}`, '', countLabel, ''];
  records.forEach((record) => {
    const url = exportUrl(record.originalUrl) || exportUrl(record.displayUrl) || exportUrl(record.url);
    if (!url) return;
    lines.push(`![${markdownLabel(record)}](<${url}>)`, '');
  });
  return lines.join('\n');
}

function toHtmlGallery(records, title) {
  const cards = records.map((record) => {
    const url = exportUrl(record.originalUrl) || exportUrl(record.displayUrl) || exportUrl(record.url);
    if (!url) return '';
    const dimensions = record.width && record.height ? `${record.width} × ${record.height}px` : t('unknownDimensions');
    return `<article class="card"><a href="${escapeHtml(url)}" target="_blank" rel="noreferrer"><img src="${escapeHtml(url)}" alt="${escapeHtml(record.name)}" loading="lazy"></a><strong>${escapeHtml(record.name)}</strong><span>${escapeHtml(dimensions)} · ${escapeHtml(record.format || 'other')}</span></article>`;
  }).filter(Boolean).join('\n');
  const language = state.language === 'en' ? 'en' : 'zh-CN';
  const exportedLabel = t('galleryExported', { count: records.length });
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style> :root{color-scheme:light}*{box-sizing:border-box}body{margin:0;padding:32px;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#26333d;background:#f4f6f8}main{max-width:1440px;margin:auto}h1{margin:0 0 6px;font-size:28px}p{margin:0 0 24px;color:#6f7c85}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:16px}.card{min-width:0;padding:10px;border:1px solid #dfe7eb;border-radius:14px;background:#fff;box-shadow:0 5px 16px #17212b12}.card a{display:block;height:170px;border-radius:9px;background:#eef3f5;overflow:hidden}.card img{width:100%;height:100%;object-fit:contain}.card strong,.card span{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.card strong{margin-top:9px}.card span{margin-top:2px;color:#82909a;font-size:12px}</style></head><body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(exportedLabel)}</p><section class="grid">${cards}</section></main></body></html>`;
}

function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const image = new Image();
    const timer = setTimeout(() => { image.onload = null; image.onerror = null; URL.revokeObjectURL(objectUrl); reject(new Error('Image load timed out')); }, 8000);
    image.onload = () => { clearTimeout(timer); resolve({ image, objectUrl }); };
    image.onerror = () => { clearTimeout(timer); URL.revokeObjectURL(objectUrl); reject(new Error('Image load failed')); };
    image.src = objectUrl;
  });
}

async function loadGalleryImage(record) {
  const candidates = [...new Set([record.originalUrl, record.displayUrl, record.url].map(exportUrl).filter(Boolean))];
  for (const url of candidates) {
    try {
      const cached = ImageCollectorDB.getCachedImage ? await ImageCollectorDB.getCachedImage(url) : null;
      if (cached?.blob) return await loadImageFromBlob(cached.blob);
    } catch { /* Try the network candidate next. */ }
    try {
      const response = await withTimeout(() => fetch(url, { credentials: 'omit', redirect: 'follow' }), 8000, 'Image request timed out');
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await loadImageFromBlob(await response.blob());
    } catch { /* Try the next candidate. */ }
  }
  return null;
}

function drawContactSheetLabel(context, text, x, y, maxWidth) {
  let label = String(text || 'image');
  while (label.length > 1 && context.measureText(label).width > maxWidth) label = label.slice(0, -2) + '…';
  context.fillText(label, x, y);
}

async function createContactSheet(records) {
  const maxRecords = 120;
  const items = records.slice(0, maxRecords);
  const cellWidth = 220;
  const cellHeight = 196;
  const columns = Math.min(5, Math.max(2, Math.ceil(Math.sqrt(items.length))));
  const rows = Math.ceil(items.length / columns);
  const canvas = document.createElement('canvas');
  canvas.width = columns * cellWidth;
  canvas.height = Math.max(1, rows * cellHeight);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable');
  context.fillStyle = '#f4f6f8';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = '600 13px -apple-system, BlinkMacSystemFont, sans-serif';
  context.textBaseline = 'alphabetic';
  const loaded = new Array(items.length).fill(null);
  let nextIndex = 0;
  async function loadWorker() {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      loaded[index] = await loadGalleryImage(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, items.length) }, loadWorker));
  let loadedCount = 0;
  items.forEach((record, index) => {
    const x = (index % columns) * cellWidth;
    const y = Math.floor(index / columns) * cellHeight;
    context.fillStyle = '#ffffff'; context.fillRect(x + 8, y + 8, cellWidth - 16, cellHeight - 16);
    context.strokeStyle = '#dfe7eb'; context.strokeRect(x + 8.5, y + 8.5, cellWidth - 17, cellHeight - 17);
    const result = loaded[index];
    if (result?.image) {
      loadedCount += 1;
      const maxWidth = cellWidth - 32;
      const maxHeight = cellHeight - 70;
      const ratio = Math.min(maxWidth / Math.max(1, result.image.naturalWidth), maxHeight / Math.max(1, result.image.naturalHeight));
      const width = Math.max(1, result.image.naturalWidth * ratio);
      const height = Math.max(1, result.image.naturalHeight * ratio);
      context.drawImage(result.image, x + (cellWidth - width) / 2, y + 14 + (maxHeight - height) / 2, width, height);
      URL.revokeObjectURL(result.objectUrl);
    } else {
      context.fillStyle = '#82909a'; context.font = '13px sans-serif';
      context.fillText(t('previewUnavailable'), x + 50, y + 86);
      context.font = '600 13px sans-serif';
    }
    context.fillStyle = '#26333d';
    drawContactSheetLabel(context, record.name, x + 16, y + cellHeight - 34, cellWidth - 32);
    context.fillStyle = '#82909a'; context.font = '12px sans-serif';
    drawContactSheetLabel(context, record.width && record.height ? `${record.width} × ${record.height}px` : t('unknownSize'), x + 16, y + cellHeight - 17, cellWidth - 32);
    context.font = '600 13px sans-serif';
  });
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Could not create contact sheet');
  return { blob, loaded: loadedCount, total: items.length, truncated: records.length > maxRecords };
}

async function exportGalleryRecords(images, type, filenamePrefix, emptyMessage = t('galleryEmpty')) {
  const records = (Array.isArray(images) ? images : []).map((image) => exportRecord(image, true));
  if (!records.length) { showToast(emptyMessage); return; }
  const title = exportGalleryTitle(records);
  if (type === 'contact-sheet') {
    try {
      const result = await createContactSheet(records);
      downloadBlobFile(result.blob, `${filenamePrefix}-${dateStamp()}.png`, 'image/png');
      showToast(t('galleryPartial', { loaded: result.loaded, total: result.total }) + (result.truncated ? ` · ${t('itemCount', { count: records.length - result.total })}` : ''));
    } catch { showToast(t('galleryFailed')); }
    return;
  }
  const isJson = type === 'json';
  const isMarkdown = type === 'markdown';
  const isHtml = type === 'html';
  const content = isJson ? JSON.stringify(records, null, 2) : isMarkdown ? toMarkdownGallery(records, title) : isHtml ? toHtmlGallery(records, title) : toCsv(records);
  const extension = isJson ? 'json' : isMarkdown ? 'md' : isHtml ? 'html' : 'csv';
  const mime = isJson ? 'application/json' : isMarkdown ? 'text/markdown' : isHtml ? 'text/html' : 'text/csv';
  downloadTextFile(content, `${filenamePrefix}-${dateStamp()}.${extension}`, `${mime};charset=utf-8`);
  const typeLabel = isMarkdown ? t('markdownExport') : isHtml ? t('htmlExport') : type.toUpperCase();
  showToast(t('galleryExported', { type: typeLabel }), { kind: 'success' });
}

function downloadBlobFile(blob, filename, type = 'application/octet-stream') {
  const url = URL.createObjectURL(blob);
  chrome.downloads.download({ url, filename, saveAs: state.saveAs, conflictAction: 'uniquify' }).catch(() => {});
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function downloadTextFile(content, filename, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  chrome.downloads.download({ url, filename, saveAs: state.saveAs, conflictAction: 'uniquify' }).catch(() => {});
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

async function loadHistory() {
  try {
    const [scans, downloads] = await Promise.all([ImageCollectorDB.listScans(30), ImageCollectorDB.listDownloads(30)]);
    renderHistory(scans, downloads);
  } catch {
    els.scanHistory.replaceChildren();
    els.downloadHistory.replaceChildren();
    els.historyEmpty.hidden = false;
  }
}

function historyPages(scan) {
  if (Array.isArray(scan?.pages) && scan.pages.length) return scan.pages;
  return scan ? [{ tabId: scan.tabId || 0, pageUrl: scan.pageUrl || '', pageTitle: scan.pageTitle || '', imageIds: scan.imageIds || [], signatures: {} }] : [];
}

function historyPageUrls(scan) {
  return [...new Set(historyPages(scan).map((page) => String(page?.pageUrl || '').trim()).filter((url) => /^(?:https?:|file:)/i.test(url)))];
}

function restoreScanFilters(filters = {}) {
  const source = filters && typeof filters === 'object' ? filters : {};
  const range = (value) => {
    const item = value && typeof value === 'object' ? value : {};
    return { min: normalizeLimit(item.min), max: normalizeLimit(item.max) };
  };
  state.filterValues = { width: range(source.width), height: range(source.height), size: range(source.size) };
  state.aspectRange = {
    min: Math.max(.25, Math.min(5, Number(source.aspectRange?.min) || .25)),
    max: Math.max(.25, Math.min(5, Number(source.aspectRange?.max) || 5))
  };
  if (state.aspectRange.min > state.aspectRange.max) state.aspectRange.max = state.aspectRange.min;
  state.format = ['all', 'jpeg', 'png', 'webp', 'avif', 'animated', 'video', 'other'].includes(source.format) ? source.format : 'all';
  state.source = ['all', 'IMG', 'CSS', 'VIDEO', 'RULE', 'other'].includes(source.source) ? source.source : 'all';
  state.searchQuery = String(source.searchQuery || '');
  state.sort = ['page', 'width-desc', 'height-desc', 'area-desc', 'name-asc'].includes(source.sort) ? source.sort : 'page';
  state.originalOnly = Boolean(source.originalOnly);
  state.aspectRatio = ['all', 'landscape', 'portrait', 'square'].includes(source.aspectRatio) ? source.aspectRatio : 'all';
  if (els.searchInput) els.searchInput.value = state.searchQuery;
  if (els.sortSelect) els.sortSelect.value = state.sort;
  if (els.originalOnly) els.originalOnly.checked = state.originalOnly;
  if (els.aspectRatio) els.aspectRatio.value = state.aspectRatio;
  updateRangeLimits();
  renderFormatTabs();
  renderSourceTabs();
}

async function loadScanResult(scan, restoreFilters = true) {
  if (!scan?.id || !ImageCollectorDB.getScanImages) throw new Error(t('historyUnavailable'));
  const records = await ImageCollectorDB.getScanImages(scan.id);
  state.images = records.map((image, index) => ({ ...image, id: `${index}-${image.url}`, index }));
  state.pageRecords = historyPages(scan);
  state.tabScope = ['current', 'selected', 'window'].includes(scan.scope) ? scan.scope : (state.pageRecords.length > 1 ? 'selected' : 'current');
  state.lastScan = { newCount: scan.newCount || 0, changedCount: scan.changedCount || 0, removedCount: scan.removedCount || 0, previousId: scan.id, scope: state.tabScope };
  state.duplicateCount = Number(scan.duplicateCount) || 0;
  state.tabId = state.pageRecords[0]?.tabId || null;
  state.selected.clear();
  state.retryImages = [];
  state.scanStats = { discovered: state.images.length, duplicates: state.duplicateCount, skipped: 0, dimensionsChecked: state.images.filter((image) => image.width || image.height).length, dimensionsFailed: state.images.filter((image) => !image.width && !image.height).length, metadataReused: 0, partial: false };
  if (restoreFilters) restoreScanFilters(scan.filters);
  const summary = pageSummaryForTabs(historyPages(scan).map((page) => ({ title: page.pageTitle, url: page.pageUrl, id: page.tabId })));
  setText(els.pageTitle, summary.title);
  setText(els.pageUrl, summary.url);
  setPageIcon(summary.icon, summary.url);
  switchView('page');
  applyFilters();
  updateScanStatus();
  updateScanStats();
  updateRetryUI();
  render();
  return state.images;
}

async function openScanSources(scan) {
  const urls = historyPageUrls(scan);
  if (!urls.length) throw new Error(t('historyNoSources'));
  for (const url of urls) await chrome.tabs.create({ url, active: urls.length === 1 });
  showToast(t('historySourcesOpened', { count: urls.length }), { kind: 'success' });
}

async function waitForTabComplete(tabId, timeoutMs = 15000) {
  if (!tabId || !chrome.tabs?.get) return null;
  try {
    const current = await chrome.tabs.get(tabId);
    if (current?.status === 'complete') return current;
  } catch { return null; }
  return new Promise((resolve) => {
    let finished = false;
    const finish = (tab) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      chrome.tabs.onUpdated?.removeListener(listener);
      resolve(tab || null);
    };
    const listener = (updatedTabId, changeInfo, tab) => {
      if (updatedTabId === tabId && changeInfo.status === 'complete') finish(tab);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    chrome.tabs.onUpdated?.addListener(listener);
  });
}

async function rescanHistory(scan) {
  const pages = historyPages(scan).filter((page) => /^(?:https?:|file:)/i.test(String(page.pageUrl || '')));
  if (!pages.length) throw new Error(t('historyNoSources'));
  const openTabs = await chrome.tabs.query({ currentWindow: true });
  const targets = [];
  for (const page of pages) {
    const url = String(page.pageUrl || '').trim();
    let tab = openTabs.find((candidate) => candidate.url === url);
    if (!tab) tab = await chrome.tabs.create({ url, active: false });
    const ready = await waitForTabComplete(tab?.id);
    if (ready) targets.push(ready);
  }
  if (!targets.length) throw new Error(t('historyNoReadyTabs'));
  state.tabScope = pages.length > 1 ? 'selected' : 'current';
  if (els.multiPageScope) els.multiPageScope.value = state.tabScope;
  await scanPage({ tabs: targets, scope: state.tabScope });
}

async function handleScanHistoryAction(event) {
  const button = event.target.closest?.('[data-history-action]');
  if (!button) return;
  const scan = state.historyScans.get(button.dataset.scanId);
  if (!scan) return;
  const action = button.dataset.historyAction;
  button.disabled = true;
  try {
    if (action === 'restore') await loadScanResult(scan, true);
    else if (action === 'open') await openScanSources(scan);
    else if (action === 'rescan') await rescanHistory(scan);
    else if (action === 'download' || action === 'zip') {
      const images = await loadScanResult(scan, false);
      await downloadImages(images, action === 'zip');
    }
  } catch (error) {
    showToast(describeError(error, 'historyActionFailed'));
  } finally {
    button.disabled = false;
  }
}

async function loadTasks() {
  const token = ++state.taskLoadToken;
  const cursor = state.taskPageCursor;
  const filter = state.taskFilter;
  try {
    await recoverTaskState();
    const page = state.taskReason ? await failurePage(state.taskReason, cursor)
      : await ImageCollectorDB.listDownloadsPage({ filter, limit: 50, before: cursor });
    if (token !== state.taskLoadToken) return;
    state.taskRecords = page.items; state.taskTotal = page.total; state.taskNextCursor = page.nextCursor;
    if (!page.items.length && cursor) { state.taskPageCursor = null; state.taskPageHistory = []; return loadTasks(); }
    renderTasks();
  } catch {
    if (token !== state.taskLoadToken) return;
    state.taskRecords = []; state.taskTotal = 0; state.taskNextCursor = null;
    renderTasks(); showToast(t('storageUnavailable'));
  }
}

function changeTaskPage(direction) {
  if (direction > 0) {
    if (!state.taskNextCursor) return;
    state.taskPageHistory.push(state.taskPageCursor);
    state.taskPageCursor = state.taskNextCursor;
  } else {
    if (!state.taskPageHistory.length) return;
    state.taskPageCursor = state.taskPageHistory.pop();
  }
  els.taskView.scrollTop = 0;
  loadTasks();
}

async function filteredFailures(reason) {
  const records = await ImageCollectorDB.listAllDownloads('failed');
  if (!reason) return records;
  return records.map((record) => ({
    ...record, failedItems: failureReportItemsFor(record).filter((item) => MediaCore.failureReason(item.code || record.errorCode) === reason)
  })).filter((record) => record.failedItems.length);
}

async function failurePage(reason, offset = 0) {
  const records = await filteredFailures(reason);
  const end = Number(offset) + 50;
  return { items: records.slice(Number(offset), end), total: records.length, nextCursor: end < records.length ? end : null };
}

function changeTaskFilter(filter, reason = '') {
  state.taskReason = reason;
  document.querySelector('#taskReason').value = reason;
  state.taskFilter = filter; state.taskPageCursor = null; state.taskNextCursor = null; state.taskPageHistory = [];
  loadTasks();
}

function recoverTaskState() {
  if (state.taskRecoveryPromise) return state.taskRecoveryPromise;
  const attempt = withTimeout(
    () => chrome.runtime.sendMessage({ type: 'recoverDownloadTasks' }),
    1500,
    t('timeoutTaskRecovery')
  );
  state.taskRecoveryPromise = attempt.catch(() => null).finally(() => {
    state.taskRecoveryPromise = null;
  });
  return state.taskRecoveryPromise;
}

async function refreshCurrentDownloadTask() {
  const jobId = state.downloadJobId;
  const record = await ImageCollectorDB.getDownload(jobId).catch(() => null);
  if (!record || state.downloadJobId !== jobId) return;
  state.retryImages = MediaCore.retryDescriptors(record);
  state.retryAsZip = record.kind === 'zip';
  state.retryOptions = record.options || null;
  updateRetryUI();
  updateDownloadProgress({ phase: record.phase, completed: record.completed, total: record.count, failed: record.failed, percent: record.percent, detail: record.error || `${taskStatusLabel(record.status)} · ${record.completed || 0}/${record.count || 0}` });
}

function scheduleTaskRefresh() {
  if (state.taskRefreshTimer || state.view !== 'tasks') return;
  state.taskRefreshTimer = setTimeout(() => {
    state.taskRefreshTimer = null;
    void loadTasks();
  }, 250);
}

function renderTasks() {
  if (!els.taskList) return;
  void updateViewTabsAvailability();
  els.taskList.replaceChildren();
  const records = state.taskRecords;
  els.taskSummary.textContent = `${state.taskTotal} ${t('taskCount')}`;
  const page = state.taskPageHistory.length + 1;
  document.querySelector('#taskPageSummary').textContent = t('taskPageSummary', { page, count: records.length, total: state.taskTotal });
  document.querySelector('#previousTaskPage').disabled = state.taskPageHistory.length === 0;
  document.querySelector('#nextTaskPage').disabled = !state.taskNextCursor;
  document.querySelector('.wb-task-pagination').hidden = page === 1 && !state.taskNextCursor;
  const failures = state.taskFilter === 'failed';
  document.querySelector('#taskReason').closest('label').hidden = !failures;
  els.retryAllTasks.hidden = els.exportFailureReport.hidden = !failures;
  els.taskEmpty.hidden = records.length !== 0;
  if (state.taskFilter !== 'all' && !records.length) {
    els.taskEmpty.querySelector('strong').textContent = WorkbenchUI.label(state.language, 'emptyTasks');
    els.taskEmpty.querySelector('span').textContent = '';
  } else {
    els.taskEmpty.querySelector('strong').textContent = t('taskEmpty');
    els.taskEmpty.querySelector('span').textContent = t('taskEmptyHint');
  }
  updateWorkbench();
  records.forEach((record) => {
    const item = document.createElement('article'); item.className = 'task-item'; item.dataset.taskId = record.id;
    const header = document.createElement('div'); header.className = 'task-item-header';
    const title = document.createElement('strong'); title.textContent = downloadTitle(record);
    const status = document.createElement('span'); status.className = `task-status ${record.status}`; status.textContent = taskStatusLabel(record.status);
    header.append(WorkbenchUI.icon(record.kind === 'zip' ? 'tasks' : 'page'), title, status);
    const progress = document.createElement('div'); progress.className = 'task-progress-track';
    const bar = document.createElement('span'); bar.style.width = `${Math.max(0, Math.min(100, record.percent || 0))}%`; progress.append(bar);
    const detail = document.createElement('div'); detail.className = 'task-detail'; detail.textContent = record.status === 'failed' && record.errorCode === 'timeout'
      ? t('requestTimeout') : record.detail || `${record.count || 0} ${t('items')}`;
    const footer = document.createElement('div'); footer.className = 'task-item-footer';
    const failedItems = failedItemsFor(record);
    let failureDetails = null;
    if (failedItems.length) {
      failureDetails = document.createElement('details'); failureDetails.className = 'task-failure-summary';
      const summary = document.createElement('summary'); summary.textContent = t('failureDetails', { count: failedItems.length });
      const list = document.createElement('div'); list.className = 'task-failure-list';
      failedItems.slice(0, 20).forEach((failure) => {
        const row = document.createElement('span');
        const code = document.createElement('strong'); code.textContent = String(failure.code || record.errorCode || 'unknown').toUpperCase();
        const message = document.createElement('span'); message.textContent = ' ' + failureMessageForUi(failure, record); message.title = failure.url || '';
        row.append(code, message); list.append(row);
        globalThis.CollectorWorkflows?.addRefreshAction(row, failure.image || record.images?.find((image) => image.url === failure.url), record);
      });
      if (failedItems.length > 20) {
        const more = document.createElement('span'); more.textContent = t('moreFailures', { count: failedItems.length - 20 }); list.append(more);
      }
      failureDetails.append(summary, list);
    }
    const time = document.createElement('span'); time.textContent = formatDateTime(record.updatedAt || record.createdAt);
    footer.append(time);
    globalThis.CollectorWorkflows?.addTaskRefreshAction(footer, record);
    if (['queued', 'running', 'paused'].includes(record.status) && record.jobId) {
      const pause = document.createElement('button'); pause.type = 'button'; pause.className = 'subtle-button'; pause.textContent = record.status === 'paused' ? t('resume') : t('pause'); pause.addEventListener('click', () => sendTaskAction(record, record.status === 'paused' ? 'resumeDownload' : 'pauseDownload'));
      const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'subtle-button danger'; cancel.textContent = t('cancel'); cancel.addEventListener('click', () => sendTaskAction(record, 'cancelDownload'));
      footer.append(pause, cancel);
    }
    if (['failed', 'partial'].includes(record.status) && failedItems.length) {
      const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'subtle-button'; retry.textContent = t('retry'); retry.addEventListener('click', () => retryTask(record));
      const copy = document.createElement('button'); copy.type = 'button'; copy.className = 'subtle-button'; copy.textContent = t('copyFailureUrls'); copy.addEventListener('click', () => copyFailureUrls(record));
      footer.append(retry, copy);
    }
    progress.hidden = record.status === 'completed';
    item.append(header, progress, detail);
    if (failureDetails) item.append(failureDetails);
    item.append(footer); els.taskList.append(item);
  });
}

function taskStatusLabel(status) {
  const labels = { queued: t('queued'), running: t('running'), paused: t('paused'), completed: t('completed'), started: t('submitted'), partial: t('partial'), failed: t('failed'), cancelled: t('cancelled') };
  return labels[status] || status;
}

function failedItemsFor(record) {
  return MediaCore.failureItems(record);
}

function failureMessageForUi(failure, record) {
  const code = failure?.code || record?.errorCode || '';
  if (code === 'service-worker-restarted') return t('serviceWorkerRestarted');
  if (code === 'timeout') return t('requestTimeout');
  const reason = MediaCore.failureReason(code);
  const hint = { login: 'failureHintLogin', access: 'failureHintAccess', expired: 'failureHintExpired', rate: 'failureHintRate', network: 'failureHintNetwork' }[reason];
  if (hint) return t(hint);
  return failure?.error || record?.error || t('unknownFailure');
}

function failureReportItemsFor(record) {
  const stored = failedItemsFor(record);
  if (stored.length) return stored;
  if (!['failed', 'partial'].includes(record?.status) || (!(Number(record?.failed) > 0) && !record?.error)) return [];
  return [{ url: '', error: record.error || t('unknownFailure'), code: record.errorCode || 'unknown', stage: record.kind === 'zip' ? 'read' : 'download' }];
}

async function retryTask(record) {
  const failed = failedItemsFor(record);
  if (!failed.length) { showToast(t('noFailedTasks')); return; }
  await downloadImages(MediaCore.retryDescriptors(record), record.kind === 'zip', { ...record.options, skipDownloaded: true });
}

async function copyFailureUrls(record) {
  const urls = [...new Set(failedItemsFor(record).map((item) => item.url).filter(Boolean))];
  if (!urls.length) { showToast(t('noFailedTasks')); return; }
  try {
    await navigator.clipboard.writeText(urls.join('\n'));
    showToast(t('failureUrlsCopied', { count: urls.length }), { kind: 'success' });
  } catch { showToast(t('copyFailed')); }
}

async function exportFailureReport() {
  const records = await filteredFailures(state.taskReason).catch(() => null);
  if (!records) { showToast(t('storageUnavailable')); return; }
  const failures = records.flatMap((record) => failureReportItemsFor(record).map((failure) => ({
    taskId: record.jobId || record.id || '', kind: record.kind || 'images', status: record.status || '',
    createdAt: record.createdAt || record.completedAt || 0, url: failure.url || '', stage: failure.stage || '',
    code: failure.code || record.errorCode || 'unknown', error: failure.error || record.error || ''
  })));
  if (!failures.length) { showToast(t('noFailureReport')); return; }
  downloadTextFile(JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), failures }, null, 2), 'image-collector-errors-' + dateStamp() + '.json', 'application/json');
  showToast(t('failureReportExported', { count: failures.length }), { kind: 'success' });
}

async function sendTaskAction(record, type) {
  try {
    await chrome.runtime.sendMessage({ type, jobId: record.jobId });
    await loadTasks();
  } catch { showToast(t('taskActionFailed')); }
}

async function retryAllTasks() {
  const records = await filteredFailures(state.taskReason).catch(() => null);
  if (!records) { showToast(t('storageUnavailable')); return; }
  const failed = records.filter((record) => failedItemsFor(record).length);
  if (!failed.length) { showToast(t('noFailedTasks')); return; }
  for (const record of failed) await retryTask(record);
  await loadTasks();
}

function previewCandidates(image, preferDisplay = false) {
  return MediaCore.candidates(image, preferDisplay);
}

const VIDEO_FORMATS = MediaCore.VIDEO_FORMATS;

function isVideoResult(image) {
  return MediaCore.mediaKind(image) === 'video';
}

// Player choice follows the file, including Live Photos encoded as MOV.
function isAnimatedVideoRecord(image) {
  return MediaCore.isVideoRecord(image);
}

const mediaLabels = {
  image: { type: 'imageType', download: 'downloadImage', favorite: 'favoriteImage', select: 'selectImage', task: 'imageDownload' },
  animated: { type: 'animated', download: 'downloadAnimated', favorite: 'favoriteAnimated', select: 'selectAnimated', task: 'animatedDownload' },
  video: { type: 'formatVideo', download: 'downloadVideo', favorite: 'favoriteVideo', select: 'selectVideo', task: 'videoDownload' }
};

function mediaText(image, action, values) {
  return t(mediaLabels[MediaCore.mediaKind(image)][action], values);
}

function downloadTitle(record) {
  const kind = MediaCore.downloadKind(record);
  const label = t(kind === 'zip' ? 'downloadZip' : kind === 'mixed' ? 'mixedDownload' : mediaLabels[kind].task);
  const saved = record.browserDownloads?.length === 1 && record.browserDownloads[0].filename;
  return saved ? label + ' · ' + saved : label;
}

function mediaTitle(image) {
  const alt = String(image.alt || '').trim();
  const kind = MediaCore.mediaKind(image);
  if (kind === 'image') return alt;
  const generated = MediaCore.isGeneratedMediaLabel(alt);
  return (!generated && alt) || (image.name && !MediaCore.isGeneratedMediaLabel(image.name) ? image.name : mediaText(image, 'type'));
}

function previewMedia(image) {
  return isAnimatedVideoRecord(image) ? els.previewVideo : els.previewImage;
}

function showPreviewUnavailable(container, image) {
  if (!container) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'thumbnail-retry';
  // Videos cannot be shown through a static <img>; say so explicitly instead
  // of the misleading generic "preview unavailable" copy.
  if (isAnimatedVideoRecord(image)) {
    button.replaceChildren(WorkbenchUI.icon('play'), document.createTextNode(mediaText(image, 'type')));
    button.classList.add('video-thumbnail-fallback');
    button.title = isVideoResult(image) ? t('videoThumbnailHint') : t('previewRetry');
  } else {
    button.textContent = t('previewUnavailable');
    button.title = t('previewRetry');
  }
  button.addEventListener('click', (event) => { event.stopPropagation(); openPreview(image); });
  container.replaceChildren(button);
  container.classList.add('thumbnail-unavailable');
}

function markAnimatedThumbnail(wrap, image) {
  const kind = MediaCore.mediaKind(image);
  if (kind !== 'image') wrap.dataset.mediaKind = kind;
}

// 视频卡片的缩略图必须用 <video>：静态 <img> 无法解码 mp4/webm，会一直显示
// “预览不可用”。这里统一创建缩略图元素，避免两处卡片渲染重复分支。
function createThumbnailElement(image) {
  if (isAnimatedVideoRecord(image)) {
    const video = document.createElement('video');
    video.className = 'thumbnail thumbnail-video';
    video.muted = true;
    video.defaultMuted = true;
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.preload = 'metadata';
    video.disablePictureInPicture = true;
    video.setAttribute('aria-label', mediaTitle(image));
    return video;
  }
  const thumbnail = document.createElement('img');
  thumbnail.className = 'thumbnail';
  thumbnail.alt = mediaTitle(image) || t('webImage');
  thumbnail.loading = 'lazy';
  return thumbnail;
}

// 首帧定位：给地址追加媒体片段，让浏览器直接渲染开头一帧作为封面。
function withFirstFrame(url) {
  if (!url) return url;
  return url.includes('#') ? url : `${url}#t=0.1`;
}

// 视频缩略图：只加载元数据并 seek 到首帧，成功后即为静态封面；
// m3u8/mpd 清单与防盗链拦截无法直接解码，退回「▶ 视频」占位。
async function loadVideoThumbnail(image, video, wrap) {
  if (image.posterUrl && /^https:\/\/pbs\.twimg\.(com|cn)\//i.test(image.posterUrl)) {
    const poster = new Image();
    poster.onload = () => {
      video.poster = poster.src;
      video.classList.add('thumbnail-video-ready');
    };
    poster.onerror = () => void loadVideoThumbnail({ ...image, posterUrl: '' }, video, wrap);
    poster.src = image.posterUrl;
    return;
  }
  await preparePreviewRequest(image);
  const candidates = previewCandidates(image, true)
    // Page-scoped blob:/data: URLs cannot be decoded from the side panel, and
    // manifests are playlists rather than media, so both are skipped.
    .filter((url) => !/^(?:blob|data):/i.test(String(url || '')))
    .filter((url) => !/\.(?:m3u8|mpd)(?:$|[?#])/i.test(String(url || '')));
  let index = 0;
  let settled = false;
  const fallback = () => {
    if (settled) return;
    settled = true;
    video.removeAttribute('src');
    video.hidden = true;
    showPreviewUnavailable(wrap, image);
  };
  const tryNext = () => {
    if (settled) return;
    if (index >= candidates.length) { fallback(); return; }
    video.src = withFirstFrame(candidates[index++]);
  };
  video.addEventListener('loadeddata', () => {
    if (settled) return;
    // Need a picture, not sound: audio-only renditions report a 0x0 video box.
    if (!video.videoWidth) { tryNext(); return; }
    settled = true;
    video.classList.add('thumbnail-video-ready');
    // Some containers start on a black frame; nudge forward so the poster is visible.
    try { if (!video.currentTime) video.currentTime = 0.1; } catch { /* live streams cannot seek */ }
  });
  video.addEventListener('error', tryNext);
  tryNext();
}

async function preparePreviewRequest(image) {
  try { await chrome.runtime.sendMessage({ type: 'prepareImageRequest', image }); }
  catch { /* Direct URLs and cached images still work if the worker is unavailable. */ }
}

async function loadThumbnailWithFallback(image, thumbnail, wrap) {
  if (thumbnail.tagName === 'VIDEO') {
    await loadVideoThumbnail(image, thumbnail, wrap);
    return;
  }
  await preparePreviewRequest(image);
  const candidates = previewCandidates(image, true);
  let candidateIndex = 0;
  let cacheAttempted = false;
  let objectUrl = '';
  const tryNext = () => {
    if (candidateIndex >= candidates.length) {
      if (cacheAttempted) {
        if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = ''; }
        thumbnail.hidden = true;
        showPreviewUnavailable(wrap, image);
        return;
      }
      cacheAttempted = true;
      ImageCollectorDB.getCachedImage(image.url).then((record) => {
        if (!record?.blob) {
          thumbnail.hidden = true;
          showPreviewUnavailable(wrap, image);
          return;
        }
        objectUrl = URL.createObjectURL(record.blob);
        thumbnail.hidden = false;
        thumbnail.src = objectUrl;
      }).catch(() => {
        thumbnail.hidden = true;
        showPreviewUnavailable(wrap, image);
      });
      return;
    }
    thumbnail.src = candidates[candidateIndex++];
  };
  thumbnail.addEventListener('error', tryNext);
  thumbnail.addEventListener('load', () => {
    if (!objectUrl) return;
    const loadedUrl = objectUrl;
    objectUrl = '';
    setTimeout(() => URL.revokeObjectURL(loadedUrl), 0);
  });
  tryNext();
}

function releasePreviewObjectUrl() {
  if (!state.previewObjectUrl) return;
  URL.revokeObjectURL(state.previewObjectUrl);
  state.previewObjectUrl = '';
}

function renderPreviewNavigation() {
  const total = state.previewList.length;
  const current = state.previewIndex >= 0 ? state.previewIndex + 1 : 0;
  if (els.previewPosition) els.previewPosition.textContent = t('previewPosition', { current, total });
  if (els.previewPrevious) els.previewPrevious.disabled = total < 2;
  if (els.previewNext) els.previewNext.disabled = total < 2;
}

function setPreviewTitle(image) {
  const filename = image.name || fileName(previewCandidates(image)[0]);
  const alt = mediaTitle(image);
  els.previewTitle.title = filename;
  els.previewTitle.textContent = alt || (/^[a-f0-9_-]{18,}\.\w+$/i.test(filename) ? t('preview') : filename);
}

function updatePreviewLabels(image) {
  setPreviewTitle(image);
  els.previewAnimatedBadge.hidden = MediaCore.mediaKind(image) === 'image';
  els.previewAnimatedBadge.textContent = mediaText(image, 'type');
  els.previewDownload.textContent = mediaText(image, 'download');
  els.previewImage.alt = mediaTitle(image) || t('imagePreview');
  els.previewVideo.setAttribute('aria-label', mediaTitle(image) || mediaText(image, 'type'));
  updatePreviewActions();
}

function updatePreviewContent(image) {
  const saved = state.libraryRecords.get(image.url);
  if (saved) image = { ...image, animated: image.animated ?? saved.animated, tags: saved.tags, collectionIds: saved.collectionIds };
  const primaryUrl = previewCandidates(image)[0];
  if (!primaryUrl) return false;
  const isVideo = isAnimatedVideoRecord(image);
  if (isVideoResult(image)) image = { ...image };
  state.preview = image;
  globalThis.CollectorWorkflows?.previewChanged(image);
  state.previewZoom = 1;
  els.previewVideo.pause();
  els.previewImage.hidden = isVideo;
  els.previewVideo.hidden = !isVideo;
  updatePreviewLabels(image);
  recentPreviewUrls.delete(image.url);
  recentPreviewUrls.add(image.url);
  if (recentPreviewUrls.size > 12) recentPreviewUrls.delete(recentPreviewUrls.values().next().value);
  document.querySelector('.preview-body').scrollTop = 0;
  document.querySelector('.preview-stage').scrollTo(0, 0);
  renderPreviewMetadata(image);
  renderPreviewDetails(image);
  updatePreviewZoom();
  renderPreviewNavigation();
  loadPreviewWithFallback(image);
  return true;
}

function renderPreviewMetadata(image) {
  els.previewMeta.textContent = (image.width && image.height ? image.width + ' × ' + image.height + 'px' : t('unknownSize')) + ' · ' + formatLabel(image.format) + (image.original ? ' · ' + t('original') : '');
}

function renderPreviewDetails(image) {
  if (!els.previewDetailsList) return;
  els.previewDetailsList.replaceChildren();
  const details = [[t('detailUrl'), image.preferredUrl || image.url], [t('detailSourceElement'), image.sourceElement || image.source], [t('detailIframe'), image.iframe ? t('detailYes') : t('detailNo')], [t('detailMime'), image.mime || image.format], [t('detailFileSize'), formatBytes(image.size || 0)], [t('detailCache'), image.cacheState || 'unknown'], [t('detailCollections'), (image.collectionIds || []).map((id) => state.collections.find((c) => c.id === id)?.name || id).join(', ') || t('detailUncategorized')], [t('detailContentHash'), image.contentHash || t('detailNotAnalyzed')], [t('detailPerceptualHash'), image.perceptualHash || t('detailNotAnalyzed')]];
  details.forEach(([label, value]) => { const dt = document.createElement('dt'); dt.textContent = label; const dd = document.createElement('dd'); dd.textContent = String(value || '—'); dd.title = String(value || ''); els.previewDetailsList.append(dt, dd); });
  if (els.previewCandidates) { els.previewCandidates.replaceChildren(); previewCandidates(image).concat(image.candidateUrls || []).filter((url, i, arr) => arr.indexOf(url) === i).forEach((url) => { const button = document.createElement('button'); button.type = 'button'; button.className = 'candidate-url'; button.textContent = url; button.title = url; button.addEventListener('click', () => copyText(url)); els.previewCandidates.append(button); }); }
  if (els.previewCollectionSelect) { els.previewCollectionSelect.replaceChildren(); const none = document.createElement('option'); none.value = ''; none.textContent = t('addToCollection'); els.previewCollectionSelect.append(none); state.collections.forEach((collection) => { const option = document.createElement('option'); option.value = collection.id; option.textContent = collection.name; els.previewCollectionSelect.append(option); }); }
}

async function copyText(value) { try { await navigator.clipboard.writeText(String(value || '')); showToast(t('copySuccess'), { kind: 'success' }); } catch { showToast(t('copyFailed')); } }
function copyPreviewCandidates() { if (state.preview) copyText(previewCandidates(state.preview).concat(state.preview.candidateUrls || []).filter((url, i, arr) => arr.indexOf(url) === i).join('\n')); }

function openPreviewFromList(image) {
  const list = state.view === 'history' ? recentPreviewItems() : state.view === 'library' ? state.libraryResults : state.filtered;
  state.previewList = list.some((item) => item.url === image.url) ? [...list] : [image, ...list];
  state.previewIndex = state.previewList.findIndex((item) => item.url === image.url);
  if (!updatePreviewContent(image)) return;
  previewReturnFocus = document.activeElement;
  previewReturnResource = image.url;
  updatePreviewActions();
  els.previewModal.hidden = false;
  syncModalPresentation();
  els.closePreview.focus();
}

function navigatePreview(delta) {
  if (els.previewModal.hidden || !state.previewList.length) return;
  const total = state.previewList.length;
  if (total < 2) return;
  const previous = state.previewIndex;
  state.previewIndex = (previous + delta + total) % total;
  if (!updatePreviewContent(state.previewList[state.previewIndex])) state.previewIndex = previous;
}

function showPreviewError(detail = '') {
  els.previewImage.hidden = true;
  els.previewVideo.hidden = true;
  els.previewVideo.pause();
  if (els.previewAnimatedBadge) els.previewAnimatedBadge.hidden = true;
  els.previewError.hidden = false;
  els.previewErrorText.textContent = t('previewUnavailable');
  if (els.previewErrorDetail) els.previewErrorDetail.textContent = detail || t('previewFailureHint');
}

async function loadPreviewFromCache(image, token, cacheKey = MediaCore.videoCacheKey(image)) {
  try {
    const record = await ImageCollectorDB.getCachedImage(cacheKey);
    if (token !== previewLoadToken) return false;
    if (!record?.blob) return false;
    releasePreviewObjectUrl();
    state.previewObjectUrl = URL.createObjectURL(record.blob);
    const media = previewMedia(image);
    if (media === els.previewVideo) media.onerror = () => {
      if (token === previewLoadToken) showPreviewError(t('previewUnavailable'));
    };
    media.src = state.previewObjectUrl;
    media.hidden = false;
    els.previewError.hidden = true;
    if (media === els.previewVideo) void media.play().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

let streamPreviewPort = null;
function stopStreamPreview() {
  streamPreviewPort?.disconnect();
  streamPreviewPort = null;
}

function prepareStreamPreview(image, token) {
  const port = chrome.runtime.connect({ name: 'stream-preview' });
  streamPreviewPort = port;
  port.onDisconnect.addListener(() => {
    if (token !== previewLoadToken || streamPreviewPort !== port) return;
    streamPreviewPort = null;
    els.retryPreview.disabled = false;
    showPreviewError(t('previewUnavailable'));
  });
  port.onMessage.addListener(async (result) => {
    if (token !== previewLoadToken || streamPreviewPort !== port) return;
    stopStreamPreview();
    els.retryPreview.disabled = false;
    if (result.ok && await loadPreviewFromCache(image, token, result.cacheKey)) return;
    if (token === previewLoadToken) showPreviewError(result.error || t('previewUnavailable'));
  });
  port.postMessage({ image: MediaCore.downloadDescriptor(image), language: state.language, videoMaxHeight: state.outputPreferences.videoMaxHeight });
}

async function loadPreviewWithFallback(image, options = {}) {
  stopStreamPreview();
  const candidates = image.preferredUrl && (image.requestedVideoHeight || image.preferredUrl !== image.url) && !image.youtubeId && MediaCore.isVideoRecord(image)
    ? [image.preferredUrl] : previewCandidates(image, Boolean(options.retry));
  const token = ++previewLoadToken;
  const isVideo = isAnimatedVideoRecord(image);
  const media = isVideo ? els.previewVideo : els.previewImage;
  const readyEvent = isVideo ? 'loadeddata' : 'load';
  let candidateIndex = 0;
  let cacheTried = false;
  let usingCachedPreview = false;
  let attemptToken = 0;
  let timeoutId = null;
  const clearPreviewTimeout = () => { if (timeoutId) { clearTimeout(timeoutId); timeoutId = null; } };
  releasePreviewObjectUrl();
  els.previewError.hidden = true;
  els.retryPreview.disabled = false;
  if (els.previewErrorDetail) els.previewErrorDetail.textContent = '';
  els.previewImage.onerror = null;
  els.previewImage.onload = null;
  els.previewVideo.onerror = null;
  els.previewVideo.onloadeddata = null;
  els.previewVideo.pause();
  els.previewVideo.removeAttribute('src');
  media.hidden = false;
  if (MediaCore.isStreamManifest(image)) {
    media.hidden = true;
    media.load();
    els.previewError.hidden = false;
    els.previewErrorText.textContent = t('youtubePreviewLoading');
    els.retryPreview.disabled = true;
    if (!options.retry && await loadPreviewFromCache(image, token)) {
      if (token === previewLoadToken) els.retryPreview.disabled = false;
      return;
    }
    if (token === previewLoadToken) prepareStreamPreview(image, token);
    return;
  }
  if (image.youtubeId) {
    // A detached src can leave its last decoded frame visible until load().
    media.hidden = true;
    media.load();
    els.previewError.hidden = false;
    els.previewErrorText.textContent = t('youtubePreviewLoading');
    els.retryPreview.disabled = true;
    if (!options.retry && await loadPreviewFromCache(image, token)) { els.retryPreview.disabled = false; return; }
    if (token !== previewLoadToken) return;
    const cached = await requestImageCache(image);
    if (token !== previewLoadToken) return;
    els.retryPreview.disabled = false;
    if (cached?.ok && await loadPreviewFromCache(image, token)) return;
    if (token === previewLoadToken) showPreviewError(cached?.error || t('previewFailureHint', {count:0}));
    return;
  }
  await preparePreviewRequest(image);
  if (token !== previewLoadToken) return;
  const startMedia = (url) => {
    const currentAttempt = ++attemptToken;
    media.src = url;
    if (isVideo) void media.play().catch(() => {});
    timeoutId = setTimeout(() => {
      if (token === previewLoadToken && currentAttempt === attemptToken) void handleFailure();
    }, isVideo ? 12000 : 6000);
  };
  const handleFailure = async () => {
    if (token !== previewLoadToken) return;
    clearPreviewTimeout();
    if (candidateIndex < candidates.length) {
      startMedia(candidates[candidateIndex++]);
      return;
    }
    if (!cacheTried) {
      cacheTried = true;
      usingCachedPreview = true;
      if (await loadPreviewFromCache(image, token)) return;
      await requestImageCache(image);
      if (token !== previewLoadToken) return;
      if (await loadPreviewFromCache(image, token)) return;
    }
    // Display failures can be temporary (403, offline, timeout); never make
    // these records eligible for destructive "clear invalid" cleanup.
    if (token === previewLoadToken) showPreviewError(t('previewFailureHint', { count: candidates.length }));
  };
  media.onerror = handleFailure;
  media[readyEvent === 'loadeddata' ? 'onloadeddata' : 'onload'] = () => {
    if (token !== previewLoadToken) return;
    // Audio-only renditions decode with a 0x0 video box: no picture to show.
    if (isVideo && !media.videoWidth) { void handleFailure(); return; }
    clearPreviewTimeout();
    attemptToken += 1;
    media.hidden = false;
    els.previewError.hidden = true;
    if (isVideo) void media.play().catch(() => {});
    updatePreviewZoom();
    if (!usingCachedPreview) void requestImageCache(image);
  };
  if (candidates.length) startMedia(candidates[candidateIndex++]);
  else if (!(await loadPreviewFromCache(image, token)) && token === previewLoadToken) showPreviewError(t('previewFailureHint', { count: 0 }));
}

function openPreview(image) {
  return openPreviewFromList(image);
}

function closePreview() {
  globalThis.CollectorWorkflows?.stopQuality();
  previewLoadToken += 1;
  stopStreamPreview();
  releasePreviewObjectUrl();
  els.previewModal.hidden = true;
  syncModalPresentation();
  els.previewImage.removeAttribute('src');
  els.previewImage.hidden = false;
  els.previewImage.onerror = null;
  els.previewImage.onload = null;
  els.previewVideo.pause();
  els.previewVideo.removeAttribute('src');
  els.previewVideo.hidden = true;
  els.previewVideo.onerror = null;
  els.previewVideo.onloadeddata = null;
  if (els.previewAnimatedBadge) els.previewAnimatedBadge.hidden = true;
  els.previewError.hidden = true;
  if (els.previewErrorDetail) els.previewErrorDetail.textContent = '';
  const lastUrl = state.preview?.url;
  document.querySelector('.wb-preview-details').open = false;
  state.preview = null;
  state.previewList = [];
  state.previewIndex = -1;
  renderPreviewNavigation();
  restorePreviewPosition(lastUrl);
  previewReturnFocus = null; previewReturnResource = null;
}

function requestImageCache(image) {
  if (!image?.url) return Promise.resolve(null);
  try {
    return Promise.resolve(chrome.runtime.sendMessage({ type: 'cacheImage', image })).catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

function changePreviewZoom(delta) {
  state.previewZoom = Math.max(.25, Math.min(4, state.previewZoom + delta));
  updatePreviewZoom();
}

function updatePreviewZoom() {
  if (!state.preview) return;
  const media = previewMedia(state.preview);
  const stage = media.closest('.preview-stage');
  const width = media.naturalWidth || media.videoWidth;
  const height = media.naturalHeight || media.videoHeight;
  if (state.previewZoom === 1 || !width || !height) {
    media.style.removeProperty('width');
    media.style.removeProperty('height');
    media.classList.remove('zoomed');
  } else {
    // Size the scrollable box itself so the top and left edges stay reachable.
    const scale = Math.min(stage.clientWidth / width, stage.clientHeight / height, 1) * state.previewZoom;
    media.style.width = width * scale + 'px';
    media.style.height = height * scale + 'px';
    media.classList.add('zoomed');
  }
  els.zoomValue.textContent = `${Math.round(state.previewZoom * 100)}%`;
  els.zoomReset.setAttribute('aria-label', els.zoomValue.textContent + ' · ' + t('reset'));
}

async function copyPreviewUrl() {
  const url = previewCandidates(state.preview)[0];
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    showToast(t('copied'), { kind: 'success' });
  } catch { showToast(t('copyFailed')); }
}

function renderHistory(scans, downloads) {
  els.scanHistory.replaceChildren();
  els.downloadHistory.replaceChildren();
  state.historyScans = new Map(scans.map((scan) => [scan.id, scan]));
  void updateViewTabsAvailability();
  let scanDate = '';
  let downloadDate = '';
  scans.forEach((scan) => {
    scanDate = appendHistoryDate(els.scanHistory, scan.createdAt, scanDate);
    const pages = historyPages(scan);
    const item = document.createElement('article'); item.className = 'history-item';
    const icon = document.createElement('span'); icon.className = 'history-item-icon'; icon.replaceChildren(WorkbenchUI.icon('search'));
    const copy = document.createElement('div'); copy.className = 'history-item-copy';
    const title = document.createElement('strong'); title.textContent = scan.pageTitle || scan.siteHost || t('unnamedPage'); title.title = scan.pageUrl || pages.map((page) => page.pageUrl).filter(Boolean).join('\n');
    const delta = [
      t('historyNew', { count: scan.newCount || 0 }),
      t('historyChanged', { count: scan.changedCount || 0 }),
      t('historyRemoved', { count: scan.removedCount || 0 })
    ].join(' · ');
    const detail = document.createElement('span'); detail.textContent = `${formatDateTime(scan.createdAt)} · ${t('historyPages', { count: pages.length })} · ${t('imageCount', { count: scan.count || 0 })} · ${delta}`;
    copy.append(title, detail);
    const actions = document.createElement('div'); actions.className = 'history-item-actions';
    [['restore', t('historyRestore')], ['open', t('historyOpen')], ['rescan', t('historyRescan')], ['download', t('historyDownload')], ['zip', t('historyZip')]].forEach(([action, label]) => {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'subtle-button'; button.dataset.historyAction = action; button.dataset.scanId = scan.id; button.textContent = label; button.title = label;
      actions.append(button);
    });
    const more = document.createElement('details');
    more.className = 'history-options';
    const summary = document.createElement('summary');
    summary.textContent = WorkbenchUI.label(state.language, 'historyActions');
    more.append(summary, actions);
    item.append(icon, copy, more); els.scanHistory.append(item);
  });
  downloads.forEach((download) => {
    downloadDate = appendHistoryDate(els.downloadHistory, download.createdAt, downloadDate);
    const item = document.createElement('div'); item.className = 'history-item';
    const icon = document.createElement('span'); icon.className = 'history-item-icon'; icon.replaceChildren(WorkbenchUI.icon('tasks'));
    const copy = document.createElement('div'); copy.className = 'history-item-copy';
    const title = document.createElement('strong'); title.textContent = downloadTitle(download);
    const status = download.status === 'cancelled' ? t('cancelled') : download.status === 'failed' ? t('failed') : download.status === 'partial' ? t('partialFailed', { count: download.failed }) : t('submitted');
    const detail = document.createElement('span'); detail.textContent = `${formatDateTime(download.createdAt)} · ${t('itemCount', { count: download.count })} · ${status}${download.error ? ` · ${download.error}` : ''}`;
    copy.append(title, detail); item.append(icon, copy); els.downloadHistory.append(item);
  });
  renderRecentPreviews();
  els.historyEmpty.hidden = scans.length !== 0 || downloads.length !== 0 || !document.querySelector('#recentBlock').hidden;
}

function formatDateTime(timestamp) {
  if (!timestamp) return t('unknownTime');
  return new Date(timestamp).toLocaleString(state.language === 'en' ? 'en-US' : 'zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function scanImageSignature(image) {
  // File size and MIME are fetched after discovery and are not part of the
  // page's visual identity. Keeping them out of the signature lets a later
  // scan reuse metadata instead of issuing the same HEAD requests again.
  return [image?.url || '', image?.displayUrl || '', image?.width || 0, image?.height || 0, image?.format || '', image?.source || '', image?.original ? 1 : 0].join('|');
}

function scanSignatureMap(pages) {
  const signatures = new Map();
  (Array.isArray(pages) ? pages : []).forEach((page) => {
    Object.entries(page?.signatures || {}).forEach(([url, signature]) => signatures.set(url, signature));
  });
  return signatures;
}

function scanReusableUrls(currentPages, previousScan) {
  const current = scanSignatureMap(currentPages);
  const previousPages = Array.isArray(previousScan?.pages) && previousScan.pages.length
    ? previousScan.pages
    : (previousScan ? [{ signatures: {}, imageIds: previousScan.imageIds || [] }] : []);
  const previous = scanSignatureMap(previousPages);
  return new Set([...current.entries()]
    .filter(([url, signature]) => previous.has(url) && previous.get(url) !== null && previous.get(url) === signature)
    .map(([url]) => url));
}

function scanPageDelta(currentPages, previousScan) {
  const current = scanSignatureMap(currentPages);
  const previous = new Map();
  const pages = Array.isArray(previousScan?.pages) && previousScan.pages.length ? previousScan.pages : (previousScan ? [{ imageIds: previousScan.imageIds || [], signatures: {} }] : []);
  pages.forEach((page) => {
    Object.entries(page.signatures || {}).forEach(([url, signature]) => previous.set(url, signature));
    // Scans saved before page signatures were introduced still have imageIds.
    // Treat those URLs as known, but do not report them as changed because
    // there is no historical signature to compare with.
    (Array.isArray(page.imageIds) ? page.imageIds : []).forEach((url) => {
      if (url && !previous.has(url)) previous.set(url, null);
    });
  });
  const previousIds = [...previous.keys()];
  const newCount = [...current.keys()].filter((url) => !previous.has(url)).length;
  const changedCount = [...current.keys()].filter((url) => previous.has(url) && previous.get(url) !== null && current.get(url) !== previous.get(url)).length;
  const removedCount = previousIds.filter((url) => !current.has(url)).length;
  return { newCount, changedCount, removedCount };
}

function pageSummaryForTabs(tabs) {
  const list = Array.isArray(tabs) ? tabs : [];
  if (list.length <= 1) {
    const tab = list[0];
    return { title: tab?.title || t('currentPage'), url: tab?.url || '', icon: getDomainLetter(tab?.url) };
  }
  return {
    title: t('multiPageResultTitle', { count: list.length }),
    url: list.map((tab) => tab.title || tab.url || t('unnamedPage')).join(' · '),
    icon: String(list.length)
  };
}

async function scanOneTab(tab, scanId, quiet, pageIndex, extra = {}) {
  const results = await withTimeout(
    async () => {
      const target = { tabId: tab.id, allFrames: true };
      let youtubeVideos = [];
      if (YouTubeCore.videoId(tab.url)) {
        const response = await chrome.runtime.sendMessage({ type: 'resolveYouTubeVideo', pageUrl: tab.url, language: state.language });
        if (response?.ok) youtubeVideos = response.videos;
        else if (!quiet) showToast(response?.error || t('scanFailed'));
      }
      if (/^https:\/\/(?:[\w-]+\.)*(?:x|twitter)\.com\//i.test(tab.url || '')) {
        // Reconnect already-open tabs after extension updates. Both scripts are idempotent.
        const top = { tabId: tab.id };
        try {
          await chrome.scripting.executeScript({ target: top, files: ['x-media-core.js', 'x-media-bridge.js'] });
          await chrome.scripting.executeScript({ target: top, world: 'MAIN', files: ['x-media-core.js', 'x-media-observer.js'] });
        } catch { /* Fall back to the regular DOM and resource scan. */ }
      }
      await chrome.scripting.executeScript({ target, files: ['media-core.js'] });
      return chrome.scripting.executeScript({ target, func: collectPageImages, args: [{ limit: state.scanLimit, autoScroll: state.autoScroll && (!quiet || extra.continueScan), language: state.language, fast: !quiet, timeLimitMs: quiet ? 15000 : 5000, scanRules: state.scanRules, siteAdapters: state.siteAdapters, pageUrl: tab.url || '', youtubeVideos, ...extra }] });
    },
    quiet ? 30000 : 15000,
    t('scanTimeout')
  );
  const images = [];
  let duplicateCount = 0;
  let skipped = 0;
  let partial = false;
  const reasons = new Set();
  for (const result of results || []) {
    const payload = result?.result || {};
    for (const reason of payload.reasons || []) reasons.add(reason);
    const rawImages = Array.isArray(payload) ? payload : payload.images || [];
    duplicateCount += Array.isArray(payload) ? 0 : Number(payload.duplicateCount || 0);
    skipped += Array.isArray(payload) ? 0 : Number(payload.skipped || 0);
    partial = partial || Boolean(!Array.isArray(payload) && payload.partial);
    rawImages.forEach((image) => images.push({ ...image, pageUrl: tab.url || '', pageTitle: tab.title || '', tabId: tab.id, pageIndex }));
  }
  const scoped = images.filter(image => image.xPostMedia && !image.iframe);
  return { tabId: tab.id, pageUrl: tab.url || '', pageTitle: tab.title || '', images: scoped.length ? scoped : images, duplicateCount, skipped, partial, reasons: [...reasons] };
}

async function scanPage(options = {}) {
  const quiet = Boolean(options?.quiet);
  if (!quiet || options.continueScan) {
    clearTimeout(state.dynamicScanTimer);
    state.dynamicScanTimer = null;
    state.dynamicScanPasses = options.continueScan ? 2 : 0;
  }
  const scanId = ++state.scanId;
  state.incrementalScan = quiet ? scanId : null;
  state.sniffedVideos = [];
  state.sniffLoading = false;
  renderVideoSniffPanel();
  if (!quiet) setLoading(true, 'readingPage');
  els.refresh.disabled = true;
  setScanStatusText(quiet ? t('updating') : t('scanningStatus'), 'active');
  els.error.hidden = true;
  const previousSelectedUrls = new Set(selectedImages().map((image) => image.url));
  const previousImageUrls = new Set(state.images.map((image) => image.url));
  if (!quiet) {
    state.images = [];
    state.dimensionFiltered = [];
    state.filtered = [];
    state.format = 'all';
    state.source = 'all';
    state.selected.clear();
    state.duplicateCount = 0;
    state.pageRecords = [];
    state.scanStats = { discovered: 0, duplicates: 0, skipped: 0, dimensionsChecked: 0, dimensionsFailed: 0, metadataReused: 0, metadataTruncated: 0, partial: false };
    state.retryImages = [];
    updateRetryUI();
    renderFormatTabs();
    renderSourceTabs();
    render();
  }
  try {
    const tabs = Array.isArray(options?.tabs) && options.tabs.length ? options.tabs : await getTabsForScan(options?.scope || state.tabScope);
    if (scanId !== state.scanId) return;
    state.tabId = tabs.find((tab) => tab.active)?.id || tabs[0]?.id || null;
    state.pageScopeDirty = false;
    const summary = pageSummaryForTabs(tabs);
    els.pageTitle.textContent = summary.title;
    els.pageUrl.textContent = summary.url;
    setPageIcon(summary.icon, summary.url);
    const previousScan = !quiet && ImageCollectorDB.findLatestScanForPages
      ? await ImageCollectorDB.findLatestScanForPages(tabs.map((tab) => tab.url))
      : null;
    const samePages = quiet && tabs.length === state.pageRecords.length && tabs.every((tab, index) =>
      state.pageRecords[index].tabId === tab.id && state.pageRecords[index].pageUrl === tab.url);
    const reasons = new Set();
    const pageResults = [];
    let duplicateCount = 0;
    let skippedCount = 0;
    let partialScan = false;
    for (const [index, tab] of tabs.entries()) {
      if (scanId !== state.scanId) return;
      if (!tabCanBeScanned(tab)) {
        skippedCount += 1;
        partialScan = true;
        pageResults.push({ tabId: tab.id, pageUrl: tab.url || '', pageTitle: tab.title || '', images: [], error: t('protectedPage') });
        continue;
      }
      setScanStatusText(tabs.length > 1 ? t('scanningTab', { current: index + 1, total: tabs.length }) : (quiet ? t('updating') : t('scanningStatus')), 'active');
      if (!quiet) setScanPhase('discoveringImages');
      try {
        const extra = options.continueScan && samePages ? {
          continueScan: true, known: state.images.filter((item) => item.tabId === tab.id || item.tabIds?.includes(tab.id)).map((item) => item.url)
        } : {};
        const result = await scanOneTab(tab, scanId, quiet, index, extra);
        if (scanId !== state.scanId) return;
        result.images = state.weiboVideos.filter(tab.id, tab.url, result.images);
        for (const reason of result.reasons) reasons.add(reason);
        pageResults.push(result);
        duplicateCount += result.duplicateCount;
        skippedCount += result.skipped;
        partialScan = partialScan || result.partial;
      } catch (error) {
        partialScan = true;
        skippedCount += 1;
        pageResults.push({ tabId: tab.id, pageUrl: tab.url || '', pageTitle: tab.title || '', images: [], error: error.message || t('scanFailed') });
      }
    }
    if (scanId !== state.scanId) return;
    const merged = new Map();
    for (const page of pageResults) {
      for (const image of page.images || []) {
        const existing = merged.get(image.url);
        if (existing) {
          duplicateCount += 1;
          existing.pageUrls = [...new Set([...(existing.pageUrls || []), image.pageUrl].filter(Boolean))];
          existing.pageTitles = [...new Set([...(existing.pageTitles || []), image.pageTitle].filter(Boolean))];
          existing.tabIds = [...new Set([...(existing.tabIds || []), image.tabId].filter(Boolean))];
          if (Boolean(image.original) && !Boolean(existing.original)) merged.set(image.url, { ...existing, ...image, pageUrls: existing.pageUrls, pageTitles: existing.pageTitles, tabIds: existing.tabIds });
        } else {
          merged.set(image.url, { ...image, pageUrls: image.pageUrl ? [image.pageUrl] : [], pageTitles: image.pageTitle ? [image.pageTitle] : [], tabIds: image.tabId ? [image.tabId] : [] });
        }
      }
    }
    if (pageResults.some((page) => page.error)) reasons.add('unavailable');
    if (samePages && !options.continueScan && state.scanStats.reasons?.length) {
      for (const reason of state.scanStats.reasons) reasons.add(reason);
      partialScan = true;
    }
    state.duplicateCount = partialScan ? Math.max(state.duplicateCount, duplicateCount) : duplicateCount;
    state.scanStats = { ...state.scanStats, discovered: merged.size, duplicates: state.duplicateCount, skipped: skippedCount, partial: partialScan, reasons: [...reasons] };
    const discovered = [...merged.values()].map((image, index) => ({ ...image, animated: image.animated ?? state.libraryRecords.get(image.url)?.animated, format: image.format || 'other', id: `${index}-${image.url}`, index }));
    if (samePages) {
      // Drop provisional DOM and network hits once X resolves the actual post.
      const resolved = new Set(discovered.filter(image => image.xPostMedia).map(image => image.tabId));
      const combined = new Map(state.images.filter(image => !resolved.has(image.tabId) || image.xPostMedia ||
        image.tabIds?.some(id => !resolved.has(id))).map(image => [image.url, image]));
      discovered.forEach((image) => {
        const previous = combined.get(image.url);
        combined.set(image.url, previous ? { ...previous, ...image, id: previous.id, index: previous.index } : image);
      });
      state.images = [...combined.values()];
      const cap = Math.max(previousImageUrls.size, state.scanLimit * tabs.length);
      if (!options.continueScan && state.scanLimit && state.images.length > cap) {
        state.images = state.images.slice(0, cap);
        state.scanStats.partial = true;
        state.scanStats.reasons = [...new Set([...reasons, 'limit'])];
      }
      state.scanStats.discovered = state.images.length;
    } else {
      state.images = discovered;
    }
    if (samePages) {
      for (const page of pageResults) {
        page.images = state.images.filter((item) => item.tabId === page.tabId || item.tabIds?.includes(page.tabId));
      }
    }
    state.pageRecords = pageResults.map((page) => ({
      tabId: page.tabId, pageUrl: page.pageUrl, pageTitle: page.pageTitle,
      imageIds: (page.images || []).map((image) => image.url).filter(Boolean),
      signatures: Object.fromEntries((page.images || []).filter((image) => image.url).map((image) => [image.url, scanImageSignature(image)])),
      count: (page.images || []).length, error: page.error || ''
    }));
    const delta = scanPageDelta(state.pageRecords, previousScan);
    const reusableUrls = scanReusableUrls(state.pageRecords, previousScan);
    state.lastScan = { ...delta, previousId: previousScan?.id || '', scope: state.tabScope };
    const newImageCount = quiet ? discovered.filter((image) => !previousImageUrls.has(image.url)).length : delta.newCount;
    if (samePages) {
      previousSelectedUrls.clear();
      for (const image of state.images) if (state.selected.has(image.id)) previousSelectedUrls.add(image.url);
    }
    state.selected.clear();
    state.images.forEach((image) => { if (previousSelectedUrls.has(image.url)) state.selected.add(image.id); });
    await loadSniffedVideos(tabs.filter(tabCanBeScanned));
    if (scanId !== state.scanId) return;
    updateScanStatus();
    updateRangeLimits();
    applyFilters();
    if (!quiet) setScanPhase('readingDimensions');
    await loadImageMetadata(scanId, { previousScan, reusableUrls });
    // 3.6.0: box and attribute dimensions are replaced by the image's own size so
    // size filters and the details panel do not report a value never measured.
    await resolveUnresolvedDimensions(scanId);
    if (scanId !== state.scanId) return;
    if (samePages && options.continueScan && discovered.length) await ImageCollectorDB.upsertImages(discovered);
    if (!quiet) await persistScanRecord(scanId, { tabs, delta, previousScan, reusableUrls });
    if (newImageCount > 0 && (quiet || options.continueScan) && !galleryTrigger && els.previewModal.hidden && els.batchActionModal.hidden) showToast(t('newImagesFound', { count: newImageCount }), { kind: 'success' });
  } catch (error) {
    if (scanId !== state.scanId) return;
    if (!quiet) {
      state.images = [];
      state.dimensionFiltered = [];
      state.filtered = [];
      state.selected.clear();
      state.scanStats.partial = true;
      updateScanStats();
      render();
      els.error.hidden = false;
      els.error.textContent = `${t('scanFailedPrefix')}${describeError(error, 'pageAccessError')}`;
    }
    if (!quiet) setScanStatusText(t('scanFailed'), 'failed');
    else updateScanStatus();
  } finally {
    if (scanId === state.scanId) {
      setLoading(false);
      els.refresh.disabled = false;
      if (!quiet) updateScanStatus();
      render();
      state.incrementalScan = null;
      updateScanStats();
      scheduleDynamicRescan();
    }
  }
}

function scheduleDynamicRescan() {
  if (state.dynamicScanPasses >= 2 || state.dynamicScanTimer) return;
  const delay = state.dynamicScanPasses === 0 ? 1200 : 3000;
  state.dynamicScanPasses += 1;
  state.dynamicScanTimer = setTimeout(() => {
    state.dynamicScanTimer = null;
    scanPage({ quiet: true });
  }, delay);
}

function siteHostMatches(pattern, pageUrl) {
  let hostname = '';
  try { hostname = new URL(pageUrl).hostname.toLowerCase(); } catch { return false; }
  const normalized = String(pattern || '').toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  if (!normalized) return false;
  if (normalized.startsWith('*.')) return hostname === normalized.slice(2) || hostname.endsWith('.' + normalized.slice(2));
  return hostname === normalized || hostname.endsWith('.' + normalized);
}

async function archiveImagesBySiteAdapters(images, pageUrl) {
  const matchedAdapters = state.siteAdapters.filter((adapter) => siteHostMatches(adapter.hostPattern, pageUrl) && (adapter.collectionId || adapter.collectionName));
  if (!matchedAdapters.length || !images.length) return;
  let availableCollections = state.collections;
  if (!availableCollections.length) {
    try { availableCollections = await ImageCollectorDB.listCollections(); } catch { availableCollections = []; }
  }
  const collectionIds = [];
  for (const adapter of matchedAdapters) {
    if (adapter.collectionId && availableCollections.some((collection) => collection.id === adapter.collectionId)) {
      collectionIds.push(adapter.collectionId);
      continue;
    }
    if (!adapter.collectionName) continue;
    try {
      const collections = availableCollections;
      const existing = collections.find((collection) => collection.name.toLowerCase() === adapter.collectionName.toLowerCase());
      const collection = existing || await ImageCollectorDB.createCollection(adapter.collectionName);
      if (collection?.id) {
        adapter.collectionId = collection.id;
        availableCollections = [...availableCollections.filter((entry) => entry.id !== collection.id), collection];
        collectionIds.push(collection.id);
      }
    } catch {
      // A missing local collection should not interrupt scanning.
    }
  }
  const adapterIdSet = new Set(matchedAdapters.map((adapter) => adapter.id));
  const urls = images.filter((image) => (image.adapterIds || []).some((id) => adapterIdSet.has(id))).map((image) => image.url).filter(Boolean);
  if (!collectionIds.length || !urls.length) return;
  state.collections = availableCollections;
  try {
    await ImageCollectorDB.bulkUpdateImages(urls, (record) => ({ collectionIds: [...new Set([...(record.collectionIds || []), ...collectionIds])] }));
    if (state.syncSettings) await saveRuleConfiguration();
  } catch {
    // Auto-archiving is an enhancement and must never make scanning fail.
  }
}

// File size / MIME inspection costs one HEAD request per image, so it is capped.
// The cap must cover every scan-limit choice (200 / 500 / 1000) instead of
// silently stopping at 300; keep it in sync with service-worker.js.
const MAX_METADATA_INSPECTIONS = 1000;
// Loading an image to read its natural size costs one request per unresolved entry.
// Bounded like the metadata probe so a page full of backgrounds cannot run away.
const DIMENSION_RESOLVE_BUDGET_MS = 15000;
const DIMENSION_REQUEST_TIMEOUT_MS = 8000;

async function loadImageMetadata(scanId, options = {}) {
  const images = state.images.slice(0, MAX_METADATA_INSPECTIONS);
  state.scanStats.metadataTruncated = Math.max(0, state.images.length - images.length);
  if (!images.length) {
    updateScanStats();
    return;
  }
  const reusableUrls = options.reusableUrls instanceof Set ? options.reusableUrls : new Set();
  const reusableMetadata = new Map();
  if (reusableUrls.size && options.previousScan?.id && ImageCollectorDB.getScanImages) {
    try {
      const previousImages = await ImageCollectorDB.getScanImages(options.previousScan.id);
      previousImages.forEach((image) => {
        if (reusableUrls.has(image.url) && Number(image.size) > 0 && image.mime) reusableMetadata.set(image.url, image);
      });
    } catch {
      // A missing history record only means those URLs need fresh inspection.
    }
  }
  const imagesToInspect = images.filter((image) => !reusableMetadata.has(image.url));
  reusableMetadata.forEach((previous, url) => {
    const image = images.find((item) => item.url === url);
    if (!image) return;
    image.size = Number(previous.size) || 0;
    image.mime = previous.mime || '';
    if (previous.animated) image.animated = true;
  });
  state.scanStats.metadataReused = reusableMetadata.size;
  try {
    let items = [];
    let failedProbes = 0;
    let skippedProbes = 0;
    if (imagesToInspect.length) {
      const response = await withTimeout(
        () => chrome.runtime.sendMessage({ type: 'inspectImages', images: imagesToInspect }),
        30000,
        t('metadataTimeout')
      );
      if (scanId !== state.scanId || !Array.isArray(response?.items)) return;
      items = response.items;
      failedProbes = Number(response.failed) || 0;
      skippedProbes = Number(response.skipped) || 0;
    }
    const metadata = new Map(items.map((item) => [item.url, item]));
    state.scanStats.dimensionsChecked = reusableMetadata.size + items.length;
    state.images.forEach((image) => {
      const item = metadata.get(image.url);
      if (!item) return;
      image.size = Number(item.size) || 0;
      image.mime = item.mime || '';
    });
    // Probed-and-failed is not the same as never-probed: only the former is a
    // server-side refusal, while the latter is a budget limit the user can retry.
    state.scanStats.dimensionsFailed = failedProbes;
    state.scanStats.dimensionsSkipped = skippedProbes;
    state.metadataIncomplete = failedProbes + skippedProbes > 0;
    updateRangeLimits();
    applyFilters();
    try {
      await ImageCollectorDB.upsertImages(imagesToInspect);
      await refreshLibraryData();
    } catch {
      // Metadata persistence is optional and must not affect the image grid.
    }
  } catch {
    state.scanStats.dimensionsChecked = reusableMetadata.size;
    state.scanStats.dimensionsFailed = imagesToInspect.length;
    state.scanStats.dimensionsSkipped = 0;
    state.scanStats.partial = true;
    state.metadataIncomplete = imagesToInspect.length > 0;
    // Metadata is optional; image discovery should remain usable when HEAD is blocked.
  }
  updateScanStats();
}

// 3.5.0: metadata can be missing for two different reasons — the server refused the
// probe, or the budget cut it off. Both used to be invisible; the retry is what makes
// the second one recoverable without rescanning the page.
function updateMetadataNotice() {
  if (!els.retryMetadata) return;
  const stats = state.scanStats || {};
  const skipped = Number(stats.dimensionsSkipped) || 0;
  const failed = Number(stats.dimensionsFailed) || 0;
  const pending = skipped + failed;
  if (!state.metadataIncomplete || !pending) {
    els.retryMetadata.hidden = true;
    return;
  }
  els.retryMetadata.hidden = false;
  const reason = skipped && !failed ? t('metadataSkippedNotice', { count: pending }) : t('metadataFailedNotice', { count: pending });
  els.retryMetadata.textContent = `${reason} · ${t('metadataRetryAction')}`;
}

async function retryMissingMetadata() {
  const missing = state.images.filter((image) => !image.size && !image.mime).slice(0, MAX_METADATA_INSPECTIONS);
  if (!missing.length) {
    state.metadataIncomplete = false;
    updateMetadataNotice();
    return;
  }
  const button = els.retryMetadata;
  if (button) button.disabled = true;
  try {
    const response = await withTimeout(
      () => chrome.runtime.sendMessage({ type: 'inspectImages', images: missing }),
      30000,
      t('metadataTimeout')
    );
    const items = Array.isArray(response?.items) ? response.items : [];
    const metadata = new Map(items.map((item) => [item.url, item]));
    state.images.forEach((image) => {
      const item = metadata.get(image.url);
      if (!item) return;
      image.size = Number(item.size) || 0;
      image.mime = item.mime || '';
    });
    const stillFailed = Number(response?.failed) || 0;
    const stillSkipped = Number(response?.skipped) || 0;
    state.scanStats.dimensionsChecked = (Number(state.scanStats.dimensionsChecked) || 0) + items.length;
    state.scanStats.dimensionsFailed = stillFailed;
    state.scanStats.dimensionsSkipped = stillSkipped;
    state.metadataIncomplete = stillFailed + stillSkipped > 0;
    updateRangeLimits();
    applyFilters();
    updateScanStats();
    updateMetadataNotice();
    showToast(t(items.length ? 'metadataRetryDone' : 'metadataRetryFailed', { count: items.length }), { kind: items.length ? 'success' : 'info' });
  } catch {
    showToast(t('metadataRetryFailed', { count: 0 }));
  } finally {
    if (button) button.disabled = false;
  }
}

// 3.6.0: replace box/attribute dimensions with the image's own size. Entries whose
// image cannot be loaded keep an empty size rather than a wrong one, so size filters
// and the details panel never report a value that was never measured.
async function resolveUnresolvedDimensions(scanId) {
  const pending = state.images.filter((image) => image.dimensionsResolved === false).slice(0, MAX_METADATA_INSPECTIONS);
  if (!pending.length) return;
  const deadline = Date.now() + DIMENSION_RESOLVE_BUDGET_MS;
  const measure = (url) => new Promise((resolve) => {
    if (Date.now() >= deadline) { resolve(null); return; }
    const probe = new Image();
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      probe.onload = null;
      probe.onerror = null;
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), DIMENSION_REQUEST_TIMEOUT_MS);
    probe.onload = () => finish({ width: probe.naturalWidth, height: probe.naturalHeight });
    probe.onerror = () => finish(null);
    probe.src = url;
  });
  let index = 0;
  for (; index < pending.length && Date.now() < deadline; index += 6) {
    await Promise.all(pending.slice(index, index + 6).map(async (image) => {
      const measured = await measure(image.url);
      if (scanId !== state.scanId) return;
      image.width = measured ? measured.width : 0;
      image.height = measured ? measured.height : 0;
      image.dimensionsResolved = Boolean(measured);
    }));
  }
  if (scanId !== state.scanId) return;
  applyFilters();
  updateRangeLimits();
}

async function collectPageImages(options = {}) {
  const found = [];
  const seenUrls = new Map();
  const fingerprintCache = new WeakMap();
  const scanRules = {
    includeSelectors: String(options.scanRules?.includeSelectors || '').split(/[\n,]/).map((item) => item.trim()).filter(Boolean),
    excludeSelectors: String(options.scanRules?.excludeSelectors || '').split(/[\n,]/).map((item) => item.trim()).filter(Boolean),
    scanCssBackground: options.scanRules?.scanCssBackground !== false,
    scanVideoPosters: options.scanRules?.scanVideoPosters !== false,
    includeIframes: options.scanRules?.includeIframes !== false
  };
  const validSelector = (selector) => {
    try { document.querySelector(selector); return true; } catch { return false; }
  };
  scanRules.includeSelectors = scanRules.includeSelectors.filter(validSelector);
  scanRules.excludeSelectors = scanRules.excludeSelectors.filter(validSelector);
  const pageHost = String(location.hostname || (location.protocol === 'about:' ? new URL(document.baseURI).hostname : '')).toLowerCase();
  const hostMatches = (pattern) => {
    const normalized = String(pattern || '').toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!normalized) return false;
    if (normalized.startsWith('*.')) return pageHost === normalized.slice(2) || pageHost.endsWith('.' + normalized.slice(2));
    return pageHost === normalized || pageHost.endsWith('.' + normalized);
  };
  const activeAdapters = (Array.isArray(options.siteAdapters) ? options.siteAdapters : []).filter((adapter) => hostMatches(adapter.hostPattern) && validSelector(adapter.selector));
  const adapterSelectors = activeAdapters.map((adapter) => adapter.selector).filter(Boolean);
  const includeSelectors = [...new Set([...scanRules.includeSelectors, ...adapterSelectors])];
  const matchesAny = (element, selectors) => selectors.some((selector) => {
    try { return Boolean(element?.matches?.(selector) || element?.closest?.(selector)); } catch { return false; }
  });
  const adapterIdsFor = (element) => activeAdapters.filter((adapter) => {
    try { return Boolean(element?.matches?.(adapter.selector) || element?.closest?.(adapter.selector)); } catch { return false; }
  }).map((adapter) => adapter.id);
  const xStatus = /(^|\.)(x|twitter)\.com$/.test(pageHost) && !includeSelectors.length && !scanRules.excludeSelectors.length
    ? /\/status\/(\d+)/.exec(location.href)?.[1] : '';
  const postMedia = xStatus ? (globalThis.__imageCollectorXMedia || []).filter(item =>
    item.statusId === xStatus && item.pageUrl && new URL(item.pageUrl).pathname === new URL(location.href).pathname) : [];
  const social = /(^|\.)(weibo\.com|weibo\.cn|x\.com|twitter\.com|instagram\.com|facebook\.com)$/.test(pageHost);
  const excluded = (element) => matchesAny(element, scanRules.excludeSelectors) || (social && !includeSelectors.length &&
    matchesAny(element, ['[data-testid^="UserAvatar"]', '[data-testid="sidebarColumn"]', '[role="navigation"]', '[data-testid="recommendations"]', '[class~="avatar"]']));
  if (!scanRules.includeIframes && window.self !== window.top) return { images: [], duplicateCount: 0, partial: false };
  const maxCssElements = 2500;
  const maxFingerprints = 400;
  const fast = options.fast !== false;
  const timeLimitMs = Math.max(5000, Number(options.timeLimitMs) || 25000);
  let deadline = Date.now() + timeLimitMs;
  const expired = () => Date.now() >= deadline;
  const requestedLimit = Number(options.limit) || 0;
  const candidateLimit = requestedLimit > 0 ? Math.max(requestedLimit + 100, requestedLimit * 2) : 0;
  const originalAttributes = [
    'data-original', 'data-original-src', 'data-full', 'data-full-src', 'data-large',
    'data-large-src', 'data-zoom', 'data-zoom-image', 'data-fallback-src', 'data-image-url',
    'data-lazy', 'data-lazy-src', 'data-original-url', 'data-src', 'data-lazyload', 'data-hires', 'data-actualsrc'
  ];

  const waitForPageToSettle = () => new Promise((resolve) => {
    const root = document.documentElement;
    if (!root || typeof MutationObserver === 'undefined') { setTimeout(resolve, 250); return; }
    let timer = setTimeout(done, Math.min(450, Math.max(0, deadline - Date.now())));
    const observer = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(done, Math.min(350, Math.max(0, deadline - Date.now())));
    });
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: [
      'src', 'srcset', 'poster', 'data-src', 'data-srcset', 'data-original', 'data-lazy-src', 'style', 'class'
    ] });
    function done() {
      observer.disconnect();
      clearTimeout(timer);
      resolve();
    }
    setTimeout(done, Math.min(1800, Math.max(0, deadline - Date.now())));
  });

  const known = new Set(options.known || []);
  const reasons = new Set();
  if (!fast) await waitForPageToSettle();

  const formatFromUrl = MediaCore.formatFromUrl;

  const normalizeUrl = (rawUrl) => {
    if (!rawUrl || rawUrl.startsWith('data:') || rawUrl.startsWith('javascript:')) return '';
    try {
      const url = new URL(rawUrl.trim(), document.baseURI);
      url.hash = '';
      return url.href;
    } catch { return ''; }
  };

  // Instagram 图片/Reels 落在带签名的 CDN 上，部分地址没有可识别的文件后缀，
  // 只能按主机名识别。仅匹配已知 CDN 域名，避免误收任意链接。
  const isInstagramCdnUrl = (rawUrl) => {
    return MediaCore.isInstagramCdnUrl(normalizeUrl(rawUrl));
  };

  // 3.7.0：部分 CDN 用查询参数控制图片尺寸，页面 <img> 指向缩略图变体，
  // 原图地址可通过替换参数得到（如 X/Twitter 的 name=small → name=orig）。
  // 只处理已知平台与已知尺寸值，避免对任意 URL 做破坏性改写。
  const platformOriginalUrl = (rawUrl) => {
    const url = MediaCore.normalizeMediaUrl(normalizeUrl(rawUrl));
    if (!url) return '';
    try {
      const parsed = new URL(url);
      const host = parsed.hostname.toLowerCase();
      if (/(^|\.)sinaimg\.cn$/.test(host) && !parsed.search && /^\/(?:thumbnail|thumb150|mw\d+|orj\d+|bmiddle|small|square)\/[\w-]+\.(?:jpe?g|png|gif|webp)$/i.test(parsed.pathname)) {
        parsed.pathname = parsed.pathname.replace(/^\/[^/]+\//, '/large/');
        return parsed.href;
      }
      if (!/^pbs\.twimg\.(com|cn)$/.test(host) || !parsed.pathname.startsWith('/media/')) return '';
      const legacySize = /:(small|medium|large|thumb|orig|\d+x\d+)$/i.exec(parsed.pathname);
      if (legacySize) parsed.pathname = parsed.pathname.slice(0, -legacySize[0].length);
      const name = parsed.searchParams.get('name');
      if (name === 'orig' && !legacySize) return '';
      if (name && !['small', 'medium', 'large', 'thumb'].includes(name.toLowerCase()) && !/^\d+x\d+$/.test(name)) return '';
      parsed.searchParams.set('name', 'orig');
      return parsed.href;
    } catch { return ''; }
  };

  // 3.7.0：纳入动态图来源。视频文件后缀 + 微博 Live Photo 的
  // video.weibo.com/media/play?livephoto=<编码地址> 中转形式（该地址直接返回 MOV）。
  const imageLikeUrl = (url) => /\.(?:apng|avif|bmp|gif|jpe?g|png|svg|webp|ico|mp4|m4v|mov|webm|ogv)(?:$|[?#])/i.test(url)
    || /[?&](?:format|fm|image|img|w|width|livephoto|stp)=/i.test(url)
    || isInstagramCdnUrl(url);

  let skippedCount = 0;
  const add = (rawUrl, width, height, source, alt = '', options = {}) => {
    if (postMedia.length && !options.xPostMedia) return;
    if (candidateLimit && found.length >= candidateLimit) { reasons.add('limit'); skippedCount += 1; return; }
    const url = MediaCore.normalizeMediaUrl(normalizeUrl(rawUrl));
    if (!url || MediaCore.isAudioTrackUrl(url) || MediaCore.isSeparateMetaTrackUrl(url)) { skippedCount += 1; return; }
    if (social && !includeSelectors.length && !options.videoMedia && /\/(?:profile_images|default_profile_images|emoji|avatars?)\/|\/(?:blank|spacer|placeholder|transparent)\.(?:gif|png|svg)(?:[?#]|$)/i.test(url)) return;
    const upgradedImage = source !== 'VIDEO' && !options.videoMedia ? platformOriginalUrl(url) : '';
    if (known.has(upgradedImage || url)) return;
    if (upgradedImage) {
      options = { ...options, original: true, displayUrl: options.displayUrl || url,
        originalCandidates: [upgradedImage, ...(options.originalCandidates || [])], sizeFromElement: true };
    }
    const entry = {
      url: upgradedImage || url,
      displayUrl: options.displayUrl || url,
      width: Math.round(width || 0),
      height: Math.round(height || 0),
      source,
      alt,
      frameUrl: location.href,
      pageUrl: location.href,
      candidateUrls: [...new Set((options.candidateUrls || [url]).map(normalizeUrl).filter(Boolean))].slice(0, 12),
      originalCandidates: [...new Set((options.originalCandidates || [options.original ? url : null]).map(normalizeUrl).filter(Boolean))].slice(0, 12),
      sourceElement: options.sourceElement || '',
      posterUrl: options.posterUrl || '',
      xPostMedia: Boolean(options.xPostMedia),
      iframe: window.self !== window.top,
      cacheState: 'unknown',
      format: options.format || formatFromUrl(url),
      mime: options.mime || '',
      name: options.name || '',
      title: options.title || '',
      youtubeId: options.youtubeId || '',
      youtubeItag: options.youtubeItag || 0,
      // 3.7.1：页面侧 performance 嗅探出的媒体记录。用于“视频”分类筛选、
      // 跳过图片尺寸探测，以及把 m3u8/mpd 分流到分片下载链路。
      ...(options.animated === true ? { animated: true } : {}),
      videoMedia: Boolean(options.videoMedia),
      videoSniffed: Boolean(options.videoSniffed),
      sniffKind: options.sniffKind || '',
      sniffPlatform: options.sniffPlatform || '',
      original: Boolean(options.original),
      // False when width/height came from the element box or an attribute rather
      // than the loaded image, so the popup can replace them with the real size.
      dimensionsResolved: !options.sizeFromElement,
      quality: Number(options.quality || 0),
      widthHint: Number(options.widthHint || 0),
      adapterIds: [...new Set(Array.isArray(options.adapterIds) ? options.adapterIds : [])],
      element: options.element || null
    };
    const existing = seenUrls.get(entry.url);
    if (existing) {
      const preferred = entry.quality > existing.quality ? entry : existing;
      const other = preferred === entry ? existing : entry;
      const merged = {};
      for (const key of ['adapterIds', 'candidateUrls', 'originalCandidates']) {
        merged[key] = [...new Set([...preferred[key], ...other[key]])].slice(0, key === 'adapterIds' ? 30 : 12);
      }
      if (!preferred.alt && other.alt) merged.alt = other.alt;
      if (!preferred.title && other.title) merged.title = other.title;
      if (other.animated) merged.animated = true;
      Object.assign(existing, preferred, merged);
      return;
    }
    seenUrls.set(entry.url, entry);
    found.push(entry);
  };
  const elementSummary = (element) => element ? `<${String(element.tagName || '').toLowerCase()}${element.id ? ` id="${String(element.id).slice(0,80)}"` : ''}${element.className && typeof element.className === 'string' ? ` class="${element.className.slice(0,120)}"` : ''}>` : '';
  const parseSrcset = (value) => String(value || '').split(',').map((part) => {
    const pieces = part.trim().split(/\s+/);
    const rawUrl = pieces.shift();
    const descriptor = pieces[0] || '';
    const widthHint = descriptor.endsWith('w') ? Number.parseInt(descriptor, 10) : 0;
    const density = descriptor.endsWith('x') ? Number.parseFloat(descriptor) : 1;
    return { rawUrl, widthHint, density: Number.isFinite(density) ? density : 1 };
  }).filter((candidate) => candidate.rawUrl);

  const chooseImageSource = (image) => {
    const candidates = [];
    const push = (rawUrl, quality, original, widthHint = 0) => {
      const url = normalizeUrl(rawUrl);
      if (url) candidates.push({ url, quality, original, widthHint });
    };
    originalAttributes.forEach((attribute, index) => push(image.getAttribute(attribute), 10000 - index, true));
    // 3.7.0：平台尺寸参数升级（X/Twitter name=small→orig）作为原图候选。
    // 显式 data-* 原图属性优先级更高；平台升级次之，仍高于 srcset/currentSrc。
    for (const attribute of ['src', 'currentSrc', 'data-src', 'data-original']) {
      const upgraded = platformOriginalUrl(attribute === 'currentSrc' ? image.currentSrc : image.getAttribute(attribute));
      if (upgraded) push(upgraded, 9850, true);
    }
    const parentLink = image.closest('a[href]')?.getAttribute('href');
    if (parentLink && imageLikeUrl(normalizeUrl(parentLink))) push(parentLink, 9000, true);
    image.closest('picture')?.querySelectorAll('source[srcset],source[data-srcset],source[data-lazy-srcset]').forEach((source) => {
      for (const attribute of ['srcset', 'data-srcset', 'data-lazy-srcset']) {
        parseSrcset(source.getAttribute(attribute)).forEach((candidate) => {
          const width = candidate.widthHint || candidate.density * (image.width || 1);
          push(candidate.rawUrl, 7000 + width / 100, true, width);
        });
      }
    });
    [image.getAttribute('srcset'), image.srcset, image.getAttribute('data-srcset'), image.getAttribute('data-lazy-srcset')].forEach((srcset) => {
      parseSrcset(srcset).forEach((candidate) => {
        // Instagram CDN 的 srcset 变体才是真实分辨率地址（签名参数不可改写），
        // 标记为原图候选，让下载/预览优先于页面当前显示的缩略图。
        const fromInstagramCdn = isInstagramCdnUrl(candidate.rawUrl);
        const width = candidate.widthHint || candidate.density * (image.width || 1);
        push(candidate.rawUrl, 6500 + width / 100, fromInstagramCdn || candidate.density > 1 || candidate.widthHint > 0, width);
      });
    });
    push(image.currentSrc, 6000, false);
    push(image.getAttribute('src'), 5000, false);
    const currentUrl = normalizeUrl(image.currentSrc || image.getAttribute('src'));
    const currentIsPlaceholder = !currentUrl || currentUrl.startsWith('data:') || image.naturalWidth <= 1 || image.naturalHeight <= 1;
    ['data-lazy-src', 'data-src', 'data-fallback-src'].forEach((attribute, index) => push(image.getAttribute(attribute), (currentIsPlaceholder ? 5600 : 4500) - index, currentIsPlaceholder));
    candidates.sort((left, right) => right.quality - left.quality || right.widthHint - left.widthHint);
    const best = candidates[0] || null;
    if (best) {
      // 3.7.0：保留所有原图候选。主 URL 失败时，下载/预览应先尝试其它原图地址，
      // 而不是回退到页面当前显示的缩略图。
      best.candidateUrls = [...new Set(candidates.map((candidate) => candidate.url))];
      best.originalCandidates = [...new Set(candidates.filter((candidate) => candidate.original).map((candidate) => candidate.url))];
    }
    return best;
  };

  const probeDimensions = (url, fallbackWidth, fallbackHeight) => new Promise((resolve) => {
    if (!url || url.startsWith('data:')) { resolve({ width: fallbackWidth, height: fallbackHeight }); return; }
    if (expired()) { resolve({ width: fallbackWidth, height: fallbackHeight }); return; }
    const probe = new Image();
    let settled = false;
    const finish = (width, height) => {
      if (settled) return;
      settled = true;
      resolve({ width: Math.round(width || fallbackWidth || 0), height: Math.round(height || fallbackHeight || 0) });
    };
    probe.onload = () => finish(probe.naturalWidth, probe.naturalHeight);
    probe.onerror = () => finish(fallbackWidth, fallbackHeight);
    probe.src = url;
    setTimeout(() => finish(fallbackWidth, fallbackHeight), Math.min(1200, Math.max(0, deadline - Date.now())));
  });

  const fingerprint = (image) => {
    if (!image || !image.complete || !image.naturalWidth) return '';
    if (fingerprintCache.has(image)) return fingerprintCache.get(image);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 8; canvas.height = 8;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      context.drawImage(image, 0, 0, 8, 8);
      const pixels = context.getImageData(0, 0, 8, 8).data;
      let hash = 2166136261;
      for (const pixel of pixels) {
        hash ^= pixel;
        hash = Math.imul(hash, 16777619);
      }
      const value = `${image.naturalWidth}x${image.naturalHeight}:${hash >>> 0}`;
      fingerprintCache.set(image, value);
      return value;
    } catch {
      return '';
    }
  };

  const collectCustomElement = (element, source = 'CUSTOM', attributes = []) => {
    if (!element || excluded(element)) return;
    const tagName = String(element.tagName || '').toLowerCase();
    // Standard image attributes are ranked once by chooseImageSource below.
    const values = tagName === 'img' ? attributes : [...new Set(['src', 'href', 'poster', 'srcset', 'data-srcset', 'data-src', 'data-original', 'data-full', 'data-large', 'data-image-url', ...attributes])];
    values.forEach((attribute) => {
      const value = attribute === 'currentSrc' ? element.currentSrc : element.getAttribute?.(attribute);
      if (!value) return;
      if (attribute.toLowerCase().includes('srcset')) {
        parseSrcset(value).forEach((candidate) => add(candidate.rawUrl, element.naturalWidth || element.width, element.naturalHeight || element.height, source, element.alt || '', { widthHint: candidate.widthHint, adapterIds: adapterIdsFor(element), element }));
      } else if (imageLikeUrl(normalizeUrl(value)) || attributes.includes(attribute) || tagName === 'img' || tagName === 'video') {
        if (tagName === 'video' && attribute === 'poster' && !scanRules.scanVideoPosters) return;
        add(value, element.naturalWidth || element.width, element.naturalHeight || element.height, source, element.alt || '', { adapterIds: adapterIdsFor(element), element, sizeFromElement: !element.naturalWidth });
      }
    });
  };
  if (includeSelectors.length) {
    includeSelectors.forEach((selector) => {
      try { document.querySelectorAll(selector).forEach((element) => collectCustomElement(element, 'RULE', activeAdapters.find((adapter) => adapter.selector === selector)?.attributes || [])); } catch { /* Ignore malformed user selectors. */ }
    });
  }
  const collectImages = () => {
    for (const image of document.images) {
      if (expired()) break;
      if (excluded(image) || (includeSelectors.length && !matchesAny(image, includeSelectors))) continue;
      const chosen = chooseImageSource(image);
      if (!chosen) continue;
      const displayUrl = normalizeUrl(image.currentSrc || image.src || image.getAttribute('data-src')) || chosen.url;
      add(chosen.url, image.naturalWidth || image.width, image.naturalHeight || image.height, 'IMG', image.alt || '', { sizeFromElement: !image.naturalWidth || chosen.url !== displayUrl,
        displayUrl,
        candidateUrls: chosen.candidateUrls, originalCandidates: chosen.originalCandidates, sourceElement: elementSummary(image),
        original: chosen.original || chosen.url !== displayUrl,
        quality: chosen.quality,
        widthHint: chosen.widthHint,
        adapterIds: adapterIdsFor(image),
        element: image
      });
    }
  };
  collectImages();
  if (options.autoScroll) {
    const originalY = window.scrollY;
    const step = Math.max(1, window.innerHeight || 800);
    const previous = globalThis.__imageCollectorScroll;
    let y = options.continueScan && previous?.href === location.href ? previous.y : 0;
    let idle = 0;
    const scrollDeadline = Date.now() + Math.min(7000, timeLimitMs);
    try {
      for (let pass = 0; pass < 40 && Date.now() < scrollDeadline && idle < 3; pass++) {
        if (requestedLimit && found.length >= requestedLimit) { reasons.add('limit'); break; }
        const before = found.length;
        const bottom = Math.max(0, (document.documentElement?.scrollHeight || document.body?.scrollHeight || 0) - step);
        y = Math.min(y + step, bottom);
        window.scrollTo(0, y);
        await new Promise((resolve) => setTimeout(resolve, 180));
        collectImages();
        idle = before === found.length ? idle + 1 : 0;
      }
      if (idle < 3 && !reasons.has('limit')) reasons.add('budget');
      globalThis.__imageCollectorScroll = { href: location.href, y };
    } finally { window.scrollTo(0, originalY); }
    deadline = Date.now() + timeLimitMs;
  }
  for (const video of scanRules.scanVideoPosters ? document.querySelectorAll('video[poster]') : []) {
    if (expired()) break;
    if (excluded(video) || (includeSelectors.length && !matchesAny(video, includeSelectors))) continue;
    const rect = video.getBoundingClientRect();
    add(video.getAttribute('poster'), video.videoWidth || rect.width, video.videoHeight || rect.height, 'VIDEO', options.language === 'en' ? 'Video poster' : '视频封面', { quality: 5500, adapterIds: adapterIdsFor(video), sizeFromElement: true });
  }
  // 3.7.0：采集动态图本体。微博 Live Photo 之类把“动图”渲染成 <video> 或带
  // videoSrc 的元素，静态 jpg 只是封面；这里把视频/动图地址加入结果，
  // 让它能被单独预览与下载（下载侧按真实 MIME 保存为 .mov/.mp4）。
  for (const video of document.querySelectorAll('video')) {
    if (expired()) break;
    if (excluded(video) || (includeSelectors.length && !matchesAny(video, includeSelectors))) continue;
    const rect = video.getBoundingClientRect();
    const videoUrls = [video.currentSrc, video.getAttribute('src'),
      ...[...video.querySelectorAll('source[src]')].map((source) => source.getAttribute('src'))];
    for (const raw of videoUrls) {
      const url = normalizeUrl(raw);
      if (!url || !imageLikeUrl(url)) continue;
      add(url, video.videoWidth || rect.width, video.videoHeight || rect.height, 'VIDEO', video.getAttribute('title') || video.getAttribute('aria-label') || '', { quality: 5500, videoMedia: true, animated: Boolean(video.getAttribute('data-livephoto')), adapterIds: adapterIdsFor(video), sizeFromElement: true });
    }
  }
  for (const element of document.querySelectorAll('[videoSrc], [data-video-src], [data-video-url], [data-livephoto]')) {
    if (expired()) break;
    if (excluded(element) || (includeSelectors.length && !matchesAny(element, includeSelectors))) continue;
    let raw = '';
    for (const attribute of ['videoSrc', 'data-video-src', 'data-video-url', 'data-livephoto']) {
      const value = element.getAttribute?.(attribute);
      if (value && imageLikeUrl(normalizeUrl(value))) { raw = value; break; }
    }
    if (!raw) continue;
    const rect = element.getBoundingClientRect?.() || { width: 0, height: 0 };
    add(raw, element.naturalWidth || rect.width, element.naturalHeight || rect.height, 'VIDEO', '', { quality: 5500, videoMedia: true, animated: Boolean(element.getAttribute?.('data-livephoto')), adapterIds: adapterIdsFor(element), sizeFromElement: true });
  }
  if (window.self === window.top && !includeSelectors.length && !scanRules.excludeSelectors.length) {
    for (const video of options.youtubeVideos || []) {
      add(video.url, video.width, video.height, 'VIDEO', video.alt, { ...video, quality: 6200, videoMedia: true });
    }
  }
  // Meta's page payload contains complete progressive variants with sound;
  // Performance entries can instead be isolated DASH tracks or byte ranges.
  if (/(^|\.)(instagram\.com|facebook\.com)$/.test(pageHost) && !includeSelectors.length && !scanRules.excludeSelectors.length) {
    for (const script of document.querySelectorAll('script[type="application/json"]')) {
      if (expired()) break;
      const text = script.textContent || '';
      if (text.length > 4 * 1024 * 1024 || !/carousel_media|edge_sidecar_to_children|"album"|video_versions|progressive_urls|browser_native_(?:sd|hd)_url/.test(text)) continue;
      try {
        const media = MediaCore.extractMetaMedia(JSON.parse(text), location.href);
        for (const photo of media.photos) {
          add(photo.url, photo.width, photo.height, 'IMG', '', { ...photo, quality: 12000, original: true, sizeFromElement: !photo.width || !photo.height });
        }
        for (const video of media.videos) {
          add(video.url, video.width, video.height, 'VIDEO', '', {quality:12000, candidateUrls:video.candidateUrls,
            videoMedia:true, videoSniffed:true, sniffKind:'direct',
            sniffPlatform:pageHost.includes('instagram') ? 'instagram' : 'facebook',
            sizeFromElement:!video.width || !video.height});
        }
      } catch { /* A partial script payload must not abort the DOM scan. */ }
    }
  }
  // 3.7.1 核心修复：MSE 视频（Instagram Reels、X 视频、Facebook 视频）的
  // <video>.src 是 blob:，真实媒体地址只出现在 Performance Resource Timing 中。
  // 页面扫描若只读 DOM 会永远抓不到这些视频，这里把已发生的媒体请求纳入结果。
  // The response cache survives delayed/virtualized DOM rendering and contains
  // complete variants, whereas MSE timing records may contain only chunks.
  if (/(^|\.)(x|twitter)\.com$/.test(pageHost) && !includeSelectors.length && !scanRules.excludeSelectors.length) {
    for (const item of postMedia.length ? postMedia : globalThis.__imageCollectorXMedia || []) {
      if (expired()) break;
      if (item.pageUrl && new URL(item.pageUrl).pathname !== new URL(location.href).pathname) continue;
      const video = item.type === 'video';
      add(item.url, item.width, item.height, video ? 'VIDEO' : 'IMG', '', {
        title: item.title, animated: item.animated, candidateUrls: item.candidateUrls?.length ? item.candidateUrls : [item.url], posterUrl: item.posterUrl,
        quality: 11000, xPostMedia: postMedia.length > 0, original: !video, sizeFromElement: !item.width || !item.height,
        videoMedia: video, videoSniffed: video, sniffKind: video ? item.kind : '', sniffPlatform: video ? 'twitter' : ''
      });
    }
  }
  try {
    // Resource Timing spans SPA routes. Remember the latest observed route in the extension world.
    const route = globalThis.__imageCollectorTiming;
    const since = !route ? 0 : route.href === location.href ? route.since : route.last;
    globalThis.__imageCollectorTiming = { href: location.href, since, last: performance.now?.() || 0 };
    const resourceEntries = (typeof performance !== 'undefined' && typeof performance.getEntriesByType === 'function')
      ? performance.getEntriesByType('resource') : [];
    const mediaExt = /\.(?:mp4|m4v|mov|webm|mkv|ogv|m3u8|mpd|ism|ismc)(?:$|[?#])/i;
    const manifestExt = /\.(?:m3u8|mpd|ism|ismc)(?:$|[?#])/i;
    const videoHost = (host) => (
      /(^|\.)cdninstagram\.com$/.test(host)
      || /^scontent-[^.]+\.[^.]+\.fbcdn\.net$/.test(host)
      || /^video-[a-z0-9-]+\.fbcdn\.net$/.test(host)
      || /^(video|pbs)\.twimg\.com$/.test(host)
      || /^video\.weibo\.com$/.test(host)
      || /(^|\.)weibocdn\.com$/.test(host)
    );
    const videoPath = /\/v\/t(?:50|42|40|30|16|20)\/|\/media\/play|\/ext_tw_video\/|\/amplify_video\//i;
    // A single clip ships as an audio track plus one or more video renditions
    // that share the same path and differ only in the query string. Keeping the
    // audio track produces a card that plays silently over a black frame.
    const isAudioTrackUrl = MediaCore.isAudioTrackUrl;
    const resolutionScore = (value) => {
      const match = /\/vid\/(?:avc1\/)?(\d+)x(\d+)\//i.exec(value) || /[?&]template=(\d+)x(\d+)/i.exec(value);
      return match ? Number(match[1]) * Number(match[2]) : 0;
    };
    // DASH/HLS splits one video into many segment requests with distinct query
    // strings. Group direct media by host + pathname so a single clip does not
    // flood the grid with dozens of near-identical cards; for the same clip keep
    // the highest-resolution renditions. Manifests stay unique.
    const perfGroups = new Map();
    for (const entry of resourceEntries) {
      if (expired()) break;
      if (Number(entry.startTime) < since) continue;
      const raw = String(entry?.name || '');
      if (!raw || /^(?:blob:|data:)/i.test(raw)) continue;
      const url = MediaCore.normalizeMediaUrl(normalizeUrl(raw));
      if (!url) continue;
      if (isAudioTrackUrl(url) || MediaCore.isSeparateMetaTrackUrl(url)) continue;
      let host = '';
      let pathname = '';
      try { const parsed = new URL(url); host = parsed.hostname.toLowerCase(); pathname = parsed.pathname; } catch { continue; }
      if (/^video\.twimg\.(com|cn)$/.test(host) && (/\.(?:m4s|ts|aac)$/i.test(pathname) || /\/(?:init|segment|chunk)(?:[-_\d.]|\.mp4$)/i.test(pathname))) continue;
      const isManifest = manifestExt.test(url);
      const isVideo = mediaExt.test(url) || (videoHost(host) && videoPath.test(url));
      if (!isVideo) continue;
      const clip = /^video\.twimg\./.test(host) && /^\/(?:ext_tw_video|amplify_video)\/\d+\//.exec(pathname);
      const dedupeKey = isManifest ? url : host + (clip ? clip[0] : pathname);
      const score = resolutionScore(url);
      const previous = perfGroups.get(dedupeKey);
      if (previous && previous.score >= score) continue;
      let platform = 'other';
      if (hostMatches('facebook.com') && /fbcdn\.net$/.test(host)) platform = 'facebook';
      else if (/(^|\.)cdninstagram\.com$/.test(host) || /^scontent-/.test(host)) platform = 'instagram';
      else if (/fbcdn\.net$/.test(host)) platform = 'facebook';
      else if (/twimg\.com$/.test(host)) platform = 'twitter';
      else if (/weibo/.test(host) || /sina/.test(host)) platform = 'weibo';
      perfGroups.set(dedupeKey, { url, score, isManifest, platform });
    }
    for (const { url, isManifest, platform } of perfGroups.values()) {
      add(url, 0, 0, 'PERF', '', {
        quality: 5800,
        sizeFromElement: false,
        videoMedia: true,
        videoSniffed: true,
        sniffKind: isManifest ? 'manifest' : 'direct',
        sniffPlatform: platform
      });
    }
  } catch { /* ignore when the Performance API is unavailable */ }
  for (const object of document.querySelectorAll('object[data]')) {
    if (expired()) break;
    if (excluded(object) || (includeSelectors.length && !matchesAny(object, includeSelectors))) continue;
    const url = normalizeUrl(object.getAttribute('data'));
    if (!url || !imageLikeUrl(url)) continue;
    const rect = object.getBoundingClientRect();
    add(url, rect.width, rect.height, 'OBJECT', options.language === 'en' ? 'Embedded image' : '嵌入图片', { quality: 4000, adapterIds: adapterIdsFor(object), sizeFromElement: true });
  }
  if (scanRules.scanCssBackground) {
    const allElements = [...document.querySelectorAll('*')];
    const candidates = allElements.length > maxCssElements
      ? allElements.filter((element) => element.hasAttribute('style') || element.id || element.className || element.matches('[data-bg],[data-background],[data-background-image]'))
      : allElements;
    const lastCss = globalThis.__imageCollectorCss;
    const offset = options.continueScan && lastCss?.href === location.href ? lastCss.offset : 0;
    const cssElements = candidates.slice(offset, offset + maxCssElements);
    let consumed = 0;
    for (const element of cssElements) {
      if (expired() || requestedLimit && found.length > requestedLimit) break;
      consumed++;
      if (excluded(element) || (includeSelectors.length && !matchesAny(element, includeSelectors))) continue;
      const background = getComputedStyle(element).backgroundImage || '';
      const matches = [...background.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*))\s*\)/gi)]
        .map((match) => match[1] || match[2] || match[3]);
      for (const attribute of ['data-bg', 'data-background', 'data-background-image']) {
        const raw = element.getAttribute?.(attribute);
        if (raw && imageLikeUrl(normalizeUrl(raw))) matches.push(raw);
      }
      if (!matches.length) continue;
      const rect = element.getBoundingClientRect();
      for (const match of matches) {
        if (expired()) break;
        add(match, rect?.width, rect?.height, 'CSS', options.language === 'en' ? 'Background image' : '背景图片', { quality: 2000, adapterIds: adapterIdsFor(element), sizeFromElement: true });
      }
    }
    const next = offset + consumed;
    if (next < candidates.length) reasons.add('limit');
    globalThis.__imageCollectorCss = { href: location.href, offset: found.length > requestedLimit && requestedLimit ? offset : next };
  }

  const processInBatches = async (items, concurrency, worker) => {
    let nextIndex = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (nextIndex < items.length && !expired()) {
        const index = nextIndex;
        nextIndex += 1;
        await worker(items[index], index);
      }
    });
    await Promise.all(workers);
  };
  if (fast) {
    found.forEach((entry) => { delete entry.element; });
  } else {
    await processInBatches(found, 16, async (entry, index) => {
      if (entry.original && entry.url !== entry.displayUrl) {
        const dimensions = await probeDimensions(entry.url, entry.width || entry.widthHint, entry.height);
        entry.width = dimensions.width;
        entry.height = dimensions.height;
      }
      entry.contentKey = index < maxFingerprints ? fingerprint(entry.element) : '';
      delete entry.element;
    });
  }

  const unique = new Map();
  let duplicateCount = 0;
  for (const entry of found) {
    const clip = MediaCore.xClipKey(entry.url);
    const key = clip || (entry.contentKey ? `pixel:${entry.contentKey}` : `url:${entry.url}`);
    const existing = unique.get(key);
    if (!existing) {
      unique.set(key, entry);
      continue;
    }
    duplicateCount += 1;
    if (clip) {
      // Prefer complete MP4s, then master playlists with their audio groups.
      const rank = item => /\.mp4(?:[?#]|$)/i.test(item.url) ? 2 : /\/pl\/[^/]+\.m3u8(?:[?#]|$)/i.test(item.url) ? 1 : 0;
      if (rank(entry) !== rank(existing)) {
        if (rank(entry) > rank(existing)) unique.set(key, entry);
        continue;
      }
    }
    const entryScore = entry.quality + (entry.width * entry.height) / 1000000;
    const existingScore = existing.quality + (existing.width * existing.height) / 1000000;
    if (entryScore > existingScore) unique.set(key, entry);
  }
  const images = [...unique.values()].map(({ contentKey, element, ...image }) => image);
  if (expired()) reasons.add('budget');
  if (requestedLimit && images.length > requestedLimit) reasons.add('limit');
  return { images: requestedLimit ? images.slice(0, requestedLimit) : images, duplicateCount, skipped: skippedCount, partial: reasons.size > 0, reasons: [...reasons] };
}

function matchesSharedMetricFilters(image, criteria = {}) {
  const rangeMatches = (value, range, unlimited = false) => {
    const min = range?.min ?? null;
    const max = range?.max ?? null;
    if (unlimited) return true;
    if (min === null && max === null) return true;
    if (!Number.isFinite(value) || value <= 0) return min === null;
    return (min === null || value >= min) && (max === null || value <= max);
  };
  const sizeKb = Number(image.size) > 0 ? Number(image.size) / 1024 : 0;
  const aspect = image.width && image.height ? Number(image.width) / Number(image.height) : 0;
  const aspectRange = criteria.aspectRange || {};
  const aspectUnlimited = (aspectRange.min ?? 0.25) <= 0.25 && (aspectRange.max ?? 5) >= 5;
  return rangeMatches(Number(image.width) || 0, criteria.width)
    && rangeMatches(Number(image.height) || 0, criteria.height)
    && rangeMatches(sizeKb, criteria.size)
    && rangeMatches(aspect, aspectRange, aspectUnlimited);
}

function libraryFilterCriteria() {
  return {
    width: { min: normalizeLimit(els.libraryMinWidth?.value), max: normalizeLimit(els.libraryMaxWidth?.value) },
    height: { min: normalizeLimit(els.libraryMinHeight?.value), max: normalizeLimit(els.libraryMaxHeight?.value) },
    size: { min: normalizeLimit(els.libraryMinSize?.value), max: normalizeLimit(els.libraryMaxSize?.value) },
    aspectRange: { min: Number(els.libraryMinAspectRange?.value || 0.25), max: Number(els.libraryMaxAspectRange?.value || 5) }
  };
}

function syncPageFiltersToLibrary() {
  state.libraryFormat = state.format;
  state.librarySearch = state.searchQuery;
  state.libraryMinWidth = state.filterValues.width.min === null ? '' : String(state.filterValues.width.min);
  state.libraryMaxWidth = state.filterValues.width.max === null ? '' : String(state.filterValues.width.max);
  state.libraryMinHeight = state.filterValues.height.min === null ? '' : String(state.filterValues.height.min);
  state.libraryMaxHeight = state.filterValues.height.max === null ? '' : String(state.filterValues.height.max);
  state.libraryMinSize = state.filterValues.size.min === null ? '' : String(state.filterValues.size.min);
  state.libraryMaxSize = state.filterValues.size.max === null ? '' : String(state.filterValues.size.max);
  state.librarySmartCollection = '';
  if (els.libraryMinWidth) els.libraryMinWidth.value = state.libraryMinWidth;
  if (els.libraryMaxWidth) els.libraryMaxWidth.value = state.libraryMaxWidth;
  if (els.libraryMinHeight) els.libraryMinHeight.value = state.libraryMinHeight;
  if (els.libraryMaxHeight) els.libraryMaxHeight.value = state.libraryMaxHeight;
  if (els.libraryFormat) els.libraryFormat.value = state.libraryFormat;
  if (els.librarySearch) els.librarySearch.value = state.librarySearch;
  if (els.libraryMinSize) els.libraryMinSize.value = state.libraryMinSize;
  if (els.libraryMaxSize) els.libraryMaxSize.value = state.libraryMaxSize;
  const sizeMax = Number(els.libraryMaxSizeRange?.max) || 1024;
  if (els.libraryMinSizeRange) els.libraryMinSizeRange.value = String(Math.min(Number(state.filterValues.size.min) || 0, sizeMax));
  if (els.libraryMaxSizeRange) els.libraryMaxSizeRange.value = String(state.filterValues.size.max === null ? sizeMax : Math.min(Number(state.filterValues.size.max), sizeMax));
  if (els.libraryMinAspectRange) els.libraryMinAspectRange.value = String(Math.max(0.25, Math.min(5, state.aspectRange.min)));
  if (els.libraryMaxAspectRange) els.libraryMaxAspectRange.value = String(Math.max(0.25, Math.min(5, state.aspectRange.max)));
  if (state.aspectRatio === 'landscape') { els.libraryMinAspectRange.value = '1.05'; els.libraryMaxAspectRange.value = '5'; }
  if (state.aspectRatio === 'portrait') { els.libraryMinAspectRange.value = '0.25'; els.libraryMaxAspectRange.value = '0.95'; }
  if (state.aspectRatio === 'square') { els.libraryMinAspectRange.value = '0.96'; els.libraryMaxAspectRange.value = '1.04'; }
  syncLibraryMetricRange('size', null, false);
  syncLibraryMetricRange('aspect', null, false);
  scheduleLibraryRefresh();
  showToast(t('pageFiltersSynced'), { kind: 'success' });
}

function applyFilters() {
  mergeSniffedVideosIntoResults();
  const dimensionMatched = state.images.filter((image) =>
    matchesSharedMetricFilters(image, { width: state.filterValues.width, height: state.filterValues.height, size: state.filterValues.size, aspectRange: state.aspectRange })
    && matchesAspectRatio(image, state.aspectRatio)
  );
  state.dimensionFiltered = dimensionMatched.filter((image) => !state.originalOnly || image.original);
  const sourceFiltered = state.source === 'all'
    ? state.dimensionFiltered
    : state.dimensionFiltered.filter((image) => sourceCategory(image.source) === state.source);
  const formatFiltered = state.format === 'all'
    ? sourceFiltered
    : sourceFiltered.filter((image) => MediaCore.formatCategory(image) === state.format);
  const query = state.searchQuery.toLowerCase();
  state.filtered = sortImages(formatFiltered.filter((image) => {
    if (state.quickAsset && !globalThis.CollectorWorkflows.matchesQuick(image, state.quickAsset)) return false;
    if (!query) return true;
    let hostname = '';
    try { hostname = new URL(image.url).hostname; } catch { /* Keep URL search available. */ }
    return [fileName(image.url), image.url, hostname, image.frameUrl, mediaTitle(image), image.format, image.source, image.original ? `${t('original')} original` : '']
      .join(' ').toLowerCase().includes(query);
  }));
  chrome.storage.local.set({ filters: {
    minWidth: serializeLimit(state.filterValues.width.min), maxWidth: serializeLimit(state.filterValues.width.max),
    minHeight: serializeLimit(state.filterValues.height.min), maxHeight: serializeLimit(state.filterValues.height.max),
    minSize: serializeLimit(state.filterValues.size.min), maxSize: serializeLimit(state.filterValues.size.max),
    minAspect: state.aspectRange.min, maxAspect: state.aspectRange.max
  } });
  updateSliderUI('width');
  updateSliderUI('height');
  updateSliderUI('size');
  updateAspectUI();
  updateFilterSummary();
  if (!state.incrementalScan) state.pageRenderLimit = 120;
  renderFormatTabs();
  renderSourceTabs();
  render();
}

function updateFilterSummary() {
  const activeCount = [
    state.filterValues.width.min !== null,
    state.filterValues.width.max !== null,
    state.filterValues.height.min !== null,
    state.filterValues.height.max !== null,
    state.filterValues.size.min !== null,
    state.filterValues.size.max !== null,
    state.aspectRange.min > 0.25 || state.aspectRange.max < 5,
    state.aspectRatio !== 'all',
    state.format !== 'all',
    state.source !== 'all',
    state.originalOnly,
    Boolean(state.searchQuery)
  ].filter(Boolean).length;
  els.filterPanel?.classList.toggle('has-active-filters', activeCount > 0);
  setText(els.filterActiveCount, activeCount ? t('activeFilters', { count: activeCount }) : t('allImagesFilter'));
}

function renderPresets() {
  const selectedFilter = els.filterPreset.value;
  els.filterPreset.replaceChildren(new Option(t('filterPreset'), ''));
  state.filterPresets.forEach((preset) => els.filterPreset.append(new Option(preset.name, preset.id)));
  els.filterPreset.value = state.filterPresets.some((preset) => preset.id === selectedFilter) ? selectedFilter : '';
  els.deleteFilterPreset.disabled = !els.filterPreset.value;
  const selectedSelection = els.selectionPreset.value;
  els.selectionPreset.replaceChildren(new Option(t('selectionPreset'), ''));
  state.selectionPresets.forEach((preset) => els.selectionPreset.append(new Option(`${preset.name} (${preset.urls.length})`, preset.id)));
  els.selectionPreset.value = state.selectionPresets.some((preset) => preset.id === selectedSelection) ? selectedSelection : '';
}

function currentFilterPreset() {
  return {
    width: { ...state.filterValues.width }, height: { ...state.filterValues.height }, size: { ...state.filterValues.size }, aspectRange: { ...state.aspectRange }, format: state.format, source: state.source,
    searchQuery: state.searchQuery, sort: state.sort, originalOnly: state.originalOnly, aspectRatio: state.aspectRatio
  };
}

async function saveFilterPreset() {
  const name = await promptUIValue(t('filterPresetPrompt'), '', async (value) => {
    const presets = [...state.filterPresets, { id: `filter-${Date.now()}`, name: value.slice(0, 40), ...currentFilterPreset() }];
    await chrome.storage.local.set({ filterPresets: presets }); state.filterPresets = presets;
  });
  if (!name) return;
  renderPresets();
  showToast(t('presetSaved'), { kind: 'success' });
}

function applyFilterPreset() {
  const preset = state.filterPresets.find((item) => item.id === els.filterPreset.value);
  if (!preset) return;
  state.filterValues = { width: { ...preset.width }, height: { ...preset.height }, size: { ...(preset.size || { min: null, max: null }) } };
  state.aspectRange = { min: Math.max(0.25, Math.min(5, Number(preset.aspectRange?.min) || 0.25)), max: Math.max(0.25, Math.min(5, Number(preset.aspectRange?.max) || 5)) };
  if (state.aspectRange.min > state.aspectRange.max) state.aspectRange.max = state.aspectRange.min;
  state.format = preset.format || 'all'; state.source = ['all', 'IMG', 'CSS', 'VIDEO', 'RULE', 'other'].includes(preset.source) ? preset.source : 'all'; state.searchQuery = preset.searchQuery || ''; state.sort = preset.sort || 'page'; state.originalOnly = Boolean(preset.originalOnly); state.aspectRatio = ['all', 'landscape', 'portrait', 'square'].includes(preset.aspectRatio) ? preset.aspectRatio : 'all';
  els.searchInput.value = state.searchQuery; els.sortSelect.value = state.sort; els.originalOnly.checked = state.originalOnly; if (els.aspectRatio) els.aspectRatio.value = state.aspectRatio;
  updateRangeLimits(); applyFilters();
}

async function deleteFilterPreset() {
  const id = els.filterPreset.value;
  if (!id) return;
  state.filterPresets = state.filterPresets.filter((preset) => preset.id !== id);
  await chrome.storage.local.set({ filterPresets: state.filterPresets });
  renderPresets();
  showToast(t('presetDeleted'), { kind: 'success' });
}

async function saveSelectionPreset() {
  const urls = selectedImages().map((image) => image.url);
  if (!urls.length) { showToast(t('selectBeforeSave')); return; }
  const name = await promptUIValue(t('selectionPresetPrompt'), '', async (value) => {
    const presets = [...state.selectionPresets, { id: `selection-${Date.now()}`, name: value.slice(0, 40), urls }];
    await chrome.storage.local.set({ selectionPresets: presets }); state.selectionPresets = presets;
  });
  if (!name) return;
  renderPresets(); showToast(t('presetSaved'), { kind: 'success' });
}

function applySelectionPreset() {
  const preset = state.selectionPresets.find((item) => item.id === els.selectionPreset.value);
  if (!preset) return;
  const urls = new Set(preset.urls || []);
  state.selected.clear(); state.images.forEach((image) => { if (urls.has(image.url)) state.selected.add(image.id); });
  render();
}

function sortImages(images) {
  const result = [...images];
  if (state.sort === 'width-desc') return result.sort((a, b) => (b.width || 0) - (a.width || 0) || a.index - b.index);
  if (state.sort === 'height-desc') return result.sort((a, b) => (b.height || 0) - (a.height || 0) || a.index - b.index);
  if (state.sort === 'area-desc') return result.sort((a, b) => ((b.width || 0) * (b.height || 0)) - ((a.width || 0) * (a.height || 0)) || a.index - b.index);
  if (state.sort === 'name-asc') return result.sort((a, b) => fileName(a.url).localeCompare(fileName(b.url), undefined, { sensitivity: 'base' }) || a.index - b.index);
  return result.sort((a, b) => a.index - b.index);
}

function renderFormatTabs() {
  const counts = { all: state.dimensionFiltered.length, jpeg: 0, png: 0, webp: 0, avif: 0, animated: 0, video: 0, other: 0 };
  state.dimensionFiltered.forEach((image) => {
    const category = MediaCore.formatCategory(image);
    counts[category] = (counts[category] || 0) + 1;
  });
  els.formatTabs.forEach((tab) => {
    const format = tab.dataset.format || 'all';
    const count = counts[format] || 0;
    tab.querySelector('[data-count]').textContent = count;
    tab.classList.toggle('active', state.format === format);
    tab.setAttribute('aria-pressed', state.format === format ? 'true' : 'false');
    tab.hidden = format !== 'all' && count === 0 && state.format !== format;
  });
  if (els.videoQuickFilter) {
    if (els.videoQuickCount) els.videoQuickCount.textContent = counts.video || 0;
    els.videoQuickFilter.classList.toggle('active', state.format === 'video');
    els.videoQuickFilter.setAttribute('aria-pressed', state.format === 'video' ? 'true' : 'false');
    els.videoQuickFilter.hidden = (counts.video || 0) === 0 && state.format !== 'video';
  }
}

function sourceCategory(source) {
  return ['IMG', 'CSS', 'VIDEO', 'RULE'].includes(String(source || '').toUpperCase()) ? String(source).toUpperCase() : 'other';
}

function renderSourceTabs() {
  const counts = { all: state.dimensionFiltered.length, IMG: 0, CSS: 0, VIDEO: 0, RULE: 0, other: 0 };
  state.dimensionFiltered.forEach((image) => { counts[sourceCategory(image.source)] += 1; });
  const labels = { all: t('all'), IMG: 'IMG', CSS: 'CSS', VIDEO: 'VIDEO', RULE: t('sourceRule'), other: t('other') };
  els.sourceTabs.forEach((tab) => {
    const source = tab.dataset.source || 'all';
    const active = state.source === source;
    const count = counts[source] || 0;
    const counter = tab.querySelector('[data-source-count]');
    if (tab.childNodes[0]) tab.childNodes[0].textContent = (labels[source] || source) + ' ';
    if (counter) counter.textContent = count;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-pressed', active ? 'true' : 'false');
    tab.hidden = source !== 'all' && count === 0 && !active;
  });
}

function matchesAspectRatio(image, ratio) {
  if (ratio === 'all') return true;
  if (!image.width || !image.height) return false;
  const value = image.width / image.height;
  return aspectCategory(value) === ratio;
}

function aspectCategory(value) {
  if (!Number.isFinite(value) || value <= 0) return 'unknown';
  if (value >= 1.05) return 'landscape';
  if (value <= 0.95) return 'portrait';
  return 'square';
}

function matchesAspectRange(image) {
  if (state.aspectRange.min <= 0.25 && state.aspectRange.max >= 5) return true;
  if (!image.width || !image.height) return false;
  const value = image.width / image.height;
  return value >= state.aspectRange.min && value <= state.aspectRange.max;
}

function updateRangeLimits() {
  const dimensions = {
    width: state.images.map((image) => image.width),
    height: state.images.map((image) => image.height)
  };
  for (const axis of ['width', 'height']) {
    const values = dimensions[axis].filter((value) => value > 0);
    const largest = values.length ? Math.max(...values) : 5000;
    const requested = state.filterValues[axis];
    const requestedLargest = Math.max(requested.min || 0, requested.max || 0);
    const max = Math.max(1000, Math.ceil(Math.max(largest, requestedLargest) / 100) * 100);
    const minInput = els[`min${capitalize(axis)}`];
    const maxInput = els[`max${capitalize(axis)}`];
    minInput.max = max;
    maxInput.max = max;
    minInput.value = requested.min === null ? 0 : Math.min(requested.min, max);
    maxInput.value = requested.max === null ? max : Math.min(requested.max, max);
    if (Number(minInput.value) > Number(maxInput.value)) {
      if (requested.max === null) minInput.value = maxInput.value;
      else maxInput.value = minInput.value;
    }
  }
  const sizeValues = state.images.map((image) => Number(image.size) / 1024).filter((value) => value > 0);
  const sizeLargest = sizeValues.length ? Math.max(...sizeValues) : 1024;
  const sizeRequested = Math.max(state.filterValues.size.min || 0, state.filterValues.size.max || 0);
  const sizeMax = Math.max(1024, Math.ceil(Math.max(sizeLargest, sizeRequested) / 100) * 100);
  els.minSize.max = sizeMax;
  els.maxSize.max = sizeMax;
  els.minSize.value = state.filterValues.size.min === null ? 0 : Math.min(state.filterValues.size.min, sizeMax);
  els.maxSize.value = state.filterValues.size.max === null ? sizeMax : Math.min(state.filterValues.size.max, sizeMax);
  if (Number(els.minSize.value) > Number(els.maxSize.value)) els.maxSize.value = els.minSize.value;
  updateSliderUI('width');
  updateSliderUI('height');
  updateSliderUI('size');
  updateAspectUI();
}

function handleRangeInput(axis, changedSide) {
  const minInput = els[`min${capitalize(axis)}`];
  const maxInput = els[`max${capitalize(axis)}`];
  if (changedSide === 'min' && Number(minInput.value) > Number(maxInput.value)) maxInput.value = minInput.value;
  if (changedSide === 'max' && Number(maxInput.value) < Number(minInput.value)) minInput.value = maxInput.value;
  state.filterValues[axis] = {
    min: Number(minInput.value) === 0 ? null : Number(minInput.value),
    max: Number(maxInput.value) === Number(maxInput.max) ? null : Number(maxInput.value)
  };
  updateSliderUI(axis);
  scheduleApplyFilters();
}

function toggleDimensionEditor(axis) {
  const editor = els[`${axis}Editor`];
  if (!editor) return;
  const shouldOpen = editor.hidden;
  closeDimensionEditors();
  if (!shouldOpen) return;
  syncDimensionEditor(axis);
  editor.hidden = false;
  els[`${axis}Value`]?.setAttribute('aria-expanded', 'true');
  els[`${axis}MinValue`]?.focus();
}

function closeDimensionEditors() {
  for (const axis of ['width', 'height', 'size']) {
    const editor = els[`${axis}Editor`];
    if (!editor) continue;
    editor.hidden = true;
    els[`${axis}Value`]?.setAttribute('aria-expanded', 'false');
  }
}

function syncDimensionEditor(axis) {
  const minRange = els[`min${capitalize(axis)}`];
  const maxRange = els[`max${capitalize(axis)}`];
  const minValue = els[`${axis}MinValue`];
  const maxValue = els[`${axis}MaxValue`];
  if (!minRange || !maxRange || !minValue || !maxValue) return;
  const max = Number(maxRange.max) || 5000;
  minValue.value = Number(minRange.value) === 0 ? '' : String(Math.round(Number(minRange.value)));
  maxValue.value = Number(maxRange.value) === max ? '' : String(Math.round(Number(maxRange.value)));
  minValue.placeholder = t('unlimited');
  maxValue.placeholder = t('unlimited');
  minValue.setAttribute('aria-label', `${t(`${axis}Min`)} px`);
  maxValue.setAttribute('aria-label', `${t(`${axis}Max`)} px`);
}

function applyDimensionEditor(axis, changedSide) {
  const minRange = els[`min${capitalize(axis)}`];
  const maxRange = els[`max${capitalize(axis)}`];
  const minValue = els[`${axis}MinValue`];
  const maxValue = els[`${axis}MaxValue`];
  if (!minRange || !maxRange || !minValue || !maxValue) return;
  const max = Number(maxRange.max) || 5000;
  const parseValue = (input, fallback) => {
    const raw = input.value.trim();
    if (!raw) return fallback;
    const value = Number(raw);
    return Number.isFinite(value) ? Math.max(0, Math.min(max, Math.round(value))) : fallback;
  };
  let min = parseValue(minValue, 0);
  let upper = parseValue(maxValue, max);
  if (min > upper) {
    if (changedSide === 'min') upper = min;
    else min = upper;
  }
  minRange.value = String(min);
  maxRange.value = String(upper);
  handleRangeInput(axis, changedSide);
}

function setDimensionFromTrack(axis, event) {
  const track = els[`${axis}Track`];
  if (!track || event.target?.closest?.('input')) return;
  const minRange = els[`min${capitalize(axis)}`];
  const maxRange = els[`max${capitalize(axis)}`];
  const max = Number(maxRange?.max) || 5000;
  const rect = track.getBoundingClientRect();
  if (!rect.width) return;
  const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const value = Math.round(ratio * max);
  const min = Number(minRange.value);
  const upper = Number(maxRange.value);
  const changedSide = Math.abs(value - min) <= Math.abs(value - upper) ? 'min' : 'max';
  const range = changedSide === 'min' ? minRange : maxRange;
  range.value = String(value);
  handleRangeInput(axis, changedSide);
}

function updateSliderUI(axis) {
  const minInput = els[`min${capitalize(axis)}`];
  const maxInput = els[`max${capitalize(axis)}`];
  const max = Number(maxInput.max) || 5000;
  const min = Number(minInput.value);
  const upper = Number(maxInput.value);
  const track = els[`${axis}Track`];
  track.style.setProperty('--start', `${(min / max) * 100}%`);
  track.style.setProperty('--end', `${(upper / max) * 100}%`);
  els[`${axis}Value`].textContent = min === 0 && upper === max ? t('unlimited') : `${displayLimit(axis, min, 'min')} – ${displayLimit(axis, upper, 'max')}`;
  syncDimensionEditor(axis);
}

function handleAspectRangeInput(changedSide) {
  if (!els.minAspect || !els.maxAspect) return;
  if (changedSide === 'min' && Number(els.minAspect.value) > Number(els.maxAspect.value)) els.maxAspect.value = els.minAspect.value;
  if (changedSide === 'max' && Number(els.maxAspect.value) < Number(els.minAspect.value)) els.minAspect.value = els.maxAspect.value;
  state.aspectRange = { min: Number(els.minAspect.value), max: Number(els.maxAspect.value) };
  updateAspectUI();
  scheduleApplyFilters();
}

function setAspectFromTrack(event) {
  if (!els.aspectTrack || event.target?.closest?.('input')) return;
  const rect = els.aspectTrack.getBoundingClientRect();
  if (!rect.width) return;
  const value = 0.25 + Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) * 4.75;
  const changedSide = Math.abs(value - Number(els.minAspect.value)) <= Math.abs(value - Number(els.maxAspect.value)) ? 'min' : 'max';
  els[changedSide === 'min' ? 'minAspect' : 'maxAspect'].value = value.toFixed(2);
  handleAspectRangeInput(changedSide);
}

function updateAspectUI() {
  if (!els.minAspect || !els.maxAspect) return;
  const min = Number(els.minAspect.value);
  const max = Number(els.maxAspect.value);
  const start = ((min - 0.25) / 4.75) * 100;
  const end = ((max - 0.25) / 4.75) * 100;
  els.aspectTrack?.style.setProperty('--start', String(start) + '%');
  els.aspectTrack?.style.setProperty('--end', String(end) + '%');
  if (els.aspectRangeValue) els.aspectRangeValue.textContent = min <= 0.25 && max >= 5 ? t('unlimited') : min.toFixed(2) + ' : 1 – ' + max.toFixed(2) + ' : 1';
  els.aspectVisualTabs.forEach((tab) => {
    const active = (tab.dataset.aspect || 'all') === state.aspectRatio;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function syncLibraryMetricRange(axis, sourceEvent, shouldRefresh = true) {
  const isSize = axis === 'size';
  const minInput = isSize ? els.libraryMinSizeRange : els.libraryMinAspectRange;
  const maxInput = isSize ? els.libraryMaxSizeRange : els.libraryMaxAspectRange;
  if (!minInput || !maxInput) return;
  if (Number(minInput.value) > Number(maxInput.value)) {
    if (sourceEvent?.target === minInput) maxInput.value = minInput.value;
    else minInput.value = maxInput.value;
  }
  const min = Number(minInput.value);
  const max = Number(maxInput.value);
  const isUnlimited = isSize ? min === 0 && max === Number(maxInput.max) : min <= 0.25 && max >= 5;
  const value = isUnlimited ? t('unlimited') : isSize ? String(min) + ' – ' + String(max) + ' KB' : min.toFixed(2) + ' : 1 – ' + max.toFixed(2) + ' : 1';
  const track = isSize ? els.librarySizeTrack : els.libraryAspectTrack;
  const label = isSize ? els.librarySizeRangeValue : els.libraryAspectRangeValue;
  const base = Number(minInput.min);
  const span = Number(minInput.max) - base || 1;
  track?.style.setProperty('--start', String(((min - base) / span) * 100) + '%');
  track?.style.setProperty('--end', String(((max - base) / span) * 100) + '%');
  if (label) label.textContent = value;
  if (isSize) {
    els.libraryMinSize.value = min ? String(min) : '';
    els.libraryMaxSize.value = max < Number(maxInput.max) ? String(max) : '';
    state.libraryMinSize = els.libraryMinSize.value;
    state.libraryMaxSize = els.libraryMaxSize.value;
  }
  state.libraryRenderLimit = 120;
  if (shouldRefresh) scheduleLibraryRefresh();
}

function normalizeLimit(value) {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : null;
  if (typeof value !== 'string' || value.trim() === '') return null;
  const normalized = Number(value.trim());
  return Number.isFinite(normalized) && normalized >= 0 ? normalized : null;
}

function serializeLimit(value) { return value === null ? '' : String(value); }

function displayLimit(axis, value, side) {
  const max = Number(els[`max${capitalize(axis)}`].max);
  return value === 0 && side === 'min' ? t('unlimited') : value === max && side === 'max' ? t('unlimited') : `${value}px`;
}

function capitalize(value) { return value[0].toUpperCase() + value.slice(1); }

// 3.6.1: the top bar always rescans the current page, so a remembered multi-tab
// scope must be visible there instead of only inside the collapsed panel.
function updateScopeIndicator() {
  if (!els.scopeIndicator) return;
  const multiTab = state.tabScope !== 'current';
  els.scopeIndicator.hidden = !multiTab;
  if (!multiTab) return;
  els.scopeIndicator.textContent = state.tabScope === 'selected' ? t('scopeSelectedShort') : t('scopeWindowShort');
  els.scopeIndicator.title = t('scopeIndicatorHint');
}

function clearAllFilters() {
  state.quickAsset = '';
  if (els.minWidth) els.minWidth.value = 0;
  if (els.maxWidth) els.maxWidth.value = els.maxWidth.max;
  if (els.minHeight) els.minHeight.value = 0;
  if (els.maxHeight) els.maxHeight.value = els.maxHeight.max;
  if (els.minSize) els.minSize.value = 0;
  if (els.maxSize) els.maxSize.value = els.maxSize.max;
  if (els.minAspect) els.minAspect.value = els.minAspect.min;
  if (els.maxAspect) els.maxAspect.value = els.maxAspect.max;
  if (els.searchInput) els.searchInput.value = '';
  if (els.sortSelect) els.sortSelect.value = 'page';
  if (els.originalOnly) els.originalOnly.checked = false;
  if (els.aspectRatio) els.aspectRatio.value = 'all';
  state.filterValues = {
    width: { min: null, max: null },
    height: { min: null, max: null },
    size: { min: null, max: null }
  };
  state.aspectRange = { min: 0.25, max: 5 };
  state.searchQuery = '';
  state.sort = 'page';
  state.originalOnly = false;
  state.aspectRatio = 'all';
  state.format = 'all';
  state.source = 'all';
  renderSourceTabs();
  scheduleApplyFilters();
}

// 3.7.0：空状态区分“页面无图 / 被筛选过滤 / 扫描失败”，给出针对性引导，
  // 而不是对所有情况都让用户去“放宽尺寸筛选”。
function updateEmptyState() {
  const title = document.querySelector('#emptyState strong');
  const hint = document.querySelector('#emptyState span');
  let titleKey = 'emptyNoImages';
  let hintKey = 'emptyNoImagesHint';
  if (state.scanPhase === 'failed') {
    titleKey = 'scanFailedEmpty';
    hintKey = 'scanFailedEmptyHint';
  } else if (state.images.length > 0) {
    titleKey = 'emptyFiltered';
    hintKey = 'emptyFilteredHint';
  }
  if (title) title.textContent = t(titleKey);
  if (hint) hint.textContent = t(hintKey);
  if (els.emptyClearFilters) {
    els.emptyClearFilters.textContent = t('emptyClearFilters');
    els.emptyClearFilters.hidden = titleKey !== 'emptyFiltered';
  }
}

function render() {
  const savedFocus = rememberResourceFocus(els.grid);
  updateMetadataNotice();
  updateScopeIndicator();
  els.resultCount.textContent = t('itemCount', { count: state.filtered.length });
  els.empty.hidden = state.filtered.length !== 0 || !els.loading.hidden;
  if (!els.empty.hidden) updateEmptyState();
  els.selectAll.checked = state.filtered.length > 0 && state.filtered.every((image) => state.selected.has(image.id));
  const visibleImages = state.filtered.slice(0, state.pageRenderLimit);
  reconcileResourceGrid(els.grid, visibleImages);
  if (els.loadMoreImages) {
    els.loadMoreImages.hidden = visibleImages.length >= state.filtered.length;
    els.loadMoreImages.textContent = t('loadMore', { count: Math.min(120, state.filtered.length - visibleImages.length) });
  }
  const selected = selectedImages();
  // 3.7.0：标题栏改为显示“已选/共”占比，按钮内数字保留为待下载数量。
  // 两处从“重复的同一个数字”变为各司其职，消除选择反馈的困惑。
  els.selectedSummary.textContent = t('selectedSummary', { count: selected.length, total: state.filtered.length });

  if (els.pageFavoriteSelected) els.pageFavoriteSelected.disabled = selected.length === 0 || state.pageBatchBusy;
  if (els.pageTagSelected) els.pageTagSelected.disabled = selected.length === 0 || state.pageBatchBusy;
  if (els.pageArchiveSelected) els.pageArchiveSelected.disabled = selected.length === 0 || state.pageBatchBusy;
  if (els.copyFilteredUrls) els.copyFilteredUrls.disabled = state.filtered.length === 0;
  restoreResourceFocus(els.grid, savedFocus);
  updateWorkbench();
}

function scheduleApplyFilters() {
  if (filterRenderFrame !== null) return;
  const schedule = window.requestAnimationFrame ? window.requestAnimationFrame.bind(window) : ((callback) => window.setTimeout(callback, 0));
  filterRenderFrame = schedule(() => {
    filterRenderFrame = null;
    applyFilters();
  });
}

function createCard(image) {
  const card = document.createElement('article');
  card.className = `image-card${state.selected.has(image.id) ? ' selected' : ''}`;
  card.dataset.imageId = image.id;
  card.tabIndex = 0;
  card.setAttribute('role', 'group');
  card.setAttribute('aria-label', `${image.width && image.height ? `${image.width} × ${image.height}` : t('unknownSize')} , ${fileName(image.url)}`);
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox'; checkbox.className = 'card-check'; checkbox.checked = state.selected.has(image.id);
  checkbox.setAttribute('aria-label', mediaText(image, 'select', { dimensions: image.width && image.height ? `${image.width}×${image.height}` : t('unknownSize') }));
  checkbox.addEventListener('change', () => setGallerySelection(image, false, checkbox.checked));
  const savedRecord = state.libraryRecords.get(image.url);
  const favorite = document.createElement('button'); favorite.type = 'button'; favorite.className = `card-favorite${savedRecord?.favorite ? ' active' : ''}`; favorite.replaceChildren(WorkbenchUI.icon('star')); favorite.title = savedRecord?.favorite ? t('removeFavorite') : mediaText(image, 'favorite'); favorite.setAttribute('aria-label', favorite.title); favorite.setAttribute('aria-pressed', savedRecord?.favorite ? 'true' : 'false');
  favorite.addEventListener('click', (event) => { event.stopPropagation(); toggleFavorite(image); });
  const wrap = document.createElement('div'); wrap.className = 'thumbnail-wrap';
  markAnimatedThumbnail(wrap, image);
  const thumbnail = createThumbnailElement(image);
  loadThumbnailWithFallback(image, thumbnail, wrap);
  thumbnail.addEventListener('click', (event) => { event.stopPropagation(); openPreview(image); });
  wrap.append(thumbnail);
  const meta = document.createElement('div'); meta.className = 'card-meta';
  const size = document.createElement('span'); size.className = 'card-size'; size.textContent = image.width && image.height ? `${image.width} × ${image.height}` : t('unknownSize');
  const sizeRow = document.createElement('div'); sizeRow.className = 'card-size-row';
  const format = document.createElement('span'); format.className = 'format-badge'; format.textContent = image.original ? `${formatLabel(image.format)} · ${t('original')}` : formatLabel(image.format);
  const info = document.createElement('span'); info.className = 'card-info'; info.textContent = image.size ? formatBytes(image.size) : image.mime ? image.mime.replace(/^image\//, '') : '';
  info.title = image.mime ? image.mime : '';
  const name = document.createElement('span'); name.className = 'card-name'; name.textContent = image.name || fileName(image.url); name.title = image.url;
  sizeRow.append(size, format);
  meta.append(sizeRow, info, name);
  globalThis.CollectorWorkflows?.decorate(meta, image);
  const single = document.createElement('button'); single.type = 'button'; single.className = 'single-download'; single.title = mediaText(image, 'download'); single.setAttribute('aria-label', single.title); single.replaceChildren(WorkbenchUI.icon('tasks'));
  single.addEventListener('click', (event) => { event.stopPropagation(); downloadImages([image], false); });
  card.append(checkbox, favorite, wrap, meta, single);
  decorateResourceCard(card, image, false);
  return card;
}

function selectedImages() { return state.images.filter((image) => state.selected.has(image.id)); }
function selectedLibraryImages() { return [...state.librarySelected].map((url) => state.libraryRecords.get(url)).filter(Boolean); }
function formatLabel(format) {
  if (format === 'video') return t('formatVideo');
  if (format === 'animated' || format === 'other') return t(format);
  return (format || 'other').toUpperCase();
}

async function downloadImages(images, asZip, overrides = null) {
  const settings = activeDownloadOptions(overrides);
  if (!images.length) return;
  // 3.7.1：嗅探到的流媒体（m3u8/mpd）不能当普通文件下载，否则只会得到清单文本。
  // 先按分片合并链路处理这些项，其余（含直链视频）继续走原有图片/文件下载流程。
  const streamVideos = images.filter(MediaCore.isStreamManifest);
  if (streamVideos.length) {
    for (const image of streamVideos) {
      await downloadSniffedVideo({ ...image, platform: image.sniffPlatform || image.platform, kind: 'manifest', sniffKind: 'manifest' }, settings);
    }
    images = images.filter((image) => !streamVideos.includes(image));
    if (!images.length) return;
  }
  const jobId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  state.downloadJobId = jobId;
  state.retryImages = [];
  state.retryAsZip = asZip;
  state.retryOptions = settings;
  state.cancelled = false;
  state.downloadMetrics = { startedAt: Date.now(), total: images.length };
  const knownBytes = images.reduce((sum, image) => sum + (Number(image.size) || 0), 0);
  const unknownCount = images.filter((image) => !(Number(image.size) > 0)).length;
  if (knownBytes > 200 * 1024 * 1024 || images.length > 500) showToast(t('largeDownloadWarning'));
  updateRetryUI();
  state.downloadSubmitting += 1;
  state.hasSubmittedDownload = true;
  updateWorkbench();
  showToast(WorkbenchUI.label(state.language, 'taskQueued'), { kind: 'success' });
  updateDownloadProgress({ phase: 'starting', completed: 0, total: images.length, failed: 0, percent: 0, detail: t('prepareWithEstimate', { action: asZip ? t('prepareZip') : t('prepareImages'), count: images.length, size: knownBytes ? formatBytes(knownBytes) : t('unknownSize'), unknown: unknownCount }) });
  try {
    const response = await chrome.runtime.sendMessage({
      type: asZip ? 'downloadZip' : 'downloadImages', images, ...settings, jobId
    });
    if (response?.queued) {
      if (response.persisted === false) showToast(t('storageUnavailable'));
      return;
    }
    const failed = Array.isArray(response?.failed) ? response.failed : [];
    const byUrl = new Map(images.map((image) => [image.url, image]));
    state.retryImages = failed.map((item) => byUrl.get(item.url)).filter(Boolean);
    state.retryAsZip = asZip;
    updateRetryUI();
    if (response?.cancelled) {
      updateDownloadProgress({ phase: 'cancelled', completed: images.length, total: images.length, failed: state.retryImages.length, percent: 100, detail: t('taskCancelled') });
      showToast(t('downloadCancelled'), { kind: 'success' });
      return;
    }
    if (!response?.ok) throw new Error(response?.error || t('downloadFailed'));
    if (failed.length) {
      const reason = failed[0]?.error ? `: ${failed[0].error}` : '';
      updateDownloadProgress({ phase: 'complete', completed: images.length, total: images.length, failed: failed.length, percent: 100, detail: t('processedWithFailures', { count: images.length, failed: failed.length }) + reason });
      showToast(t('downloadStartedWithFailures', { count: failed.length }));
    }
    else showToast(asZip ? t('zipStarted') : t('downloadStarted'), { kind: 'success' });
  } catch (error) {
    if (!state.retryImages.length) state.retryImages = [...images];
    updateRetryUI();
    updateDownloadProgress({ phase: 'failed', completed: images.length, total: images.length, failed: state.retryImages.length, percent: 100, detail: describeError(error, 'downloadFailed') });
    showToast(describeError(error, 'downloadFailedRetry'));
  } finally {
    state.downloadSubmitting = Math.max(0, state.downloadSubmitting - 1);
    render();
  }
}

function updateDownloadMetrics(progress) {
  if (['starting', 'queued'].includes(progress.phase) || !state.downloadMetrics.startedAt) {
    state.downloadMetrics.startedAt = Date.now();
    state.downloadMetrics.total = Number(progress.total) || state.downloadMetrics.total || 0;
  }
  const completed = Math.max(0, Number(progress.completed) || 0);
  const total = Number(progress.total) || state.downloadMetrics.total || 0;
  const elapsed = Math.max(0, (Date.now() - state.downloadMetrics.startedAt) / 1000);
  const speed = completed > 0 && elapsed > 0 ? completed / elapsed : 0;
  const remaining = speed > 0 ? Math.max(0, (total - completed) / speed) : 0;
  if (els.progressMetrics) {
    els.progressMetrics.textContent = t('progressMetrics', {
      completed,
      total,
      speed: speed ? speed.toFixed(1) : '—',
      eta: speed ? formatDuration(remaining) : '—'
    });
  }
}

function formatDuration(seconds) {
  const value = Math.max(0, Math.round(Number(seconds) || 0));
  if (value < 60) return value + 's';
  const minutes = Math.floor(value / 60);
  const rest = value % 60;
  return minutes + 'm ' + String(rest).padStart(2, '0') + 's';
}

let completedProgressTimer;
function updateDownloadProgress(progress) {
  clearTimeout(completedProgressTimer);
  if (progress.phase === 'complete' && !progress.failed) {
    completedProgressTimer = setTimeout(() => {
      if (!state.retryImages.length) els.downloadProgress.hidden = true;
    }, 3000);
  }
  updateDownloadMetrics(progress);
  els.downloadProgress.hidden = false;
  els.downloadProgress.dataset.phase = progress.phase || 'running';
  const percent = Math.max(0, Math.min(100, Number(progress.percent) || 0));
  els.progressBar.style.width = `${percent}%`;
  els.progressValue.textContent = `${percent}%`;
  els.progressLabel.textContent = progress.phase === 'compressing' ? t('compressing') : progress.phase === 'failed' ? t('taskFailed') : progress.phase === 'cancelled' ? t('taskCancelled') : progress.phase === 'complete' ? t('taskComplete') : t('downloadProgress');
  els.progressDetail.textContent = progress.detail || t('processedProgress', { completed: progress.completed || 0, total: progress.total || 0 });
  els.cancelButton.hidden = ['complete', 'failed', 'cancelled'].includes(progress.phase);
}

function updateRetryUI() {
  const count = state.retryImages.length;
  els.retryCount.textContent = count;
  els.retryButton.hidden = count === 0;
}

function exportImages(type) {
  if (!state.filtered.length) {
    showToast(t('noImagesToExport'));
    return;
  }
  void exportGalleryRecords(state.filtered, type, 'image-list', t('noImagesToExport'));
}

function toCsv(records) {
  const headers = ['name', 'url', 'width', 'height', 'format', 'mime', 'size', 'source', 'frameUrl', 'pageUrl', 'pageTitle'];
  return [headers, ...records.map((record) => headers.map((header) => record[header] ?? ''))]
    .map((row) => row.map((value) => `"${String(value).replace(/"/g, '""')}"`).join(','))
    .join('\n');
}

function formatBytes(bytes) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function dateStamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}`;
}

const TRANSLATIONS = {
  zh: {
    page: '当前页面', library: '素材库', history: '历史', tasks: '任务', filterPreset: '筛选预设', selectionPreset: '选择预设', clear: '清除', width: '宽度', height: '高度', format: '格式', formatHint: '按文件类型查看', animated: '动态图', originalOnly: '仅显示原图候选', originalHint: '优先使用页面提供的高清地址', aspectRatio: '宽高比', allRatios: '全部比例', landscape: '横向图片', portrait: '纵向图片', square: '正方形', selectAll: '全选当前结果', sort: '排序', pageOrder: '页面顺序', widthDesc: '宽度：从大到小', heightDesc: '高度：从大到小', areaDesc: '尺寸：从大到小', nameAsc: '文件名：A–Z', searchPage: '搜索文件名、域名或 URL', noResults: '没有符合条件的图片', noResultsHint: '尝试放宽尺寸筛选，或重新扫描当前页面。', emptyNoImages: '这个页面没有发现图片', emptyNoImagesHint: '切换到包含图片的网页，或点击“重新扫描”再次尝试。', emptyFiltered: '图片都被筛选条件过滤了', emptyFilteredHint: '放宽尺寸、大小或格式条件，即可看到结果。', scanFailedEmpty: '扫描未完成', scanFailedEmptyHint: '当前页面可能无法访问，切换到普通网页后重试。', emptyClearFilters: '清除筛选条件', scanning: '正在扫描当前页面…', initializing: '正在准备扩展，请稍候…', initInterrupted: '正在准备扩展，请稍候再操作', shortcutHint: '快捷键：{modifier}+A 全选 · I 反选 · / 搜索 · R 重新扫描', libraryExactLabel: '精确数值', libraryExportLabel: '导出', libraryCleanupLabel: '清理', saveLocation: '下载时选择保存位置', downloadSupport: '支持普通文件与 ZIP', zipLayout: 'ZIP 分组', noGrouping: '不分组', bySite: '按网站', byFormat: '按格式', bySiteFormat: '按网站 / 格式', filenameTemplate: '文件名模板', dateFolder: '按日期建目录', json: '导出 JSON', csv: '导出 CSV', downloadSelected: '下载选中', zip: '下载 ZIP', zipNote: 'ZIP 会将当前选中的图片合并为一个文件，适合批量保存。', downloadAll: '张图片 · 全部下载', downloadAllHint: '无需选择，直接下载当前筛选结果', downloadAdvanced: '高级设置与批量管理', onboardingTitle: '三步开始采集', onboardingSteps: '① 自动扫描当前网页 ② 勾选需要的图片 ③ 点击下载或下载 ZIP', onboardingDismiss: '知道了',
    saveFilter: '保存筛选', deletePreset: '删除预设', saveSelection: '保存选择', invert: '反选', allCollections: '全部集合', uncategorized: '未分类',
    newCollection: '新建集合', exportLibrary: '导出收藏数据', importLibrary: '导入数据', taskCount: '个任务', activeTasks: '进行中', imageDownload: '图片下载', libraryTitle: '本地素材库', refresh: '刷新', allImages: '全部图片', librarySearch: '搜索图片、域名或标签', libraryMinWidth: '最小宽度', libraryMinHeight: '最小高度', libraryEmpty: '素材库还是空的', libraryEmptyHint: '在当前页面收藏图片，或从右键菜单收藏网页图片。', historyTitle: '最近活动', clearHistory: '清空历史', recentScans: '最近扫描', downloads: '下载记录', historyEmpty: '暂时没有历史记录', historyEmptyHint: '扫描网页或下载图片后，记录会显示在这里。', settings: '设置', settingsNote: '清空素材库会删除图片、缓存、收藏、标签和集合，但不会影响当前网页。', selected: '已选', images: '张图片', favorites: '收藏', collections: '个集合', cachedImages: '个缓存', cachedStorage: '缓存', storageUnavailable: '本地存储暂时不可用',
    exportFilteredJson: '导出筛选 JSON', exportFilteredCsv: '导出筛选 CSV', libraryDownloadSelected: '下载选中', libraryZipSelected: '下载 ZIP', libraryMaxWidth: '最大宽度', libraryMaxHeight: '最大高度', libraryMinSize: '最小 KB', libraryMaxSize: '最大 KB', libraryResultsEmpty: '当前筛选结果为空', libraryResultsExported: '筛选结果已导出', items: '项',
    pause: '暂停', resume: '继续', cancel: '取消', retry: '重试', queued: '排队中', running: '进行中', paused: '已暂停', completed: '已完成', partial: '部分失败', failed: '失败', cancelled: '已取消',
    preview: '图片预览', copyUrl: '复制原图地址', openUrl: '在新标签页打开', reset: '重置', original: '原图', unknownSize: '尺寸未知', imagePreview: '图片预览', previewRetry: '重新加载', openPreviewPage: '使用网页地址',
    copied: '原图地址已复制', copyFailed: '复制失败，请检查浏览器权限', collectionUpdated: '集合已更新', collectionUpdateFailed: '集合更新失败', collectionCreated: '集合已创建', collectionCreateFailed: '集合创建失败',
    libraryExported: '素材库数据已导出', libraryExportFailed: '素材库导出失败', libraryImported: '素材库数据已导入', libraryImportFailed: '导入失败，请选择有效的 JSON 文件', taskActionFailed: '任务操作失败', noFailedTasks: '没有可重试的失败任务',
    filterPresetPrompt: '请输入筛选预设名称', selectionPresetPrompt: '请输入选择预设名称', newCollectionPrompt: '请输入集合名称', presetSaved: '预设已保存', presetDeleted: '预设已删除', selectBeforeSave: '请先选择图片', selectBeforeAction: '请先选择素材', bulkFavoriteDone: '已批量收藏', bulkTagPrompt: '请输入要添加的标签', bulkTagDone: '标签已批量添加', bulkCollectionPrompt: '请输入集合序号', createCollectionFirst: '请先创建集合', bulkCollectionDone: '已批量归档', bulkDeleteConfirm: '确定删除选中的素材吗？', bulkDeleteDone: '素材已删除', bulkActionFailed: '批量操作失败', clearLibraryConfirm: '确定清空整个素材库吗？此操作不可撤销。', libraryCleared: '素材库已清空', clearLibraryFailed: '素材库清理失败', resetSettingsConfirm: '确定重置所有扩展设置吗？', settingsReset: '设置已重置',
    sizeFilterTitle: '按尺寸筛选', unlimited: '不限', imageCount: '{count} 张图片', itemCount: '{count} 项', selectedCount: '已选 {count}', selectedSummary: '已选 {count} / 共 {total}', duplicates: '去重 {count}', all: '全部', other: '其它', switchLanguage: '切换语言', rescan: '重新扫描', viewSwitcher: '视图切换', filterSection: '图片筛选', searchImages: '搜索图片', sortImages: '图片排序方式', saveHelp: 'ZIP 下载或单张下载时会打开 Chrome 的保存对话框', libraryScope: '素材库筛选范围', collectionFilter: '按集合筛选', waitingTask: '等待任务开始', scanLimit: '扫描上限', maxImages: '最大扫描图片数量', imageOptions: ['200 张', '500 张', '1000 张', '不限'], autoScroll: '自动滚动加载懒加载图片',
    widthMin: '最小宽度', widthMax: '最大宽度', heightMin: '最小高度', heightMax: '最大高度', minimum: '最小', maximum: '最大', formatFilter: '按图片格式筛选', saveLocationHint: 'ZIP 下载或单张下载时会打开 Chrome 的保存对话框', namingMode: '文件命名', smartNaming: '智能命名', originalNaming: '保留原名', customNaming: '自定义模板', filenameTemplateHint: '支持 {site}、{title}、{resolution}、{id}、{name}、{filename}、{domain}、{format}、{width}、{height}、{date}',
    failureHintLogin: '请在来源页登录后重试。', failureHintAccess: '访问受限，请检查来源页权限。', failureHintExpired: '链接已失效或资源已移除，请刷新来源。', failureHintRate: '请求过多，请稍后重试。', failureHintNetwork: '网络异常，请检查连接后重试。', currentPage: '当前页面', readingPage: '正在读取当前页面', discoveringImages: '正在发现图片', readingDimensions: '正在探测图片尺寸', scanningStatus: '扫描中', updating: '更新中', newImagesFound: '发现 {count} 张新图片', scanFailed: '扫描失败', scanFailedPrefix: '扫描失败：', scanTimeout: '扫描超时，请重试', metadataTimeout: '尺寸探测超时，已保留已发现的图片', pageAccessError: '当前页面不允许扩展访问，请切换到普通网页后重试。', noActiveTab: '无法获取当前标签页。', unnamedPage: '未命名页面', unknownTime: '时间未知', webImage: '网页图片', previewUnavailable: '预览不可用', selectImage: '选择 {dimensions} 图片', selectNamedImage: '选择 {name}', favorite: '收藏', favoriteImage: '收藏图片', removeFavorite: '取消收藏', downloadImage: '下载图片', removeTag: '移除标签 {tag}', chooseCollection: '选择集合', addTag: '添加标签', favoriteAdded: '已加入收藏', favoriteRemoved: '已取消收藏', favoriteFailed: '收藏操作失败', tagUpdated: '标签已更新', tagSaveFailed: '标签保存失败',
    downloadZip: '下载 ZIP', submitted: '已提交', partialFailed: '部分失败 {count}', clearHistoryConfirm: '确定清空所有扫描和下载历史吗？', historyCleared: '历史记录已清空', historyClearFailed: '历史记录清理失败', taskCancelled: '任务已取消', cancelling: '正在取消任务…', downloadCancelled: '下载任务已取消', downloadFailed: '下载失败', downloadFailedRetry: '下载失败，请重试', prepareZip: '准备生成 ZIP…', prepareImages: '正在准备下载…', processedWithFailures: '已处理 {count} 张，失败 {failed}', downloadStartedWithFailures: '已开始下载，{count} 张图片失败，可点击重试', zipStarted: 'ZIP 已开始下载', downloadStarted: '下载已开始', compressing: '正在压缩', taskFailed: '任务失败', taskComplete: '任务完成', downloadProgress: '下载进度', processedProgress: '已处理 {completed}/{total}', noImagesToExport: '当前没有可导出的图片', exportStarted: '{type} 清单已开始下载', exportFailed: '清单导出失败', taskCenter: '下载任务中心', retryFailed: '重试失败任务', retryFailedItems: '重试失败项', taskEmpty: '暂时没有下载任务', taskEmptyHint: '发起图片或 ZIP 下载后，任务会显示在这里。', settingsTitle: '设置与存储', clearLibrary: '清空素材库', resetSettings: '重置设置', myFavorites: '我的收藏', bulkFavorite: '批量收藏', bulkTag: '添加标签', bulkCollection: '归档到集合', bulkDelete: '删除', closePreview: '关闭预览'
  },
  en: {
    page: 'Current', library: 'Library', history: 'History', tasks: 'Tasks', filterPreset: 'Filter preset', selectionPreset: 'Selection preset', clear: 'Clear', width: 'Width', height: 'Height', format: 'Format', formatHint: 'Filter by file type', animated: 'Animated', originalOnly: 'Original candidates only', originalHint: 'Prefer high-resolution addresses from the page', aspectRatio: 'Aspect ratio', allRatios: 'All ratios', landscape: 'Landscape', portrait: 'Portrait', square: 'Square', selectAll: 'Select all results', sort: 'Sort', pageOrder: 'Page order', widthDesc: 'Width: largest first', heightDesc: 'Height: largest first', areaDesc: 'Area: largest first', nameAsc: 'Filename: A–Z', searchPage: 'Search filename, hostname or URL', noResults: 'No matching images', noResultsHint: 'Try widening the size range or scan the page again.', emptyNoImages: 'No images found on this page', emptyNoImagesHint: 'Open a page with images, or rescan to try again.', emptyFiltered: 'All images are filtered out', emptyFilteredHint: 'Widen the size, file-size or format filters to see results.', scanFailedEmpty: 'Scan did not complete', scanFailedEmptyHint: 'This page may be restricted. Try a regular webpage.', emptyClearFilters: 'Clear filters', scanning: 'Scanning current page…', initializing: 'Preparing the collector, please wait…', initInterrupted: 'Still preparing, please try again in a moment', shortcutHint: 'Shortcuts: {modifier}+A select all · I invert · / search · R rescan', libraryExactLabel: 'Exact values', libraryExportLabel: 'Export', libraryCleanupLabel: 'Clean up', saveLocation: 'Ask where to save downloads', downloadSupport: 'Files and ZIP supported', zipLayout: 'ZIP folders', noGrouping: 'No folders', bySite: 'By site', byFormat: 'By format', bySiteFormat: 'By site / format', filenameTemplate: 'Filename template', dateFolder: 'Create date folder', json: 'Export JSON', csv: 'Export CSV', downloadSelected: 'Download selected', zip: 'Download ZIP', zipNote: 'Selected images will be combined into one ZIP archive.', downloadAll: 'images · download all', downloadAllHint: 'Download all filtered results without selecting', downloadAdvanced: 'Advanced settings & batch actions', onboardingTitle: 'Three steps to start', onboardingSteps: '① Scan the current page ② Pick the images you need ③ Download files or a ZIP', onboardingDismiss: 'Got it',
    saveFilter: 'Save filter', deletePreset: 'Delete preset', saveSelection: 'Save selection', invert: 'Invert', allCollections: 'All collections', uncategorized: 'Uncategorized',
    newCollection: 'New collection', exportLibrary: 'Export library', importLibrary: 'Import data', taskCount: 'tasks', activeTasks: 'active', imageDownload: 'Image download', libraryTitle: 'Local library', refresh: 'Refresh', allImages: 'All images', librarySearch: 'Search images, sites or tags', libraryMinWidth: 'Min width', libraryMinHeight: 'Min height', libraryEmpty: 'Your library is empty', libraryEmptyHint: 'Favorite an image on this page or use the context menu to save one.', historyTitle: 'Recent activity', clearHistory: 'Clear history', recentScans: 'Recent scans', downloads: 'Downloads', historyEmpty: 'No activity yet', historyEmptyHint: 'Scan a page or download an image to see activity here.', settings: 'Settings', settingsNote: 'Clearing the library removes images, cached files, favorites, tags, and collections, but does not affect the current webpage.', selected: 'Selected', images: 'images', favorites: 'favorites', collections: 'collections', cachedImages: 'cached', cachedStorage: 'cache', storageUnavailable: 'Local storage is unavailable',
    exportFilteredJson: 'Export filtered JSON', exportFilteredCsv: 'Export filtered CSV', libraryDownloadSelected: 'Download selected', libraryZipSelected: 'Download ZIP', libraryMaxWidth: 'Max width', libraryMaxHeight: 'Max height', libraryMinSize: 'Min KB', libraryMaxSize: 'Max KB', libraryResultsEmpty: 'No filtered images', libraryResultsExported: 'Filtered results exported', items: 'items',
    pause: 'Pause', resume: 'Resume', cancel: 'Cancel', retry: 'Retry', queued: 'Queued', running: 'Running', paused: 'Paused', completed: 'Completed', partial: 'Partial', failed: 'Failed', cancelled: 'Cancelled',
    preview: 'Image preview', copyUrl: 'Copy original URL', openUrl: 'Open in new tab', reset: 'Reset', original: 'Original', unknownSize: 'Unknown size', imagePreview: 'Image preview', previewRetry: 'Reload', openPreviewPage: 'Use page URL',
    copied: 'Original URL copied', copyFailed: 'Copy failed; check browser permission', collectionUpdated: 'Collection updated', collectionUpdateFailed: 'Collection update failed', collectionCreated: 'Collection created', collectionCreateFailed: 'Collection creation failed',
    libraryExported: 'Library data exported', libraryExportFailed: 'Library export failed', libraryImported: 'Library data imported', libraryImportFailed: 'Import failed; choose a valid JSON file', taskActionFailed: 'Task action failed', noFailedTasks: 'No failed tasks to retry',
    filterPresetPrompt: 'Filter preset name', selectionPresetPrompt: 'Selection preset name', newCollectionPrompt: 'Collection name', presetSaved: 'Preset saved', presetDeleted: 'Preset deleted', selectBeforeSave: 'Select images first', selectBeforeAction: 'Select images first', bulkFavoriteDone: 'Images favorited', bulkTagPrompt: 'Tag to add', bulkTagDone: 'Tags added', bulkCollectionPrompt: 'Collection number', createCollectionFirst: 'Create a collection first', bulkCollectionDone: 'Images archived', bulkDeleteConfirm: 'Delete the selected images? This cannot be undone.', bulkDeleteDone: 'Images deleted', bulkActionFailed: 'Bulk action failed', clearLibraryConfirm: 'Clear the entire library? This cannot be undone.', libraryCleared: 'Library cleared', clearLibraryFailed: 'Could not clear library', resetSettingsConfirm: 'Reset all extension settings?', settingsReset: 'Settings reset',
    sizeFilterTitle: 'Filter by size', unlimited: 'Any', imageCount: '{count} image(s)', itemCount: '{count} item(s)', selectedCount: 'Selected {count}', selectedSummary: 'Selected {count} / {total}', duplicates: '{count} duplicates removed', all: 'All', other: 'Other', switchLanguage: 'Switch language', rescan: 'Rescan', viewSwitcher: 'View switcher', filterSection: 'Image filters', searchImages: 'Search images', sortImages: 'Image sort', saveHelp: 'Chrome opens a save dialog for ZIP or single-image downloads', libraryScope: 'Library scope', collectionFilter: 'Filter by collection', waitingTask: 'Waiting for task', scanLimit: 'Scan limit', maxImages: 'Maximum image count', imageOptions: ['200 images', '500 images', '1000 images', 'Unlimited'], autoScroll: 'Auto-scroll for lazy images',
    widthMin: 'Minimum width', widthMax: 'Maximum width', heightMin: 'Minimum height', heightMax: 'Maximum height', minimum: 'Min', maximum: 'Max', formatFilter: 'Filter by image format', saveLocationHint: 'Chrome opens a save dialog for ZIP or single-image downloads', namingMode: 'File naming', smartNaming: 'Smart naming', originalNaming: 'Original name', customNaming: 'Custom template', filenameTemplateHint: 'Supports {site}, {title}, {resolution}, {id}, {name}, {filename}, {domain}, {format}, {width}, {height}, and {date}',
    failureHintLogin: 'Sign in on the source page and retry.', failureHintAccess: 'Access restricted. Check permissions on the source page.', failureHintExpired: 'Link expired or removed. Refresh its source.', failureHintRate: 'Too many requests. Retry later.', failureHintNetwork: 'Check your connection and retry.', currentPage: 'Current page', readingPage: 'Reading current page', discoveringImages: 'Finding images', readingDimensions: 'Checking image dimensions', scanningStatus: 'Scanning', updating: 'Updating', newImagesFound: '{count} new image(s) found', scanFailed: 'Scan failed', scanFailedPrefix: 'Scan failed: ', scanTimeout: 'Scan timed out; try again', metadataTimeout: 'Dimension check timed out; discovered images were kept', pageAccessError: 'The extension cannot access this page. Switch to a regular webpage and try again.', noActiveTab: 'Could not get the active tab.', unnamedPage: 'Untitled page', unknownTime: 'Unknown time', webImage: 'Web image', previewUnavailable: 'Preview unavailable', selectImage: 'Select {dimensions} image', selectNamedImage: 'Select {name}', favorite: 'Favorite', favoriteImage: 'Favorite image', removeFavorite: 'Remove favorite', downloadImage: 'Download image', removeTag: 'Remove tag {tag}', chooseCollection: 'Choose collection', addTag: 'Add tag', favoriteAdded: 'Added to favorites', favoriteRemoved: 'Removed from favorites', favoriteFailed: 'Favorite action failed', tagUpdated: 'Tag updated', tagSaveFailed: 'Could not save tag',
    downloadZip: 'Download ZIP', submitted: 'Submitted', partialFailed: 'Partial failure: {count}', clearHistoryConfirm: 'Clear all scan and download history?', historyCleared: 'History cleared', historyClearFailed: 'Could not clear history', taskCancelled: 'Task cancelled', cancelling: 'Cancelling…', downloadCancelled: 'Download task cancelled', downloadFailed: 'Download failed', downloadFailedRetry: 'Download failed; try again', prepareZip: 'Preparing ZIP…', prepareImages: 'Preparing download…', processedWithFailures: 'Processed {count}; {failed} failed', downloadStartedWithFailures: 'Download started; {count} image(s) failed. You can retry them.', zipStarted: 'ZIP download started', downloadStarted: 'Download started', compressing: 'Compressing', taskFailed: 'Task failed', taskComplete: 'Task complete', downloadProgress: 'Download progress', processedProgress: 'Processed {completed}/{total}', noImagesToExport: 'There are no images to export', exportStarted: '{type} list download started', exportFailed: 'List export failed', taskCenter: 'Download task center', retryFailed: 'Retry failed tasks', retryFailedItems: 'Retry failed items', taskEmpty: 'No download tasks yet', taskEmptyHint: 'Start an image or ZIP download to see it here.', settingsTitle: 'Settings & storage', clearLibrary: 'Clear library', resetSettings: 'Reset settings', myFavorites: 'Favorites', bulkFavorite: 'Favorite', bulkTag: 'Add tag', bulkCollection: 'Archive', bulkDelete: 'Delete', closePreview: 'Close preview'
  }
};

Object.assign(TRANSLATIONS.zh, {
  smartCollections: '智能集合', smartDimensions: '按尺寸', smartFormats: '按格式', smartSites: '按网站', smartDates: '按日期', smartLarge: '大图（≥ 1920×1080）', smartToday: '今天新增', smartWeek: '最近 7 天', smartMonth: '最近 31 天', smartOlder: '更早素材', loadMore: '加载更多（{count}）', duplicateGroupsHidden: '还有 {count} 组未显示', smartCollectionLimit: '智能集合最多 {count} 条', smartCollectionLimitTruncated: '{count} 条超出上限已忽略', actionDidNotComplete: '操作未完成，可在扩展控制台查看详情', fileSize: '文件大小', aspectRange: '宽高比范围', all: '全部', ratioLandscape: '横向', ratioPortrait: '纵向', ratioSquare: '方形', sizeMin: '最小文件大小', sizeMax: '最大文件大小'
});
Object.assign(TRANSLATIONS.en, {
  smartCollections: 'Smart collections', smartDimensions: 'By dimensions', smartFormats: 'By format', smartSites: 'By website', smartDates: 'By date', smartLarge: 'Large images (≥ 1920×1080)', smartToday: 'Added today', smartWeek: 'Last 7 days', smartMonth: 'Last 31 days', smartOlder: 'Older assets', loadMore: 'Load more ({count})', duplicateGroupsHidden: '{count} more groups not shown', smartCollectionLimit: 'At most {count} smart collections', smartCollectionLimitTruncated: '{count} over the limit were ignored', actionDidNotComplete: 'The action did not complete; check the extension console for details', fileSize: 'File size', aspectRange: 'Aspect ratio range', all: 'All', ratioLandscape: 'Landscape', ratioPortrait: 'Portrait', ratioSquare: 'Square', sizeMin: 'Minimum file size', sizeMax: 'Maximum file size'
});
Object.assign(TRANSLATIONS.zh, {
  noAutoArchive: '不自动归档', noSiteAdapters: '还没有站点规则', autoArchive: '自动归档', removeSiteAdapter: '删除站点规则', siteAdapterRemoved: '站点规则已删除', siteAdapterSaved: '站点规则已保存', siteAdapterRequired: '请填写域名和图片选择器', siteAdapterLimit: '最多保存 30 条站点规则', scanRulesSaved: '扫描规则已保存', syncEnabled: '设置同步已开启', syncDisabled: '设置同步已关闭', syncSaved: '同步设置已保存', syncSaveFailed: '同步设置保存失败', customScanRules: '自定义扫描规则', appliesToSite: '按当前网站生效', includeSelectors: '包含选择器', excludeSelectors: '排除选择器', includeSelectorsHint: '每行一个 CSS 选择器；为空时使用默认扫描器。', excludeSelectorsHint: '匹配到的元素及其子元素不会加入结果。', scanCssBackground: '扫描 CSS 背景图', scanVideoPosters: '扫描视频封面', includeIframes: '扫描 iframe', saveScanRules: '保存扫描规则', siteAdapters: '站点适配与自动归档', matchesByHost: '按域名匹配', hostPattern: '域名匹配', imageSelector: '图片选择器', extraAttributes: '额外图片属性', archiveCollection: '自动归档到集合', saveSiteAdapter: '保存站点规则', clearForm: '清空表单', syncTitle: '可选设置同步', noImageSync: '不上传图片', useChromeSync: '使用 Chrome 同步设置', syncDescription: '仅同步扫描规则、站点适配器和偏好，不同步图片、缓存或历史记录。', saveSyncSettings: '保存同步设置'
});
Object.assign(TRANSLATIONS.en, {
  noAutoArchive: 'No auto archive', noSiteAdapters: 'No site rules yet', autoArchive: 'Auto archive', removeSiteAdapter: 'Remove site rule', siteAdapterRemoved: 'Site rule removed', siteAdapterSaved: 'Site rule saved', siteAdapterRequired: 'Enter a host pattern and image selector', siteAdapterLimit: 'Up to 30 site rules can be saved', scanRulesSaved: 'Scan rules saved', syncEnabled: 'Settings sync enabled', syncDisabled: 'Settings sync disabled', syncSaved: 'Sync settings saved', syncSaveFailed: 'Could not save sync settings', customScanRules: 'Custom scan rules', appliesToSite: 'Applied to the current site', includeSelectors: 'Include selectors', excludeSelectors: 'Exclude selectors', includeSelectorsHint: 'One CSS selector per line; leave empty to use the default scanner.', excludeSelectorsHint: 'Matching elements and their descendants are excluded.', scanCssBackground: 'Scan CSS backgrounds', scanVideoPosters: 'Scan video posters', includeIframes: 'Scan iframes', saveScanRules: 'Save scan rules', siteAdapters: 'Site adapters & auto archive', matchesByHost: 'Matched by host', hostPattern: 'Host pattern', imageSelector: 'Image selector', extraAttributes: 'Extra image attributes', archiveCollection: 'Auto archive to collection', saveSiteAdapter: 'Save site rule', clearForm: 'Clear form', syncTitle: 'Optional settings sync', noImageSync: 'No images uploaded', useChromeSync: 'Use Chrome sync', syncDescription: 'Only scan rules, site adapters, and preferences are synced. Images, cache, and history stay local.', saveSyncSettings: 'Save sync settings'
});
Object.assign(TRANSLATIONS.zh, {
  sourceFilter: '来源', sourceFilterHint: '按图片发现方式查看', sourceRule: '规则', configMigration: '扫描配置迁移', configMigrationNote: '导出或导入扫描规则、站点适配器、智能集合和下载偏好，不包含图片、缓存、素材集合或历史记录。', exportScanConfig: '导出扫描配置', importScanConfig: '导入扫描配置', scanConfigExported: '扫描配置已导出', scanConfigImported: '扫描配置已导入', scanConfigImportFailed: '导入失败，请选择有效的扫描配置 JSON 文件'
});
Object.assign(TRANSLATIONS.en, {
  sourceFilter: 'Source', sourceFilterHint: 'Filter by how each image was discovered', sourceRule: 'Rule', configMigration: 'Scan configuration portability', configMigrationNote: 'Export or import scan rules, site adapters, smart collections, and download preferences. Images, cache, local asset collections, and history are not included.', exportScanConfig: 'Export scan config', importScanConfig: 'Import scan config', scanConfigExported: 'Scan configuration exported', scanConfigImported: 'Scan configuration imported', scanConfigImportFailed: 'Import failed. Choose a valid scan configuration JSON file.'
});
Object.assign(TRANSLATIONS.zh, {
  previousImage: '上一张', nextImage: '下一张', previewPosition: '{current} / {total}', copyFilteredUrls: '复制当前结果 URL', noUrlsToCopy: '没有可复制的图片地址', urlsCopied: '已复制 {count} 个图片地址',
  imageType: '图片', downloadVideo: '下载视频', downloadAnimated: '下载动态图', favoriteVideo: '收藏视频', favoriteAnimated: '收藏动态图',
  selectVideo: '选择 {dimensions} 视频', selectAnimated: '选择 {dimensions} 动态图', videoDownload: '视频下载', animatedDownload: '动态图下载', mixedDownload: '混合下载',
  formatVideo: '视频', videoOnlyHint: '只看视频', videoThumbnailHint: '视频无法生成静态缩略图，点击可预览或下载',
  videoSniff: '视频嗅探', videoSniffHint: '被动监听当前标签页发出的视频请求，不拦截或修改网络流量',
  videoSniffEnabled: '嗅探已开启', videoSniffDisabled: '嗅探已关闭', enableVideoSniff: '开启嗅探', disableVideoSniff: '关闭嗅探',
  sniffedVideos: '嗅探到的视频', sniffedVideoCount: '发现 {count} 个视频', noSniffedVideos: '还没有嗅探到视频',
  noSniffedVideosHint: '开启嗅探后，播放页面上的视频或短视频，这里会列出检测到的媒体地址。',
  sniffRefresh: '刷新', sniffClear: '清空', sniffPlatform: '平台', sniffKind: '类型', sniffDownload: '下载',
  sniffPlatformOther: '其它网站', sniffPlatformWeibo: '微博', sniffPlatformInstagram: 'Instagram', sniffPlatformTwitter: 'X / Twitter', sniffPlatformFacebook: 'Facebook', sniffKindManifest: '流媒体', sniffKindDirect: '直链', sniffKindUnknown: '媒体',
  sniffLoading: '正在读取嗅探结果…', sniffDownloadStarted: '视频下载已开始', sniffDownloadFailed: '视频下载失败',
  videoSettings: '视频下载', videoSniffSetting: '启用视频嗅探', videoSniffSettingHint: '监听页面的视频请求并在“视频嗅探”面板中列出，支持微博、Instagram、X/Twitter 与 Facebook。',
  videoScopeHint: '支持点播 HLS 与单时段静态 DASH，独立音视频轨合并需 fMP4。直播、DRM 与多时段 DASH 暂不支持。'
});
Object.assign(TRANSLATIONS.en, {
  previousImage: 'Previous image', nextImage: 'Next image', previewPosition: '{current} / {total}', copyFilteredUrls: 'Copy result URLs', noUrlsToCopy: 'There are no image URLs to copy', urlsCopied: 'Copied {count} image URL(s)',
  imageType: 'Image', downloadVideo: 'Download video', downloadAnimated: 'Download animated image', favoriteVideo: 'Favorite video', favoriteAnimated: 'Favorite animated image',
  selectVideo: 'Select {dimensions} video', selectAnimated: 'Select {dimensions} animated image', videoDownload: 'Video download', animatedDownload: 'Animated image download', mixedDownload: 'Mixed download',
  formatVideo: 'Video', videoOnlyHint: 'Show videos only', videoThumbnailHint: 'Videos have no static thumbnail; click to preview or download',
  videoSniff: 'Video sniffing', videoSniffHint: 'Passively observe video requests from the current tab; no traffic is blocked or modified',
  videoSniffEnabled: 'Sniffing on', videoSniffDisabled: 'Sniffing off', enableVideoSniff: 'Enable sniffing', disableVideoSniff: 'Disable sniffing',
  sniffedVideos: 'Sniffed videos', sniffedVideoCount: '{count} video(s) found', noSniffedVideos: 'No videos sniffed yet',
  noSniffedVideosHint: 'Once sniffing is on, play a video or short clip on the page and detected media addresses will appear here.',
  sniffRefresh: 'Refresh', sniffClear: 'Clear', sniffPlatform: 'Platform', sniffKind: 'Type', sniffDownload: 'Download',
  sniffPlatformOther: 'Other site', sniffPlatformWeibo: 'Weibo', sniffPlatformInstagram: 'Instagram', sniffPlatformTwitter: 'X / Twitter', sniffPlatformFacebook: 'Facebook', sniffKindManifest: 'Stream', sniffKindDirect: 'Direct', sniffKindUnknown: 'Media',
  sniffLoading: 'Loading sniffed results…', sniffDownloadStarted: 'Video download started', sniffDownloadFailed: 'Video download failed',
  videoSettings: 'Video download', videoSniffSetting: 'Enable video sniffing', videoSniffSettingHint: 'Observe page video requests and list them in the Video sniffing panel, covering Weibo, Instagram, X/Twitter and Facebook.',
  videoScopeHint: 'Supports HLS VOD and single-period static DASH; separate audio/video tracks require fMP4. Live, DRM and multi-period DASH are unsupported.'
});
Object.assign(TRANSLATIONS.zh, {
  pageFavoriteSelected: '收藏选中', pageTagSelected: '给选中加标签', pageArchiveSelected: '归档选中', selectPageImages: '请先选择当前页面图片', pageFavoriteDone: '已收藏 {count} 张图片', pageTagPrompt: '请输入要添加的标签', pageTagDone: '已为 {count} 张图片添加标签', pageArchivePrompt: '请输入要归档到的集合序号', pageArchiveDone: '已将 {count} 张图片归档', pageBatchFailed: '当前页面批量操作失败'
});
Object.assign(TRANSLATIONS.en, {
  pageFavoriteSelected: 'Favorite selected', pageTagSelected: 'Tag selected', pageArchiveSelected: 'Archive selected', selectPageImages: 'Select images on the current page first', pageFavoriteDone: 'Favorited {count} image(s)', pageTagPrompt: 'Tag to add', pageTagDone: 'Added a tag to {count} image(s)', pageArchivePrompt: 'Enter the collection number', pageArchiveDone: 'Archived {count} image(s)', pageBatchFailed: 'Current-page bulk action failed'
});
Object.assign(TRANSLATIONS.zh, {
  pageTagDialogTitle: '给选中图片添加标签', pageArchiveDialogTitle: '归档到本地集合', batchDialogSelected: '已选择 {count} 张图片', batchDialogTagLabel: '标签名称', batchDialogTagPlaceholder: '例如：产品、灵感、待处理', batchDialogCollectionLabel: '目标集合', batchDialogChooseCollection: '请选择集合', batchDialogTagRequired: '请输入标签', batchDialogCollectionRequired: '请选择集合', batchDialogCancel: '取消', batchDialogConfirm: '确认', batchDialogClose: '关闭'
});
Object.assign(TRANSLATIONS.en, {
  pageTagDialogTitle: 'Tag selected images', pageArchiveDialogTitle: 'Archive to a local collection', batchDialogSelected: '{count} image(s) selected', batchDialogTagLabel: 'Tag name', batchDialogTagPlaceholder: 'For example: product, inspiration, review', batchDialogCollectionLabel: 'Target collection', batchDialogChooseCollection: 'Choose a collection', batchDialogTagRequired: 'Enter a tag', batchDialogCollectionRequired: 'Choose a collection', batchDialogCancel: 'Cancel', batchDialogConfirm: 'Confirm', batchDialogClose: 'Close'
});
Object.assign(TRANSLATIONS.zh, {
  historyNew: '新增 {count}', historyChanged: '变化 {count}', historyRemoved: '移除 {count}', historyPages: '{count} 个页面', historyRestore: '恢复筛选', historyOpen: '打开来源', historyRescan: '重新扫描', historyDownload: '下载', historyZip: '下载 ZIP', historyUnavailable: '扫描结果不可用', historyNoSources: '历史记录中没有可打开的来源页', historySourcesOpened: '已打开 {count} 个来源页', historyNoReadyTabs: '来源页尚未加载完成', historyActionFailed: '历史记录操作失败'
});
Object.assign(TRANSLATIONS.en, {
  historyNew: '{count} new', historyChanged: '{count} changed', historyRemoved: '{count} removed', historyPages: '{count} page(s)', historyRestore: 'Restore filters', historyOpen: 'Open source', historyRescan: 'Rescan', historyDownload: 'Download', historyZip: 'Download ZIP', historyUnavailable: 'The scan result is unavailable', historyNoSources: 'No source pages are available in this scan', historySourcesOpened: 'Opened {count} source page(s)', historyNoReadyTabs: 'The source pages are not ready yet', historyActionFailed: 'History action failed'
});
Object.assign(TRANSLATIONS.zh, {
  invertLibrarySelection: '反选当前结果', clearLibrarySelection: '清除选择'
});
Object.assign(TRANSLATIONS.en, {
  invertLibrarySelection: 'Invert current results', clearLibrarySelection: 'Clear selection'
});
Object.assign(TRANSLATIONS.zh, {
  conflictAction: '文件冲突', conflictUniquify: '自动重命名', conflictOverwrite: '覆盖已有文件', conflictPrompt: '每次询问',
  exportFailureReport: '导出错误报告', failureDetails: '失败详情（{count} 项）', moreFailures: '还有 {count} 项未展开', unknownFailure: '未知错误',
  copyFailureUrls: '复制失败 URL', failureUrlsCopied: '已复制 {count} 个失败地址', noFailureReport: '暂无失败记录', failureReportExported: '已导出 {count} 条失败记录',
  youtubePreviewLoading: '正在准备视频预览…',
  previewFailureHint: '已尝试 {count} 个图片地址；可能是防盗链、登录限制、链接失效或跨域策略导致。'
});
Object.assign(TRANSLATIONS.en, {
  conflictAction: 'File conflicts', conflictUniquify: 'Rename automatically', conflictOverwrite: 'Overwrite existing', conflictPrompt: 'Ask every time',
  exportFailureReport: 'Export error report', failureDetails: 'Failure details ({count})', moreFailures: '{count} more not shown', unknownFailure: 'Unknown error',
  copyFailureUrls: 'Copy failed URLs', failureUrlsCopied: 'Copied {count} failed URL(s)', noFailureReport: 'No failure records', failureReportExported: 'Exported {count} failure record(s)',
  youtubePreviewLoading: 'Preparing video preview…',
  previewFailureHint: 'Tried {count} image URL(s); hotlink protection, sign-in requirements, expired links, or cross-origin policy may be blocking the preview.'
});

Object.assign(TRANSLATIONS.zh, {
  scanMetadataSkipped: '未探测 {count}', metadataSkippedNotice: '{count} 张图片在探测预算内未取得尺寸', metadataFailedNotice: '{count} 张图片未取得尺寸', metadataRetryAction: '点击重试', metadataRetryDone: '已补齐 {count} 张图片的尺寸', metadataRetryFailed: '仍无法取得尺寸，请稍后重试',
  scopeSelectedShort: '多个标签页', scopeWindowShort: '整个窗口', scopeIndicatorHint: '本次扫描覆盖多个标签页，点击展开采集范围',
  scanStats: '发现 {discovered} · 跳过 {skipped} · 已探测 {dimensions} · 复用 {reused} · 失败 {failed}{skippedMetadata}{truncated}{partial}',
  scanMetadataTruncated: ' · {count} 张未探测',
  scanPartial: '部分完成',
  requestTimeout: '请求超时，请检查网络连接后重试',
  serviceWorkerRestarted: '后台任务因扩展服务重启而中断，请重试失败项',
  progressMetrics: '{completed}/{total} · {speed} 项/秒 · 剩余 {eta}',
  prepareWithEstimate: '{action} · {count} 张 · 已知大小 {size} · 未知 {unknown} 张',
  largeDownloadWarning: '任务较大，已限制下载节奏；请耐心等待完成。'
});
Object.assign(TRANSLATIONS.en, {
  scanMetadataSkipped: '{count} not probed', metadataSkippedNotice: '{count} image(s) were not probed before the metadata budget ran out', metadataFailedNotice: '{count} image(s) have no size', metadataRetryAction: 'Retry', metadataRetryDone: 'Filled in metadata for {count} image(s)', metadataRetryFailed: 'Still unavailable, try again later',
  scopeSelectedShort: 'Multiple tabs', scopeWindowShort: 'Whole window', scopeIndicatorHint: 'This scan covers multiple tabs; click to open the scope settings',
  scanStats: 'Found {discovered} · skipped {skipped} · dimensions {dimensions} · reused {reused} · failed {failed}{skippedMetadata}{truncated}{partial}',
  scanMetadataTruncated: ' · {count} not inspected',
  scanPartial: 'partial',
  requestTimeout: 'Request timed out. Check your connection and retry.',
  serviceWorkerRestarted: 'The background task was interrupted because the extension worker restarted; retry failed items',
  progressMetrics: '{completed}/{total} · {speed} items/s · {eta} remaining',
  prepareWithEstimate: '{action} · {count} image(s) · known size {size} · unknown {unknown}',
  largeDownloadWarning: 'This is a large task; download pacing is limited. Please wait for it to finish.'
});
Object.assign(TRANSLATIONS.zh, {
  smartCollectionHint: '用规则快速定位素材', syncPageFilters: '应用当前页筛选', newSmartCollection: '新建规则', reapplySmartCollections: '重新应用', smartRuleName: '规则名称', smartRuleLogic: '条件关系', smartAnd: '同时满足（AND）', smartOr: '满足任一（OR）', smartConditions: '筛选条件', addCondition: '添加条件', saveSmartCollection: '保存规则', cancelSmartCollection: '取消', smartRulePreview: '命中预览：{count} 张图片', smartRulesEmpty: '还没有自定义智能集合', smartRuleNameRequired: '请输入规则名称', smartConditionRequired: '至少添加一个有效条件', smartRuleSaved: '智能集合已保存', smartRuleSaveFailed: '智能集合保存失败', smartRuleDeleted: '智能集合已删除', smartRuleUpdated: '智能集合状态已更新', smartCollectionsReapplied: '智能集合规则已重新应用', pageFiltersSynced: '当前页筛选已应用到素材库', deleteSmartCollectionConfirm: '确定删除这个智能集合吗？', editSmartCollection: '编辑智能集合', enableSmartCollection: '启用智能集合', disableSmartCollection: '禁用智能集合', deleteSmartCollection: '删除智能集合', customSmartCollections: '自定义规则', smartConditionField: '条件字段', removeCondition: '移除条件', smartMin: '最小值', smartMax: '最大值', smartAnyValue: '任意值', smartDomainPlaceholder: '例如：example.com', smartSourcePlaceholder: '例如：IMG', dateAdded: '添加日期', domain: '网站域名', distributionSummary: '共 {count} 张图片的分布', sizeUnder100: '<100K', size100To1M: '100K–1M', sizeOver1M: '>1M', sizeUnknown: '未知', sizePresetSmall: '小于 100 KB', sizePresetMedium: '100 KB～1 MB', landscapeShort: '横', portraitShort: '竖', squareShort: '方', aspectUnknown: '未知'
});
Object.assign(TRANSLATIONS.en, {
  smartCollectionHint: 'Find assets quickly with rules', syncPageFilters: 'Use current-page filters', newSmartCollection: 'New rule', reapplySmartCollections: 'Reapply', smartRuleName: 'Rule name', smartRuleLogic: 'Condition logic', smartAnd: 'Match all (AND)', smartOr: 'Match any (OR)', smartConditions: 'Conditions', addCondition: 'Add condition', saveSmartCollection: 'Save rule', cancelSmartCollection: 'Cancel', smartRulePreview: 'Rule preview: {count} image(s)', smartRulesEmpty: 'No custom smart collections yet', smartRuleNameRequired: 'Enter a rule name', smartConditionRequired: 'Add at least one valid condition', smartRuleSaved: 'Smart collection saved', smartRuleSaveFailed: 'Could not save smart collection', smartRuleDeleted: 'Smart collection deleted', smartRuleUpdated: 'Smart collection updated', smartCollectionsReapplied: 'Smart-collection rules reapplied', pageFiltersSynced: 'Current-page filters applied to Library', deleteSmartCollectionConfirm: 'Delete this smart collection?', editSmartCollection: 'Edit smart collection', enableSmartCollection: 'Enable smart collection', disableSmartCollection: 'Disable smart collection', deleteSmartCollection: 'Delete smart collection', customSmartCollections: 'Custom rules', smartConditionField: 'Condition field', removeCondition: 'Remove condition', smartMin: 'Minimum', smartMax: 'Maximum', smartAnyValue: 'Any value', smartDomainPlaceholder: 'For example: example.com', smartSourcePlaceholder: 'For example: IMG', dateAdded: 'Added date', domain: 'Hostname', distributionSummary: 'Distribution of {count} image(s)', sizeUnder100: '<100K', size100To1M: '100K–1M', sizeOver1M: '>1M', sizeUnknown: 'Unknown', sizePresetSmall: 'Under 100 KB', sizePresetMedium: '100 KB–1 MB', landscapeShort: 'Land', portraitShort: 'Port', squareShort: 'Square', aspectUnknown: 'Unknown'
});

Object.assign(TRANSLATIONS.zh, {
  filterEyebrow: '筛选条件', resultsTitle: '图片结果', resultsEyebrow: '当前页面图片', selectionTools: '选择工具', downloadEyebrow: '导出已选图片', downloadOptions: '下载设置与批量管理', filterLiveHint: '筛选条件会即时应用到图片结果', allImagesFilter: '全部图片', activeFilters: '已筛选 {count} 项'
});
Object.assign(TRANSLATIONS.en, {
  filterEyebrow: 'FILTERS', resultsTitle: 'Image results', resultsEyebrow: 'CURRENT PAGE IMAGES', selectionTools: 'Selection tools', downloadEyebrow: 'EXPORT SELECTION', downloadOptions: 'Download settings & batch actions', filterLiveHint: 'Filters apply to image results immediately', allImagesFilter: 'All images', activeFilters: '{count} active filters'
});

Object.assign(TRANSLATIONS.zh, {
  multiPageEyebrow: '多页面采集', multiPageTitle: '多页面采集', currentTabScope: '当前标签页', selectedTabsScope: '已选 {count} 个标签页', windowTabsScope: '当前窗口 {count} 个标签页', multiPageScope: '采集范围', multiPageCurrentHint: '采集当前激活的标签页', multiPageSelectHint: '将选中的标签页合并为一个结果', selectAllTabs: '全选标签页', clearSelectedTabs: '清除选择', scanMultiPage: '开始采集', noTabs: '当前窗口没有可用标签页', selectTabsFirst: '请先选择至少一个标签页', protectedPage: '此页面不允许扩展访问', activeTab: '当前', multiPageResultTitle: '已采集 {count} 个页面', scanningTab: '正在采集第 {current}/{total} 个页面',
  byPage: '按页面', byDate: '按日期', bySitePage: '按网站 / 页面', bySiteDate: '按网站 / 日期', exportMarkdown: '导出 Markdown', exportHtml: '导出 HTML', exportContactSheet: '导出联系表', exportLibraryMarkdown: '导出 Markdown', exportLibraryHtml: '导出 HTML', exportLibraryContactSheet: '导出联系表',
  scanRestoreFilters: '恢复筛选', scanOpenPages: '打开来源页', scanRerun: '重新扫描', scanDownload: '下载结果', scanPages: '{count} 个页面', scanDelta: '新增 {newCount} · 变化 {changedCount} · 移除 {removedCount}', scanActionFailed: '扫描历史操作失败', scanRerunStarted: '已重新开始扫描', scanPagesOpened: '已打开 {count} 个来源页面',
  appearanceTitle: '外观与快捷键', localSettings: '本地设置', themeMode: '主题', themeAuto: '跟随系统', themeLight: '浅色', themeDark: '深色', compactMode: '紧凑模式', compactModeHint: '减少间距，在窄侧栏显示更多图片。', openShortcuts: '配置快捷键', shortcutPageHint: '可在 Chrome 扩展快捷键页面自定义', shortcutPageFailed: '无法打开快捷键设置', searchPageShort: '搜索图片',
  markdownExport: 'Markdown 图库', htmlExport: 'HTML 图库', contactSheetExport: '图片联系表', galleryEmpty: '没有可导出的图片', galleryExported: '{type} 已开始下载', galleryPartial: '联系表已导出，成功加载 {loaded}/{total} 张图片', galleryFailed: '图库导出失败'
});
Object.assign(TRANSLATIONS.en, {
  multiPageEyebrow: 'MULTI-PAGE', multiPageTitle: 'Multi-page collection', currentTabScope: 'Current tab', selectedTabsScope: '{count} selected tabs', windowTabsScope: '{count} tabs in window', multiPageScope: 'Collection scope', multiPageCurrentHint: 'Collect from the active tab', multiPageSelectHint: 'Merge selected tabs into one result', selectAllTabs: 'Select all tabs', clearSelectedTabs: 'Clear selection', scanMultiPage: 'Start collection', noTabs: 'No usable tabs in this window', selectTabsFirst: 'Select at least one tab first', protectedPage: 'This page cannot be accessed by the extension', activeTab: 'Active', multiPageResultTitle: '{count} pages collected', scanningTab: 'Collecting page {current}/{total}',
  byPage: 'By page', byDate: 'By date', bySitePage: 'By site / page', bySiteDate: 'By site / date', exportMarkdown: 'Export Markdown', exportHtml: 'Export HTML', exportContactSheet: 'Export contact sheet', exportLibraryMarkdown: 'Export Markdown', exportLibraryHtml: 'Export HTML', exportLibraryContactSheet: 'Export contact sheet',
  scanRestoreFilters: 'Restore filters', scanOpenPages: 'Open source pages', scanRerun: 'Rescan', scanDownload: 'Download results', scanPages: '{count} pages', scanDelta: '{newCount} new · {changedCount} changed · {removedCount} removed', scanActionFailed: 'Scan history action failed', scanRerunStarted: 'Rescan started', scanPagesOpened: 'Opened {count} source page(s)',
  appearanceTitle: 'Appearance & shortcuts', localSettings: 'Local settings', themeMode: 'Theme', themeAuto: 'System', themeLight: 'Light', themeDark: 'Dark', compactMode: 'Compact mode', compactModeHint: 'Reduce spacing to show more images in a narrow panel.', openShortcuts: 'Configure shortcuts', shortcutPageHint: 'Customize them on Chrome\'s extension shortcuts page', shortcutPageFailed: 'Could not open shortcut settings', searchPageShort: 'Search images',
  markdownExport: 'Markdown gallery', htmlExport: 'HTML gallery', contactSheetExport: 'Contact sheet', galleryEmpty: 'There are no images to export', galleryExported: '{type} download started', galleryPartial: 'Contact sheet exported; loaded {loaded}/{total} image(s)', galleryFailed: 'Gallery export failed'
});


// 3.3.1: copy that previously bypassed t(), plus the timeout and gallery strings.
Object.assign(TRANSLATIONS.zh, {
  invalidReasonAllCandidatesFailed: '所有候选地址均无法加载',
  duplicateGroupLabel: '重复组', similarGroupLabel: '相似组', groupImageCount: '{count} 张', keepMarker: '保留',
  cleanupInvalidLabel: '无效图片', cleanupUnfavoritedLabel: '未收藏图片', cleanupDuplicatesLabel: '重复图片',
  cleanupConfirm: '确定清理{label}吗？此操作不可撤销。', cleanupDone: '已清理 {count} 张图片',
  removeTagPrompt: '请输入要移除的标签', bulkRemoveTagDone: '标签已批量移除',
  unknownDimensions: '尺寸未知',
  detailUrl: '完整 URL', detailSourceElement: '来源元素', detailIframe: 'iframe', detailMime: 'MIME',
  detailFileSize: '文件大小', detailCache: '缓存', detailCollections: '集合',
  detailContentHash: '精确哈希', detailPerceptualHash: '感知哈希',
  detailUncategorized: '未分类', detailNotAnalyzed: '未分析', detailYes: '是', detailNo: '否',
  copyAddress: '复制地址', addToCollection: '添加到集合…',
  galleryImageCount: '共 {count} 张图片', galleryExported: '{count} 张图片 · 由 Image Collector 导出',
  timeoutFontSize: '读取网页默认字号超时', timeoutZoom: '读取当前网页缩放比例超时',
  timeoutTabList: '读取标签页列表超时', timeoutSettings: '读取扩展设置超时',
  timeoutSyncSettings: '读取同步设置超时', timeoutTaskRecovery: '任务状态恢复超时',
  copySuccess: '已复制到剪贴板', smartRuleVersionUnsupported: '智能集合规则版本不受支持，已跳过',
  smartCollectionNamePlaceholder: '例如：大尺寸 PNG',
  includeSelectorsPlaceholder: '例如：.gallery img, picture source',
  excludeSelectorsPlaceholder: '例如：.avatar, .icon',
  adapterHostPlaceholder: '例如：xiaohongshu.com 或 *.example.com',
  adapterSelectorPlaceholder: '例如：.note-container img',
  adapterAttributesPlaceholder: '例如：data-original,data-full',
  libraryFormatAll: '全部格式', libraryFormatOther: '其它',
  librarySortUpdated: '最近更新', librarySortWidth: '宽度', librarySortHeight: '高度', librarySortSize: '文件大小',
  libraryScopeFavorites: '我的收藏', libraryScopeAllImages: '全部图片', libraryScopeAllAssets: '全部素材',
  libraryScopeDuplicates: '重复图片', libraryScopeSimilar: '相似图片', libraryScopeInvalid: '无效图片',
  keepLargestDimension: '保留最大尺寸', keepLargestFile: '保留最大文件', keepOriginal: '优先原图',
  ariaScanScope: '采集范围', ariaTabSelection: '选择标签页', ariaFilterPreset: '筛选预设',
  ariaMinSize: '最小文件大小 KB', ariaMaxSize: '最大文件大小 KB', ariaAspectFilter: '按宽高比筛选',
  ariaLibraryScope: '素材库筛选范围', ariaDedupeFilter: '去重筛选', ariaKeepStrategy: '保留策略',
  ariaPreviewCollection: '修改集合',
  previewCopyAll: '复制所有地址', previewOpenSource: '打开来源页面', previewEditTags: '编辑标签', ariaMinAspect: '最小宽高比', ariaMaxAspect: '最大宽高比', ariaSourceFilter: '按图片来源筛选', ariaZipLayout: 'ZIP 文件夹分组方式', ariaConflictAction: '文件冲突处理方式', ariaSmartCollectionFilter: '智能集合筛选', ariaLibrarySearch: '搜索素材库', ariaSmartCollectionManager: '智能集合管理', ariaLibraryFormat: '按格式筛选', ariaLibraryMinWidth: '素材库最小宽度', ariaLibraryMaxWidth: '素材库最大宽度', ariaLibraryMinHeight: '素材库最小高度', ariaLibraryMaxHeight: '素材库最大高度', ariaLibraryMinSize: '素材库最小文件大小 KB', ariaLibraryMaxSize: '素材库最大文件大小 KB', ariaLibrarySort: '素材库排序', ariaSizeDistribution: '文件大小数量分布', ariaLibraryMinAspect: '素材库最小宽高比', ariaLibraryMaxAspect: '素材库最大宽高比', ariaAspectDistribution: '宽高比数量分布', ariaHistory: '扫描和下载历史', ariaSettings: '扩展设置', ariaScanRules: '扫描规则', ariaSiteAdapters: '站点适配规则', ariaSyncSettings: '设置同步', ariaImageDetails: '图片详情', similarThresholdLabel: '相似阈值', cleanupInvalidAction: '清理无效', cleanupUnfavoritedAction: '清理未收藏', cleanupDuplicatesAction: '清理重复', dataOperationFailed: '本地数据操作失败，详情见扩展控制台', cacheWriteFailedQuota: '本地缓存已满，无法保存图片副本', cacheWriteFailedTooLarge: '图片超过单张缓存上限，未保存副本', cacheWriteFailedGeneric: '缓存写入失败 {count} 次'
});
Object.assign(TRANSLATIONS.en, {
  invalidReasonAllCandidatesFailed: 'None of the candidate addresses could be loaded',
  duplicateGroupLabel: 'Duplicate group', similarGroupLabel: 'Similar group', groupImageCount: '{count} images', keepMarker: 'keep',
  cleanupInvalidLabel: 'invalid images', cleanupUnfavoritedLabel: 'non-favorited images', cleanupDuplicatesLabel: 'duplicate images',
  cleanupConfirm: 'Clear {label}? This cannot be undone.', cleanupDone: 'Cleared {count} image(s)',
  removeTagPrompt: 'Tag to remove', bulkRemoveTagDone: 'Tags removed',
  unknownDimensions: 'Unknown size',
  detailUrl: 'Full URL', detailSourceElement: 'Source element', detailIframe: 'iframe', detailMime: 'MIME',
  detailFileSize: 'File size', detailCache: 'Cache', detailCollections: 'Collections',
  detailContentHash: 'Content hash', detailPerceptualHash: 'Perceptual hash',
  detailUncategorized: 'Uncategorized', detailNotAnalyzed: 'Not analyzed', detailYes: 'Yes', detailNo: 'No',
  copyAddress: 'Copy address', addToCollection: 'Add to collection…',
  galleryImageCount: '{count} image(s)', galleryExported: '{count} image(s) · exported by Image Collector',
  timeoutFontSize: "Timed out reading the page's default font size", timeoutZoom: 'Timed out reading the current page zoom',
  timeoutTabList: 'Timed out reading the tab list', timeoutSettings: 'Timed out reading extension settings',
  timeoutSyncSettings: 'Timed out reading synced settings', timeoutTaskRecovery: 'Timed out recovering task state',
  copySuccess: 'Copied to clipboard', smartRuleVersionUnsupported: 'The smart-collection rule version is not supported and was skipped',
  smartCollectionNamePlaceholder: 'For example: Large PNG',
  includeSelectorsPlaceholder: '.gallery img, picture source',
  excludeSelectorsPlaceholder: '.avatar, .icon',
  adapterHostPlaceholder: 'xiaohongshu.com or *.example.com',
  adapterSelectorPlaceholder: '.note-container img',
  adapterAttributesPlaceholder: 'data-original,data-full',
  libraryFormatAll: 'All formats', libraryFormatOther: 'Other',
  librarySortUpdated: 'Recently updated', librarySortWidth: 'Width', librarySortHeight: 'Height', librarySortSize: 'File size',
  libraryScopeFavorites: 'My favorites', libraryScopeAllImages: 'All images', libraryScopeAllAssets: 'All assets',
  libraryScopeDuplicates: 'Duplicate images', libraryScopeSimilar: 'Similar images', libraryScopeInvalid: 'Invalid images',
  keepLargestDimension: 'Keep largest dimensions', keepLargestFile: 'Keep largest file', keepOriginal: 'Prefer original',
  ariaScanScope: 'Collection scope', ariaTabSelection: 'Tab selection', ariaFilterPreset: 'Filter preset',
  ariaMinSize: 'Minimum file size in KB', ariaMaxSize: 'Maximum file size in KB', ariaAspectFilter: 'Filter by aspect ratio',
  ariaLibraryScope: 'Library filter scope', ariaDedupeFilter: 'Duplicate filter', ariaKeepStrategy: 'Keep strategy',
  ariaPreviewCollection: 'Change collection',
  previewCopyAll: 'Copy all addresses', previewOpenSource: 'Open source page', previewEditTags: 'Edit tags', ariaMinAspect: 'Minimum aspect ratio', ariaMaxAspect: 'Maximum aspect ratio', ariaSourceFilter: 'Filter by discovery source', ariaZipLayout: 'ZIP folder grouping', ariaConflictAction: 'File conflict handling', ariaSmartCollectionFilter: 'Smart collection filter', ariaLibrarySearch: 'Search the library', ariaSmartCollectionManager: 'Smart collection management', ariaLibraryFormat: 'Filter by format', ariaLibraryMinWidth: 'Library minimum width', ariaLibraryMaxWidth: 'Library maximum width', ariaLibraryMinHeight: 'Library minimum height', ariaLibraryMaxHeight: 'Library maximum height', ariaLibraryMinSize: 'Library minimum file size in KB', ariaLibraryMaxSize: 'Library maximum file size in KB', ariaLibrarySort: 'Library sort', ariaSizeDistribution: 'File size distribution', ariaLibraryMinAspect: 'Library minimum aspect ratio', ariaLibraryMaxAspect: 'Library maximum aspect ratio', ariaAspectDistribution: 'Aspect ratio distribution', ariaHistory: 'Scan and download history', ariaSettings: 'Extension settings', ariaScanRules: 'Scan rules', ariaSiteAdapters: 'Site adapter rules', ariaSyncSettings: 'Settings sync', ariaImageDetails: 'Image details', similarThresholdLabel: 'Similarity threshold', cleanupInvalidAction: 'Clear invalid', cleanupUnfavoritedAction: 'Clear non-favorited', cleanupDuplicatesAction: 'Clear duplicates', dataOperationFailed: 'Local data operation failed; see the extension console for details', cacheWriteFailedQuota: 'The local cache is full, so image copies could not be saved', cacheWriteFailedTooLarge: 'The image exceeds the per-item cache limit and was not saved', cacheWriteFailedGeneric: 'Cache writes failed {count} time(s)'
});

Object.assign(TRANSLATIONS.zh, { disabledSmartCollection: '{name}（已停用）', bulkDeleteCountConfirm: '确定删除选中的 {count} 项素材吗？其中 {hidden} 项被当前筛选隐藏。', taskPageSummary: '第 {page} 页 · 本页 {count} 项 / 共 {total} 项' });
Object.assign(TRANSLATIONS.en, { disabledSmartCollection: '{name} (Disabled)', bulkDeleteCountConfirm: 'Delete {count} selected resources? {hidden} are hidden by the current filters.', taskPageSummary: 'Page {page} · {count} shown / {total} total' });

function platformShortcutModifier(platform = navigator.userAgentData?.platform || navigator.platform || '') {
  return /mac|iphone|ipad/i.test(platform) ? '⌘' : 'Ctrl';
}

function t(key, values = {}) {
  const raw = TRANSLATIONS[state.language]?.[key] ?? TRANSLATIONS.zh[key] ?? key;
  const text = Array.isArray(raw) ? raw : String(raw);
  if (Array.isArray(text)) return text;
  return text.replace(/\{(\w+)\}/g, (_match, name) => String(values[name] ?? ''));
}

// Data-layer failures carry a code and a Chinese diagnostic; the UI shows a
// localised message and logs the raw one instead of leaking the diagnostic.
function describeError(error, fallbackKey) {
  if (error?.isDataError) {
    console.error('[Image Collector] local data operation failed', error.code, error.message);
    return t(fallbackKey);
  }
  return error?.message || t(fallbackKey);
}

function cacheWriteFailureText(cacheState) {
  if (!cacheState?.failures) return '';
  if (cacheState.lastReason === 'quota') return t('cacheWriteFailedQuota');
  if (cacheState.lastReason === 'too-large') return t('cacheWriteFailedTooLarge');
  return t('cacheWriteFailedGeneric', { count: cacheState.failures });
}

function detectLanguage() {
  return String(navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

// A 360px panel leaves the search input too narrow for the full bilingual hint,
// so use the compact placeholder there and the descriptive one everywhere else.
function updateSearchPlaceholder() {
  const search = document.querySelector('#searchInput');
  if (search) search.placeholder = window.innerWidth <= 390 ? t('searchPageShort') : t('searchPage');
}

function applyLanguage() {
  els.zoomIn?.setAttribute('aria-label', state.language === 'en' ? 'Zoom in' : '放大');
  els.zoomOut?.setAttribute('aria-label', state.language === 'en' ? 'Zoom out' : '缩小');
  document.documentElement.lang = state.language === 'en' ? 'en' : 'zh-CN';
  setText(els.initGateLabel, t('initializing'));
  setText(els.shortcutHint, t('shortcutHint', { modifier: platformShortcutModifier() }));
  setText(els.language, state.language === 'en' ? '简体中文' : 'English');
  if (els.language) els.language.title = t('switchLanguage');
  if (els.refresh) {
    els.refresh.title = t('rescan');
    els.refresh.setAttribute('aria-label', t('rescan'));
  }
  document.querySelector('.page-summary')?.setAttribute('aria-label', t('currentPage'));
  document.querySelector('.view-switcher')?.setAttribute('aria-label', t('viewSwitcher'));
  document.querySelector('.filter-panel')?.setAttribute('aria-label', t('filterSection'));
  document.querySelector('#multiPagePanel')?.setAttribute('aria-label', t('multiPageTitle'));
  document.querySelector('#libraryView')?.setAttribute('aria-label', t('libraryTitle'));
  document.querySelector('#historyView')?.setAttribute('aria-label', t('historyTitle'));
  document.querySelector('#taskView')?.setAttribute('aria-label', t('taskCenter'));
  document.querySelector('#settingsView')?.setAttribute('aria-label', t('settingsTitle'));
  document.querySelector('.search-box')?.setAttribute('aria-label', t('searchImages'));
  els.sortSelect?.setAttribute('aria-label', t('sortImages'));
  els.minWidth?.setAttribute('aria-label', t('widthMin')); els.maxWidth?.setAttribute('aria-label', t('widthMax'));
  els.minHeight?.setAttribute('aria-label', t('heightMin')); els.maxHeight?.setAttribute('aria-label', t('heightMax'));
  els.formatTabs.forEach((tab) => tab.closest('.format-tabs')?.setAttribute('aria-label', t('formatFilter')));
  els.sourceTabs.forEach((tab) => tab.closest('.format-tabs')?.setAttribute('aria-label', t('sourceFilter')));
  els.scanLimit?.setAttribute('aria-label', t('maxImages'));
  document.querySelector('.save-option .help')?.setAttribute('title', t('saveHelp'));
  els.filenameTemplate.title = TRANSLATIONS[state.language].filenameTemplateHint;
  els.libraryScope?.setAttribute('aria-label', t('libraryScope'));
  els.libraryCollection?.setAttribute('aria-label', t('collectionFilter'));
  els.librarySearch?.setAttribute('aria-label', t('librarySearch'));
  els.conflictAction?.setAttribute('aria-label', t('conflictAction'));
  els.closePreview?.setAttribute('aria-label', t('closePreview'));
  if (els.previewImage) els.previewImage.alt = t('imagePreview');
  if (!state.tabId) setText(els.pageTitle, t('readingPage'));
  if (state.images.length && els.loading?.hidden) updateScanStatus();
  else if (!state.images.length && els.loading?.hidden) setScanStatusText(t('scanningStatus'), 'active');
  setViewTabLabel(els.pageViewButton, t('page'));
  setViewTabLabel(els.libraryViewButton, t('library'));
  setViewTabLabel(els.historyViewButton, t('history'));
  setViewTabLabel(els.taskViewButton, t('tasks'));
  setViewTabLabel(els.settingsViewButton, t('settings'));
  setText(els.scanActionLabel, t('rescan'));
  setText(els.filterEyebrow, t('filterEyebrow'));
  setText(els.filterTitle, t('sizeFilterTitle'));
  setText(els.multiPageEyebrow, t('multiPageEyebrow'));
  setText(els.multiPageTitle, t('multiPageTitle'));
  setText(els.multiPageScopeLabel, t('multiPageScope'));
  setText(els.selectAllTabs, t('selectAllTabs')); setText(els.clearSelectedTabs, t('clearSelectedTabs')); setText(els.scanMultiPage, t('scanMultiPage'));
  const multiPageOptions = [t('currentTabScope'), t('selectedTabsScope', { count: 0 }).replace(/\s*0\s*/g, '…'), t('windowTabsScope', { count: 0 }).replace(/\s*0\s*/g, '…')];
  [...(els.multiPageScope?.options || [])].forEach((option, index) => { if (multiPageOptions[index]) option.textContent = multiPageOptions[index]; });
  setText(els.resultsTitle, t('resultsTitle'));
  setText(els.resultsEyebrow, t('resultsEyebrow'));
  setText(els.selectionToolsLabel, t('selectionTools'));
  setText(els.downloadOptionsLabel, t('downloadOptions'));
  setText(els.downloadEyebrow, t('downloadEyebrow'));
  if (els.filterPreset?.options[0]) els.filterPreset.options[0].textContent = t('filterPreset');
  if (els.selectionPreset?.options[0]) els.selectionPreset.options[0].textContent = t('selectionPreset');
  setText(els.saveFilterPreset, t('saveFilter')); setText(els.deleteFilterPreset, t('deletePreset')); setText(els.saveSelectionPreset, t('saveSelection')); setText(els.invertSelection, t('invert'));
  setText(els.newCollection, t('newCollection')); setText(els.exportLibrary, t('exportLibrary')); setText(els.exportLibraryResultsJson, t('exportFilteredJson')); setText(els.exportLibraryResultsCsv, t('exportFilteredCsv')); setText(els.importLibrary, t('importLibrary'));
  setText(els.exportLibraryMarkdown, t('exportLibraryMarkdown')); setText(els.exportLibraryHtml, t('exportLibraryHtml')); setText(els.exportLibraryContactSheet, t('exportLibraryContactSheet'));
  if (!state.preview) setText(els.previewTitle, t('preview')); setText(els.copyImageUrl, t('copyUrl')); setText(els.openImageUrl, t('openUrl')); els.zoomReset.title = t('reset');
  if (els.previewErrorText) els.previewErrorText.textContent = t('previewUnavailable');
  if (els.previewErrorDetail && !els.previewError?.hidden) els.previewErrorDetail.textContent = t('previewFailureHint', { count: state.preview ? previewCandidates(state.preview).length : 0 });
  setText(els.retryPreview, t('previewRetry')); setText(els.openPreviewPage, t('openPreviewPage'));
  if (els.previewPrevious) els.previewPrevious.setAttribute('aria-label', t('previousImage'));
  if (els.previewNext) els.previewNext.setAttribute('aria-label', t('nextImage'));
  renderPreviewNavigation();
  setText(document.querySelector('.filter-content-heading p'), t('filterLiveHint'));
  updateFilterSummary();
  setText(els.clearFilters, t('clear'));
  const dimensionLabels = [...document.querySelectorAll('.dimension-slider .slider-label > span')];
  if (dimensionLabels[0]) dimensionLabels[0].textContent = t('width');
  if (dimensionLabels[1]) dimensionLabels[1].textContent = t('height');
  const editorLabels = [...document.querySelectorAll('.dimension-editor label > span:first-child')];
  editorLabels.forEach((label, index) => { label.textContent = index % 2 === 0 ? t('minimum') : t('maximum'); });
  const formatLabelNode = document.querySelector('.format-filter .slider-label > span'); if (formatLabelNode) formatLabelNode.textContent = t('format');
  const formatHint = document.querySelector('.format-hint'); if (formatHint) formatHint.textContent = t('formatHint');
  const sourceLabelNode = document.querySelector('.source-filter .slider-label > span'); if (sourceLabelNode) sourceLabelNode.textContent = t('sourceFilter');
  const sourceHint = document.querySelector('.source-filter .format-hint'); if (sourceHint) sourceHint.textContent = t('sourceFilterHint');
  const originalLabel = document.querySelector('.original-filter span'); if (originalLabel) originalLabel.textContent = t('originalOnly');
  const originalHint = document.querySelector('.original-filter small'); if (originalHint) originalHint.textContent = t('originalHint');
  const aspectLabel = document.querySelector('.aspect-filter > span'); if (aspectLabel) aspectLabel.textContent = t('aspectRatio');
  const aspectOptions = [t('allRatios'), t('landscape'), t('portrait'), t('square')]; [...(els.aspectRatio?.options || [])].forEach((option, index) => { if (aspectOptions[index]) option.textContent = aspectOptions[index]; });
  const selectAllLabel = document.querySelector('.select-all span'); if (selectAllLabel) selectAllLabel.textContent = t('selectAll');
  updateSearchPlaceholder();
  const sortLabel = document.querySelector('.sort-control > span'); if (sortLabel) sortLabel.textContent = t('sort');
  const sortOptions = [t('pageOrder'), t('widthDesc'), t('heightDesc'), t('areaDesc'), t('nameAsc')]; [...(els.sortSelect?.options || [])].forEach((option, index) => { if (sortOptions[index]) option.textContent = sortOptions[index]; });
  [...els.formatTabs].forEach((tab) => { const format = tab.dataset.format; if (format === 'video') return; const labels = { all: t('all'), jpeg: 'JPEG', png: 'PNG', webp: 'WEBP', avif: 'AVIF', animated: t('animated'), other: t('other') }; const count = tab.querySelector('[data-count]')?.textContent || '0'; tab.innerHTML = `${labels[format] || format} <strong data-count>${count}</strong>`; });
  if (els.loading?.lastChild) els.loading.lastChild.textContent = ` ${t('scanning')}`;
  renderSourceTabs();
  const saveText = document.querySelector('.save-option > span'); if (saveText) saveText.textContent = t('saveLocation');
  const downloadCaption = document.querySelector('.download-caption-note'); if (downloadCaption) downloadCaption.textContent = t('downloadSupport');
  const labelFor = (id) => document.querySelector(`#${id}`)?.closest('label')?.querySelector('span');
  const zipLayoutLabel = labelFor('zipLayout'); if (zipLayoutLabel) zipLayoutLabel.textContent = t('zipLayout');
  const conflictLabel = labelFor('conflictAction'); if (conflictLabel) conflictLabel.textContent = t('conflictAction');
  labelFor('namingMode').textContent = t('namingMode');
  ['smartNaming', 'originalNaming', 'customNaming'].forEach((key, index) => { els.namingMode.options[index].textContent = t(key); });
  document.querySelector('#filenameTemplateHint').textContent = els.filenameTemplate.title;
  const filenameLabel = labelFor('filenameTemplate'); if (filenameLabel) filenameLabel.textContent = t('filenameTemplate');
  const dateFolderLabel = document.querySelector('.date-folder-setting > span'); if (dateFolderLabel) dateFolderLabel.textContent = t('dateFolder');
  setText(document.querySelector('#downloadAdvancedLabel'), t('downloadAdvanced'));
  const zipOptions = [t('noGrouping'), t('bySite'), t('byFormat'), t('bySiteFormat'), t('byPage'), t('byDate'), t('bySitePage'), t('bySiteDate')]; [...(els.zipLayout?.options || [])].forEach((option, index) => { if (zipOptions[index]) option.textContent = zipOptions[index]; });
  const conflictOptions = [t('conflictUniquify'), t('conflictOverwrite'), t('conflictPrompt')]; [...(els.conflictAction?.options || [])].forEach((option, index) => { if (conflictOptions[index]) option.textContent = conflictOptions[index]; });
  setText(els.exportJson, t('json')); setText(els.exportCsv, t('csv')); setText(els.exportMarkdown, t('exportMarkdown')); setText(els.exportHtml, t('exportHtml')); setText(els.exportContactSheet, t('exportContactSheet')); setText(els.copyFilteredUrls, t('copyFilteredUrls'));
  setText(els.pageFavoriteSelected, t('pageFavoriteSelected')); setText(els.pageTagSelected, t('pageTagSelected')); setText(els.pageArchiveSelected, t('pageArchiveSelected'));
  setText(els.batchActionTagLabel, t('batchDialogTagLabel')); setText(els.batchActionCollectionLabel, t('batchDialogCollectionLabel')); setText(els.batchActionCancel, t('batchDialogCancel')); setText(els.batchActionConfirm, t('batchDialogConfirm'));
  if (els.batchActionClose) els.batchActionClose.setAttribute('aria-label', t('batchDialogClose'));
  setText(els.onboardingTitle, t('onboardingTitle'));
  setText(els.onboardingSteps, t('onboardingSteps'));
  if (els.onboardingClose) els.onboardingClose.setAttribute('aria-label', t('onboardingDismiss'));
  const note = document.querySelector('.download-note'); if (note) note.textContent = t('zipNote');
  setText(els.progressLabel, t('downloadProgress'));
  if (els.downloadProgress && !els.downloadProgress.hidden && els.progressDetail && !els.progressDetail.textContent) els.progressDetail.textContent = t('waitingTask');
  const libraryTitle = document.querySelector('#libraryView h2'); if (libraryTitle) libraryTitle.textContent = t('libraryTitle');
  if (els.refreshLibrary) els.refreshLibrary.textContent = t('refresh');
  document.querySelector('.smart-collection-card')?.setAttribute('aria-label', t('smartCollections'));
  setText(els.libraryExactLabel, t('libraryExactLabel'));
  setText(els.libraryExportLabel, t('libraryExportLabel'));
  setText(els.libraryCleanupLabel, t('libraryCleanupLabel'));
  setText(els.smartCollectionTitle, t('smartCollections')); setText(els.smartCollectionHint, t('smartCollectionHint')); setText(els.syncPageFilters, t('syncPageFilters')); setText(els.reapplySmartCollections, t('reapplySmartCollections')); setText(els.newSmartCollection, t('newSmartCollection'));
  setText(els.smartRuleNameLabel, t('smartRuleName')); setText(els.smartRuleLogicLabel, t('smartRuleLogic')); setText(els.smartConditionsLabel, t('smartConditions')); setText(els.addSmartCondition, t('addCondition')); setText(els.cancelSmartCollection, t('cancelSmartCollection')); setText(els.saveSmartCollection, t('saveSmartCollection'));
  if (els.smartCollectionName) els.smartCollectionName.placeholder = t('smartCollectionNamePlaceholder');
  if (els.smartCollectionLogic) { const logicOptions = [t('smartAnd'), t('smartOr')]; [...els.smartCollectionLogic.options].forEach((option, index) => { option.textContent = logicOptions[index]; }); }
  if (els.librarySearch) els.librarySearch.placeholder = t('librarySearch');
  if (els.libraryMinWidth) els.libraryMinWidth.placeholder = t('libraryMinWidth');
  if (els.libraryMaxWidth) els.libraryMaxWidth.placeholder = t('libraryMaxWidth');
  if (els.libraryMinHeight) els.libraryMinHeight.placeholder = t('libraryMinHeight');
  if (els.libraryMaxHeight) els.libraryMaxHeight.placeholder = t('libraryMaxHeight');
  if (els.libraryMinSize) els.libraryMinSize.placeholder = t('libraryMinSize');
  if (els.libraryMaxSize) els.libraryMaxSize.placeholder = t('libraryMaxSize');
  const libraryEmptyTitle = document.querySelector('#libraryEmpty strong'); if (libraryEmptyTitle) libraryEmptyTitle.textContent = t('libraryEmpty');
  const libraryEmptyHint = document.querySelector('#libraryEmpty span'); if (libraryEmptyHint) libraryEmptyHint.textContent = t('libraryEmptyHint');
  updateEmptyState();
  const presetLabels = { 'size-small': t('sizePresetSmall'), 'size-medium': t('sizePresetMedium'), 'aspect-landscape': t('landscape'), 'aspect-portrait': t('portrait'), 'aspect-square': t('square') };
  document.querySelectorAll('[data-library-preset]').forEach((button) => { if (presetLabels[button.dataset.libraryPreset]) button.textContent = presetLabels[button.dataset.libraryPreset]; });
  setText(els.smartCollectionEmpty, t('smartRulesEmpty'));
  if (!els.smartCollectionEditor?.hidden) {
    const draft = smartRuleFromEditor();
    els.smartConditionList?.replaceChildren();
    draft.conditions.forEach(addSmartConditionRow);
    updateSmartRulePreview();
  }
  renderSmartCollectionManager();
  renderLibraryMetricDistribution();
  const allImagesOption = [...(els.libraryScope?.options || [])].find((option) => option.value === 'all'); if (allImagesOption) allImagesOption.textContent = t('allImages');
  const favoritesOption = [...(els.libraryScope?.options || [])].find((option) => option.value === 'favorites'); if (favoritesOption) favoritesOption.textContent = t('myFavorites');
  const historyTitle = document.querySelector('#historyView h2'); if (historyTitle) historyTitle.textContent = t('historyTitle');
  setText(els.clearHistory, t('clearHistory'));
  setText(els.refreshHistory, t('refresh'));
  const blocks = [...document.querySelectorAll('#historyView .history-block-heading strong')]; if (blocks[0]) blocks[0].textContent = t('recentScans'); if (blocks[1]) blocks[1].textContent = t('downloads');
  const historyEmptyTitle = document.querySelector('#historyEmpty strong'); if (historyEmptyTitle) historyEmptyTitle.textContent = t('historyEmpty');
  const historyEmptyHint = document.querySelector('#historyEmpty span'); if (historyEmptyHint) historyEmptyHint.textContent = t('historyEmptyHint');
  const taskTitle = document.querySelector('#taskView h2'); if (taskTitle) taskTitle.textContent = t('taskCenter');
  if (els.refreshTasks) els.refreshTasks.textContent = t('refresh');
  if (els.retryAllTasks) els.retryAllTasks.textContent = t('retryFailed');
  if (els.exportFailureReport) els.exportFailureReport.textContent = t('exportFailureReport');
  const settingsTitle = document.querySelector('#settingsView h2'); if (settingsTitle) settingsTitle.textContent = t('settingsTitle');
  if (els.refreshStorage) els.refreshStorage.textContent = t('refresh');
  if (els.clearLibrary) els.clearLibrary.textContent = t('clearLibrary');
  if (els.resetSettings) els.resetSettings.textContent = t('resetSettings');
  const settingsNote = document.querySelector('.settings-note'); if (settingsNote) settingsNote.textContent = t('settingsNote');
  const scanLabel = document.querySelector('.scan-options label:first-child > span'); if (scanLabel) scanLabel.textContent = t('scanLimit');
  const sizeLabel = document.querySelector('.metric-slider .slider-label > span'); if (sizeLabel) sizeLabel.textContent = t('fileSize');
  const aspectRangeLabel = document.querySelector('.aspect-range-filter .slider-label > span'); if (aspectRangeLabel) aspectRangeLabel.textContent = t('aspectRange');
  const aspectNames = { all: t('all'), landscape: t('ratioLandscape'), portrait: t('ratioPortrait'), square: t('ratioSquare') };
  els.aspectVisualTabs.forEach((tab) => { const text = tab.querySelector('span'); if (text) text.textContent = aspectNames[tab.dataset.aspect] || tab.dataset.aspect; });
  const librarySizeLabel = document.querySelector('.library-visual-filters .mini-range-control:first-child > span'); if (librarySizeLabel) librarySizeLabel.textContent = t('fileSize');
  const libraryAspectLabel = document.querySelector('.library-visual-filters .mini-range-control:last-child > span'); if (libraryAspectLabel) libraryAspectLabel.textContent = t('aspectRatio');
  const scrollLabel = document.querySelector('.scan-options label:nth-child(2) > span'); if (scrollLabel) scrollLabel.textContent = t('autoScroll');
  const scanOptions = t('imageOptions'); [...(els.scanLimit?.options || [])].forEach((option, index) => { if (scanOptions[index]) option.textContent = scanOptions[index]; });
  const libraryFormatOptions = [t('libraryFormatAll'), 'JPEG', 'PNG', 'WEBP', 'AVIF', t('animated'), t('formatVideo'), t('libraryFormatOther')]; [...(els.libraryFormat?.options || [])].forEach((option, index) => { if (libraryFormatOptions[index]) option.textContent = libraryFormatOptions[index]; });
  const librarySortOptions = [t('librarySortUpdated'), t('librarySortWidth'), t('librarySortHeight'), t('librarySortSize')]; [...(els.librarySort?.options || [])].forEach((option, index) => { if (librarySortOptions[index]) option.textContent = librarySortOptions[index]; });
  // 3.3.1: options, aria-labels, and preview actions that were never localised.
  const libraryScopeOptions = [t('libraryScopeFavorites'), t('libraryScopeAllImages')];
  [...(els.libraryScope?.options || [])].forEach((option, index) => { if (libraryScopeOptions[index]) option.textContent = libraryScopeOptions[index]; });
  const dedupeOptions = [t('libraryScopeAllAssets'), t('libraryScopeDuplicates'), t('libraryScopeSimilar'), t('libraryScopeInvalid')];
  [...(els.libraryDuplicateScope?.options || [])].forEach((option, index) => { if (dedupeOptions[index]) option.textContent = dedupeOptions[index]; });
  const keepOptions = [t('keepLargestDimension'), t('keepLargestFile'), t('keepOriginal')];
  [...(els.duplicateStrategy?.options || [])].forEach((option, index) => { if (keepOptions[index]) option.textContent = keepOptions[index]; });
  const setAria = (selector, key) => { const node = document.querySelector(selector); if (node) node.setAttribute('aria-label', t(key)); };
  setAria('#multiPageScope', 'ariaScanScope');
  setAria('#tabSelectionList', 'ariaTabSelection');
  setAria('#filterPreset', 'ariaFilterPreset');
  setAria('#minSize', 'ariaMinSize');
  setAria('#maxSize', 'ariaMaxSize');
  setAria('#aspectVisualTabs', 'ariaAspectFilter');
  setAria('#aspectRatio', 'ariaAspectFilter');
  setAria('#libraryScope', 'ariaLibraryScope');
  setAria('#libraryDuplicateScope', 'ariaDedupeFilter');
  setAria('#duplicateStrategy', 'ariaKeepStrategy');
  setAria('#previewCollectionSelect', 'ariaPreviewCollection');
  setText(els.previewCopyCandidates, t('previewCopyAll'));
  setText(els.previewOpenSource, t('previewOpenSource'));
  if (state.preview) updatePreviewLabels(state.preview);
  else setText(els.previewDownload, t('downloadImage'));
  setText(els.previewEditTags, t('previewEditTags'));
  // Any static aria-label whose text already exists as a translation value is
  // localised automatically, using both languages so switching back also works.
  const labelToKey = new Map();
  ['zh', 'en'].forEach((lang) => Object.entries(TRANSLATIONS[lang] || {}).forEach(([key, value]) => {
    if (typeof value === 'string' && value) labelToKey.set(value, key);
  }));
  document.querySelectorAll('[aria-label], [title]').forEach((node) => {
    ['aria-label', 'title'].forEach((attribute) => {
      const key = labelToKey.get(node.getAttribute(attribute) || '');
      if (!key) return;
      const translated = TRANSLATIONS[state.language]?.[key];
      if (typeof translated === 'string' && translated) node.setAttribute(attribute, translated);
    });
  });
  // Leaf static label spans are localised the same way, skipping the dynamic
  // content areas whose text is produced by the app itself.
  const dynamicAreas = '#imageGrid, #libraryGrid, #duplicateGroupList, #taskList, #smartCollectionList, #previewDetailsList, #tabSelectionList, #scanHistory';
  document.querySelectorAll('span').forEach((node) => {
    if (node.children.length || node.id) return;
    if (node.closest(dynamicAreas)) return;
    const key = labelToKey.get((node.textContent || '').trim());
    if (!key) return;
    const translated = TRANSLATIONS[state.language]?.[key];
    if (typeof translated === 'string' && translated) node.textContent = translated;
  });
  setText(els.cleanupInvalid, t('cleanupInvalidAction'));
  setText(els.cleanupUnfavorited, t('cleanupUnfavoritedAction'));
  setText(els.cleanupDuplicates, t('cleanupDuplicatesAction'));
  setText(els.selectAllLibrary?.nextElementSibling, t('selectAll')); setText(els.invertLibrarySelection, t('invertLibrarySelection')); setText(els.clearLibrarySelection, t('clearLibrarySelection')); setText(els.bulkFavorite, t('bulkFavorite')); setText(els.bulkTag, t('bulkTag')); setText(els.bulkCollection, t('bulkCollection')); setText(els.bulkDelete, t('bulkDelete'));
  const taskEmptyTitle = document.querySelector('#taskEmpty strong'); if (taskEmptyTitle) taskEmptyTitle.textContent = t('taskEmpty');
  const taskEmptyHint = document.querySelector('#taskEmpty span'); if (taskEmptyHint) taskEmptyHint.textContent = t('taskEmptyHint');
  setText(els.cancelButton, t('cancel'));
  if (els.retryButton) {
    els.retryButton.innerHTML = `${t('retryFailedItems')} <span id="retryCount">${els.retryCount?.textContent || '0'}</span>`;
    els.retryCount = $('#retryCount');
  }
  const initialProgressDetail = els.progressDetail; if (initialProgressDetail && (!initialProgressDetail.textContent || initialProgressDetail.textContent === t('waitingTask'))) initialProgressDetail.textContent = t('waitingTask');
  renderCollectionOptions();
  renderSmartCollectionOptions();
  renderSiteAdapters();
  renderTabList();
  updateMultiPageSummary();
  const cardLabels = { video: ['videoSettings', 'videoScopeHint'], rules: ['customScanRules', 'appliesToSite'], sites: ['siteAdapters', 'matchesByHost'], sync: ['syncTitle', 'noImageSync'], appearance: ['appearanceTitle', 'localSettings'], migration: ['configMigration', 'json'] };
  for (const [name, [heading, hint]] of Object.entries(cardLabels)) {
    const card = document.querySelector(`[data-settings-card="${name}"]`);
    if (!card) continue;
    setText(card.querySelector('h3'), t(heading)); setText(card.querySelector('.settings-card-hint'), t(hint)); card.setAttribute('aria-label', t(heading));
  }
  const migrationNote = document.querySelector('.settings-migration-note'); if (migrationNote) migrationNote.textContent = t('configMigrationNote');
  setText(els.exportScanConfig, t('exportScanConfig')); setText(els.importScanConfig, t('importScanConfig'));
  setText(els.appearanceTitle, t('appearanceTitle')); setText(els.themeModeLabel, t('themeMode')); setText(els.compactModeLabel, t('compactMode')); setText(els.compactModeHint, t('compactModeHint')); setText(els.openShortcuts, t('openShortcuts')); if (els.shortcutStatus) els.shortcutStatus.textContent = t('shortcutPageHint');
  const themeOptions = [t('themeAuto'), t('themeLight'), t('themeDark')]; [...(els.themeMode?.options || [])].forEach((option, index) => { if (themeOptions[index]) option.textContent = themeOptions[index]; });
  for (const [id, key] of Object.entries({ includeSelectors: 'includeSelectors', excludeSelectors: 'excludeSelectors', adapterHost: 'hostPattern', adapterSelector: 'imageSelector', adapterAttributes: 'extraAttributes', adapterCollection: 'archiveCollection' })) setText(document.getElementById(id)?.closest('label')?.querySelector('span'), t(key));
  const fieldHints = [...document.querySelectorAll('#settingsView .settings-field small')];
  [t('includeSelectorsHint'), t('excludeSelectorsHint')].forEach((hint, index) => { if (fieldHints[index]) fieldHints[index].textContent = hint; });
  const scanToggles = [...document.querySelectorAll('#settingsView .settings-toggle-grid label > span')];
  [t('scanCssBackground'), t('scanVideoPosters'), t('includeIframes')].forEach((label, index) => { if (scanToggles[index]) scanToggles[index].textContent = label; });
  setText(els.saveScanRules, t('saveScanRules')); setText(els.saveSiteAdapter, t('saveSiteAdapter')); setText(els.clearSiteAdapter, t('clearForm')); setText(els.saveSyncSettings, t('saveSyncSettings'));
  const syncLabel = document.querySelector('#syncSettings + span strong'); if (syncLabel) syncLabel.textContent = t('useChromeSync');
  const syncDescription = document.querySelector('#syncSettings + span small'); if (syncDescription) syncDescription.textContent = t('syncDescription');
  if (els.includeSelectors) els.includeSelectors.placeholder = t('includeSelectorsPlaceholder');
  if (els.excludeSelectors) els.excludeSelectors.placeholder = t('excludeSelectorsPlaceholder');
  if (els.adapterHost) els.adapterHost.placeholder = t('adapterHostPlaceholder');
  if (els.adapterSelector) els.adapterSelector.placeholder = t('adapterSelectorPlaceholder');
  if (els.adapterAttributes) els.adapterAttributes.placeholder = t('adapterAttributesPlaceholder');
  updateSliderUI('width'); updateSliderUI('height');
  els.widthValue?.setAttribute('title', `${t('widthMin')} / ${t('widthMax')}`);
  els.heightValue?.setAttribute('title', `${t('heightMin')} / ${t('heightMax')}`);
  setText($('#formatVideoLabel'), t('formatVideo'));
  setText(els.videoQuickLabel, t('formatVideo'));
  els.videoQuickFilter?.setAttribute('title', t('videoOnlyHint'));
  setText(els.videoSniffEyebrow, t('videoSniff').toUpperCase());
  setText(els.videoSniffTitle, t('videoSniff'));
  setText(els.videoSniffHint, t('videoSniffHint'));
  setText(els.videoSniffRefresh, t('sniffRefresh'));
  setText(els.videoSniffClear, t('sniffClear'));
  setText(els.videoSettingsTitle, t('videoSettings'));
  setText(els.videoScopeHint, t('videoScopeHint'));
  setText(els.videoSniffSettingLabel, t('videoSniffSetting'));
  setText(els.videoSniffSettingHint, t('videoSniffSettingHint'));
  const sniffEmptyTitle = els.sniffedVideoEmpty?.querySelector('span');
  const sniffEmptyHint = els.sniffedVideoEmpty?.querySelector('small');
  if (sniffEmptyTitle) sniffEmptyTitle.textContent = t('noSniffedVideos');
  if (sniffEmptyHint) sniffEmptyHint.textContent = t('noSniffedVideosHint');
  if (els.videoSniffPanel) els.videoSniffPanel.setAttribute('aria-label', t('videoSniff'));
  renderVideoSniffPanel();
  updateWorkbench();
}

// The narrow-panel status dot is coloured purely from this attribute, so every
// textual status update must keep it in sync (amber active / green complete / red failed).
function setScanStatusText(text, scanState = 'active') {
  setText(els.scanStatus, text);
  if (els.scanStatus) els.scanStatus.dataset.scanState = scanState;
}

function setScanPhase(phase) {
  state.scanPhase = phase;
  const text = t(phase);
  if (text) {
    setScanStatusText(text, phase === 'complete' ? 'complete' : (phase === 'failed' || phase === 'cancelled') ? 'failed' : 'active');
    setText(els.loadingLabel, text);
  }
}

function setLoading(loading, phase = 'scanning') {
  els.loading.hidden = !loading;
  if (loading) {
    els.grid.replaceChildren();
    els.empty.hidden = true;
    setScanPhase(phase);
  } else if (!['failed', 'cancelled'].includes(state.scanPhase)) {
    state.scanPhase = 'complete';
  }
  updateWorkbench();
}
function updateScanStats() {
  globalThis.CollectorWorkflows?.updateContinuation();
  if (!els.scanStats) return;
  const stats = state.scanStats || {};
  const values = {
    discovered: Number(stats.discovered) || state.images.length,
    skipped: Number(stats.skipped) || 0,
    dimensions: Number(stats.dimensionsChecked) || 0,
    failed: Number(stats.dimensionsFailed) || 0,
    reused: Number(stats.metadataReused) || 0,
    skippedMetadata: Number(stats.dimensionsSkipped) > 0 ? ' · ' + t('scanMetadataSkipped', { count: stats.dimensionsSkipped }) : '',
    truncated: stats.metadataTruncated ? ' · ' + t('scanMetadataTruncated', { count: stats.metadataTruncated }) : '',
    partial: stats.partial ? ' · ' + t('scanPartial') : ''
  };
  els.scanStats.textContent = t('scanStats', values);
}

function updateScanStatus() {
  setScanStatusText(`${t('imageCount', { count: state.images.length })}${state.duplicateCount ? ` · ${t('duplicates', { count: state.duplicateCount })}` : ''}`, 'complete');
}
function fileName(url) { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || 'image'); } catch { return 'image'; } }
function getDomainLetter(url) { try { return new URL(url).hostname.replace(/^www\./, '').slice(0, 1).toUpperCase() || ''; } catch { return ''; } }
function showToast(message, { kind = 'info' } = {}) {
  clearTimeout(state.toastTimer);
  els.toast.textContent = message;
  updateToastPosition();
  els.toast.classList.add('show');
  state.toastTimer = setTimeout(() => els.toast.classList.remove('show'), kind === 'success' ? 3000 : 5000);
}

// Keep the size slider label in KB while preserving the existing px labels.
function displayLimit(axis, value, side) {
  const maxInput = axis === 'size' ? els.maxSize : els['max' + capitalize(axis)];
  const max = Number(maxInput?.max) || 5000;
  const unit = axis === 'size' ? 'KB' : 'px';
  return value === 0 && side === 'min' ? t('unlimited') : value === max && side === 'max' ? t('unlimited') : String(value) + unit;
}
