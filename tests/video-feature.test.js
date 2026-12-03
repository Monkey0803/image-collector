// Integration contracts for the L1/L2/L3 video feature: manifest wiring,
// webRequest sniffing, stream download pipeline, context menu, and side-panel UI.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const worker = read('service-worker.js');
const sniffer = read('video-sniffer.js');
const core = read('video-core.js');
const popup = read('popup.js');
const html = read('popup.html');
const css = read('popup.css');

test('manifest grants passive webRequest observation and ships video modules', () => {
  assert.ok(manifest.permissions.includes('webRequest'), 'webRequest permission is required for L2 sniffing');
  assert.ok(manifest.permissions.includes('declarativeNetRequestWithHostAccess'), 'referer rules must remain available');
  assert.ok(manifest.host_permissions.includes('<all_urls>'));
  assert.equal(manifest.version, '3.7.0');
});

test('service worker loads and wires the video pipeline', () => {
  const imports = worker.match(/importScripts\(([^)]+)\)/)[1];
  for (const module of ['download-lifecycle.js', 'media-core.js', 'youtube-core.js', 'library-analysis.js', 'library.js', 'dash-core.js', 'video-core.js', 'mp4-mux.js', 'video-sniffer.js']) assert.ok(imports.includes(`'${module}'`));
  assert.match(worker, /chrome\.webRequest\.onBeforeRequest\.addListener/);
  assert.match(worker, /chrome\.webRequest\.onResponseStarted\.addListener/);
  assert.match(worker, /'responseHeaders'/);
  for (const type of ['getVideoSniffState', 'setVideoSniffing', 'getSniffedVideos', 'clearSniffedVideos', 'downloadStream']) {
    assert.ok(worker.includes(`message.type === '${type}'`), `missing message handler: ${type}`);
  }
  assert.match(worker, /VideoSniffer\.observeVideoRequest/);
  assert.match(worker, /VideoSniffer\.downloadStreamJob/);
});

test('video context menu downloads progressive and manifest media', () => {
  assert.match(worker, /downloadVideo: 'image-collector-download-video'/);
  assert.match(worker, /contexts: \['video'\]/);
  assert.match(worker, /function handleContextVideoDownload/);
  const section = worker.slice(worker.indexOf('function enqueueVideoDownload'), worker.indexOf('async function handleContextFavorite'));
  assert.match(section, /descriptor\.kind === 'manifest'/);
  assert.match(section, /VideoSniffer\.downloadStreamJob/);
});

test('stream downloader assembles segments and refuses DRM', () => {
  assert.match(sniffer, /async function downloadStreamJob/);
  assert.match(sniffer, /track\.encryption === 'unsupported'/);
  assert.match(sniffer, /videoDrmUnsupported/);
  assert.match(sniffer, /crypto\.subtle\.importKey/);
  assert.match(sniffer, /decryptAes128/);
  assert.match(sniffer, /map\?\.uri/);
  assert.match(sniffer, /MAX_STREAM_BYTES/);
  assert.match(sniffer, /chrome\.downloads\.download/);
});

test('L1 DOM scan still collects in-page video sources', () => {
  assert.match(popup, /document\.querySelectorAll\('video'\)/);
  assert.match(popup, /videoSrc/);
  assert.match(popup, /data-livephoto/);
  assert.match(popup, /formatFromUrl/);
});

test('side panel exposes video sniff UI and localised labels', () => {
  for (const id of ['videoSniffPanel', 'videoSniffToggle', 'videoSniffRefresh', 'videoSniffClear', 'sniffedVideoList', 'enableVideoSniff']) {
    assert.ok(html.includes(`id="${id}"`), `missing UI element: ${id}`);
  }
  for (const fn of ['loadVideoSniffState', 'toggleVideoSniffing', 'loadSniffedVideos', 'clearSniffedVideos', 'downloadSniffedVideo', 'renderVideoSniffPanel']) {
    assert.ok(popup.includes(`function ${fn}`) || popup.includes(`async function ${fn}`), `missing UI function: ${fn}`);
  }
  assert.match(popup, /type: 'downloadStream'/);
  assert.match(popup, /type: 'setVideoSniffing'/);
  assert.match(css, /\.video-sniff-panel/);
  assert.match(css, /\.sniffed-video-item/);
});

test('video UI copy is defined in both languages', () => {
  const videoKeys = ['videoSniff', 'videoSniffEnabled', 'noSniffedVideos', 'sniffKindManifest', 'sniffPlatformWeibo', 'sniffPlatformInstagram', 'sniffPlatformTwitter', 'sniffPlatformFacebook', 'videoScopeHint'];
  for (const key of videoKeys) {
    const definitions = (popup.match(new RegExp(`(^|[^a-zA-Z0-9_])${key}:`, 'g')) || []).length;
    assert.ok(definitions >= 2, `${key} must be defined in both languages, saw ${definitions}`);
  }
});

test('packaging includes the new video modules', () => {
  const script = read('scripts/package-extension.sh');
  assert.match(script, /\n  video-core\.js\n/);
  assert.match(script, /\n  video-sniffer\.js\n/);
  assert.ok(fs.existsSync(path.join(root, 'tests', 'video-core.test.js')));
});

test('core exposes every platform requested by the user', () => {
  for (const id of ['weibo', 'instagram', 'twitter', 'facebook']) {
    assert.ok(core.includes(`id: '${id}'`), `missing platform rule: ${id}`);
  }
});

test('always-visible video quick filter is wired into the results heading', () => {
  assert.match(html, /id="videoQuickFilter"/);
  assert.match(html, /id="videoQuickCount"/);
  // The button must live in the results heading, not inside the collapsed
  // filter panel, so users can actually see and click it.
  const resultsHeading = html.slice(html.indexOf('<div class="results-heading">'), html.indexOf('</div>', html.indexOf('videoQuickFilter')));
  assert.match(resultsHeading, /videoQuickFilter/);
  assert.match(popup, /on\(els\.videoQuickFilter, 'click'/);
  assert.match(popup, /state\.format === 'video' \? 'all' : 'video'/);
  assert.match(popup, /els\.videoQuickCount\.textContent = counts\.video/);
  assert.match(css, /\.video-quick-filter/);
});

test('i18n rebuild never destroys the video format tab label node', () => {
  // The generic format-tab rebuild rewrites innerHTML; it must skip the video
  // tab, otherwise the #formatVideoLabel node is destroyed and the video tab
  // shows a literal "video" instead of the translated label.
  assert.match(popup, /format === 'video'\) return;/);
  assert.match(popup, /setText\(\$\('#formatVideoLabel'\), t\('formatVideo'\)\)/);
  assert.match(popup, /setText\(els\.videoQuickLabel, t\('formatVideo'\)\)/);
  for (const key of ['videoOnlyHint', 'videoThumbnailHint']) {
    const definitions = (popup.match(new RegExp(`(^|[^a-zA-Z0-9_])${key}:`, 'g')) || []).length;
    assert.ok(definitions >= 2, `${key} must be defined in both languages, saw ${definitions}`);
  }
});

test('videos are excluded from static-image metadata probing', () => {
  // A video probed through <img> always fails, inflating the misleading
  // "N images without dimensions, click retry" notice.
  assert.equal(require('../media-core.js').isVideoRecord({ format: 'mp4' }), true);
  assert.equal(require('../media-core.js').isVideoRecord({ dimensionsResolved: true, format: 'jpeg' }), false);
});

test('video records are routed through the Referer-aware fetch download path', () => {
  // Bug: chrome.downloads.download({url}) drops the Referer, so hotlink-
  // protected video CDNs return an HTML error saved as ".html". Video media
  // must instead be fetched (DNR adds Referer) and saved from a data URL.
  assert.match(worker, /function isVideoMediaRecord\(image\)/);
  assert.match(worker, /if \(isVideoMediaRecord\(image\) \|\| MediaCore\.needsReferrerFetch\(image\)/);
  assert.match(worker, /await readImageWithFallback\(image[\s\S]*?VIDEO_FETCH_MAX_BYTES, VIDEO_FETCH_TIMEOUT_MS\)/);
  assert.match(worker, /data:\$\{mime\};base64/);
  assert.match(worker, /downloadFileWithFallback\(image, saveAs, settings, job\)/);
  assert.match(worker, /const VIDEO_FETCH_TIMEOUT_MS/);
});

test('isVideoMediaRecord classifies video media across all markers', () => {
  const vm = require('node:vm');
  const start = worker.indexOf('function isVideoMediaRecord(image) {');
  const end = worker.indexOf('\nasync function downloadVideoByFetch', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  const sandbox = { URL, MediaCore: require('../media-core.js') };
  vm.createContext(sandbox);
  vm.runInContext(worker.slice(start, end) + '\nthis.isVideoMediaRecord = isVideoMediaRecord;', sandbox);
  const classify = sandbox.isVideoMediaRecord;
  assert.equal(classify({ videoMedia: true }), true);
  assert.equal(classify({ videoSniffed: true }), true);
  assert.equal(classify({ format: 'mp4' }), true);
  assert.equal(classify({ format: 'video' }), true);
  assert.equal(classify({ mime: 'video/mp4' }), true);
  assert.equal(classify({ mime: 'application/octet-stream' }), true);
  assert.equal(classify({ format: 'jpeg', mime: 'image/jpeg' }), false);
  assert.equal(classify({ format: 'png' }), false);
  assert.equal(classify(null), false);
});

test('video cards render a real first-frame thumbnail instead of the placeholder', () => {
  // Bug: cards always built an <img>, which can never decode mp4/webm, so every
  // video showed the "▶ video" placeholder instead of a frame preview.
  assert.match(popup, /function createThumbnailElement\(image\)/);
  assert.ok(
    popup.includes('const thumbnail = createThumbnailElement(image);') &&
    popup.includes('const thumbnail = createThumbnailElement(record);'),
    'both the result grid and the library must use the shared thumbnail factory'
  );
  assert.match(popup, /if \(thumbnail\.tagName === 'VIDEO'\)/);
  assert.match(css, /\.thumbnail \{[^}]*object-fit: contain/);
});

test('createThumbnailElement picks video for video media and img otherwise', () => {
  const vm = require('node:vm');
  const slice = (from, to) => {
    const start = popup.indexOf(from);
    assert.notEqual(start, -1, `missing function start: ${from}`);
    const end = popup.indexOf(to, start);
    assert.notEqual(end, -1, `missing function end: ${to}`);
    return popup.slice(start, end);
  };
  const sandbox = {
    MediaCore: require('../media-core.js'),
    t: (key) => key,
    document: {
      createElement(tag) {
        return {
          tagName: tag.toUpperCase(),
          className: '',
          attrs: {},
          setAttribute(name, value) { this.attrs[name] = value; }
        };
      }
    }
  };
  vm.createContext(sandbox);
  vm.runInContext([
    slice('function previewCandidates(image, preferDisplay = false) {', 'function showPreviewUnavailable(container, image) {'),
    slice('function createThumbnailElement(image) {', '// 首帧定位'),
    slice('function withFirstFrame(url) {', '// 视频缩略图'),
    'this.api = { createThumbnailElement, withFirstFrame };'
  ].join('\n'), sandbox);

  const { createThumbnailElement, withFirstFrame } = sandbox.api;

  const video = createThumbnailElement({ url: 'https://video.weibo.com/a.mp4', format: 'mp4' });
  assert.equal(video.tagName, 'VIDEO');
  assert.match(video.className, /thumbnail-video/);
  assert.equal(video.preload, 'metadata');
  assert.equal(video.muted, true);
  assert.equal(video.attrs.muted, '');
  assert.equal(video.attrs.playsinline, '');

  const sniffed = createThumbnailElement({ url: 'https://x/v/t50/abc', videoSniffed: true });
  assert.equal(sniffed.tagName, 'VIDEO');

  const image = createThumbnailElement({ url: 'https://x/a.png', format: 'png', alt: 'pic' });
  assert.equal(image.tagName, 'IMG');
  assert.equal(image.className, 'thumbnail');
  assert.equal(image.alt, 'pic');

  assert.equal(withFirstFrame('https://x/a.mp4'), 'https://x/a.mp4#t=0.1');
  assert.equal(withFirstFrame('https://x/a.mp4#t=5'), 'https://x/a.mp4#t=5');
  assert.equal(withFirstFrame(''), '');
});
