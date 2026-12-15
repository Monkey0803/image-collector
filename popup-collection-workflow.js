/* Workbench adapters for shared collection and output rules. */
(function () {
  'use strict';
  const translations = {
    zh: {
      editSite: '调整当前站点规则', previewSite: '预览当前页匹配结果', mismatch: '请填写与当前网页匹配的域名和有效选择器。', hits: '匹配到 {count} 项素材。{sample}', continueScan: '{reason}，继续扫描', limit: '达到本次扫描上限', budget: '扫描时间或滚动次数已达上限', unavailable: '部分页面未能读取',
      separate: '独立音轨', muxed: '内嵌音轨', refreshRetry: '刷新并重试视频', originalQuick: '原图', largeQuick: '大图', animatedQuick: '动图', unsavedQuick: '未下载', reason: '失败原因', login: '需登录', access: '访问受限', expired: '链接失效', rate: '请求过多', network: '网络异常', other: '其他',
      willSkip: '预计跳过已下载的 {count} 项', profiles: '下载方案', apply: '应用', saveProfile: '保存为新方案', rename: '重命名', remove: '删除', noProfile: '尚未保存方案', profileName: '请输入唯一的方案名称', deleteProfile: '删除下载方案“{name}”？当前设置会保留。', applied: '已应用下载方案', estimate: '共 {count} 项，预计跳过 {skip} · 静态图 {format} · 已知源文件 {size}', paths: '预计路径（最多 3 项，重名由浏览器处理）', quick: '快捷筛选', videoSource: '视频来源 {index}', candidate: '预览与下载地址',
      refreshFailures: '刷新失败项来源', resume: '继续采集', retryOne: '重试此项', more: '加载更多', clearFilter: '显示全部', all: '全部', ok: '成功', errors: '失败', queued: '未执行', copyFailures: '复制失败链接', downloadBatch: '下载全部成功素材', records: '采集记录', noRecords: '粘贴链接采集后可在这里继续。', openBatch: '查看批次', removeBatch: '删除记录', removeConfirm: '删除此批采集进度和结果记录？已入库素材会保留。', busy: '其他窗口正在处理该批次。', pausing: '当前链接处理完成后暂停。', progress: '已处理 {processed}/{total}，成功 {success}，失败 {failed}，发现 {found} 项素材，重复 {duplicates}，无效链接 {invalid}。',
      linkImport: '批量链接采集', links: '每行一个页面或媒体链接（最多 500 个）', collect: '开始采集', retry: '重试失败项', stop: '暂停',
      refreshSelected: '刷新选中素材来源', refreshSource: '刷新来源地址', skipDownloaded: '跳过此前已下载的素材', imageFormat: '静态图片格式', original: '原文件', maxEdge: '图片最长边', unlimited: '不限', videoQuality: '视频清晰度上限', highest: '最高可用',
      outputHint: '取消勾选可强制重新下载。格式与尺寸只处理静态图，动图及视频保留原文件。视频无匹配清晰度时明确失败。',
      saved: '此前已下载', refreshing: '正在重新采集来源…', refreshed: '已刷新来源地址，可再次下载。', noMatch: '无法唯一匹配原素材，原记录已保留。可打开来源重新选择。', noSource: '没有可用的 HTTP(S) 来源页面。',
      failed: '操作失败，请重试。', selectFirst: '请先选择素材。', collecting: '正在采集 {current}/{total}…', pending: '等待采集', success: '已采集 {count} 项素材', partial: '采集到 {count} 项，页面结果可能不完整；可重试。',
      batchDone: '成功 {success}，失败 {failed}，重复 {duplicates}，无效链接 {invalid}。', invalid: '无效链接', invalidRow: '无效输入 {index}', empty: '请输入有效 HTTP(S) 链接，每批最多 500 个。', stopped: '已停止，保留已采集结果。',
      files: '下载文件', zip: '下载 ZIP', library: '查看素材库', working: '处理中…', preferenceFailed: '下载偏好保存失败，请重试。', openSource: '打开来源', qualityLoading: '正在获取视频信息…', qualityRetry: '重新获取', qualityFailed: '部分视频信息无法读取，仍可下载。', noAudio: '无音轨', qualityLimit: '没有符合清晰度上限的版本，请手动选择。', chooseQuality: '下载清晰度', unknownSize: '大小未知', estimated: '约', noQuality: '没有可选择的清晰度，保留原文件下载。'
    },
    en: {
      editSite: 'Edit rules for this site', previewSite: 'Preview matches on this page', mismatch: 'Enter a valid selector and a host matching the current page.', hits: '{count} matching assets. {sample}', continueScan: '{reason}. Continue scanning', limit: 'Scan limit reached', budget: 'Time or scroll limit reached', unavailable: 'Some pages could not be read',
      separate: 'Separate audio', muxed: 'Embedded audio', refreshRetry: 'Refresh and retry video', originalQuick: 'Original', largeQuick: 'Large', animatedQuick: 'Animated', unsavedQuick: 'Not downloaded', reason: 'Failure reason', login: 'Sign in', access: 'Restricted', expired: 'Link unavailable', rate: 'Rate limit', network: 'Network', other: 'Other',
      willSkip: 'Will skip {count} previously downloaded items', profiles: 'Download profiles', apply: 'Apply', saveProfile: 'Save new profile', rename: 'Rename', remove: 'Delete', noProfile: 'No saved profiles', profileName: 'Enter a unique profile name', deleteProfile: 'Delete “{name}”? Current settings will be kept.', applied: 'Profile applied', estimate: '{count} items, estimated skips {skip} · Still images {format} · Known source size {size}', paths: 'Estimated paths (up to 3, browser resolves conflicts)', quick: 'Quick filters', videoSource: 'Video source {index}', candidate: 'Preview and download URL',
      refreshFailures: 'Refresh failed sources', resume: 'Continue', retryOne: 'Retry this link', more: 'Load more', clearFilter: 'Show all', all: 'All', ok: 'Succeeded', errors: 'Failed', queued: 'Pending', copyFailures: 'Copy failed URLs', downloadBatch: 'Download successful results', records: 'Collection history', noRecords: 'Collect links to resume a batch here.', openBatch: 'View batch', removeBatch: 'Delete record', removeConfirm: 'Delete this batch and its progress? Library assets will be kept.', busy: 'Another window is processing this batch.', pausing: 'Pausing after this link.', progress: 'Processed {processed}/{total}. Succeeded {success}, failed {failed}, assets {found}, duplicates {duplicates}, invalid URLs {invalid}.',
      linkImport: 'Collect pasted links', links: 'One page or media URL per line (up to 500)', collect: 'Start collecting', retry: 'Retry failed links', stop: 'Pause',
      refreshSelected: 'Refresh selected sources', refreshSource: 'Refresh source URL', skipDownloaded: 'Skip previously saved assets', imageFormat: 'Static image format', original: 'Original file', maxEdge: 'Image longest edge', unlimited: 'Unlimited', videoQuality: 'Video resolution limit', highest: 'Highest available',
      outputHint: 'Uncheck to force another download. Conversion and resizing apply to static images; animations and videos keep their original file. Unavailable video quality fails explicitly.',
      saved: 'Previously downloaded', refreshing: 'Collecting the source again…', refreshed: 'Source URL refreshed. Ready to download again.', noMatch: 'Could not uniquely match the original asset. The record was preserved. Open its source to select again.', noSource: 'No usable HTTP(S) source page.',
      failed: 'Operation failed. Please retry.', selectFirst: 'Select assets first.', collecting: 'Collecting {current}/{total}…', pending: 'Waiting', success: 'Collected {count} asset(s)', partial: 'Collected {count} asset(s); the page may be incomplete. Retry is available.',
      batchDone: 'Succeeded {success}, failed {failed}, duplicates {duplicates}, invalid URLs {invalid}.', invalid: 'Invalid URL', invalidRow: 'Invalid entry {index}', empty: 'Enter valid HTTP(S) URLs, up to 500 per batch.', stopped: 'Stopped. Collected results were preserved.',
      files: 'Download files', zip: 'Download ZIP', library: 'View library', working: 'Working…', preferenceFailed: 'Could not save download preferences. Retry.', openSource: 'Open source', qualityLoading: 'Loading video information…', qualityRetry: 'Retry', qualityFailed: 'Some video details are unavailable. You can still download.', noAudio: 'No audio', qualityLimit: 'No quality matches your limit. Choose a version manually.', chooseQuality: 'Download quality', unknownSize: 'Size unknown', estimated: 'Approx.', noQuality: 'No selectable resolution. Original download remains available.'
    }
  };
  const text = (key, values = {}) => (translations[state.language]?.[key] || translations.zh[key]).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
  let history = []; let savedKeys = new Set(); let collecting = false; let stopped = false;
  const controls = { skipDownloaded: document.querySelector('#skipDownloaded'), imageFormat: document.querySelector('#imageOutputFormat'), imageMaxEdge: document.querySelector('#imageMaxEdge'), videoMaxHeight: document.querySelector('#videoMaxHeight') };
  state.outputPreferences = { skipDownloaded: false, imageFormat: 'original', imageMaxEdge: 0, videoMaxHeight: 0 };
  let preferencesChanged = false;
  function updatePreferences() {
    for (const [key, control] of Object.entries(controls)) control.type === 'checkbox' ? control.checked = Boolean(state.outputPreferences[key]) : control.value = String(state.outputPreferences[key]);
  }
  function refreshBadges() {
    savedKeys = CollectionWorkflow.downloadIndex(history, state.outputPreferences);
    if (state.quickAsset === 'unsaved') applyFilters();
    else updateOutput();
    for (const grid of [els.grid, els.libraryGrid]) {
      for (const card of grid.children) {
        const image = grid === els.grid ? state.images.find((item) => item.id === card.dataset.imageId) : state.libraryRecords.get(card.dataset.url);
        if (image) decorate(card.querySelector('.card-meta'), image);
      }
    }
  }
  async function refreshHistory() { history = await ImageCollectorDB.listAllDownloads(); refreshBadges(); }
  function decorate(meta, image) {
    if (!meta) return;
    meta.querySelector('[data-downloaded-badge]')?.remove();
    if (!alreadySaved(image)) return;
    const badge = document.createElement('span'); badge.className = 'format-badge'; badge.dataset.downloadedBadge = ''; badge.textContent = text('saved'); meta.append(badge);
  }
  function alreadySaved(image) {
    return CollectionWorkflow.downloadIdentities(image).some((key) => savedKeys.has(key));
  }
  function matchesQuick(image, filter) {
    switch (filter) {
      case 'original': return Boolean(image.original || image.originalCandidates?.length);
      case 'large': return !isVideoResult(image) && Math.max(image.width || 0, image.height || 0) >= 1920;
      case 'animated': return MediaCore.mediaKind(image) === 'animated';
      case 'unsaved': return !alreadySaved(image);
      default: return true;
    }
  }
  const resumeScan = document.querySelector('#continueScan');
  function updateContinuation() {
    const reason = state.scanStats?.reasons?.[0];
    resumeScan.hidden = !reason;
    resumeScan.disabled = els.refresh.disabled;
    if (reason) resumeScan.textContent = text('continueScan', { reason: text(reason) });
  }
  resumeScan.addEventListener('click', () => {
    resumeScan.disabled = true;
    void scanPage({ quiet: true, continueScan: true });
  });
  const siteResult = document.querySelector('#siteResult');
  document.querySelector('#editActiveSite').addEventListener('click', async () => {
    try {
      const tab = await chrome.tabs.get(state.tabId);
      if (!tabCanBeScanned(tab)) throw new Error();
      const adapter = state.siteAdapters.find((item) => siteHostMatches(item.hostPattern, tab.url));
      clearSiteAdapterForm();
      els.adapterHost.value = adapter?.hostPattern || new URL(tab.url).hostname;
      els.adapterSelector.value = adapter?.selector || '';
      els.adapterAttributes.value = adapter?.attributes.join(', ') || '';
      els.adapterCollection.value = adapter?.collectionId || '';
      switchView('settings');
      els.adapterHost.closest('details').open = true;
      els.adapterSelector.focus();
    } catch { showToast(t('pageAccessError')); }
  });
  for (const field of [els.adapterSelector, els.adapterAttributes, els.adapterHost]) {
    field.addEventListener('input', () => { siteResult.textContent = ''; });
  }
  document.querySelector('#previewSite').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true; siteResult.textContent = text('working');
    const selector = els.adapterSelector.value.trim();
    const hostPattern = els.adapterHost.value.trim();
    const attributes = normalizeTextList(els.adapterAttributes.value).slice(0, 20);
    try {
      const tab = await chrome.tabs.get(state.tabId);
      if (!siteHostMatches(hostPattern, tab.url) || !selector) throw new Error();
      document.querySelector(selector);
      const result = await scanOneTab(tab, state.scanId, false, 0, {
        autoScroll: false, scanRules: { ...state.scanRules, includeSelectors: '' },
        siteAdapters: [{ id: 'preview', selector, hostPattern, attributes }]
      });
      if (selector === els.adapterSelector.value.trim() && hostPattern === els.adapterHost.value.trim()) {
        const hits = result.images.filter((item) => item.adapterIds.includes('preview'));
        siteResult.textContent = text('hits', { count: hits.length, sample: hits.slice(0, 3).map((item) => fileName(item.url)).join(' · ') });
      }
    } catch { siteResult.textContent = text('mismatch'); }
    finally { button.disabled = false; }
  });
  const quick = document.querySelector('#quickAssets');
  quick.addEventListener('click', (event) => {
    const button = event.target.closest('[data-quick]');
    if (!button) return;
    state.quickAsset = state.quickAsset === button.dataset.quick ? '' : button.dataset.quick;
    if (state.format === 'video') state.format = 'all';
    applyFilters();
  });
  document.querySelector('#taskReason').addEventListener('change', (event) => changeTaskFilter('failed', event.target.value));
  const profile = document.querySelector('#downloadProfile');
  const paths = document.querySelector('#pathPreview');
  const settings = document.querySelector('.wb-download-settings');
  const outputKeys = ['saveAs', 'zipLayout', 'conflictAction', 'namingMode', 'filenameTemplate', 'dateFolder'];
  let profiles = [];
  let previewTimer;
  let previewGeneration = 0;
  function currentSettings() {
    const values = Object.fromEntries(outputKeys.map((key) => [key, state[key]]));
    return MediaCore.downloadOptions({ ...values, ...state.outputPreferences, filenameTemplate: els.filenameTemplate.value, language: state.language });
  }
  function updateOutput(scope = currentDownloadScope()) {
    for (const button of quick.querySelectorAll('[data-quick]')) {
      button.setAttribute('aria-pressed', String(button.dataset.quick === (state.quickAsset || '') && state.format !== 'video'));
    }
    const label = document.querySelector('#downloadScopeDescription');
    if (!label) return;
    const options = currentSettings();
    const pending = options.skipDownloaded ? scope.targets.filter((image) => !alreadySaved(image)) : scope.targets;
    const known = pending.reduce((total, image) => total + Math.max(0, Number(image.size) || 0), 0);
    const format = options.imageFormat === 'original' ? text('original') : options.imageFormat.toUpperCase();
    let summary = document.querySelector('#outputSummary');
    if (!summary) {
      summary = document.createElement('div'); summary.id = 'outputSummary'; summary.className = 'settings-field-hint';
      label.after(summary);
    }
    let notice = document.querySelector('#outputNotice');
    if (!notice) {
      notice = document.createElement('div'); notice.id = 'outputNotice'; notice.className = 'wb-output-notice';
      document.querySelector('.wb-download-controls').before(notice);
    }
    const skip = scope.targets.length - pending.length;
    notice.hidden = !skip;
    notice.textContent = skip ? text('willSkip', { count: skip }) : '';
    summary.hidden = !scope.targets.length;
    summary.textContent = text('estimate', { count: scope.targets.length, skip: scope.targets.length - pending.length, format, size: known ? formatBytes(known) : text('unknownSize') });
    clearTimeout(previewTimer);
    const generation = ++previewGeneration;
    if (!settings.open || !paths.closest('details').open) return;
    paths.replaceChildren();
    const images = pending.slice(0, 3).map((item) => MediaCore.downloadDescriptor(item));
    if (!images.length) return;
    const zip = state.downloadFormat === 'zip';
    previewTimer = setTimeout(async () => {
      try {
        const names = await chrome.runtime.sendMessage({ type: 'previewOutputPaths', settings: options, images, zip });
        if (generation !== previewGeneration) return;
        paths.textContent = text('paths');
        for (const name of names) { const line = document.createElement('div'); line.textContent = name; paths.append(line); }
      } catch { if (generation === previewGeneration) paths.textContent = text('failed'); }
    }, 120);
  }
  els.filenameTemplate.addEventListener('input', () => updateOutput());
  settings.addEventListener('toggle', () => updateOutput(), true);
  settings.addEventListener('change', () => updateOutput());
  function renderProfiles(id = profile.value) {
    profile.replaceChildren();
    for (const item of profiles) profile.add(new Option(item.name, item.id));
    if (!profiles.length) profile.add(new Option(text('noProfile'), ''));
    if (profiles.some((item) => item.id === id)) profile.value = id;
    for (const key of ['applyProfile', 'renameProfile', 'deleteProfile']) document.getElementById(key).disabled = !profiles.length;
  }
  async function publishProfiles(next, id) {
    await chrome.storage.local.set({ downloadProfiles: next });
    profiles = next; renderProfiles(id);
  }
  async function editProfile(rename) {
    const selected = profiles.find((item) => item.id === profile.value);
    const id = rename ? selected.id : crypto.randomUUID();
    const snapshot = rename ? selected : { id, options: currentSettings(), mode: state.downloadFormat };
    await promptUIValue(text(rename ? 'rename' : 'saveProfile'), text('profileName'), async (name) => {
      if (!name.trim() || profiles.some((item) => item.id !== id && item.name === name.trim())) throw new Error();
      await publishProfiles([...profiles.filter((item) => item.id !== id), { ...snapshot, name: name.trim() }], id);
    });
  }
  document.querySelector('#saveProfile').addEventListener('click', () => editProfile(false));
  document.querySelector('#renameProfile').addEventListener('click', () => editProfile(true));
  document.querySelector('#deleteProfile').addEventListener('click', () => {
    const id = profile.value;
    confirmUIAction(text('deleteProfile', { name: profile.selectedOptions[0].textContent }), () => publishProfiles(profiles.filter((item) => item.id !== id)));
  });
  async function applyProfile(item) {
    const options = MediaCore.downloadOptions(item.options);
    options.namingMode = MediaCore.namingMode(options);
    const outputPreferences = Object.fromEntries(Object.keys(controls).map((key) => [key, options[key]]));
    const patch = Object.fromEntries(outputKeys.map((key) => [key, options[key]]));
    if (!await saveRuleConfiguration(patch, { host: settings, local: { outputPreferences }, retry: () => applyProfile(item) })) return;
    for (const key of outputKeys) els[key][els[key].type === 'checkbox' ? 'checked' : 'value'] = state[key];
    syncNamingControls();
    state.downloadFormat = item.mode === 'zip' ? 'zip' : 'files';
    preferencesChanged = true;
    state.outputPreferences = outputPreferences;
    updatePreferences(); refreshBadges(); updateWorkbench();
    showToast(text('applied'), { kind: 'success' });
  }
  document.querySelector('#applyProfile').addEventListener('click', () => applyProfile(profiles.find((item) => item.id === profile.value)));
  renderProfiles();
  chrome.storage.local.get({ downloadProfiles: [] }).then((data) => {
    profiles = data.downloadProfiles; renderProfiles();
  }).catch(() => showToast(text('failed')));
  function translate() {
    updateContinuation();
    quick.setAttribute('aria-label', text('quick'));
    renderProfiles();
    document.querySelectorAll('[data-flow-label]').forEach((node) => { node.textContent = text(node.dataset.flowLabel); });
    document.querySelector('#linkImportInput').setAttribute('aria-label', text('links'));
    for (const [key, control] of Object.entries(controls)) control.setAttribute('aria-label', text({ imageMaxEdge: 'maxEdge', videoMaxHeight: 'videoQuality' }[key] || key));
    filter.setAttribute('aria-label', text('linkImport'));
    refreshBadges(); renderBatch();
    if (document.querySelector('#batchRecords').open) void showRecords().catch(() => showToast(text('failed')));
  }
  chrome.storage.local.get({ outputPreferences: null }).then(({ outputPreferences }) => {
    if (outputPreferences && !preferencesChanged) {
      const options = MediaCore.downloadOptions(outputPreferences);
      for (const key of Object.keys(controls)) if (options[key] !== undefined) state.outputPreferences[key] = options[key];
    }
    updatePreferences(); void refreshHistory().catch(() => {});
  }).catch(() => {});
  for (const [key, control] of Object.entries(controls)) control.addEventListener('change', async () => {
    preferencesChanged = true;
    const value = control.type === 'checkbox' ? control.checked : key === 'imageFormat' ? control.value : Number(control.value);
    state.outputPreferences = { ...state.outputPreferences, [key]: value };
    refreshBadges();
    try { await chrome.storage.local.set({ outputPreferences: state.outputPreferences }); document.querySelector('#sourceRefreshStatus').textContent = ''; }
    catch { document.querySelector('#sourceRefreshStatus').textContent = text('preferenceFailed'); }
  });
  chrome.runtime.onMessage.addListener((message) => { if (message.type === 'downloadTaskChanged') void refreshHistory().catch(() => {}); });

  async function collectSource(rawUrl, batchTab = false) {
    const parsed = CollectionWorkflow.parseLinks(rawUrl);
    if (parsed.items.length !== 1 || parsed.invalid.length) throw new Error(text('noSource'));
    const url = parsed.items[0].url;
    const open = await chrome.tabs.query({ currentWindow: true });
    let tab = open.find((item) => item.url === url); let owned = false;
    try {
      if (!tab) { tab = await chrome.tabs.create({ url, active: false }); owned = true; }
      if (batchTab && owned) activeTab = tab.id;
      const ready = await waitForTabComplete(tab.id);
      if (!ready || !/^https?:/.test(ready.url || '')) throw new Error(text('failed'));
      const result = await scanOneTab(ready, state.scanId, false, 0);
      const after = await chrome.tabs.get(tab.id);
      if (after.url !== ready.url) throw new Error(text('noMatch'));
      const images = new Map(result.images.map((image) => [image.url, image]));
      const sniffed = await chrome.runtime.sendMessage({ type: 'getSniffedVideos', tabId: ready.id });
      for (const video of sniffed?.videos || []) {
        if (video.pageUrl && video.pageUrl !== ready.url) continue;
        if (!images.has(video.url)) images.set(video.url, { ...MediaCore.downloadDescriptor(video), pageUrl: ready.url, frameUrl: ready.url, pageTitle: ready.title || '', source: 'VIDEO', videoMedia: true, videoSniffed: true, sniffKind: video.kind, sniffPlatform: video.platform, format: video.kind === 'manifest' ? (/\.mpd(?:$|[?#])/i.test(video.url) ? 'mpd' : 'm3u8') : MediaCore.formatFromUrl(video.url) || 'video' });
      }
      return { images: [...images.values()], partial: result.partial };
    } finally { if (batchTab) activeTab = null; if (owned && tab?.id) await chrome.tabs.remove(tab.id).catch(() => {}); }
  }
  async function refreshSource(image, record) {
    const source = image?.pageUrl || image?.frameUrl;
    if (!source) throw new Error(text('noSource'));
    const { images } = await collectSource(source);
    const fresh = CollectionWorkflow.matchFresh(image, images);
    if (!fresh) throw new Error(text('noMatch'));
    const descriptor = { ...image, ...fresh, offlineRestored: false, url: image.url, candidateUrls: [...new Set([fresh.url, ...(fresh.candidateUrls || []), ...(image.candidateUrls || [])])], originalCandidates: [fresh.url], preferredUrl: fresh.url, displayUrl: fresh.url };
    const saved = await ImageCollectorDB.getImage(image.url);
    if (saved) await ImageCollectorDB.updateImage(image.url, { ...MediaCore.downloadDescriptor(descriptor), valid: true, invalidReason: '' });
    if (record?.id) {
      const updated = await ImageCollectorDB.updateDownload(record.id, (current) => ({
        images: (current.images || []).map((item) => item.url === image.url ? descriptor : item),
        failedItems: (current.failedItems || []).map((item) => item.url === image.url ? { ...item, image: descriptor, candidateUrls: descriptor.candidateUrls } : item)
      }));
      if (updated) Object.assign(record, updated);
    }
    // Keep visible records and a currently open preview on the same descriptor.
    Object.assign(image, descriptor);
    if (state.preview?.url === image.url) Object.assign(state.preview, descriptor);
    await refreshLibraryData();
    return descriptor;
  }
  function addRefreshAction(container, image, record) {
    if (!image?.pageUrl && !image?.frameUrl) return;
    const button = document.createElement('button'); button.type = 'button'; button.className = 'subtle-button'; button.textContent = text('refreshSource');
    const message = document.createElement('span'); message.setAttribute('role', 'status');
    button.addEventListener('click', async () => {
      button.disabled = true; message.textContent = text('refreshing');
      try { await refreshSource(image, record); message.textContent = text('refreshed'); }
      catch (error) { message.textContent = error.message || text('failed'); }
      finally { button.disabled = false; }
    });
    container.append(button, message);
    if (record && isVideoResult(image)) {
      const retry = action(container, 'refreshRetry', async () => {
        retry.disabled = true; button.disabled = true; message.textContent = text('refreshing');
        try {
          const fresh = await refreshSource(image, record);
          await downloadImages([fresh], record.kind === 'zip', { ...record.options, skipDownloaded: true });
          message.textContent = WorkbenchUI.label(state.language, 'taskQueued');
        } catch (error) { message.textContent = error.message || text('failed'); }
        finally { retry.disabled = false; button.disabled = false; }
      });
    }
  }
  function addTaskRefreshAction(container, record) {
    const images = MediaCore.retryDescriptors(record);
    if (!images.some((image) => image.pageUrl || image.frameUrl)) return;
    const button = document.createElement('button'); button.type = 'button'; button.className = 'subtle-button'; button.textContent = text('refreshFailures');
    const status = document.createElement('span'); status.setAttribute('role', 'status');
    button.addEventListener('click', async () => {
      button.disabled = true; let success = 0; const errors = [];
      try {
        for (const image of images) {
          status.textContent = text('refreshing');
          try { await refreshSource(image, record); success++; } catch (error) { errors.push(error.message || text('failed')); }
        }
        status.textContent = text('batchDone', { success, failed: errors.length, duplicates: 0, invalid: 0 }) + (errors.length ? ' ' + [...new Set(errors)].join(' ') : '');
      } finally { button.disabled = false; }
    });
    container.append(button, status);
  }
  const previewRefresh = document.createElement('button'); previewRefresh.type = 'button'; previewRefresh.className = 'secondary-button'; previewRefresh.dataset.flowLabel = 'refreshSource';
  document.querySelector('#previewDetails').append(previewRefresh);
  const previewStatus = document.createElement('span'); previewStatus.className = 'settings-field-hint'; previewStatus.setAttribute('role', 'status'); previewRefresh.after(previewStatus);
  previewRefresh.addEventListener('click', async () => {
    const image = state.preview; if (!image) return;
    previewRefresh.disabled = true;
    previewStatus.textContent = text('refreshing');
    try { await refreshSource(image); if (state.preview === image && isVideoResult(image)) updatePreviewContent(image); previewStatus.textContent = text('refreshed'); }
    catch (error) { previewStatus.textContent = error.message || text('failed'); }
    finally { previewRefresh.disabled = false; }
  });
  const qualityPanel = document.createElement('div'); qualityPanel.className = 'settings-field'; qualityPanel.hidden = true;
  qualityPanel.classList.add('video-quality');
  const retryQuality = document.createElement('button');
  retryQuality.type = 'button'; retryQuality.className = 'subtle-button';
  retryQuality.dataset.flowLabel = 'qualityRetry'; retryQuality.hidden = true;
  const qualityLabel = document.createElement('label'); qualityLabel.className = 'settings-field';
  const qualityTitle = document.createElement('span'); qualityTitle.dataset.flowLabel = 'chooseQuality';
  const quality = document.createElement('select'); quality.id = 'availableVideoQuality'; quality.hidden = true;
  const qualityStatus = document.createElement('p'); qualityStatus.className = 'settings-field-hint'; qualityStatus.setAttribute('role', 'status');
  qualityLabel.append(qualityTitle, quality); qualityPanel.append(qualityLabel, qualityStatus, retryQuality);
  document.querySelector('.wb-preview-details').before(qualityPanel);
  const choice = document.createElement('select');
  choice.id = 'previewCandidateChoice';
  choice.hidden = true;
  document.querySelector('#previewCandidates').before(choice);
  choice.addEventListener('change', () => {
    const image = state.preview;
    if (!image) return;
    image.preferredUrl = choice.value;
    loadPreviewWithFallback(image);
  });

  const qualityCache = new Map();
  let qualityPort = null;
  let variants = [];
  let qualityIndex = -1;
  let manualQuality = false;

  function stopQuality() {
    const port = qualityPort;
    qualityPort = null;
    port?.disconnect();
  }

  function qualityLabelFor(item, index) {
    const dimensions = item.width && item.height ? item.width + ' × ' + item.height :
      item.height ? item.height + 'p' : text('videoSource', { index: index + 1 });
    const fields = [dimensions, ...MediaCore.codecLabels(item.codecs)];
    if (item.audioMode === 'separate') fields.push(text('separate'));
    if (item.audioMode === 'muxed' && !fields.some(field => /^(AAC|Opus|AC-3|E-AC-3|FLAC)$/.test(field))) fields.push(text('muxed'));
    if (item.audioMode === 'none') fields.push(text('noAudio'));
    if (item.size > 0) fields.push((item.estimated ? text('estimated') + ' ' : '') + formatBytes(item.size));
    return fields.join(' · ');
  }

  function renderQualities() {
    const labels = variants.map(qualityLabelFor);
    const options = labels.map((label, index) => {
      const name = labels.indexOf(label) === labels.lastIndexOf(label) ? label :
        label + ' · ' + text('videoSource', { index: index + 1 });
      return new Option(name, String(index));
    });
    quality.replaceChildren(...options);
    if (qualityIndex < 0 && options.length) {
      const placeholder = new Option(text('chooseQuality'), '');
      placeholder.disabled = true;
      quality.prepend(placeholder);
    }
    quality.value = qualityIndex < 0 ? '' : String(qualityIndex);
    quality.hidden = !options.length;
    qualityLabel.hidden = quality.hidden;
    quality.title = quality.selectedOptions[0]?.textContent || '';
    quality.setAttribute('aria-label', text('chooseQuality'));
  }

  function useQuality(index, reload) {
    const image = state.preview;
    const item = variants[index];
    if (!image || !item) return;
    qualityIndex = index;
    const previous = image.youtubeId ? image.youtubeItag : image.preferredUrl || image.url;
    const oldHeight = image.requestedVideoHeight;
    const stream = MediaCore.isStreamManifest(image);
    if (image.youtubeId) {
      if (image.youtubeItag !== item.youtubeItag) Object.assign(image, MediaCore.downloadDescriptor(item));
    } else if (!stream) image.preferredUrl = item.url;
    image.width = item.width || 0;
    image.height = item.height || 0;
    image.size = item.estimated ? 0 : item.size || 0;
    if (item.height && (manualQuality || image.youtubeId || stream || MediaCore.xClipKey(image.url))) image.requestedVideoHeight = item.height;
    else delete image.requestedVideoHeight;
    if (reload) {
      renderPreviewMetadata(image);
      renderPreviewDetails(image);
      if (previous !== (image.youtubeId ? image.youtubeItag : image.preferredUrl || image.url) || (stream && oldHeight !== image.requestedVideoHeight && manualQuality)) {
        loadPreviewWithFallback(image, { retry: true });
      }
    }
  }

  function showChoices(items, reload) {
    const image = state.preview;
    const limit = state.outputPreferences.videoMaxHeight;
    const previous = variants[qualityIndex];
    variants = items;
    const selected = manualQuality ? previous : MediaCore.chooseVideoVariant(items, limit);
    const match = items.findIndex(item => selected && item.url === selected.url &&
      (!selected.youtubeItag || selected.youtubeItag === item.youtubeItag) &&
      (!MediaCore.isStreamManifest(image) || item.height === selected.height));
    qualityIndex = match >= 0 ? match : limit && !manualQuality ? -1 : 0;
    if (items.length && qualityIndex >= 0) useQuality(qualityIndex, reload);
    renderQualities();
  }

  function requestQualities(image, retry = false) {
    stopQuality();
    const direct = !image.youtubeId && !MediaCore.isStreamManifest(image);
    const descriptor = MediaCore.downloadDescriptor(image);
    const key = JSON.stringify([image.url, image.candidateUrls, image.youtubeId, image.frameUrl, image.preferredUrl]);
    retryQuality.hidden = true;
    const cached = qualityCache.get(key);
    if (!retry && cached?.expires > Date.now()) {
      showChoices(cached.items, false);
      qualityStatus.textContent = qualityIndex < 0 ? text('qualityLimit') : '';
      return;
    }
    if (!retry && direct) showChoices(MediaCore.directVideoVariants(image), false);
    qualityStatus.textContent = text('qualityLoading');
    const fail = () => {
      stopQuality();
      retryQuality.hidden = false;
      qualityStatus.textContent = text('qualityFailed');
    };
    try {
      const port = chrome.runtime.connect({ name: 'video-qualities' });
      qualityPort = port;
      port.onDisconnect.addListener(() => { if (port === qualityPort) fail(); });
      port.onMessage.addListener(result => {
        if (port !== qualityPort || !state.preview) return;
        if (result.item) {
          const index = variants.findIndex(item => item.url === result.item.url);
          if (index >= 0) {
            variants[index] = result.item;
            const option = quality.querySelector('option[value="' + index + '"]');
            if (option) option.textContent = qualityLabelFor(result.item, index);
          }
          return;
        }
        stopQuality();
        if (!result.ok || !result.variants?.length) { fail(); return; }
        const items = direct ? result.variants : result.variants.filter(item => item.height > 0)
          .sort((a, b) => b.height - a.height || (b.bandwidth || 0) - (a.bandwidth || 0))
          .filter((item, i, all) => !i || item.height !== all[i - 1].height);
        if (!items.length) { fail(); return; }
        showChoices(items, true);
        if (direct && items.some(item => !item.size || (!item.audioMode && /\.mp4(?:[?#]|$)/i.test(item.url)))) { fail(); return; }
        qualityStatus.textContent = qualityIndex < 0 ? text('qualityLimit') : '';
        qualityCache.set(key, { items, expires: Date.now() + 300000 });
        if (qualityCache.size > 40) qualityCache.delete(qualityCache.keys().next().value);
      });
      port.postMessage({ image: descriptor });
    } catch { fail(); }
  }

  function previewChanged(image) {
    stopQuality();
    choice.setAttribute('aria-label', text('candidate'));
    choice.replaceChildren();
    if (!MediaCore.isVideoRecord(image)) for (const url of previewCandidates(image)) choice.add(new Option(url, url));
    choice.hidden = choice.length < 2;
    qualityPanel.hidden = !isVideoResult(image);
    variants = []; qualityIndex = -1; manualQuality = false;
    renderQualities();
    previewStatus.textContent = '';
    if (!qualityPanel.hidden) {
      image.previewMaxHeight = state.outputPreferences.videoMaxHeight;
      requestQualities(image);
    }
  }

  retryQuality.addEventListener('click', () => { if (state.preview) requestQualities(state.preview, true); });
  quality.addEventListener('change', () => {
    if (!quality.value || !state.preview) return;
    manualQuality = true;
    useQuality(Number(quality.value), true);
    quality.title = quality.selectedOptions[0]?.textContent || '';
    if (!qualityPort && retryQuality.hidden) qualityStatus.textContent = '';
  });
  const libraryStatus = document.createElement('p'); libraryStatus.className = 'settings-field-hint'; libraryStatus.setAttribute('role', 'status'); document.querySelector('#refreshSelectedSources').after(libraryStatus);
  document.querySelector('#refreshSelectedSources').addEventListener('click', async (event) => {
    const button = event.currentTarget; const images = selectedLibraryImages();
    if (!images.length) { libraryStatus.textContent = text('selectFirst'); return; }
    button.disabled = true;
    let succeeded = 0; const errors = [];
    try {
      for (const image of images) { libraryStatus.textContent = text('refreshing'); try { await refreshSource(image); succeeded++; } catch (error) { errors.push(error.message || text('failed')); } }
      libraryStatus.textContent = text('batchDone', { success: succeeded, failed: errors.length, duplicates: 0, invalid: 0 }) + (errors.length ? ' ' + [...new Set(errors)].join(' ') : '');
    } finally { button.disabled = false; }
  });

  const panel = document.querySelector('#linkImportPanel');
  const status = document.querySelector('#linkImportStatus');
  const results = document.querySelector('#linkImportResults');
  const filter = document.querySelector('#batchFilter');
  const batchList = document.querySelector('#batchList');
  let current = null;
  let activeTab = null;
  let visibleLimit = 50;
  window.addEventListener('pagehide', () => {
    stopped = true;
    if (activeTab) void chrome.tabs.remove(activeTab).catch(() => {});
  });
  function action(container, key, handler, danger = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = danger ? 'subtle-button danger' : 'subtle-button';
    button.textContent = text(key);
    button.addEventListener('click', () => { void Promise.resolve().then(handler).catch(() => showToast(text('failed'))); });
    container.append(button);
    return button;
  }
  function summary(batch) {
    return text('progress', { ...batch, success: batch.processed - batch.failed, invalid: batch.invalid.length });
  }
  function itemWithActions(list, title, detail) {
    const item = document.createElement('div'); item.className = 'history-item';
    const copy = document.createElement('div'); copy.className = 'history-item-copy';
    for (const value of [title, detail]) {
      const line = document.createElement('span'); line.textContent = value; copy.append(line);
    }
    const actions = document.createElement('div'); actions.className = 'history-item-actions';
    item.append(copy, actions); list.append(item);
    return actions;
  }
  function renderRows() {
    results.replaceChildren();
    if (!current) return;
    const rows = [...current.invalid.map((index) => ({ url: text('invalidRow', { index }), state: 'invalid' })), ...current.rows]
      .filter((row) => filter.value === 'all' || row.state === filter.value);
    for (const row of rows.slice(0, visibleLimit)) {
      const detail = row.error || text(({ success: 'success', invalid: 'invalid', running: 'working', pending: 'pending' })[row.state] || 'failed', { count: row.images?.length });
      const actions = itemWithActions(results, row.url, detail);
      if (row.images?.length) {
        for (const zip of [false, true]) action(actions, zip ? 'zip' : 'files', () => downloadImages(row.images, zip));
      }
      if (row.state === 'failed') action(actions, 'retryOne', () => start('one', current.rows.indexOf(row))).disabled = collecting;
    }
    if (rows.length > visibleLimit) action(results, 'more', () => {
      const previous = visibleLimit; visibleLimit += 50; renderRows();
      const next = results.children[previous]; next.tabIndex = -1; next.focus();
    });
    if (!rows.length) action(results, 'clearFilter', resetFilter);
  }
  function resetFilter() { filter.value = 'all'; visibleLimit = 50; renderRows(); }
  function renderBatch() {
    document.querySelector('#collectLinks').disabled = collecting;
    document.querySelector('#retryLinks').disabled = collecting || !current?.failed;
    document.querySelector('#resumeLinks').disabled = collecting || !current || current.processed === current.total;
    document.querySelector('#cancelLinks').disabled = !collecting || stopped;
    document.querySelector('#batchTools').hidden = !current;
    document.querySelector('#copyFailures').disabled = !current?.failed;
    document.querySelector('#batchDownload').disabled = collecting || !current || current.processed === current.failed;
    status.textContent = current ? (stopped && !collecting ? text('stopped') + ' ' : '') + summary(current) : '';
    renderRows();
  }
  async function showBatch(id, navigate = false) {
    if (collecting) return;
    const saved = await ImageCollectorDB.getBatch(id);
    if (collecting || !saved || !navigate && current) return;
    current = saved; stopped = false; filter.value = 'all'; visibleLimit = 50;
    renderBatch();
    if (navigate) {
      switchView('page'); showCaptureTools(); panel.open = true; panel.querySelector('summary').focus();
    }
  }
  async function showRecords() {
    const headers = await ImageCollectorDB.listBatches();
    batchList.replaceChildren();
    for (const header of headers) {
      const actions = itemWithActions(batchList, formatDateTime(header.createdAt), summary(header));
      action(actions, 'openBatch', () => showBatch(header.id, true)).disabled = collecting;
      action(actions, 'removeBatch', () => confirmUIAction(text('removeConfirm'), async () => {
        await withBatchLock(header.id, async () => {
          await ImageCollectorDB.deleteBatch(header.id);
          if (current?.id === header.id) { current = null; renderBatch(); }
        });
        await showRecords();
      }), true).disabled = collecting;
    }
    if (!headers.length) batchList.textContent = text('noRecords');
  }
  async function withBatchLock(id, work) {
    return navigator.locks.request('collector-batch-' + id, { ifAvailable: true }, async (lock) => {
      if (!lock) throw new Error(text('busy'));
      await work();
    });
  }
  async function collectRow(row) {
    let images;
    try {
      const result = row.kind === 'media' ? { images: [CollectionWorkflow.mediaLink(row.url)] } : await collectSource(row.url, true);
      images = result.images;
      if (!images.length) throw new Error(text('noMatch'));
      row.images = result.partial ? [...new Map([...row.images, ...images].map((image) => [image.url, image])).values()] : images;
      row.error = result.partial ? text('partial', { count: images.length }) : '';
      row.state = row.error ? 'failed' : 'success';
    } catch (error) { row.state = 'failed'; row.error = error.message || text('failed'); }
  }
  async function start(mode, index) {
    if (collecting) return;
    let batch = current;
    if (mode === 'new') {
      try { batch = CollectionWorkflow.createBatch(document.querySelector('#linkImportInput').value, crypto.randomUUID()); }
      catch { status.textContent = text('empty'); return; }
      if (!batch.total) { status.textContent = text('empty'); return; }
    }
    if (!batch) return;
    collecting = true; stopped = false; renderBatch();
    let error;
    try {
      await withBatchLock(batch.id, async () => {
        if (mode === 'new') await ImageCollectorDB.createBatch(batch);
        current = await ImageCollectorDB.getBatch(batch.id);
        if (!current) throw new Error(text('failed'));
        resetFilter();
        let lastDraw = 0;
        for (const row of CollectionWorkflow.batchQueue(current.rows, mode, index)) {
          if (stopped) break;
          const position = current.rows.indexOf(row);
          row.state = 'running'; row.error = '';
          if (performance.now() - lastDraw > 200 || !lastDraw) { renderBatch(); lastDraw = performance.now(); }
          status.textContent = text('collecting', { current: position + 1, total: current.total }) + ' ' + summary(current);
          await collectRow(row);
          Object.assign(current, CollectionWorkflow.batchStats(current.rows), { updatedAt: Date.now() });
          try { await ImageCollectorDB.saveBatchResult(current, position); }
          catch (failure) { current = await ImageCollectorDB.getBatch(batch.id); throw failure; }
        }
      });
      await refreshLibraryData();
    } catch (failure) { error = failure.message === text('busy') ? failure.message : text('failed'); }
    finally {
      collecting = false; renderBatch();
      if (error) status.textContent = error;
      if (document.querySelector('#batchRecords').open) void showRecords().catch(() => showToast(text('failed')));
    }
  }
  for (const [id, mode] of [['collectLinks', 'new'], ['retryLinks', 'failed'], ['resumeLinks', 'pending']]) {
    document.getElementById(id).addEventListener('click', () => start(mode));
  }
  document.querySelector('#cancelLinks').addEventListener('click', () => { stopped = true; renderBatch(); status.textContent = text('pausing'); });
  filter.addEventListener('change', () => { visibleLimit = 50; renderRows(); });
  document.querySelector('#copyFailures').addEventListener('click', () => copyText(current.rows.filter((row) => row.state === 'failed').map((row) => row.url).join('\n')));
  document.querySelector('#batchDownload').addEventListener('click', () => downloadImages(CollectionWorkflow.batchAssets(current.rows), false));
  document.querySelector('#batchRecords').addEventListener('toggle', (event) => {
    if (event.target.open) void showRecords().catch(() => { batchList.textContent = text('failed'); });
  });
  ImageCollectorDB.listBatches().then((headers) => {
    if (!current && headers.length) return showBatch(headers[0].id);
  }).catch(() => { status.textContent = text('failed'); });
  const library = document.createElement('button'); library.type = 'button'; library.className = 'subtle-button'; library.dataset.flowLabel = 'library';
  library.addEventListener('click', () => { state.libraryScope = 'all'; if (els.libraryScope) els.libraryScope.value = 'all'; switchView('library'); });
  document.querySelector('#linkImportResults').after(library);
  new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  globalThis.CollectorWorkflows = { updateContinuation, matchesQuick, updateOutput, decorate, addRefreshAction, addTaskRefreshAction, refreshSource, collectSource, previewChanged, stopQuality };
  translate();
})();
