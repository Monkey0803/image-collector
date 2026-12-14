/* Workbench adapters for shared collection and output rules. */
(function () {
  'use strict';
  const translations = {
    zh: {
      refreshFailures: '刷新失败项来源', resume: '继续采集', retryOne: '重试此项', more: '加载更多', clearFilter: '显示全部', all: '全部', ok: '成功', errors: '失败', queued: '未执行', copyFailures: '复制失败链接', downloadBatch: '下载全部成功素材', records: '采集记录', noRecords: '粘贴链接采集后可在这里继续。', openBatch: '查看批次', removeBatch: '删除记录', removeConfirm: '删除此批采集进度和结果记录？已入库素材会保留。', busy: '其他窗口正在处理该批次。', pausing: '当前链接处理完成后暂停。', progress: '已处理 {processed}/{total}，成功 {success}，失败 {failed}，发现 {found} 项素材，重复 {duplicates}，无效链接 {invalid}。',
      linkImport: '批量链接采集', links: '每行一个页面或媒体链接（最多 500 个）', collect: '开始采集', retry: '重试失败项', stop: '暂停',
      refreshSelected: '刷新选中素材来源', refreshSource: '刷新来源地址', skipDownloaded: '跳过此前已下载的素材', imageFormat: '静态图片格式', original: '原文件', maxEdge: '图片最长边', unlimited: '不限', videoQuality: '视频清晰度上限', highest: '最高可用',
      outputHint: '取消勾选可强制重新下载。格式与尺寸只处理静态图，动图及视频保留原文件。视频无匹配清晰度时明确失败。',
      saved: '此前已下载', refreshing: '正在重新采集来源…', refreshed: '已刷新来源地址，可再次下载。', noMatch: '无法唯一匹配原素材，原记录已保留。可打开来源重新选择。', noSource: '没有可用的 HTTP(S) 来源页面。',
      failed: '操作失败，请重试。', selectFirst: '请先选择素材。', collecting: '正在采集 {current}/{total}…', pending: '等待采集', success: '已采集 {count} 项素材', partial: '采集到 {count} 项，页面结果可能不完整；可重试。',
      batchDone: '成功 {success}，失败 {failed}，重复 {duplicates}，无效链接 {invalid}。', invalid: '无效链接', empty: '请输入有效 HTTP(S) 链接，每批最多 500 个。', stopped: '已停止，保留已采集结果。',
      files: '下载文件', zip: '下载 ZIP', library: '查看素材库', working: '处理中…', preferenceFailed: '下载偏好保存失败，请重试。', openSource: '打开来源', inspectQuality: '读取可用清晰度', chooseQuality: '下载清晰度', unknownSize: '大小未知', estimated: '约', qualitySelected: '已选择 {height}p，下载时重新解析来源。', noQuality: '没有可选择的清晰度，保留原文件下载。'
    },
    en: {
      refreshFailures: 'Refresh failed sources', resume: 'Continue', retryOne: 'Retry this link', more: 'Load more', clearFilter: 'Show all', all: 'All', ok: 'Succeeded', errors: 'Failed', queued: 'Pending', copyFailures: 'Copy failed URLs', downloadBatch: 'Download successful results', records: 'Collection history', noRecords: 'Collect links to resume a batch here.', openBatch: 'View batch', removeBatch: 'Delete record', removeConfirm: 'Delete this batch and its progress? Library assets will be kept.', busy: 'Another window is processing this batch.', pausing: 'Pausing after this link.', progress: 'Processed {processed}/{total}. Succeeded {success}, failed {failed}, assets {found}, duplicates {duplicates}, invalid URLs {invalid}.',
      linkImport: 'Collect pasted links', links: 'One page or media URL per line (up to 500)', collect: 'Start collecting', retry: 'Retry failed links', stop: 'Pause',
      refreshSelected: 'Refresh selected sources', refreshSource: 'Refresh source URL', skipDownloaded: 'Skip previously saved assets', imageFormat: 'Static image format', original: 'Original file', maxEdge: 'Image longest edge', unlimited: 'Unlimited', videoQuality: 'Video resolution limit', highest: 'Highest available',
      outputHint: 'Uncheck to force another download. Conversion and resizing apply to static images; animations and videos keep their original file. Unavailable video quality fails explicitly.',
      saved: 'Previously downloaded', refreshing: 'Collecting the source again…', refreshed: 'Source URL refreshed. Ready to download again.', noMatch: 'Could not uniquely match the original asset. The record was preserved. Open its source to select again.', noSource: 'No usable HTTP(S) source page.',
      failed: 'Operation failed. Please retry.', selectFirst: 'Select assets first.', collecting: 'Collecting {current}/{total}…', pending: 'Waiting', success: 'Collected {count} asset(s)', partial: 'Collected {count} asset(s); the page may be incomplete. Retry is available.',
      batchDone: 'Succeeded {success}, failed {failed}, duplicates {duplicates}, invalid URLs {invalid}.', invalid: 'Invalid URL', empty: 'Enter valid HTTP(S) URLs, up to 500 per batch.', stopped: 'Stopped. Collected results were preserved.',
      files: 'Download files', zip: 'Download ZIP', library: 'View library', working: 'Working…', preferenceFailed: 'Could not save download preferences. Retry.', openSource: 'Open source', inspectQuality: 'Load available qualities', chooseQuality: 'Download quality', unknownSize: 'Size unknown', estimated: 'Approx.', qualitySelected: 'Selected {height}p. The source will be resolved again when downloading.', noQuality: 'No selectable resolution. Original download remains available.'
    }
  };
  const text = (key, values = {}) => (translations[state.language]?.[key] || translations.zh[key]).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
  let history = []; let savedKeys = new Set(); let collecting = false; let stopped = false;
  const controls = { skipDownloaded: document.querySelector('#skipDownloaded'), imageFormat: document.querySelector('#imageOutputFormat'), imageMaxEdge: document.querySelector('#imageMaxEdge'), videoMaxHeight: document.querySelector('#videoMaxHeight') };
  state.outputPreferences = { skipDownloaded: false, imageFormat: 'original', imageMaxEdge: 0, videoMaxHeight: 0 };
  function updatePreferences() {
    for (const [key, control] of Object.entries(controls)) control.type === 'checkbox' ? control.checked = Boolean(state.outputPreferences[key]) : control.value = String(state.outputPreferences[key]);
  }
  function refreshBadges() {
    savedKeys = CollectionWorkflow.downloadIndex(history, state.outputPreferences);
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
    if (!CollectionWorkflow.downloadIdentities(image).some((key) => savedKeys.has(key))) return;
    const badge = document.createElement('span'); badge.className = 'format-badge'; badge.dataset.downloadedBadge = ''; badge.textContent = text('saved'); meta.append(badge);
  }
  function translate() {
    document.querySelectorAll('[data-flow-label]').forEach((node) => { node.textContent = text(node.dataset.flowLabel); });
    document.querySelector('#linkImportInput').setAttribute('aria-label', text('links'));
    for (const [key, control] of Object.entries(controls)) control.setAttribute('aria-label', text({ imageMaxEdge: 'maxEdge', videoMaxHeight: 'videoQuality' }[key] || key));
    filter.setAttribute('aria-label', text('linkImport'));
    refreshBadges(); renderBatch();
    if (document.querySelector('#batchRecords').open) void showRecords().catch(() => showToast(text('failed')));
  }
  chrome.storage.local.get({ outputPreferences: null }).then(({ outputPreferences }) => {
    if (outputPreferences) state.outputPreferences = { ...state.outputPreferences, ...MediaCore.downloadOptions(outputPreferences) };
    updatePreferences(); void refreshHistory().catch(() => {});
  }).catch(() => {});
  for (const [key, control] of Object.entries(controls)) control.addEventListener('change', async () => {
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
    const descriptor = { ...image, ...fresh, offlineRestored: false, url: image.url, candidateUrls: [...new Set([fresh.url, ...(fresh.candidateUrls || []), ...(image.candidateUrls || [])])], originalCandidates: [fresh.url], displayUrl: fresh.url };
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
  document.querySelector('.preview-detail-actions').insertBefore(previewRefresh, els.previewDownload);
  const previewStatus = document.createElement('span'); previewStatus.className = 'settings-field-hint'; previewStatus.setAttribute('role', 'status'); previewRefresh.after(previewStatus);
  previewRefresh.addEventListener('click', async () => {
    const image = state.preview; if (!image) return;
    previewRefresh.disabled = true;
    previewStatus.textContent = text('refreshing');
    try { await refreshSource(image); previewStatus.textContent = text('refreshed'); }
    catch (error) { previewStatus.textContent = error.message || text('failed'); }
    finally { previewRefresh.disabled = false; }
  });
  const qualityPanel = document.createElement('div'); qualityPanel.className = 'settings-field'; qualityPanel.hidden = true;
  const inspect = document.createElement('button'); inspect.id = 'inspectVideoQualities'; inspect.type = 'button'; inspect.className = 'subtle-button'; inspect.dataset.flowLabel = 'inspectQuality';
  const qualityLabel = document.createElement('label'); qualityLabel.className = 'settings-field';
  const qualityTitle = document.createElement('span'); qualityTitle.dataset.flowLabel = 'chooseQuality';
  const quality = document.createElement('select'); quality.id = 'availableVideoQuality'; quality.hidden = true;
  const qualityStatus = document.createElement('p'); qualityStatus.className = 'settings-field-hint'; qualityStatus.setAttribute('role', 'status');
  qualityLabel.append(qualityTitle, quality); qualityPanel.append(inspect, qualityLabel, qualityStatus);
  document.querySelector('.preview-body').append(qualityPanel);
  let qualityImage = null; let qualityGeneration = 0; let variants = [];
  function previewChanged(image) {
    if (qualityImage?.url === image.url) { qualityImage = image; return; }
    qualityGeneration++; qualityImage = image; variants = []; quality.replaceChildren(); quality.hidden = true; qualityStatus.textContent = ''; previewStatus.textContent = '';
    qualityPanel.hidden = !MediaCore.isVideoRecord(image); inspect.disabled = false;
  }
  inspect.addEventListener('click', async () => {
    const image = state.preview; if (!image) return;
    const generation = ++qualityGeneration; inspect.disabled = true; qualityStatus.textContent = text('working');
    try {
      const response = await chrome.runtime.sendMessage({ type: 'inspectVideoVariants', image: MediaCore.downloadDescriptor(image) });
      if (generation !== qualityGeneration || state.preview !== image) return;
      if (!response?.ok) throw new Error(response?.error || text('failed'));
      variants = response.variants.filter((item) => Number(item.height) > 0);
      quality.replaceChildren();
      const placeholder = document.createElement('option'); placeholder.value = ''; placeholder.textContent = text('chooseQuality'); placeholder.disabled = true; placeholder.selected = true; quality.append(placeholder);
      variants.forEach((variant, index) => {
        const option = document.createElement('option'); option.value = String(index); option.textContent = `${variant.height}p · ${variant.size > 0 ? (variant.estimated ? text('estimated') + ' ' : '') + formatBytes(variant.size) : text('unknownSize')}`; quality.append(option);
      });
      quality.hidden = !variants.length; quality.setAttribute('aria-label', text('chooseQuality')); qualityStatus.textContent = variants.length ? '' : text('noQuality');
    } catch (error) { if (generation === qualityGeneration) qualityStatus.textContent = error.message || text('failed'); }
    finally { if (generation === qualityGeneration) inspect.disabled = false; }
  });
  quality.addEventListener('change', () => {
    const variant = variants[Number(quality.value)]; if (!variant || qualityImage !== state.preview) return;
    const image = state.preview;
    if (image.youtubeId) Object.assign(image, MediaCore.downloadDescriptor(variant));
    Object.assign(image, { requestedVideoHeight: variant.height });
    qualityStatus.textContent = text('qualitySelected', { height: variant.height });
    if (image.youtubeId) updatePreviewContent(image);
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
    const rows = [...current.invalid.map((url) => ({ url, state: 'invalid' })), ...current.rows]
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
    if (collecting || !saved) return;
    current = saved; stopped = false; filter.value = 'all'; visibleLimit = 50;
    renderBatch();
    if (navigate) {
      switchView('page'); panel.open = true; panel.querySelector('summary').focus();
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
  globalThis.CollectorWorkflows = { decorate, addRefreshAction, addTaskRefreshAction, refreshSource, collectSource, previewChanged };
  translate();
})();
