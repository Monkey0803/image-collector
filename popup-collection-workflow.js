/* Workbench adapters for shared collection and output rules. */
(function () {
  'use strict';
  const translations = {
    zh: {
      refreshFailures: '刷新失败项来源',
      linkImport: '批量链接采集', links: '每行一个页面或媒体链接（最多 500 个）', collect: '开始采集', retry: '重试失败项', stop: '停止',
      refreshSelected: '刷新选中素材来源', refreshSource: '刷新来源地址', skipDownloaded: '跳过此前已下载的素材', imageFormat: '静态图片格式', original: '原文件', maxEdge: '图片最长边', unlimited: '不限', videoQuality: '视频清晰度上限', highest: '最高可用',
      outputHint: '取消勾选可强制重新下载。格式与尺寸只处理静态图，动图及视频保留原文件。视频无匹配清晰度时明确失败。',
      saved: '此前已下载', refreshing: '正在重新采集来源…', refreshed: '已刷新来源地址，可再次下载。', noMatch: '无法唯一匹配原素材，原记录已保留。可打开来源重新选择。', noSource: '没有可用的 HTTP(S) 来源页面。',
      failed: '操作失败，请重试。', selectFirst: '请先选择素材。', collecting: '正在采集 {current}/{total}…', pending: '等待采集', success: '已采集 {count} 项素材', partial: '采集到 {count} 项，页面结果可能不完整；可重试。',
      batchDone: '成功 {success}，失败 {failed}，重复 {duplicates}，无效链接 {invalid}。', invalid: '无效链接', empty: '请输入有效 HTTP(S) 链接，每批最多 500 个。', stopped: '已停止，保留已采集结果。',
      files: '下载文件', zip: '下载 ZIP', library: '查看素材库', working: '处理中…', preferenceFailed: '下载偏好保存失败，请重试。', openSource: '打开来源', inspectQuality: '读取可用清晰度', chooseQuality: '下载清晰度', unknownSize: '大小未知', estimated: '约', qualitySelected: '已选择 {height}p，下载时重新解析来源。', noQuality: '没有可选择的清晰度，保留原文件下载。'
    },
    en: {
      refreshFailures: 'Refresh failed sources',
      linkImport: 'Collect pasted links', links: 'One page or media URL per line (up to 500)', collect: 'Start collecting', retry: 'Retry failed links', stop: 'Stop',
      refreshSelected: 'Refresh selected sources', refreshSource: 'Refresh source URL', skipDownloaded: 'Skip previously saved assets', imageFormat: 'Static image format', original: 'Original file', maxEdge: 'Image longest edge', unlimited: 'Unlimited', videoQuality: 'Video resolution limit', highest: 'Highest available',
      outputHint: 'Uncheck to force another download. Conversion and resizing apply to static images; animations and videos keep their original file. Unavailable video quality fails explicitly.',
      saved: 'Previously downloaded', refreshing: 'Collecting the source again…', refreshed: 'Source URL refreshed. Ready to download again.', noMatch: 'Could not uniquely match the original asset. The record was preserved. Open its source to select again.', noSource: 'No usable HTTP(S) source page.',
      failed: 'Operation failed. Please retry.', selectFirst: 'Select assets first.', collecting: 'Collecting {current}/{total}…', pending: 'Waiting', success: 'Collected {count} asset(s)', partial: 'Collected {count} asset(s); the page may be incomplete. Retry is available.',
      batchDone: 'Succeeded {success}, failed {failed}, duplicates {duplicates}, invalid URLs {invalid}.', invalid: 'Invalid URL', empty: 'Enter valid HTTP(S) URLs, up to 500 per batch.', stopped: 'Stopped. Collected results were preserved.',
      files: 'Download files', zip: 'Download ZIP', library: 'View library', working: 'Working…', preferenceFailed: 'Could not save download preferences. Retry.', openSource: 'Open source', inspectQuality: 'Load available qualities', chooseQuality: 'Download quality', unknownSize: 'Size unknown', estimated: 'Approx.', qualitySelected: 'Selected {height}p. The source will be resolved again when downloading.', noQuality: 'No selectable resolution. Original download remains available.'
    }
  };
  const text = (key, values = {}) => (translations[state.language]?.[key] || translations.zh[key]).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
  let history = []; let savedKeys = new Set(); let collecting = false; let stopped = false; let batch = []; let invalid = []; let duplicates = 0;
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
    refreshBadges(); renderBatch();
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

  async function collectSource(rawUrl) {
    const parsed = CollectionWorkflow.parseLinks(rawUrl);
    if (parsed.items.length !== 1 || parsed.invalid.length) throw new Error(text('noSource'));
    const url = parsed.items[0].url;
    const open = await chrome.tabs.query({ currentWindow: true });
    let tab = open.find((item) => item.url === url); let owned = false;
    try {
      if (!tab) { tab = await chrome.tabs.create({ url, active: false }); owned = true; }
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
    } finally { if (owned && tab?.id) await chrome.tabs.remove(tab.id).catch(() => {}); }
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

  function renderBatch() {
    const list = document.querySelector('#linkImportResults'); list.replaceChildren();
    for (const row of [...invalid.map((url) => ({ url, state: 'invalid' })), ...batch]) {
      const item = document.createElement('div'); item.className = 'history-item';
      const copy = document.createElement('div'); copy.className = 'history-item-copy';
      const url = document.createElement('span'); url.textContent = row.url;
      const status = document.createElement('span'); status.textContent = row.error || (row.state === 'success' ? text('success', { count: row.images.length }) : row.state === 'invalid' ? text('invalid') : row.state === 'running' ? text('working') : text('pending'));
      copy.append(url, status); item.append(copy);
      if (row.images?.length) {
        const actions = document.createElement('div'); actions.className = 'history-item-actions';
        for (const zip of [false, true]) {
          const button = document.createElement('button'); button.type = 'button'; button.className = 'subtle-button'; button.textContent = text(zip ? 'zip' : 'files'); button.addEventListener('click', () => downloadImages(row.images, zip)); actions.append(button);
        }
        item.append(actions);
      }
      list.append(item);
    }
    document.querySelector('#collectLinks').disabled = collecting;
    document.querySelector('#retryLinks').disabled = collecting || !batch.some((row) => ['failed', 'pending'].includes(row.state));
    document.querySelector('#cancelLinks').disabled = !collecting;
  }
  async function collectBatch(retry = false) {
    if (collecting) return;
    const status = document.querySelector('#linkImportStatus');
    if (!retry) {
      let parsed;
      try { parsed = CollectionWorkflow.parseLinks(document.querySelector('#linkImportInput').value); }
      catch { status.textContent = text('empty'); return; }
      batch = parsed.items.map((row) => ({ ...row, state: 'pending', images: [] })); invalid = parsed.invalid; duplicates = parsed.duplicates;
    }
    if (!batch.length) { status.textContent = text('empty'); renderBatch(); return; }
    collecting = true; stopped = false; renderBatch();
    try {
      const rows = batch.filter((row) => row.state !== 'success');
      for (const [index, row] of rows.entries()) {
        if (stopped) break;
        row.state = 'running'; row.error = ''; renderBatch(); status.textContent = text('collecting', { current: index + 1, total: rows.length });
        try {
          if (row.kind === 'media') {
            row.images = [CollectionWorkflow.mediaLink(row.url)];
          } else {
            const result = await collectSource(row.url); row.images = result.images;
            if (result.partial) row.error = text('partial', { count: row.images.length });
          }
          if (!row.images.length) throw new Error(text('noMatch'));
          await ImageCollectorDB.upsertImages(row.images);
          row.state = row.error ? 'failed' : 'success';
        } catch (error) { row.state = 'failed'; row.error = error.message || text('failed'); }
        renderBatch();
      }
      await refreshLibraryData();
      status.textContent = (stopped ? text('stopped') + ' ' : '') + text('batchDone', { success: batch.filter((row) => row.state === 'success').length, failed: batch.filter((row) => row.state === 'failed').length, invalid: invalid.length, duplicates });
    } finally { collecting = false; renderBatch(); }
  }
  document.querySelector('#collectLinks').addEventListener('click', () => { void collectBatch().catch(() => { document.querySelector('#linkImportStatus').textContent = text('failed'); }); });
  document.querySelector('#retryLinks').addEventListener('click', () => { void collectBatch(true).catch(() => { document.querySelector('#linkImportStatus').textContent = text('failed'); }); });
  document.querySelector('#cancelLinks').addEventListener('click', () => { stopped = true; document.querySelector('#linkImportStatus').textContent = text('stopped'); });
  const library = document.createElement('button'); library.type = 'button'; library.className = 'subtle-button'; library.dataset.flowLabel = 'library';
  library.addEventListener('click', () => { state.libraryScope = 'all'; if (els.libraryScope) els.libraryScope.value = 'all'; switchView('library'); });
  document.querySelector('#linkImportResults').after(library);
  new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  globalThis.CollectorWorkflows = { decorate, addRefreshAction, addTaskRefreshAction, refreshSource, collectSource, previewChanged };
  translate();
})();
