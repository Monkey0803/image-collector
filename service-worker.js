importScripts('download-lifecycle.js', 'media-core.js', 'youtube-core.js', 'library-analysis.js', 'library-backup.js', 'library.js', 'dash-core.js', 'video-core.js', 'mp4-mux.js', 'video-sniffer.js');
importScripts('collection-workflow.js');
importScripts('image-transform.js');

const downloadLifecycle = DownloadLifecycle.createDownloadLifecycle({
  downloads: chrome.downloads, db: ImageCollectorDB,
  notify: async (record) => {
    if (!record.submissionComplete && !activeJobs.has(record.jobId)) {
      await ImageCollectorDB.recoverInterruptedDownloads([...activeJobs.keys()]);
      record = await ImageCollectorDB.getDownload(record.jobId) || record;
    }
    const detail = workerText(record.language, record.status === 'completed' ? 'taskComplete' : ['failed', 'partial'].includes(record.status) ? 'taskFailed' : record.status === 'cancelled' ? 'cancelTask' : 'browserDownloading');
    await chrome.runtime.sendMessage({ type: 'downloadTaskChanged', jobId: record.jobId, status: record.status });
    await chrome.runtime.sendMessage({ type: 'downloadProgress', jobId: record.jobId, phase: record.phase, completed: record.completed, total: record.count, failed: record.failed, percent: record.percent, detail });
  }
});
// A restarted worker must also reconcile jobs that never obtained a browser ID.
void downloadLifecycle.recover().then(() => ImageCollectorDB.recoverInterruptedDownloads([...activeJobs.keys()])).catch(() => {});

// Chrome may present the generic data-URL name when filename listeners are installed.
// Only reassert the name for our own pending requests, never for other downloads.
const pendingNames = new Map();
const submittingNames = new Set();
chrome.downloads.onDeterminingFilename?.addListener((item, suggest) => {
  if (item.byExtensionId && item.byExtensionId !== chrome.runtime.id) return suggest();
  let entry = pendingNames.get(item.id);
  if (!entry && item.byExtensionId === chrome.runtime.id) {
    // A fast data URL can reach filename determination before download() resolves.
    entry = [...submittingNames].find(request => request.url === item.url && !request.used);
  }
  if (!entry) return suggest();
  entry.used = true;
  pendingNames.delete(item.id);
  suggest({ filename: entry.filename, conflictAction: entry.conflictAction });
});

async function waitForBrowserDownload(jobId, downloadId, images, expectedBytes) {
  try { return await downloadLifecycle.wait(jobId, downloadId, images.map((image) => image.url), expectedBytes); }
  finally { pendingNames.delete(downloadId); }
}

function respondQueuedJob(promise, jobId, sendResponse) {
  Promise.resolve(promise.accepted).then((persisted) => sendResponse({ ok: true, queued: true, persisted: persisted !== false, jobId })).catch((error) => sendResponse({ ok: false, error: String(error?.message || error) }));
  promise.catch(() => {});
}

const MIME_EXTENSIONS = {
  'image/jpeg': '.jpg', 'image/png': '.png', 'image/gif': '.gif', 'image/webp': '.webp',
  'image/svg+xml': '.svg', 'image/avif': '.avif', 'image/bmp': '.bmp', 'image/x-icon': '.ico',
  // 3.7.0：动态图（Live Photo / 短视频）按真实 MIME 保存，避免被写成 .jpg 静态图。
  'video/mp4': '.mp4', 'video/quicktime': '.mov', 'video/webm': '.webm', 'video/ogg': '.ogv', 'video/mp2t': '.ts', 'image/apng': '.apng'
};
const FORMAT_EXTENSIONS = {
  jpg: '.jpg', jpeg: '.jpg', bmp: '.bmp', ico: '.ico', apng: '.apng', ts: '.ts', png: '.png', gif: '.gif', webp: '.webp', avif: '.avif', svg: '.svg',
  mp4: '.mp4', m4v: '.m4v', mov: '.mov', webm: '.webm', ogv: '.ogv',
  video: '.mp4', m3u8: '.ts', mpd: '.mp4'
};
const activeJobs = new Map();
const downloadQueue = [];
let queueRunning = false;
const metadataCache = new Map();
const METADATA_CACHE_TTL = 5 * 60 * 1000;
const IMAGE_REQUEST_TIMEOUT_MS = 15000;
// Video files are far larger than images. Cap the fetched bytes so a single
// misbehaving CDN cannot exhaust the worker's memory when building a data URL.
const VIDEO_FETCH_TIMEOUT_MS = 60000;
const VIDEO_FETCH_MAX_BYTES = 512 * 1024 * 1024;
const METADATA_REQUEST_TIMEOUT_MS = 10000;
const MAX_ZIP_IMAGES = 1000;
// Must match MAX_METADATA_INSPECTIONS in popup.js: one HEAD request per image.
const MAX_METADATA_INSPECTIONS = 1000;
const METADATA_INSPECT_BUDGET_MS = 25000;
// A single worker can outlive many scans; without a bound the cache grows with
// every distinct URL ever seen. Keep it to the largest scan we ever probe.
const METADATA_CACHE_MAX_ENTRIES = MAX_METADATA_INSPECTIONS;
function pruneMetadataCache(now = Date.now()) {
  for (const [url, entry] of metadataCache) {
    if (now - entry.timestamp >= METADATA_CACHE_TTL) metadataCache.delete(url);
  }
  while (metadataCache.size > METADATA_CACHE_MAX_ENTRIES) {
    const oldest = metadataCache.keys().next().value;
    metadataCache.delete(oldest);
  }
}
const MAX_ZIP_BYTES = 256 * 1024 * 1024;
const MAX_ZIP_DURATION_MS = 5 * 60 * 1000;
// Session rules apply only to this extension's image/HEAD/fetch requests.
const MAX_IMAGE_REFERRER_RULES = 1000;
const IMAGE_REFERRER_RULE_ID_BASE = 20000;
let imageReferrerRules = null;
let imageReferrerQueue = Promise.resolve();

const WORKER_TRANSLATIONS = {
  zh: {
    scan: '扫描当前页面', downloadImage: '下载当前图片', favoriteImage: '收藏当前图片',
    saveToCollection: '保存到指定集合',
    queued: '等待下载队列', queueAhead: '已加入下载队列，前方 {count} 个任务', queueStarting: '正在启动下载任务',
    prepareDownload: '准备提交下载任务', cancelTask: '下载任务已取消', submitting: '正在提交 {current}/{total}：{name}', processed: '已处理 {count}/{total} 项', submitted: '成功下载 {count} 项', noStart: '下载失败，请查看失败详情', videoReceiving: '已接收视频 {size}',
    prepareRead: '准备读取图片', reading: '正在读取 {current}/{total}：{name}', readCount: '已读取 {count}/{total} 张图片', noZipImages: '没有可加入 ZIP 的图片', cannotRead: '图片无法读取，可能受跨域或防盗链限制', zipLimit: 'ZIP 已达到图片数量或总大小上限', zipTimeout: 'ZIP 读取时间已达到上限', compressing: '正在压缩 {count} 张图片', zipSubmitted: 'ZIP 已提交下载，共 {count} 张图片', zipFailed: 'ZIP 下载失败',
    browserDownloading: '浏览器正在保存文件', taskComplete: '任务完成', taskFailed: '下载任务失败', paused: '任务已暂停，当前项目完成后等待继续', resumed: '任务继续执行',
    downloadFailed: '下载失败', readFailed: '读取失败', queueFailed: '下载任务失败',
    loginRequired: '需要登录后才能访问', forbidden: '服务器拒绝访问，可能存在防盗链', notFound: '图片不存在或链接已失效', tooMany: '请求过于频繁，请稍后重试', serverError: '图片服务器暂时不可用', networkError: '网络请求失败或被跨域策略阻止', requestTimeout: '请求超时，请检查网络连接后重试',
    downloadVideo: '下载当前视频', videoPreparing: '正在解析视频流', videoNoVariant: '视频清单中没有可用清晰度', videoNoSegments: '视频流中没有可下载的分片', videoUnsupported: '不支持的视频流格式', videoDrmUnsupported: '该视频受 DRM 保护，无法下载为普通文件', videoBadKey: '视频解密密钥无效', videoSegment: '正在下载分片 {current}/{total}', videoSegmentFailed: '分片下载失败', videoSegmentsFailed: '视频分片下载失败，未生成不完整文件', videoSubmitted: '视频已开始下载', videoSniffStarted: '视频嗅探已开启', videoSniffStopped: '视频嗅探已关闭', videoLiveUnsupported: '暂不支持保存未结束的直播视频', videoChangedInit: '视频初始化信息发生变化，暂不支持合并', videoSeparateTracksUnsupported: '独立音视频轨合并仅支持 fMP4 格式', videoTrackOnly: '这条旧记录仅包含独立音轨或视频轨，请重新扫描来源页面以获取完整视频', videoInvalidStream: '视频数据不完整或格式异常，未生成文件', videoStreamLimit: '视频超过大小或分片数量限制', videoRangeUnsupported: '服务器未正确返回所需视频分片范围'
  },
  en: {
    scan: 'Scan current page', downloadImage: 'Download this image', favoriteImage: 'Favorite this image',
    saveToCollection: 'Save to collection',
    queued: 'Download queue', queueAhead: 'Added to queue; {count} task(s) ahead', queueStarting: 'Starting download task',
    prepareDownload: 'Preparing download tasks', cancelTask: 'Download task cancelled', submitting: 'Submitting {current}/{total}: {name}', processed: 'Processed {count}/{total} items', submitted: 'Download tasks submitted; {count} succeeded', noStart: 'Download failed. See failure details.', videoReceiving: 'Video received: {size}',
    prepareRead: 'Preparing to read images', reading: 'Reading {current}/{total}: {name}', readCount: 'Read {count}/{total} image(s)', noZipImages: 'No images could be added to the ZIP', cannotRead: 'Images could not be read; cross-origin or hotlink protection may be blocking access', zipLimit: 'The ZIP reached its image-count or total-size limit', zipTimeout: 'ZIP reading reached its time limit', compressing: 'Compressing {count} image(s)', zipSubmitted: 'ZIP download submitted with {count} image(s)', zipFailed: 'ZIP download failed',
    browserDownloading: 'Browser is saving files', taskComplete: 'Task complete', taskFailed: 'Download task failed', paused: 'Task paused; it will continue after the current item', resumed: 'Task resumed',
    downloadFailed: 'Download failed', readFailed: 'Read failed', queueFailed: 'Download task failed',
    loginRequired: 'Sign-in is required to access this image', forbidden: 'The server rejected the request; hotlink protection may be enabled', notFound: 'The image does not exist or the link has expired', tooMany: 'Too many requests; try again later', serverError: 'The image server is temporarily unavailable', networkError: 'The network request failed or was blocked by cross-origin policy', requestTimeout: 'Request timed out. Check your connection and retry.',
    downloadVideo: 'Download this video', videoPreparing: 'Parsing video stream', videoNoVariant: 'No quality variant in the video manifest', videoNoSegments: 'No downloadable segments in the stream', videoUnsupported: 'Unsupported video stream format', videoDrmUnsupported: 'This video is DRM-protected and cannot be saved as a plain file', videoBadKey: 'Invalid video decryption key', videoSegment: 'Downloading segment {current}/{total}', videoSegmentFailed: 'Segment download failed', videoSegmentsFailed: 'A segment failed; no incomplete video was saved', videoSubmitted: 'Video download started', videoSniffStarted: 'Video sniffing enabled', videoSniffStopped: 'Video sniffing disabled', videoLiveUnsupported: 'Live or unfinished streams cannot be saved as complete videos', videoChangedInit: 'Changing initialization segments are not supported', videoSeparateTracksUnsupported: 'Separate audio/video tracks require fMP4', videoTrackOnly: 'This old record contains only a separate audio or video track. Rescan its source page for a complete video', videoInvalidStream: 'Invalid or incomplete media; no file was saved', videoStreamLimit: 'Video exceeds size or segment count limits', videoRangeUnsupported: 'Server did not return the requested video byte range'
  }
};

function normalizeLanguage(language) { return language === 'en' ? 'en' : 'zh'; }
function workerText(language, key, values = {}) {
  const text = WORKER_TRANSLATIONS[normalizeLanguage(language)][key] || WORKER_TRANSLATIONS.zh[key] || key;
  return text.replace(/\{(\w+)\}/g, (_match, name) => String(values[name] ?? ''));
}
async function getLanguage() {
  try {
    const saved = await chrome.storage.local.get({ language: null });
    if (saved.language === 'en' || saved.language === 'zh') return saved.language;
    return String(navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  } catch { return String(navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en'; }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'previewOutputPaths') {
    if (_sender.id !== chrome.runtime.id || !_sender.url?.startsWith(chrome.runtime.getURL(''))) return false;
    const settings = MediaCore.downloadOptions(message.settings);
    const used = new Set();
    const names = message.images.slice(0, 3).map((image) => {
      const mime = image.mime || 'image/' + formatFor(image);
      const converted = !MediaCore.isVideoRecord(image) && !['gif', 'apng'].includes(image.format) &&
        Boolean(settings.imageMaxEdge || settings.imageFormat && settings.imageFormat !== 'original');
      const size = converted && image.width > 0 && image.height > 0 ? ImageTransform.dimensions(image.width, image.height, settings.imageMaxEdge) : {};
      const contentType = converted ? ImageTransform.targetMime(mime, settings) : image.mime || '';
      const name = outputName(image, { converted, ...size, contentType }, message.zip ? { ...settings, dateFolder: false } : settings);
      return message.zip ? uniqueName(zipPath(image, name, settings.zipLayout, settings, contentType), used) : name;
    });
    sendResponse(names);
    return false;
  }
  if (message.type === 'inspectVideoVariants') {
    if (_sender.id !== chrome.runtime.id || !_sender.url?.startsWith(chrome.runtime.getURL(''))) return false;
    const media = { ...message.image };
    if (media.preferredUrl) media.url = media.preferredUrl;
    const work = inspectVideoChoices(media, beginJob(null));
    work.then((variants) => sendResponse({ ok: true, variants })).catch((error) => sendResponse({ ok: false, error: String(error.message || error) }));
    return true;
  }
  if (message.type === 'resolveYouTubeVideo') {
    if (_sender.id !== chrome.runtime.id || !_sender.url?.startsWith(chrome.runtime.getURL(''))) return false;
    resolveYouTubeMedia(message.pageUrl).then((videos) => sendResponse({ok:true,videos})).catch((error) => sendResponse({ok:false,error:readableError(error, 'YouTube video unavailable', normalizeLanguage(message.language))}));
    return true;
  }
  if (message.type === 'prepareImageRequest') {
    if (_sender.id !== chrome.runtime.id || !_sender.url?.startsWith(chrome.runtime.getURL(''))) return false;
    prepareImageRequest(message.image || {}).then((ok) => sendResponse({ ok }));
    return true;
  }
  if (message.type === 'downloadImages') {
    const jobId = message.jobId || createJobId();
    const images = Array.isArray(message.images) ? message.images : [];
    respondQueuedJob(enqueueJob(jobId, images, () => runDownloadJob('images', images, Boolean(message.saveAs), jobId, message), 'images', message.language, message), jobId, sendResponse);
    return true;
  }
  if (message.type === 'downloadZip') {
    const jobId = message.jobId || createJobId();
    const images = Array.isArray(message.images) ? message.images : [];
    respondQueuedJob(enqueueJob(jobId, images, () => runDownloadJob('zip', images, Boolean(message.saveAs), jobId, message), 'zip', message.language, message), jobId, sendResponse);
    return true;
  }
  if (message.type === 'inspectImages') {
    inspectImages(message.images || []).then((result) => sendResponse(result));
    return true;
  }
  // ---- Video sniffing (L2) and stream download (L3) -------------------------
  if (message.type === 'xMediaDetected') {
    if (_sender.id !== chrome.runtime.id || !/^https:\/\/([^/]+\.)?(x|twitter)\.com\//.test(_sender.url || '') || !Number.isInteger(_sender.tab?.id)) return false;
    for (const item of (Array.isArray(message.media) ? message.media : []).slice(0, 1000)) {
      if (item?.type !== 'video') continue;
      try {
        const url = new URL(item.url);
        if (url.protocol !== 'https:' || !/^video\.twimg\.(com|cn)$/.test(url.hostname)) continue;
        VideoSniffer.rememberVideoTabUrl(_sender.tab.id, _sender.url);
        VideoSniffer.observeVideoRequest({ tabId: _sender.tab.id, url: url.href });
      } catch { /* Ignore invalid media descriptors. */ }
    }
    sendResponse({ ok: true });
    return false;
  }
  if (message.type === 'getVideoSniffState') {
    VideoSniffer.loadVideoSniffState().then(() => sendResponse({ ok: true, enabled: VideoSniffer.isEnabled() }));
    return true;
  }
  if (message.type === 'setVideoSniffing') {
    VideoSniffer.setVideoSniffing(Boolean(message.enabled)).then((enabled) => sendResponse({ ok: true, enabled }));
    return true;
  }
  if (message.type === 'getSniffedVideos') {
    VideoSniffer.loadVideoSniffState().then(() => sendResponse({ ok: true, videos: VideoSniffer.getSniffedVideos(message.tabId) }));
    return true;
  }
  if (message.type === 'clearSniffedVideos') {
    VideoSniffer.clearSniffedVideos(message.tabId);
    sendResponse({ ok: true });
    return true;
  }
  if (message.type === 'downloadStream') {
    const jobId = message.jobId || createJobId();
    respondQueuedJob(enqueueVideoDownload(message.media || {}, message, jobId), jobId, sendResponse);
    return true;
  }
  if (message.type === 'cacheImage') {
    cacheImage(message.image || {}).then((result) => sendResponse(result));
    return true;
  }
  if (message.type === 'cancelDownload') {
    Promise.resolve(cancelDownload(message.jobId)).then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: String(error?.message || error) }));
    return true;
  }
  if (message.type === 'pauseDownload') {
    Promise.resolve(pauseDownload(message.jobId)).then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: String(error?.message || error) }));
    return true;
  }
  if (message.type === 'resumeDownload') {
    Promise.resolve(resumeDownload(message.jobId)).then(() => sendResponse({ ok: true })).catch((error) => sendResponse({ ok: false, error: String(error?.message || error) }));
    return true;
  }
  if (message.type === 'recoverDownloadTasks') {
    downloadLifecycle.recover().then(() => ImageCollectorDB.recoverInterruptedDownloads([...activeJobs.keys()]))
      .then((recovered) => sendResponse({ ok: true, recovered }))
      .catch(() => sendResponse({ ok: false, recovered: 0 }));
    return true;
  }
  if (message.type === 'languageChanged') {
    createContextMenus();
    sendResponse({ ok: true });
    return true;
  }
  if (message.type === 'collectionsChanged') {
    createContextMenus();
    sendResponse({ ok: true });
    return true;
  }
  return false;
});

// ---- L2: passive network sniffing -------------------------------------------
// MV3 webRequest is observational (no blocking). We only read response headers
// to discover media URLs the page itself fetched; nothing is modified or blocked.
void VideoSniffer.loadVideoSniffState();
try {
  chrome.webRequest.onBeforeRequest.addListener(
    (details) => {
      if (details.type === 'main_frame') VideoSniffer.rememberVideoTabUrl(details.tabId, details.url, true);
      // Requests without response headers (e.g. media elements) are classified by URL.
      VideoSniffer.observeVideoRequest(details);
    },
    { urls: ['<all_urls>'] }
  );
  chrome.webRequest.onResponseStarted.addListener(
    (details) => VideoSniffer.observeVideoRequest(details, 'response'),
    { urls: ['<all_urls>'] },
    ['responseHeaders']
  );
} catch {
  // Some browsers do not expose webRequest to side-panel extensions; the
  // page-DOM video scan (L1) remains fully functional without passive sniffing.
}

// Keep the embedding page URL per tab so CDN requests can be attributed to a
// platform even when the media host itself is generic.
chrome.tabs?.onUpdated?.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || (changeInfo.status === 'complete' && tab?.url)) VideoSniffer.rememberVideoTabUrl(tabId, tab.url);
});

const CONTEXT_MENU_IDS = {
  root: 'image-collector-root',
  scan: 'image-collector-scan-page',
  download: 'image-collector-download-image',
  favorite: 'image-collector-favorite-image',
  collection: 'image-collector-save-collection',
  collectionItemPrefix: 'image-collector-collection-',
  downloadVideo: 'image-collector-download-video'
};

async function configureSidePanel() {
  if (!chrome.sidePanel?.setPanelBehavior) return;
  try {
    await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
  } catch {
    // Older Chrome versions may not support the action-to-side-panel behavior.
  }
}

chrome.runtime.onInstalled.addListener(() => { createContextMenus(); configureSidePanel(); rememberActiveTab(); });
chrome.runtime.onStartup.addListener(() => { createContextMenus(); configureSidePanel(); rememberActiveTab(); });
void configureSidePanel();

// A keyboard command's user gesture expires across async gaps: awaiting
// tabs.query (or anything else) before sidePanel.open() makes open() reject with
// "may only be called in response to a user gesture". Track the active tab
// synchronously so the command handler can open the panel before any await.
let activeTabIdForShortcut = null;

function rememberActiveTab() {
  chrome.tabs.query({ active: true, currentWindow: true })
    .then((tabs) => {
      const id = tabs?.[0]?.id;
      if (typeof id === 'number') activeTabIdForShortcut = id;
    })
    .catch(() => {});
}

chrome.tabs?.onActivated?.addListener(rememberActiveTab);
chrome.windows?.onFocusChanged?.addListener(rememberActiveTab);
void rememberActiveTab();

const SHORTCUT_COMMANDS = new Set(['open-collector', 'scan-current-page', 'scan-selected-tabs']);

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function sendShortcutToPanel(command) {
  for (const delay of [0, 120, 350, 800, 1400]) {
    if (delay) await wait(delay);
    try {
      const response = await chrome.runtime.sendMessage({ type: 'shortcut', command });
      // A mounted panel can receive the message before its async init has
      // completed. Keep the persisted command until the panel explicitly
      // acknowledges that it handled it.
      if (response?.handled === true) return true;
    } catch {
      // The side panel may still be initializing. Retry after it has mounted.
    }
  }
  return false;
}

chrome.commands?.onCommand.addListener((command) => {
  if (!SHORTCUT_COMMANDS.has(command)) return;
  // Start the query but do NOT await it before opening the panel: awaiting here
  // is what let the keyboard gesture expire.
  const tabsPromise = chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  const opening = openCollectorPanelForShortcut(tabsPromise);
  const pendingShortcut = { command, createdAt: Date.now() };
  (async () => {
    try { await chrome.storage.local.set({ pendingShortcut }); } catch { /* Best effort fallback for restricted profiles. */ }
    const panelError = await opening;
    if (panelError) recordShortcutDiagnostic(command, 'open-panel', panelError);
    const delivered = await sendShortcutToPanel(command);
    if (delivered) {
      try { await chrome.storage.local.remove('pendingShortcut'); } catch { /* Best effort only. */ }
      return;
    }
    // Keep the persisted command so it still applies the next time the panel
    // mounts, and record why the shortcut produced no visible effect.
    recordShortcutDiagnostic(command, 'deliver', panelError || 'panel did not acknowledge');
  })().catch((error) => recordShortcutDiagnostic(command, 'unexpected', String(error?.message || error)));
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === CONTEXT_MENU_IDS.scan) {
    openCollectorPanel(tab).catch(() => {});
    return;
  }
  if (info.menuItemId === CONTEXT_MENU_IDS.download) {
    handleContextDownload(info, tab).catch(() => {});
    return;
  }
  if (info.menuItemId === CONTEXT_MENU_IDS.downloadVideo) {
    handleContextVideoDownload(info, tab).catch(() => {});
    return;
  }
  if (info.menuItemId === CONTEXT_MENU_IDS.favorite) handleContextFavorite(info, tab).catch(() => {});
  if (String(info.menuItemId || '').startsWith(CONTEXT_MENU_IDS.collectionItemPrefix)) {
    const collectionId = String(info.menuItemId).slice(CONTEXT_MENU_IDS.collectionItemPrefix.length);
    handleContextSaveCollection(info, tab, collectionId).catch(() => {});
  }
});

async function createContextMenus() {
  const language = await getLanguage();
  let collections = [];
  try { collections = await ImageCollectorDB.listCollections(); } catch { collections = []; }
  await new Promise((resolve) => chrome.contextMenus.removeAll(resolve));
  chrome.contextMenus.create({ id: CONTEXT_MENU_IDS.root, title: 'Image Collector', contexts: ['page', 'image'] });
  chrome.contextMenus.create({ parentId: CONTEXT_MENU_IDS.root, id: CONTEXT_MENU_IDS.scan, title: workerText(language, 'scan'), contexts: ['page'] });
  chrome.contextMenus.create({ parentId: CONTEXT_MENU_IDS.root, id: CONTEXT_MENU_IDS.download, title: workerText(language, 'downloadImage'), contexts: ['image'] });
  chrome.contextMenus.create({ parentId: CONTEXT_MENU_IDS.root, id: CONTEXT_MENU_IDS.downloadVideo, title: workerText(language, 'downloadVideo'), contexts: ['video'] });
  chrome.contextMenus.create({ parentId: CONTEXT_MENU_IDS.root, id: CONTEXT_MENU_IDS.favorite, title: workerText(language, 'favoriteImage'), contexts: ['image'] });
  if (collections.length) {
    chrome.contextMenus.create({ parentId: CONTEXT_MENU_IDS.root, id: CONTEXT_MENU_IDS.collection, title: workerText(language, 'saveToCollection'), contexts: ['image'] });
    collections.slice(0, 50).forEach((collection) => {
      chrome.contextMenus.create({
        parentId: CONTEXT_MENU_IDS.collection,
        id: CONTEXT_MENU_IDS.collectionItemPrefix + collection.id,
        title: String(collection.name || 'Collection').slice(0, 80),
        contexts: ['image']
      });
    });
  }
}

async function openCollectorPanel(tab) {
  if (chrome.sidePanel?.open && tab?.id) {
    await chrome.sidePanel.open({ tabId: tab.id });
    return;
  }
  if (chrome.action?.openPopup) await chrome.action.openPopup();
}

// Opens the panel using the synchronously tracked tab id so that no await runs
// between the command's user gesture and sidePanel.open(). Returns an empty
// string on success and a readable reason otherwise, so callers can report it
// instead of silently doing nothing.
function openCollectorPanelForShortcut(tabsPromise) {
  if (!chrome.sidePanel?.open) return Promise.resolve('sidePanel.unavailable');
  if (typeof activeTabIdForShortcut === 'number') {
    try {
      // Called synchronously inside the command's user gesture, before any await.
      return Promise.resolve(chrome.sidePanel.open({ tabId: activeTabIdForShortcut }))
        .then(() => '')
        .catch((error) => `${error?.name || 'Error'}: ${error?.message || error}`);
    } catch (error) {
      return Promise.resolve(`${error?.name || 'Error'}: ${error?.message || error}`);
    }
  }
  // Cold service worker: the tracked tab id is not known yet. Fall back to the
  // query; the gesture may already be spent, but this is no worse than before
  // and it still reports what happened.
  return Promise.resolve(tabsPromise)
    .then((tabs) => {
      const tab = Array.isArray(tabs) ? tabs[0] : null;
      if (!tab?.id) return 'no-active-tab';
      return openCollectorPanel(tab)
        .then(() => '')
        .catch((error) => `${error?.name || 'Error'}: ${error?.message || error}`);
    })
    .catch((error) => `${error?.name || 'Error'}: ${error?.message || error}`);
}

// Records a failure that has no visible surface of its own, so it is never lost.
// The console entry aids debugging and the panel toast covers the case where the
// user is looking at the side panel when the action fails.
function recordDiagnostic(storageKey, stage, message, detail = {}) {
  const diagnostic = { stage, message, at: Date.now(), ...detail };
  console.error('[Image Collector] action did not complete', storageKey, diagnostic);
  chrome.storage.local.set({ [storageKey]: diagnostic }).catch(() => {});
  try {
    Promise.resolve(chrome.runtime.sendMessage({ type: 'diagnostic', storageKey })).catch(() => {});
  } catch {
    // No panel is open; the stored diagnostic is still available.
  }
}

function recordShortcutDiagnostic(command, stage, message) {
  recordDiagnostic('shortcutDiagnostic', stage, message, { command });
}

function recordContextMenuDiagnostic(stage, message) {
  recordDiagnostic('contextMenuDiagnostic', stage, message);
}

function contextImage(info, tab) {
  const url = info.srcUrl || info.linkUrl || '';
  if (!url) return null;
  return {
    url,
    displayUrl: url,
    source: 'CONTEXT',
    frameUrl: tab?.url || '',
    format: formatFromUrl(url)
  };
}

async function handleContextDownload(info, tab) {
  const image = contextImage(info, tab);
  if (!image) return;
  const settings = await chrome.storage.local.get({ saveAs: true, zipLayout: 'flat', conflictAction: 'uniquify', filenameTemplate: '{name}', namingMode: null, dateFolder: false, language: null });
  settings.language = settings.language || await getLanguage();
  const jobId = createJobId();
  enqueueJob(jobId, [image], () => runDownloadJob('images', [image], Boolean(settings.saveAs), jobId, settings), 'images', settings.language, settings);
}

function enqueueVideoDownload(media, settings = {}, jobId = createJobId()) {
  const candidate = VideoCore.classifyVideoRequest(media.url, { pageUrl: media.pageUrl, contentType: media.contentType || media.mime });
  const descriptor = { ...media, ...candidate };
  if (descriptor.kind === 'manifest') {
    return enqueueJob(jobId, [descriptor], () => VideoSniffer.downloadStreamJob(descriptor, Boolean(settings.saveAs), jobId, settings), 'video', settings.language, settings);
  }
  const image = { ...descriptor, displayUrl: descriptor.url, source: 'VIDEO', frameUrl: descriptor.pageUrl,
    videoMedia: true, original: true, candidateUrls: [descriptor.url] };
  return enqueueJob(jobId, [image], () => runDownloadJob('images', [image], Boolean(settings.saveAs), jobId, settings), 'images', settings.language, settings);
}

async function handleContextVideoDownload(info, tab) {
  const url = info.srcUrl || '';
  if (!url) return;
  await VideoSniffer.loadVideoSniffState();
  const settings = await chrome.storage.local.get({ saveAs: true, conflictAction: 'uniquify', filenameTemplate: '{name}', namingMode: null, dateFolder: false, language: null });
  settings.language = settings.language || await getLanguage();
  const pageUrl = tab?.url || '';
  const candidate = VideoCore.classifyVideoRequest(url, { pageUrl })
    || { url, platform: VideoCore.detectPlatform(url, pageUrl), kind: 'direct', format: VideoCore.extensionOf(url) || 'video', confidence: 1 };
  const media = {
    url, pageUrl, pageTitle: tab?.title,
    platform: candidate.platform,
    kind: candidate.kind,
    format: candidate.format,
    contentType: candidate.contentType || ''
  };
  return enqueueVideoDownload(media, settings);
}

async function handleContextFavorite(info, tab) {
  const image = contextImage(info, tab);
  if (!image) return;
  try {
    await ImageCollectorDB.bulkUpsertAndUpdateImages([image], { favorite: true });
  } catch {
    // The context action should not interrupt the page when local storage is unavailable.
  }
}

async function handleContextSaveCollection(info, tab, collectionId) {
  const image = contextImage(info, tab);
  if (!image || !collectionId) return;
  let collections = [];
  try {
    collections = await ImageCollectorDB.listCollections();
  } catch (error) {
    // A failed read used to return silently, so the menu item looked like a no-op.
    recordContextMenuDiagnostic('read-collections', String(error?.message || error));
    return;
  }
  if (!collections.some((collection) => collection.id === collectionId)) {
    recordContextMenuDiagnostic('collection-missing', `collection ${collectionId} is no longer available`);
    return;
  }
  try {
    await ImageCollectorDB.bulkUpsertAndUpdateImages([image], (record) => ({
      collectionIds: [...new Set([...(record.collectionIds || []), collectionId])]
    }));
  } catch (error) {
    recordContextMenuDiagnostic('write-collection', String(error?.message || error));
  }
}

async function runDownloadJob(kind, images, saveAs, jobId, settings) {
  const language = normalizeLanguage(settings.language || await getLanguage());
  const result = kind === 'zip'
    ? await downloadZip(images, saveAs, jobId, settings)
    : await downloadImages(images, saveAs, jobId, settings);
  await saveDownloadRecord(kind, images, result, jobId, language, settings);
  return result;
}

async function saveDownloadRecord(kind, images, result, jobId = '', language = 'zh', settings = {}) {
  try {
    const record = {
      id: jobId || undefined,
      jobId,
      kind,
      status: result.cancelled ? 'cancelled' : result.ok && result.failed?.length ? 'partial' : result.ok ? 'completed' : 'failed',
      urls: images.map((image) => image.url),
      images: images.map(MediaCore.downloadDescriptor), options: MediaCore.downloadOptions({ ...settings, language }),
      count: images.length,
      started: result.started || 0,
      completed: Array.isArray(result.completedUrls) ? result.completedUrls.length : (result.ok ? images.length - (result.failed?.length || 0) : 0),
      completedUrls: Array.isArray(result.completedUrls) ? result.completedUrls : [],
      skippedUrls: settings.skippedUrls || [],
      skipped: settings.skippedUrls?.length || 0,
      failed: Array.isArray(result.failed) ? result.failed.length : 0,
      failedItems: Array.isArray(result.failed) ? result.failed : [],
      error: result.error || '',
      errorCode: result.errorCode || '',
      filename: result.filename || (kind === 'zip' ? 'image_' + dateStamp() + '.zip' : ''),
      phase: result.cancelled ? 'cancelled' : result.ok ? 'complete' : 'failed',
      percent: 100,
      detail: result.error || (result.cancelled ? workerText(language, 'cancelTask') : workerText(language, 'taskComplete')),
      paused: false,
      completedAt: Date.now()
    };
    if (record.skipped) record.detail = (language === 'en' ? `Skipped ${record.skipped} previously saved item(s)` : `已跳过 ${record.skipped} 项此前已保存的素材`) + ' · ' + record.detail;
    const descriptors = new Map(images.map((image) => [image.url, MediaCore.downloadDescriptor(image)]));
    const completed = new Set(kind === 'images' ? result.completedUrls || [] : []);
    if (!result.ok && kind !== 'images') { record.completed = 0; record.completedUrls = []; }
    if (result.cancelled || !result.ok) {
      const known = new Set(record.failedItems.map((item) => item.url));
      for (const image of images) if (!completed.has(image.url) && !known.has(image.url)) record.failedItems.push({ url: image.url, candidateUrls: imageCandidates(image), stage: 'download', code: result.cancelled ? 'cancelled' : result.errorCode || 'unknown', error: result.error || workerText(language, 'downloadFailed') });
    }
    record.failedItems = record.failedItems.map((item) => ({ ...item, image: descriptors.get(item.url) || item.image }));
    record.failed = record.failedItems.length;
    record.cancelled = Boolean(result.cancelled);
    record.language = normalizeLanguage(language);
    record.submissionComplete = true;
    const updated = jobId ? await ImageCollectorDB.updateDownload(jobId, (previous) => ({ ...record, images: previous.images?.length ? previous.images : record.images, options: previous.options || record.options, ...(previous.browserDownloads?.length ? DownloadLifecycle.summarize({ ...previous, ...record }) : {}) })) : null;
    if (!updated) await ImageCollectorDB.saveDownload(record);
    if (jobId) await chrome.runtime.sendMessage({ type: 'downloadTaskChanged', jobId }).catch(() => {});
  } catch {
    // Downloading remains usable even if IndexedDB is unavailable or full.
  }
}

function imageCandidates(image) {
  return MediaCore.candidates(image);
}

// Instagram 图片/Reels 落在带签名的 CDN 上，且强制校验来自 instagram.com 的 Referer。
// 没有正确 Referer 时 CDN 返回 403 或 HTML 登录页，下载/预览都会失败。
function isInstagramCdnUrl(rawUrl) {
  return MediaCore.isInstagramCdnUrl(rawUrl);
}

function imageReferrerRule(image, id) {
  let source;
  for (const value of [image?.frameUrl, image?.pageUrl]) {
    try {
      const parsed = new URL(value);
      if (/^https?:$/.test(parsed.protocol)) { source = parsed; break; }
    } catch { /* Older records may not carry a source page. */ }
  }
  const rawUrls = imageCandidates(image).slice(0, 16);
  const targetsInstagramCdn = rawUrls.some(isInstagramCdnUrl);
  const youtubeSource = source?.protocol === 'https:' && /(^|\.)youtube\.com$/.test(source.hostname);
  const youtubeTarget = (kind) => rawUrls.length && rawUrls.every(raw => {
    try { const url = new URL(raw); return url.protocol === 'https:' && !url.username && !url.password && (kind === 'api'
      ? url.hostname === 'www.youtube.com' && url.pathname === '/youtubei/v1/player'
      : /(^|\.)googlevideo\.com$/.test(url.hostname) && url.pathname === '/videoplayback'); } catch { return false; }
  });
  const youtubeApi = youtubeSource && youtubeTarget('api');
  const youtubeMedia = youtubeSource && youtubeTarget('media');
  if (youtubeApi || youtubeMedia) return {
    id, priority: 1,
    action: {type:'modifyHeaders',requestHeaders:[
      {header:'referer',operation:'set',value:'https://www.youtube.com/'},
      {header:'origin',operation:'set',value:'https://www.youtube.com'}
    ]},
    condition: {regexFilter: youtubeApi ? '^https://www\\.youtube\\.com/youtubei/v1/player\\?' : '^https://[a-z0-9.-]+\\.googlevideo\\.com/videoplayback\\?',
      requestDomains: [youtubeApi ? 'www.youtube.com' : 'googlevideo.com'],
      initiatorDomains:[chrome.runtime.id],resourceTypes:['xmlhttprequest','media'],requestMethods:youtubeApi?['post']:['get','head']}
  };

  // Instagram CDN 需要固定的来源页 Referer；来源页缺失时也应为该 CDN 生成规则。
  if (!source && !targetsInstagramCdn) return null;
  const urls = rawUrls.flatMap((value) => {
    try {
      const url = new URL(value);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) return [];
      if (source?.protocol === 'https:' && url.protocol === 'http:') return [];
      url.hash = '';
      return [url.href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')];
    } catch { return []; }
  });
  if (!urls.length) return null;
  const referer = targetsInstagramCdn
    ? 'https://www.instagram.com/'
    : `${source.origin}/`;
  const regexFilter = `^(${[...new Set(urls)].join('|')})$`;
  if (regexFilter.length > 2000) return null;
  return {
    id, priority: 1,
    action: { type: 'modifyHeaders', requestHeaders: [{ header: 'referer', operation: 'set', value: referer }] },
    condition: { regexFilter, isUrlFilterCaseSensitive: true, initiatorDomains: [chrome.runtime.id], resourceTypes: ['image', 'xmlhttprequest', 'media'], requestMethods: ['get', 'head'] }
  };
}

function prepareImageRequest(image) {
  const rule = imageReferrerRule(image, IMAGE_REFERRER_RULE_ID_BASE);
  if (!rule || !chrome.declarativeNetRequest?.updateSessionRules) return Promise.resolve(false);
  const pending = imageReferrerQueue.then(async () => {
    if (!imageReferrerRules) {
      const existing = await chrome.declarativeNetRequest.getSessionRules();
      imageReferrerRules = new Map(existing
        .filter((item) => item.id >= IMAGE_REFERRER_RULE_ID_BASE && item.id < IMAGE_REFERRER_RULE_ID_BASE + MAX_IMAGE_REFERRER_RULES)
        .map((item) => [item.condition.regexFilter, item]));
    }
    const key = rule.condition.regexFilter;
    const previous = imageReferrerRules.get(key);
    if (previous && JSON.stringify(previous.action) === JSON.stringify(rule.action) && JSON.stringify(previous.condition) === JSON.stringify(rule.condition)) {
      imageReferrerRules.delete(key);
      imageReferrerRules.set(key, previous);
      return true;
    }
    const evicted = !previous && imageReferrerRules.size >= MAX_IMAGE_REFERRER_RULES ? imageReferrerRules.values().next().value : null;
    const replaced = previous || evicted;
    const usedIds = new Set([...imageReferrerRules.values()].map((item) => item.id));
    rule.id = replaced?.id ?? IMAGE_REFERRER_RULE_ID_BASE;
    while (!replaced && usedIds.has(rule.id)) rule.id += 1;
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: replaced ? [replaced.id] : [], addRules: [rule] });
    if (evicted) imageReferrerRules.delete(evicted.condition.regexFilter);
    imageReferrerRules.delete(key);
    imageReferrerRules.set(key, rule);
    return true;
  });
  // A missing permission or unsupported URL must leave ordinary loading usable.
  imageReferrerQueue = pending.catch(() => false);
  return imageReferrerQueue;
}

// Video CDNs (Weibo, Meta, X) enforce hotlink protection via the Referer
// header. chrome.downloads.download({url}) issues a bare request that DNR cannot
// reliably decorate with a Referer, so the server returns an HTML error page
// that Chrome saves as ".html" with a download failure. Fetching the bytes
// first goes through our DNR referer rule (resourceTypes: xmlhttprequest), and
// a data URL download then preserves the real media and filename.
function isVideoMediaRecord(image) {
  // Binary responses still need the existing fetch download path, even when
  // their server supplies no video format or MIME information.
  return MediaCore.isVideoRecord(image) || String(image?.mime || image?.contentType || '').toLowerCase() === 'application/octet-stream';
}

function mediaResponseMime(image, url, contentType) {
  if (contentType && contentType !== 'application/octet-stream') return contentType;
  const format = String(image.format || MediaCore.formatFromUrl(url)).replace('jpeg', 'jpg');
  return Object.entries(MIME_EXTENSIONS).find(([, extension]) => extension === '.' + format)?.[0] || 'application/octet-stream';
}

async function submitNamedDownload(options) {
  if (!chrome.downloads.onDeterminingFilename) return chrome.downloads.download(options);
  const entry = { url: options.url, filename: options.filename, conflictAction: options.conflictAction };
  submittingNames.add(entry);
  try {
    const id = await chrome.downloads.download(options);
    if (!entry.used) pendingNames.set(id, { filename: entry.filename, conflictAction: entry.conflictAction });
    return id;
  } finally { submittingNames.delete(entry); }
}

async function downloadVideoByFetch(image, saveAs, settings, job) {
  const source = await readImageWithFallback(image, job || { controllers: new Set() }, VIDEO_FETCH_MAX_BYTES, VIDEO_FETCH_TIMEOUT_MS);
  source.contentType = mediaResponseMime(image, source.url, source.contentType);
  const fetched = await ImageTransform.convert(source, settings);
  if (MediaCore.isVideoRecord(image) && fetched.contentType?.startsWith('image/')) throw new Error(`Unexpected video content type: ${fetched.contentType}`);
  const mime = mediaResponseMime(image, fetched.url, fetched.contentType);
  const dataUrl = `data:${mime};base64,${toBase64(fetched.data)}`;
  if (job?.cancelled) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' });
  const downloadId = await submitNamedDownload({
    url: dataUrl,
    filename: outputName(image, fetched, settings),
    saveAs,
    conflictAction: normalizeConflictAction(settings.conflictAction)
  });
  return { downloadId, url: fetched.url, expectedBytes: fetched.data.byteLength };
}

async function downloadFileWithFallback(image, saveAs, settings, job) {
  // Video media must be fetched with our DNR referer rule, then saved from a
  // data URL; a direct chrome.downloads.download() loses the Referer and gets
  // an HTML hotlink-error page saved as .html (see video download bug).
  const hasCachedMedia = typeof ImageCollectorDB !== 'undefined' && typeof ImageCollectorDB.getCachedImage === 'function' && await ImageCollectorDB.getCachedImage(image.url).catch(() => null);
  if (isVideoMediaRecord(image) || MediaCore.needsReferrerFetch(image) || hasCachedMedia || image.offlineRestored || image.cacheState === 'cached' || settings.imageFormat && settings.imageFormat !== 'original' || settings.imageMaxEdge) {
    return downloadVideoByFetch(image, saveAs, settings, job);
  }
  let lastError = null;
  for (const url of imageCandidates(image)) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const downloadId = await submitNamedDownload({
          url,
          filename: normalizeName(image, '', settings),
          saveAs,
          conflictAction: normalizeConflictAction(settings.conflictAction)
        });
        return { downloadId, url };
      } catch (error) {
        lastError = error;
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
  }
  throw lastError || new Error('No image URL available');
}

async function resolveYouTubeMedia(pageUrl, job) {
  const request = YouTubeCore.playerRequest(pageUrl);
  await prepareImageRequest({url:request.url,frameUrl:pageUrl});
  if (job?.cancelled) throw new DOMException('Cancelled', 'AbortError');
  const controller = new AbortController();
  job?.controllers.add(controller);
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(request.url, {...request.options,signal:controller.signal});
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const bytes = await readResponseBytes(response, 2 * 1024 * 1024);
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    const videos = YouTubeCore.videos(payload, pageUrl);
    if (!videos.length) throw Object.assign(new Error('No complete public YouTube MP4 available'), {code:'youtube-unavailable'});
    return videos;
  } finally {
    clearTimeout(timer);
    job?.controllers.delete(controller);
  }
}

async function readImageWithFallback(image, job, maxBytes = Infinity, timeoutMs = IMAGE_REQUEST_TIMEOUT_MS) {
  const assertActive = () => { if (job.cancelled) throw Object.assign(new Error('Cancelled'), { name: 'AbortError' }); };
  assertActive();
  async function cachedMedia() {
    if (typeof ImageCollectorDB === 'undefined' || typeof ImageCollectorDB.getCachedImage !== 'function') return null;
    const cacheKey = MediaCore.videoCacheKey(image);
    if (isVideoMediaRecord(image) && (job.outputOptions?.videoMaxHeight && !image.requestedVideoHeight ||
        image.requestedVideoHeight && !image.youtubeId && image.height !== image.requestedVideoHeight)) return null;
    const cached = await ImageCollectorDB.getCachedImage(cacheKey).catch(() => null);
    assertActive();
    if (!cached?.blob || cached.blob.size > maxBytes) return null;
    const data = new Uint8Array(await cached.blob.arrayBuffer());
    assertActive();
    if (isVideoMediaRecord(image) && cached.mime === 'video/mp4') {
      Mp4Mux.assertCompleteFile(data);
      Mp4Mux.repairFacebookAac(data, cached.sourceUrl || image.url);
    }
    return { url: cached.sourceUrl || image.url, contentType: cached.mime || cached.blob.type, data };
  }
  if (image.offlineRestored || typeof navigator !== 'undefined' && navigator.onLine === false) {
    const cached = await cachedMedia(); if (cached) return cached;
  }
  try { return await readImageFromNetwork(image, job, maxBytes, timeoutMs); }
  catch (error) { if (job.cancelled || error.name === 'AbortError') throw error; const cached = await cachedMedia(); if (cached) return cached; throw error; }
}

// Large media can take minutes to transfer. Keep the request deadline for
// connection stalls, then renew it only when the reader receives real bytes.
function startReadTimeout(controller, timeoutMs) {
  let timer;
  let expired = false;
  function renew() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      expired = true;
      controller.abort();
    }, timeoutMs);
  }
  renew();
  return { renew, expired: () => expired, stop: () => clearTimeout(timer) };
}

async function readImageFromNetwork(image, job, maxBytes = Infinity, timeoutMs = IMAGE_REQUEST_TIMEOUT_MS) {
  const requestedHeight = Number(image.requestedVideoHeight) || 0;
  const limit = requestedHeight || job.outputOptions?.videoMaxHeight || 0;
  if (limit && MediaCore.xClipKey(image.url)) {
    const variants = MediaCore.xVideoVariants(image);
    if (variants.length) {
      const selected = requestedHeight ? variants.find(item => item.height === requestedHeight) : MediaCore.chooseVideoVariant(variants, limit);
      if (!selected) throw new Error('Requested video quality is unavailable');
      image = { ...image, ...selected, preferredUrl: selected.url, displayUrl: selected.url, candidateUrls: [selected.url],
        originalCandidates: [], sourceUrl: '', originalUrl: '' };
    }
  }
  if (!image.youtubeId && MediaCore.isVideoRecord(image) && limit && (!image.height || image.height > limit || requestedHeight && image.height !== requestedHeight)) throw new Error('Requested video quality is unavailable');
  if (image.youtubeId) {
    const pageUrl = `https://www.youtube.com/watch?v=${image.youtubeId}`;
    const variants = await resolveYouTubeMedia(pageUrl, job);
    const fresh = requestedHeight ? variants.find((variant) => variant.height === requestedHeight && variant.youtubeItag === image.youtubeItag) : limit ? MediaCore.chooseVideoVariant(variants, limit) : variants.find((variant) => variant.youtubeItag === image.youtubeItag) || variants[0];
    if (!fresh) throw new Error('Requested video quality is unavailable');
    if (fresh.youtubeTracks) {
      if (fresh.youtubeTracks.reduce((sum,track) => sum + track.size, 0) > Math.min(maxBytes, VIDEO_FETCH_MAX_BYTES)) throw new Error('Image exceeds ZIP size limit');
      const tracks = [];
      let remaining = Math.min(maxBytes, VIDEO_FETCH_MAX_BYTES);
      for (const track of fresh.youtubeTracks) {
        if (track.size > remaining) throw new Error('Image exceeds ZIP size limit');
        const bytes = await VideoSniffer.requestMedia(track.url, pageUrl, job, remaining, undefined, false, VIDEO_FETCH_TIMEOUT_MS);
        if (bytes.length !== track.size) throw new Error('Incomplete YouTube media track');
        remaining -= bytes.length;
        tracks.push(Mp4Mux.splitFile(bytes));
      }
      const data = Mp4Mux.mergeTracks(tracks);
      if (data.length > Math.min(maxBytes, VIDEO_FETCH_MAX_BYTES)) throw new Error('Image exceeds ZIP size limit');
      return {url:fresh.url,contentType:'video/mp4',data,width:fresh.width,height:fresh.height};
    }
    image = {...image, ...fresh, candidateUrls: [fresh.url], originalCandidates: [], originalUrl: '', sourceUrl: ''};
  }
  if (!image.youtubeId && image.preferredUrl && MediaCore.isVideoRecord(image) &&
      (requestedHeight || image.preferredUrl !== image.url)) {
    image = { ...image, url: image.preferredUrl, displayUrl: image.preferredUrl, sourceUrl: '', originalUrl: '',
      candidateUrls: [image.preferredUrl], originalCandidates: [] };
  }
  await prepareImageRequest(image);
  let lastError = null;
  for (const url of imageCandidates(image)) {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      if (job.cancelled) throw new DOMException('Cancelled', 'AbortError');
      const controller = new AbortController();
      const deadline = startReadTimeout(controller, timeoutMs);
      job.controllers.add(controller);
      try {
        if (MediaCore.isAudioTrackUrl(url) || MediaCore.isSeparateMetaTrackUrl(url)) throw Object.assign(new Error('Separate media track; rescan source for complete video'), { code: 'stream-track-only' });
        const response = await fetch(url, { credentials: 'omit', redirect: 'follow', signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const contentType = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        // Servers sometimes return an HTML login page with a 200 status. Do
        // not cache or place that response into a ZIP as if it were an image.
        // 3.7.0：动态图（微博 Live Photo 等）常以 video/* 或 application/octet-stream
        // 返回，均视为合法媒体；仅拦截 HTML/JSON 等明确的非媒体响应。
        const isMediaType = contentType && (
          contentType.startsWith('image/') || contentType.startsWith('video/')
          || contentType === 'application/octet-stream'
        );
        if (contentType && !isMediaType) throw new Error(`Unexpected content type: ${contentType}`);
        const contentLength = Number(response.headers.get('content-length'));
        if (Number.isFinite(contentLength) && contentLength > maxBytes) throw new Error('Image exceeds ZIP size limit');
        const video = contentType.startsWith('video/') || MediaCore.isVideoRecord(image);
        const expected = response.headers.get('content-encoding') ? 0 : contentLength;
        const data = await readResponseBytes(response, maxBytes, video ? received => {
          deadline.renew();
          job.onVideoBytes?.(received, expected);
        } : null);
        if (video && expected > 0 && data.length !== expected) throw new Error('Incomplete media response');
        const effectiveMime = mediaResponseMime(image, url, contentType);
        if (/^video\/(?:mp4|quicktime)$/.test(effectiveMime || '')) {
          Mp4Mux.assertCompleteFile(data);
          Mp4Mux.repairFacebookAac(data, url);
        }
        const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '');
        if (isVideoMediaRecord(image) && range && (Number(range[1]) !== 0 || Number(range[2]) + 1 !== Number(range[3]))) throw new Error('Incomplete media byte range');
        return { url, contentType, data, ...(image.youtubeId ? { width: image.width, height: image.height } : {}) };
      } catch (error) {
        if (/exceeds ZIP size limit/i.test(String(error?.message || error))) controller.abort();
        if (deadline.expired() && !job.cancelled) {
          const timeoutError = new Error('Media request timed out');
          timeoutError.name = 'TimeoutError';
          lastError = timeoutError;
        } else {
          lastError = error;
        }
      } finally {
        deadline.stop();
        job.controllers.delete(controller);
      }
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw lastError || new Error('No image URL available');
}

async function readResponseBytes(response, maxBytes = Infinity, onBytes = null) {
  if ((!onBytes && !Number.isFinite(maxBytes)) || maxBytes < 0 || !response.body?.getReader) {
    const data = new Uint8Array(await response.arrayBuffer());
    if (Number.isFinite(maxBytes) && data.byteLength > maxBytes) throw new Error('Image exceeds ZIP size limit');
    return data;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value?.byteLength || 0;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error('Image exceeds ZIP size limit');
      }
      if (value?.byteLength) {
        chunks.push(value);
        onBytes?.(total);
      }
    }
  } finally {
    reader.releaseLock();
  }
  const data = new Uint8Array(total);
  let offset = 0;
  chunks.forEach((chunk) => { data.set(chunk, offset); offset += chunk.byteLength; });
  return data;
}

// Probe the movie header, never the whole media payload. The initial byte
// range also gives the full size on servers that do not support HEAD.
async function inspectDirectVideo(item, media, job) {
  const result = { ...item };
  if (!/^https?:\/\//i.test(item.url)) return result;
  const controller = new AbortController();
  job.controllers.add(controller);
  const timer = setTimeout(() => controller.abort(), 6500);
  try {
    await prepareImageRequest({ url: item.url, frameUrl: media.frameUrl || media.pageUrl });
    let budget = 512 * 1024;
    let offset = 0;
    let length = 64 * 1024;
    for (let attempt = 0; attempt < 4 && budget > 0 && !job.cancelled; attempt++) {
      const end = offset + Math.min(length, budget) - 1;
      const response = await fetch(item.url, { credentials: 'omit', signal: controller.signal,
        headers: { Range: 'bytes=' + offset + '-' + end } });
      const range = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(response.headers.get('content-range') || '');
      const mime = response.headers.get('content-type') || '';
      const declared = Number(response.headers.get('content-length'));
      if (response.status !== 206 || !range || Number(range[1]) !== offset || Number(range[2]) > end ||
          Number(range[2]) < offset || Number(range[2]) >= Number(range[3]) || /^(text\/|application\/(json|xml))/i.test(mime)) {
        await response.body?.cancel();
        if (response.status === 200 && declared > 0 && /^(video\/|application\/octet-stream)/i.test(mime)) result.size = declared;
        break;
      }
      result.size = Number(range[3]);
      const expected = Number(range[2]) - offset + 1;
      const bytes = await readResponseBytes(response, expected);
      budget -= bytes.length;
      if (bytes.length !== expected) break;
      const movie = Mp4Mux.locateMovie(bytes, offset, result.size);
      if (!movie || movie.offset >= result.size) break;
      const local = movie.offset - offset;
      if (movie.length && local + movie.length <= bytes.length) {
        const metadata = Mp4Mux.movieMetadata(bytes.subarray(local, local + movie.length));
        if (metadata.codecs) result.codecs = metadata.codecs;
        if (metadata.audioMode) result.audioMode = metadata.audioMode;
        if (metadata.width && metadata.height && !MediaCore.xClipKey(item.url)) {
          result.width = metadata.width;
          result.height = metadata.height;
        }
        break;
      }
      if (movie.length > budget || movie.offset === offset && !movie.length) break;
      offset = movie.offset;
      length = Math.min(movie.length || 65536, result.size - offset);
    }
  } catch { /* Retain verified fields on a partial or unsupported response. */ }
  finally { clearTimeout(timer); job.controllers.delete(controller); }
  if (!result.size && !job.cancelled && !controller.signal.aborted) {
    const info = await probeImageMetadata(item.url, Date.now() + 3500, job);
    if (info?.size && /^video\//i.test(info.mime)) result.size = info.size;
  }
  return result;
}

async function inspectVideoChoices(media, job, report = () => {}) {
  if (media.youtubeId) return resolveYouTubeMedia('https://www.youtube.com/watch?v=' + media.youtubeId, job);
  if (MediaCore.isStreamManifest(media)) return VideoSniffer.inspectVariants(media, job);
  const choices = MediaCore.directVideoVariants(media);
  let next = 0;
  async function probe() {
    while (!job.cancelled && next < choices.length) {
      const index = next++;
      choices[index] = await inspectDirectVideo(choices[index], media, job);
      if (!job.cancelled) report(index, choices[index]);
    }
  }
  await Promise.all([probe(), probe()]);
  return choices;
}

// A panel can leave a preview before all segments have arrived. Never enqueue a
// download or leave the stream running after it disconnects.
chrome.runtime.onConnect?.addListener((port) => {
  if (!['stream-preview', 'video-qualities'].includes(port.name) || port.sender?.url !== chrome.runtime.getURL('popup.html')) return;
  const job = beginJob(null);
  port.onDisconnect.addListener(() => {
    job.cancelled = true;
    for (const controller of job.controllers) controller.abort();
  });
  port.onMessage.addListener(async ({ image, language, videoMaxHeight }) => {
    if (job.started || job.cancelled) return;
    job.started = true;
    try {
      if (port.name === 'video-qualities') {
        const variants = await inspectVideoChoices(image, job, (index, item) => port.postMessage({ index, item }));
        if (!job.cancelled) port.postMessage({ ok: true, variants });
        return;
      }
      const { bytes, isMp4 } = await VideoSniffer.assembleStream(image, job, { language, videoMaxHeight }, { limit: 120 * 1024 * 1024 });
      if (!isMp4) throw new Error(workerText(language, 'videoUnsupported'));
      if (job.cancelled) return;
      const blob = new Blob([bytes], { type: 'video/mp4' });
      const cacheKey = MediaCore.videoCacheKey({ ...image, previewMaxHeight: videoMaxHeight });
      const ok = await ImageCollectorDB.putCachedImage(cacheKey, blob, { sourceUrl: image.url, mime: blob.type });
      if (!job.cancelled) port.postMessage({ ok, cacheKey });
    } catch (error) {
      if (!job.cancelled) port.postMessage({ ok: false, error: /size limit/.test(error.message) ?
        workerText(language, 'videoStreamLimit') : readableError(error, workerText(language, 'videoUnsupported'), language) });
    }
  });
});

async function cacheImage(image) {
  const candidateJob = { controllers: new Set() };
  try {
    const result = await readImageWithFallback(image, candidateJob, image.youtubeId ? 120 * 1024 * 1024 : Infinity);
    const contentType = (result.contentType || '').split(';')[0] || 'application/octet-stream';
    const blob = new Blob([result.data], { type: contentType });
    const cacheKey = MediaCore.videoCacheKey(image);
    const saved = await ImageCollectorDB.putCachedImage(cacheKey, blob, { sourceUrl: result.url, mime: contentType });
    // A successful read is the authoritative source for exact and perceptual
    // deduplication. Hashing is best-effort and never blocks the download.
    if (cacheKey === image.url) ImageCollectorDB.analyzeImageBlob?.(image.url, blob, { mime: contentType, cacheState: saved ? 'cached' : 'uncached' }).catch(() => {});
    return { ok: saved, url: image.url, sourceUrl: result.url, size: blob.size, mime: contentType };
  } catch (error) {
    return { ok: false, url: image.url || '', error: image.youtubeId && /size limit/.test(error?.message || '') ? (await getLanguage()) === 'en' ? 'Video preview exceeds the 120 MiB cache budget; download it as a file instead.' : '视频预览超过 120 MiB 缓存预算，请使用文件下载。' : error?.message || 'cache failed' };
  }
}

async function downloadImages(images, saveAs, jobId, settings = {}) {
  const language = normalizeLanguage(settings.language || await getLanguage());
  const failed = [];
  const completedUrls = [];
  let started = 0;
  const total = images.length;
  const job = getJob(jobId);
  await waitForResume(job);
  sendProgress(jobId, { phase: 'starting', completed: 0, total, failed: 0, percent: 0, detail: workerText(language, 'prepareDownload') });
  for (const [index, image] of images.entries()) {
    await waitForResume(job);
    if (job.cancelled) return finishDownloadJob(jobId, { ok: started > 0, started, failed, completedUrls, cancelled: true, error: workerText(language, 'cancelTask') }, total, failed.length, language);
    sendProgress(jobId, {
      phase: 'downloading', completed: index, total, failed: failed.length, percent: progressPercent(index, total),
      detail: workerText(language, 'submitting', { current: index + 1, total, name: normalizeName(image, '', settings) })
    });
    let lastStep = -1;
    job.onVideoBytes = (received, expected) => {
      if (job.cancelled || job.paused) return;
      const fraction = expected > 0 ? Math.min(received / expected, 1) : 0;
      const step = Math.floor(expected > 0 ? fraction * 100 : received / (1024 * 1024));
      if (step === lastStep) return;
      lastStep = step;
      const size = bytes => (bytes / (1024 * 1024)).toFixed(1) + ' MB';
      sendProgress(jobId, { phase: 'downloading', completed: index, total, failed: failed.length,
        percent: Math.min(99, Math.floor((index + fraction) * 100 / total)),
        detail: workerText(language, 'videoReceiving', { size: expected > 0 ? size(received) + ' / ' + size(expected) : size(received) }) });
    };
    try {
      const { downloadId, expectedBytes } = await downloadFileWithFallback(image, saveAs, settings, job);
      job.downloadIds.add(downloadId);
      if (job.cancelled) {
        await chrome.downloads.cancel(downloadId).catch(() => {});
        return finishDownloadJob(jobId, { ok: started > 0, started, failed, completedUrls, cancelled: true, error: workerText(language, 'cancelTask') }, total, failed.length, language);
      }
      await waitForBrowserDownload(jobId, downloadId, [image], expectedBytes);
      started += 1;
      completedUrls.push(image.url);
      job.completedUrls.add(image.url);
    } catch (error) {
      if (job.cancelled) return finishDownloadJob(jobId, { ok: started > 0, started, failed, completedUrls, cancelled: true, error: workerText(language, 'cancelTask') }, total, failed.length, language);
      failed.push({ url: image.url, candidateUrls: imageCandidates(image), error: readableError(error, workerText(language, 'downloadFailed'), language), code: failureCode(error), stage: 'download' });
    } finally {
      delete job.onVideoBytes;
    }
    const completed = started + failed.length;
    sendProgress(jobId, {
      phase: 'downloading', completed, total, failed: failed.length, percent: progressPercent(completed, total),
      detail: workerText(language, 'processed', { count: completed, total })
    });
  }
  sendProgress(jobId, { phase: 'complete', completed: total, total, failed: failed.length, percent: 100, detail: workerText(language, 'submitted', { count: started }) });
  return finishJob(jobId, { ok: started > 0, started, failed, completedUrls, error: started ? '' : workerText(language, 'noStart'), errorCode: started ? '' : (failed[0]?.code || 'unknown') });
}

async function downloadZip(images, saveAs, jobId, settings = {}) {
  const language = normalizeLanguage(settings.language || await getLanguage());
  const entries = [];
  const failed = [];
  const completedUrls = [];
  const usedNames = new Set();
  let totalBytes = 0;
  const total = images.length;
  const deadline = Date.now() + MAX_ZIP_DURATION_MS;
  const job = getJob(jobId);
  await waitForResume(job);
  sendProgress(jobId, { phase: 'starting', completed: 0, total, failed: 0, percent: 0, detail: workerText(language, 'prepareRead') });
  for (const [index, image] of images.entries()) {
    await waitForResume(job);
    if (job.cancelled) return finishDownloadJob(jobId, { ok: false, failed, completedUrls, cancelled: true, error: workerText(language, 'cancelTask') }, total, failed.length, language);
    if (Date.now() >= deadline) {
      failed.push(...images.slice(index).map((pending) => ({ url: pending.url, candidateUrls: imageCandidates(pending), error: workerText(language, 'zipTimeout'), code: 'zip-timeout', stage: 'read' })));
      break;
    }
    sendProgress(jobId, {
      phase: 'reading', completed: index, total, failed: failed.length, percent: progressPercent(index, total),
      detail: workerText(language, 'reading', { current: index + 1, total, name: normalizeName(image, '', settings) })
    });
    try {
      const source = await readImageWithFallback(image, job, Math.max(0, MAX_ZIP_BYTES - totalBytes));
      source.contentType = mediaResponseMime(image, source.url, source.contentType);
      const output = await ImageTransform.convert(source, settings);
      const { url: fetchedUrl, contentType, data } = output;
      const byteLength = data?.byteLength ?? data?.length ?? 0;
      if (entries.length >= MAX_ZIP_IMAGES || totalBytes + byteLength > MAX_ZIP_BYTES) {
        failed.push({ url: image.url, candidateUrls: imageCandidates(image), error: workerText(language, 'zipLimit'), code: 'zip-limit', stage: 'read' });
      } else {
        const blob = new Blob([source.data], { type: source.contentType });
        const cacheKey = MediaCore.videoCacheKey(image);
        const cached = await ImageCollectorDB.putCachedImage(cacheKey, blob, { sourceUrl: fetchedUrl, mime: source.contentType }).catch(() => false);
        if (!cached) recordDiagnostic('cacheWriteDiagnostic', 'zip-cache', image.url);
        if (cacheKey === image.url) ImageCollectorDB.analyzeImageBlob?.(image.url, blob, { mime: source.contentType, cacheState: cached ? 'cached' : 'uncached' }).catch(() => {});
        const filename = outputName(image, output, { ...settings, dateFolder: false });
        const name = uniqueName(zipPath(image, filename, settings.zipLayout || 'flat', settings, contentType), usedNames);
        entries.push({ name, data });
        totalBytes += byteLength;
        completedUrls.push(image.url);
        job.completedUrls.add(image.url);
      }
    } catch (error) {
      if (!job.cancelled) failed.push({ url: image.url, candidateUrls: imageCandidates(image), error: readableError(error, workerText(language, 'readFailed'), language), code: failureCode(error), stage: 'read' });
    }
    const completed = index + 1;
    sendProgress(jobId, {
      phase: 'reading', completed, total, failed: failed.length, percent: progressPercent(completed, total),
      detail: workerText(language, 'readCount', { count: completed, total })
    });
  }
  if (job.cancelled) return finishDownloadJob(jobId, { ok: false, failed, completedUrls, cancelled: true, error: workerText(language, 'cancelTask') }, total, failed.length, language);
  if (!entries.length) {
    sendProgress(jobId, { phase: 'failed', completed: total, total, failed: failed.length, percent: 100, detail: workerText(language, 'noZipImages') });
    return finishJob(jobId, { ok: false, failed, error: workerText(language, 'cannotRead'), errorCode: failed[0]?.code || 'no-readable-images' });
  }
  if (job.cancelled) return finishDownloadJob(jobId, { ok: false, failed, cancelled: true, error: workerText(language, 'cancelTask') }, total, failed.length, language);
  try {
    sendProgress(jobId, { phase: 'compressing', completed: total, total, failed: failed.length, percent: 100, detail: workerText(language, 'compressing', { count: entries.length }) });
    const zip = makeZip(entries);
    const dataUrl = `data:application/zip;base64,${toBase64(zip)}`;
    const filename = zipDownloadFilename(settings);
    const downloadId = await submitNamedDownload({ url: dataUrl, filename, saveAs, conflictAction: normalizeConflictAction(settings.conflictAction) });
    job.downloadIds.add(downloadId);
    await waitForBrowserDownload(jobId, downloadId, images.filter((image) => completedUrls.includes(image.url)), zip.byteLength);
    sendProgress(jobId, { phase: 'complete', completed: total, total, failed: failed.length, percent: 100, detail: workerText(language, 'zipSubmitted', { count: entries.length }) });
    return finishJob(jobId, { ok: true, started: 1, failed, completedUrls, filename });
  } catch (error) {
    const reason = readableError(error, workerText(language, 'zipFailed'), language);
    sendProgress(jobId, { phase: 'failed', completed: total, total, failed: failed.length, percent: 100, detail: reason });
    return finishJob(jobId, { ok: false, failed, completedUrls, error: reason, errorCode: failureCode(error) });
  }
}

// Some servers refuse HEAD or answer it without Content-Length, which used to leave
// the image with no size and no MIME even though a plain GET works. A one-byte ranged
// GET still reports the full length through Content-Range (3.6.0).
async function probeImageMetadata(url, deadline, job) {
  const budget = () => Math.min(METADATA_REQUEST_TIMEOUT_MS, Math.max(1000, deadline - Date.now()));
  let fallback = null;
  try {
    const response = await fetchWithTimeout(url, { method: 'HEAD', credentials: 'omit', redirect: 'follow' }, budget(), job);
    if (response.ok) {
      fallback = {
        url,
        size: Number(response.headers.get('content-length')) || 0,
        mime: (response.headers.get('content-type') || '').split(';')[0]
      };
      if (fallback.size && fallback.mime) return fallback;
    }
  } catch (error) {
    // A hanging server must not be retried: retrying doubles the stall, and since a
    // browser allows only a handful of connections per origin, the extra hanging
    // request starves later reads of the same host. Only a refusal is worth retrying.
    if (error?.name === 'TimeoutError') return fallback && (fallback.size || fallback.mime) ? fallback : null;
    // Otherwise fall through: the ranged GET below is the whole point of this helper.
  }
  try {
    if (job) return fallback; // Video inspection already tried a bounded range.
    const response = await fetchWithTimeout(url, { method: 'GET', credentials: 'omit', redirect: 'follow', headers: { Range: 'bytes=0-0' } }, budget());
    if (response.ok || response.status === 206) {
      const contentRange = response.headers.get('content-range') || '';
      const total = Number((contentRange.match(/\/(\d+)\s*$/) || [])[1]) || 0;
      const mime = (response.headers.get('content-type') || '').split(';')[0];
      // Never keep the body: a server that ignores Range would otherwise stream the
      // whole image just to learn its length.
      try { await response.body?.cancel(); } catch { /* already consumed */ }
      const merged = {
        url,
        size: total || (response.status === 200 && Number(response.headers.get('content-length'))) || fallback?.size || 0,
        mime: mime || fallback?.mime || ''
      };
      if (merged.size || merged.mime) return merged;
    }
  } catch {
    // Both probes failed; the caller counts this image as a probe failure.
  }
  return fallback && (fallback.size || fallback.mime) ? fallback : null;
}

// Metadata inspection reports how many images were probed, how many failed, and
// how many were never attempted because the budget ran out. The caller must be able
// to tell those apart: collapsing them into "no metadata" is what made a slow
// network look like a page whose images simply carry no size (3.5.0).
async function inspectImages(images) {
  // Knowing dimensions does not provide byte size or MIME. Only video records
  // bypass static-image metadata inspection.
  const source = [...new Map(images.slice(0, MAX_METADATA_INSPECTIONS)
    .filter((image) => image?.url && !MediaCore.isVideoRecord(image))
    .map((image) => [image.url, image])).values()];
  const deadline = Date.now() + METADATA_INSPECT_BUDGET_MS;
  const items = [];
  let failed = 0;
  let skipped = 0;
  const inspectOne = async (image) => {
    if (Date.now() >= deadline) { skipped += 1; return; }
    const cached = metadataCache.get(image.url);
    if (cached?.ok && Date.now() - cached.timestamp < METADATA_CACHE_TTL) { items.push(cached.item); return; }
    try {
      await prepareImageRequest(image);
      const item = await probeImageMetadata(image.url, deadline);
      if (!item) throw new Error('metadata unavailable');
      pruneMetadataCache();
      metadataCache.set(image.url, { item, timestamp: Date.now(), ok: true });
      items.push(item);
    } catch {
      // A transient timeout, 403, or rate limit has to stay retryable. Caching an
      // empty result here used to suppress every retry for the whole TTL.
      failed += 1;
    }
  };
  let index = 0;
  for (; index < source.length && Date.now() < deadline; index += 8) await Promise.all(source.slice(index, index + 8).map(inspectOne));
  // Images the loop never dispatched are the bulk of a budget cutoff: counting them
  // only inside inspectOne missed every batch the deadline skipped entirely.
  skipped += Math.max(0, source.length - index);
  return { ok: true, items, failed, skipped };
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000, job) {
  if (job?.cancelled) throw new DOMException('Cancelled', 'AbortError');
  const controller = new AbortController();
  job?.controllers.add(controller);
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (!timedOut) throw error;
    const timeoutError = new Error('Image metadata request timed out');
    timeoutError.name = 'TimeoutError';
    throw timeoutError;
  } finally {
    clearTimeout(timeoutId);
    job?.controllers.delete(controller);
  }
}

function beginJob(jobId, language = 'zh') {
  const job = { cancelled: false, paused: false, language: normalizeLanguage(language), resumeResolvers: new Set(), downloadIds: new Set(), controllers: new Set(), completedUrls: new Set() };
  if (jobId) activeJobs.set(jobId, job);
  return job;
}

function getJob(jobId) {
  return (jobId && activeJobs.get(jobId)) || beginJob(jobId);
}

function createJobId() {
  const suffix = typeof crypto?.randomUUID === 'function' ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  return `${Date.now()}-${suffix}`;
}

function enqueueJob(jobId, images, task, kind = 'images', language = 'zh', settings = {}) {
  const normalizedLanguage = normalizeLanguage(language);
  const job = beginJob(jobId, normalizedLanguage);
  const item = { jobId, images, task, kind, language: normalizedLanguage, settings, resolve: null };
  const position = downloadQueue.length + (queueRunning ? 1 : 0);
  job.queueItem = item;
  const accepted = ImageCollectorDB.saveDownload({
    id: jobId, jobId, kind, status: 'queued', urls: images.map((image) => image.url), count: images.length,
    phase: 'queued', percent: 0, detail: workerText(normalizedLanguage, 'queued'), paused: false, language: normalizedLanguage,
    images: images.map(MediaCore.downloadDescriptor), options: MediaCore.downloadOptions({ ...settings, language: normalizedLanguage })
  }).then(() => true).catch(() => false).finally(() => { void processQueue(); });
  sendProgress(jobId, {
    phase: 'queued', completed: 0, total: images.length, failed: 0, percent: 0,
    detail: position ? workerText(normalizedLanguage, 'queueAhead', { count: position }) : workerText(normalizedLanguage, 'queueStarting')
  });
  const promise = new Promise((resolve) => { item.resolve = resolve; });
  downloadQueue.push(item);
  promise.accepted = accepted;
  return promise;
}

async function processQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    while (downloadQueue.length) {
      const item = downloadQueue.shift();
      const job = activeJobs.get(item.jobId);
      if (!job || job.cancelled) {
        const result = finishDownloadJob(item.jobId, {
          ok: false, failed: [], cancelled: true, error: workerText(item.language, 'cancelTask')
        }, item.images.length, 0, item.language);
        saveDownloadRecord(item.kind, item.images, result, item.jobId, item.language);
        item.resolve(result);
        continue;
      }
      job.queueItem = null;
      job.outputOptions = item.settings;
      updateQueueProgress();
      try {
        let skipped = [];
        if (item.settings.skipDownloaded) {
          // Resolve against completed browser saves when this queued job starts,
          // so an earlier queued job can satisfy the same resource.
          const partition = CollectionWorkflow.partitionDownloads(item.images, await ImageCollectorDB.listAllDownloads(), item.settings);
          skipped = partition.skipped;
          item.settings.skippedUrls = skipped.map((image) => image.url);
          item.images.splice(0, item.images.length, ...partition.pending);
        }
        const result = item.images.length ? await item.task() : finishJob(item.jobId, { ok: !job.cancelled, cancelled: job.cancelled, started: 0, completedUrls: [], failed: [] });
        if (!item.images.length) await saveDownloadRecord(item.kind, [], result, item.jobId, item.language, item.settings);
        if (skipped.length) {
          const detail = (item.language === 'en' ? `Skipped ${skipped.length} previously saved item(s)` : `已跳过 ${skipped.length} 项此前已保存的素材`) + (result.error ? ' · ' + result.error : '');
          await ImageCollectorDB.updateDownload(item.jobId, { skippedUrls: skipped.map((image) => image.url), skipped: skipped.length, detail });
          await chrome.runtime.sendMessage({ type: 'downloadTaskChanged', jobId: item.jobId }).catch(() => {});
          sendProgress(item.jobId, { phase: result.cancelled ? 'cancelled' : result.ok ? 'complete' : 'failed', completed: result.completedUrls?.length || 0, total: item.images.length, failed: result.failed?.length || 0, percent: 100, detail });
        }
        item.resolve(result);
      } catch (error) {
        const result = finishJob(item.jobId, {
          ok: false, failed: [], error: readableError(error, workerText(item.language, 'queueFailed'), item.language)
        });
        await saveDownloadRecord(item.kind, item.images, result, item.jobId, item.language);
        item.resolve(result);
      }
    }
  } finally {
    queueRunning = false;
    updateQueueProgress();
    if (downloadQueue.length) processQueue();
  }
}

function updateQueueProgress() {
  downloadQueue.forEach((item, index) => {
    const job = activeJobs.get(item.jobId);
    if (!job || job.cancelled) return;
    const ahead = index + (queueRunning ? 1 : 0);
    sendProgress(item.jobId, {
      phase: 'queued', completed: 0, total: item.images.length, failed: 0, percent: 0,
      detail: ahead ? workerText(job.language, 'queueAhead', { count: ahead }) : workerText(job.language, 'queueStarting')
    });
  });
}

async function controlSavedBrowserDownloads(jobId, action) {
  const record = await ImageCollectorDB.getDownload(jobId);
  await Promise.all((record?.browserDownloads || []).filter((item) => item.state === 'in_progress').map(async (item) => {
    await chrome.downloads[action](item.id);
    await downloadLifecycle.sync(item.id);
  }));
}

function cancelDownload(jobId) {
  const job = activeJobs.get(jobId);
  if (!job) return controlSavedBrowserDownloads(jobId, 'cancel');
  job.cancelled = true;
  if (job.queueItem) {
    const index = downloadQueue.indexOf(job.queueItem);
    if (index >= 0) downloadQueue.splice(index, 1);
    const item = job.queueItem;
    job.queueItem = null;
    const result = finishDownloadJob(jobId, {
      ok: false, failed: [], cancelled: true, error: workerText(job.language, 'cancelTask')
    }, item.images.length, 0, job.language);
    saveDownloadRecord(item.kind, item.images, result, item.jobId, job.language);
    item.resolve(result);
    updateQueueProgress();
    processQueue();
    return;
  }
  job.controllers.forEach((controller) => controller.abort());
  job.downloadIds.forEach((downloadId) => chrome.downloads.cancel(downloadId).catch(() => {}));
  job.resumeResolvers.forEach((resolve) => resolve());
  job.resumeResolvers.clear();
  sendProgress(jobId, { phase: 'cancelled', percent: 100, detail: workerText(job.language, 'cancelTask') });
}

function pauseDownload(jobId) {
  const job = activeJobs.get(jobId);
  if (!job) return controlSavedBrowserDownloads(jobId, 'pause');
  if (job.cancelled) return;
  job.downloadIds.forEach((id) => chrome.downloads.pause(id).catch(() => {}));
  job.paused = true;
  sendProgress(jobId, { phase: 'paused', detail: workerText(job.language, 'paused') });
}

function resumeDownload(jobId) {
  const job = activeJobs.get(jobId);
  if (!job) return controlSavedBrowserDownloads(jobId, 'resume');
  if (job.cancelled) return;
  job.downloadIds.forEach((id) => chrome.downloads.resume(id).catch(() => {}));
  job.paused = false;
  job.resumeResolvers.forEach((resolve) => resolve());
  job.resumeResolvers.clear();
  sendProgress(jobId, { phase: 'resumed', detail: workerText(job.language, 'resumed') });
}

function waitForResume(job) {
  if (!job.paused || job.cancelled) return Promise.resolve();
  return new Promise((resolve) => job.resumeResolvers.add(resolve));
}

function finishJob(jobId, result) {
  if (jobId) activeJobs.delete(jobId);
  return result;
}

function finishDownloadJob(jobId, result, total, failed, language = 'zh') {
  sendProgress(jobId, { phase: 'cancelled', completed: total, total, failed, percent: 100, detail: workerText(language, 'cancelTask') });
  return finishJob(jobId, result);
}

function progressPercent(completed, total) { return total ? Math.round((completed / total) * 100) : 0; }

function sendProgress(jobId, progress) {
  if (!jobId) return;
  chrome.runtime.sendMessage({ type: 'downloadProgress', jobId, ...progress }).catch(() => {});
  const job = activeJobs.get(jobId);
  if (job) {
    const phase = progress.phase || '';
    // Terminal task states are committed with their final retry/context snapshot.
    const status = phase === 'queued' ? 'queued' : phase === 'paused' ? 'paused' : 'running';
    const updates = {
      status, phase, percent: Number(progress.percent) || 0, detail: progress.detail || '', paused: status === 'paused',
      completed: Number(progress.completed) || 0, failed: Number(progress.failed) || 0
    };
    if (job.completedUrls) updates.completedUrls = [...job.completedUrls];
    ImageCollectorDB.updateDownload(jobId, updates).catch(() => {});
  }
}

function safeFileStem(value) {
  let stem = String(value).normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_')
    .replace(/^[. ]+|[. ]+$/g, '');
  if (/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) stem = '_' + stem;
  // Leave room for extensions and conflict suffixes even on byte-limited file systems.
  let bytes = 0;
  let result = '';
  for (const char of stem) {
    const n = char.codePointAt(0);
    bytes += n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
    if (bytes > 220) break;
    result += char;
  }
  return result.replace(/[. ]+$/, '') || 'media';
}

function normalizeName(image, contentType = '', settings = {}) {
  const mode = MediaCore.namingMode(settings);
  const original = String(image.name || (/^(?:data|blob):/i.test(image.url) ? 'image' : fileName(image.url))).trim();
  const suffix = /\.(?:jpe?g|png|apng|webp|avif|gif|bmp|ico|svg|heic|heif|tiff?|mp4|mov|m4v|webm|ogv|ts|m3u8|mpd)$/i;
  const name = original.replace(suffix, '') || 'image';
  const detected = formatFor(image, contentType);
  const format = detected === 'other' ? formatFromUrl(image.url) : detected;
  const date = dateStamp();
  const ext = MIME_EXTENSIONS[String(contentType || image.mime || '').split(';')[0].toLowerCase()] ||
    FORMAT_EXTENSIONS[format] || original.match(suffix)?.[0] || extensionFor(image, contentType);
  let stem = name;
  if (mode === 'custom') {
    const values = { ...MediaCore.namingFields(image), name, filename: name + ext, domain: hostnameFor(image.url),
      format, width: image.width || 0, height: image.height || 0, date };
    stem = String(settings.filenameTemplate || '{name}').trim().replace(/\{([^{}]+)\}/g, (_match, key) =>
      Object.prototype.hasOwnProperty.call(values, key) ? values[key] : '').replace(suffix, '') || name;
  } else if (mode === 'smart' && (!MediaCore.usefulLabel(name) || image.youtubeId || /^https?:\/\//i.test(name))) {
    const { site, title, resolution, id } = MediaCore.namingFields(image);
    const description = title.replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_').replace(/_+/g, '_').replace(/^_+|_+$/g, '');
    stem = [site, description || date.replace(/\./g, ''), resolution, id].filter(Boolean).join('_');
  }
  const output = safeFileStem(stem) + ext;
  return settings.dateFolder ? date + '/' + output : output;
}

function outputName(image, output, settings) {
  let size = output.width && output.height ? output : null;
  if (!size && MediaCore.xClipKey(image.url)) {
    const variants = MediaCore.xVideoVariants(image);
    size = output.url ? variants.find(item => item.url === output.url) :
      image.requestedVideoHeight ? variants.find(item => item.height === image.requestedVideoHeight) :
      settings.videoMaxHeight ? MediaCore.chooseVideoVariant(variants, settings.videoMaxHeight) :
      variants.find(item => item.url === (image.preferredUrl || image.url));
  }
  return normalizeName(size ? { ...image, width: size.width, height: size.height } : image, output.contentType, settings);
}

function zipPath(image, name, layout, settings = {}, contentType = '') {
  let path = name;
  const hostname = hostnameFor(image.url);
  const format = formatFor(image, contentType);
  const page = pageFolderFor(image);
  if (layout === 'domain') path = `${safeSegment(hostname)}/${name}`;
  if (layout === 'format') path = `${safeSegment(format)}/${name}`;
  if (layout === 'domain-format') path = `${safeSegment(hostname)}/${safeSegment(format)}/${name}`;
  if (layout === 'page') path = `${page}/${name}`;
  if (layout === 'date') path = `${dateStamp()}/${name}`;
  if (layout === 'domain-page') path = `${safeSegment(hostname)}/${page}/${name}`;
  if (layout === 'domain-date') path = `${safeSegment(hostname)}/${dateStamp()}/${name}`;
  return settings.dateFolder && layout !== 'date' ? `${dateStamp()}/${path}` : path;
}

function pageFolderFor(image) {
  const title = image.pageTitle || image.pageName || image.pageUrl || image.frameUrl || 'page';
  const index = Number(image.pageIndex);
  const suffix = Number.isInteger(index) && index > 0 ? `-${index + 1}` : '';
  return safeSegment(`${String(title).replace(/\s+/g, ' ').trim().slice(0, 80) || 'page'}${suffix}`);
}

function safeSegment(value) { return String(value ?? '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim() || 'other'; }

function formatFromUrl(url) {
  return MediaCore.formatFromUrl(url);
}

function hostnameFor(url) {
  try { return new URL(url).hostname.replace(/^www\./, '') || 'site'; } catch { return 'site'; }
}

function formatFor(image, contentType = '') {
  const mime = String(contentType || image.mime || '').split(';')[0].trim().toLowerCase();
  if (mime === 'image/jpeg') return 'jpeg';
  if (mime === 'image/svg+xml') return 'svg';
  if (mime.startsWith('image/')) return mime.slice(6) || 'other';
  if (mime === 'video/quicktime') return 'mov';
  if (mime.startsWith('video/')) return mime.slice(6) || 'video';
  return String(image.format || 'other').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'other';
}

function extensionFor(image, contentType = '') {
  const mime = String(contentType || image.mime || '').split(';')[0].trim().toLowerCase();
  return MIME_EXTENSIONS[mime] || FORMAT_EXTENSIONS[formatFor(image, contentType)] || '.jpg';
}

function normalizeConflictAction(value) {
  return ['uniquify', 'overwrite', 'prompt'].includes(value) ? value : 'uniquify';
}

function failureCode(error) {
  if (typeof error?.code === 'string') return error.code;
  if (error?.name === 'AbortError') return 'cancelled';
  if (error?.name === 'TimeoutError') return 'timeout';
  const message = String(error?.message || error || '').trim();
  const status = message.match(/HTTP\s+(\d{3})\b/i)?.[1];
  if (status) return `http-${status}`;
  if (/Failed to fetch|NetworkError|Network request failed|Load failed|跨域/i.test(message)) return 'network';
  if (/ZIP size limit/i.test(message)) return 'zip-limit';
  if (/Unexpected content type/i.test(message)) return 'invalid-content-type';
  if (/No image URL available/i.test(message)) return 'missing-url';
  return 'unknown';
}

function readableError(error, fallback, language = 'zh') {
  if (error?.code === 'youtube-unavailable') return language === 'en' ? 'No complete public YouTube video is available. Rescan later; live or protected videos are unsupported.' : '暂未取得完整 YouTube 公开视频，请稍后重新扫描；直播及受保护视频暂不支持。';
  if (error?.code === 'stream-track-only') return workerText(language, 'videoTrackOnly');
  if (error?.name === 'AbortError' || error?.code === 'USER_CANCELED') return workerText(language, 'cancelTask');
  if (error?.name === 'TimeoutError') return workerText(language, 'requestTimeout');
  const message = String(error?.message || error || '').trim();
  if (/HTTP\s+401\b/i.test(message)) return workerText(language, 'loginRequired');
  if (/HTTP\s+403\b/i.test(message)) return workerText(language, 'forbidden');
  if (/HTTP\s+404\b/i.test(message)) return workerText(language, 'notFound');
  if (/HTTP\s+429\b/i.test(message)) return workerText(language, 'tooMany');
  if (/HTTP\s+5\d\d\b/i.test(message)) return workerText(language, 'serverError');
  if (/Failed to fetch|NetworkError|Network request failed|Load failed|跨域/i.test(message)) return workerText(language, 'networkError');
  return message || fallback;
}

function uniqueName(name, usedNames) {
  if (!usedNames.has(name)) { usedNames.add(name); return name; }
  const dot = name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const extension = dot > 0 ? name.slice(dot) : '';
  let suffix = 2;
  while (usedNames.has(`${stem}-${suffix}${extension}`)) suffix += 1;
  const unique = `${stem}-${suffix}${extension}`;
  usedNames.add(unique);
  return unique;
}

function fileName(url) { try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || 'image'); } catch { return 'image'; } }
function zipDownloadFilename(settings = {}) {
  const stamp = dateStamp();
  const filename = 'image_' + stamp + '.zip';
  return settings.dateFolder ? 'image_' + stamp + '/' + filename : filename;
}

function dateStamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}.${pad(now.getMonth() + 1)}.${pad(now.getDate())}`;
}

function makeZip(entries) {
  const encoder = new TextEncoder();
  const localParts = [], centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const crc = crc32(entry.data);
    const local = new Uint8Array(30 + name.length + entry.data.length);
    const view = new DataView(local.buffer);
    view.setUint32(0, 0x04034b50, true); view.setUint16(4, 20, true); view.setUint16(6, 0x800, true);
    view.setUint16(8, 0, true); view.setUint16(10, 0, true); view.setUint16(12, 0, true);
    view.setUint32(14, crc, true); view.setUint32(18, entry.data.length, true); view.setUint32(22, entry.data.length, true);
    view.setUint16(26, name.length, true); view.setUint16(28, 0, true);
    local.set(name, 30); local.set(entry.data, 30 + name.length);
    localParts.push(local);
    const central = new Uint8Array(46 + name.length); const centralView = new DataView(central.buffer);
    centralView.setUint32(0, 0x02014b50, true); centralView.setUint16(4, 20, true); centralView.setUint16(6, 20, true);
    centralView.setUint16(8, 0x800, true); centralView.setUint16(10, 0, true); centralView.setUint16(12, 0, true); centralView.setUint16(14, 0, true);
    centralView.setUint32(16, crc, true); centralView.setUint32(20, entry.data.length, true); centralView.setUint32(24, entry.data.length, true);
    centralView.setUint16(28, name.length, true); centralView.setUint16(30, 0, true); centralView.setUint16(32, 0, true); centralView.setUint16(34, 0, true); centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true); centralView.setUint32(42, offset, true); central.set(name, 46); centralParts.push(central);
    offset += local.length;
  }
  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22); const endView = new DataView(end.buffer);
  endView.setUint32(0, 0x06054b50, true); endView.setUint16(8, entries.length, true); endView.setUint16(10, entries.length, true);
  endView.setUint32(12, centralSize, true); endView.setUint32(16, offset, true); endView.setUint16(20, 0, true);
  const output = new Uint8Array(offset + centralSize + end.length); let cursor = 0;
  for (const part of localParts) { output.set(part, cursor); cursor += part.length; }
  for (const part of centralParts) { output.set(part, cursor); cursor += part.length; }
  output.set(end, cursor); return output;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toBase64(bytes) {
  let binary = ''; const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  return btoa(binary);
}
