const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const worker = fs.readFileSync(path.join(__dirname, '..', 'service-worker.js'), 'utf8');
const MediaCore = require('../media-core.js');
const VideoCore = require('../video-core.js');

function section(from, to, source = worker) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start);
  return source.slice(start, end);
}

test('sniff-panel download messages use the file pipeline for MP4 and stream assembly for HLS', async () => {
  const context = { MediaCore, VideoCore, createJobId: () => 'job',
    respondQueuedJob: (promise, id, sendResponse) => promise.then(sendResponse),
    enqueueJob: async (id, images, run) => run(),
    runDownloadJob: async (kind, images) => ({ ok: true, pipeline: 'file', images }),
    VideoSniffer: { loadVideoSniffState: async () => {}, downloadStreamJob: async (media) => ({ ok: true, pipeline: 'stream', media }) }
  };
  vm.createContext(context);
  if (worker.includes('function enqueueVideoDownload(')) {
    vm.runInContext(section('function enqueueVideoDownload(', 'async function handleContextVideoDownload('), context);
  }
  const handler = section("  if (message.type === 'downloadStream')", "  if (message.type === 'cacheImage')");
  vm.runInContext(`this.dispatch = (message, sendResponse) => { ${handler} };`, context);
  const dispatch = (media) => new Promise((resolve) => context.dispatch({ type: 'downloadStream', media }, resolve));
  const direct = await dispatch({ url: 'https://video.twimg.com/a.mp4', kind: 'direct', pageUrl: 'https://x.com/home' });
  assert.equal(direct.pipeline, 'file');
  assert.equal(direct.images[0].videoMedia, true);
  assert.equal(direct.images[0].pageUrl, 'https://x.com/home');
  const stream = await dispatch({ url: 'https://video.twimg.com/a.m3u8', kind: 'manifest' });
  assert.equal(stream.pipeline, 'stream');
});

test('known image dimensions still allow file size and MIME inspection while videos are skipped', async () => {
  const inspected = [];
  const context = { MediaCore, Date, Map, MAX_METADATA_INSPECTIONS: 1000, METADATA_INSPECT_BUDGET_MS: 25000,
    METADATA_CACHE_TTL: 1000, metadataCache: new Map(), pruneMetadataCache() {}, prepareImageRequest: async () => {},
    probeImageMetadata: async (url) => { inspected.push(url); return { url, size: 12345, mime: 'image/jpeg' }; }
  };
  vm.createContext(context);
  vm.runInContext(section('async function inspectImages(', 'async function fetchWithTimeout(') + '\nthis.inspect = inspectImages;', context);
  const result = await context.inspect([
    { url: 'https://example.com/photo.jpg', format: 'jpeg', dimensionsResolved: true },
    { url: 'https://example.com/clip.mp4', format: 'mp4' },
    { url: 'https://example.com/live', videoSniffed: true }
  ]);
  assert.deepEqual(inspected, ['https://example.com/photo.jpg']);
  assert.equal(result.items[0].size, 12345);
  assert.equal(result.items[0].mime, 'image/jpeg');
});

test('incomplete historical metadata is inspected again instead of reused indefinitely', async () => {
  const popup = fs.readFileSync(path.join(__dirname, '..', 'popup.js'), 'utf8');
  const url = 'https://example.com/photo.jpg';
  const requests = [];
  const context = { Set, Map, MAX_METADATA_INSPECTIONS: 1000,
    state: { images: [{ url, width: 120, height: 80 }], scanId: 1, scanStats: {} },
    ImageCollectorDB: { getScanImages: async () => [{ url, size: 0, mime: '' }], upsertImages: async () => {} },
    chrome: { runtime: { sendMessage: async (message) => {
      requests.push(message);
      return { items: [{ url, size: 12345, mime: 'image/jpeg' }] };
    } } },
    t: (key) => key, withTimeout: (work) => work(), updateScanStats() {}, updateRangeLimits() {}, applyFilters() {}, refreshLibraryData: async () => {}
  };
  vm.createContext(context);
  vm.runInContext(section('async function loadImageMetadata(', '// 3.5.0: metadata can be missing', popup) + '\nthis.load = loadImageMetadata;', context);
  await context.load(1, { reusableUrls: new Set([url]), previousScan: { id: 'previous' } });
  assert.equal(requests.length, 1);
  assert.equal(context.state.images[0].size, 12345);
  assert.equal(context.state.scanStats.metadataReused, 0);
});

test('video fetch applies the video deadline to the controller used by the actual request', async () => {
  const timers = new Map();
  const requests = [];
  const job = { controllers: new Set() };
  let id = 0;
  const context = { MediaCore, isVideoMediaRecord: MediaCore.isVideoRecord, MIME_EXTENSIONS: {'video/mp4':'.mp4'}, Mp4Mux: { assertCompleteFile() {}, repairFacebookAac() {} }, AbortController, Set, Uint8Array,
    IMAGE_REQUEST_TIMEOUT_MS: 15000, VIDEO_FETCH_TIMEOUT_MS: 60000, VIDEO_FETCH_MAX_BYTES: 1000000,
    setTimeout: (fn, ms) => { const key = ++id; timers.set(key, { fn, ms }); return key; },
    clearTimeout: (key) => timers.delete(key), prepareImageRequest: async () => {},
    imageCandidates: MediaCore.candidates,
    fetch: async (url, options) => {
      requests.push({ signal: options.signal, deadlines: [...timers.values()].map((timer) => timer.ms), controllers: [...job.controllers] });
      return { ok: true, headers: { get: (name) => name === 'content-type' ? 'video/mp4' : '1' } };
    },
    readResponseBytes: async () => new Uint8Array([1]), toBase64: () => 'AQ==',
    normalizeName: () => 'clip.mp4', normalizeConflictAction: () => 'uniquify',
    chrome: { downloads: { download: async () => 42 } }
  };
  vm.createContext(context);
  vm.runInContext(section('async function readImageWithFallback(', 'async function readResponseBytes('), context);
  vm.runInContext(section('function mediaResponseMime(', 'async function downloadFileWithFallback(') + '\nthis.download = downloadVideoByFetch;', context);
  context.ImageTransform = require('../image-transform');
  vm.runInContext(section('function outputName(', 'function zipPath('), context);
  const result = await context.download({ url: 'https://video.twimg.com/clip.mp4' }, false, {}, job);
  assert.equal(result.downloadId, 42);
  assert.deepEqual(requests[0].deadlines, [60000]);
  assert.equal(requests[0].controllers.length, 1);
  assert.equal(requests[0].controllers[0].signal, requests[0].signal);
  assert.equal(job.controllers.size, 0);
  assert.equal(timers.size, 0);
});

test('hotlink-protected images use fetched bytes instead of a Referer-less native URL', async () => {
  const submitted=[];
  const context={MediaCore,Set,imageCandidates:MediaCore.candidates,MIME_EXTENSIONS:{'image/jpeg':'.jpg','video/webm':'.webm'},
    isVideoMediaRecord:MediaCore.isVideoRecord,
    readImageWithFallback: async () => ({url:'https://wx1.sinaimg.cn/a.jpg',contentType:'application/octet-stream',data:new Uint8Array([255,216,255])}),
    VIDEO_FETCH_MAX_BYTES:1024,VIDEO_FETCH_TIMEOUT_MS:1000,
    toBase64:()=>'/9j/',normalizeName:()=> 'a.jpg',normalizeConflictAction:()=> 'uniquify',
    chrome:{downloads:{download:async (options)=>{submitted.push(options);return 7;}}}
  };
  vm.createContext(context);
  vm.runInContext(section('function mediaResponseMime(', 'async function readImageWithFallback(')+'\nthis.download=downloadFileWithFallback;',context);
  context.ImageTransform = require('../image-transform');
  vm.runInContext(section('function outputName(', 'function zipPath('), context);
  await context.download({url:'https://wx1.sinaimg.cn/a.jpg',format:'jpeg'},false,{}, {controllers:new Set()});
  assert.equal(submitted.length,1);
  assert.equal(submitted[0].url,'data:image/jpeg;base64,/9j/');
});

test('shared reader rejects separate tracks and MP4 fragments before file or ZIP consumers receive bytes', async () => {
  let bytes=Buffer.concat([Buffer.from([0,0,0,8]),Buffer.from('moof'),Buffer.from([0,0,0,8]),Buffer.from('mdat')]);
  let contentType='video/mp4',requests=0;
  const context={MediaCore,Mp4Mux:require('../mp4-mux'),MIME_EXTENSIONS:{'image/jpeg':'.jpg','video/mp4':'.mp4','video/webm':'.webm'},
    isVideoMediaRecord:MediaCore.isVideoRecord,imageCandidates:MediaCore.candidates,
    prepareImageRequest:async()=>{},IMAGE_REQUEST_TIMEOUT_MS:1000,AbortController,Set,Uint8Array,
    setTimeout:(callback,ms)=>{if(ms===250)callback();return 1;},clearTimeout(){},
    fetch:async()=>{requests++;return {ok:true,headers:{get:(name)=>name==='content-type'?contentType:''}};},
    readResponseBytes:async()=>bytes};
  vm.createContext(context);
  vm.runInContext(section('function mediaResponseMime(', 'async function readResponseBytes(')+'\nthis.read=readImageWithFallback;',context);
  const job={controllers:new Set()};
  await assert.rejects(context.read({url:'https://cdn.example/clip.mp4'},job),/Incomplete MP4/);
  const track='https://scontent-hkg1-1.cdninstagram.com/track.mp4?efg='+Buffer.from(JSON.stringify({vencode_tag:'dash_vp9_q30'})).toString('base64url');
  const before=requests;
  await assert.rejects(context.read({url:track},job),{code:'stream-track-only'});
  assert.equal(requests,before);
  bytes=Buffer.from([255,216,255]);contentType='application/octet-stream';
  assert.equal((await context.read({url:'https://wx1.sinaimg.cn/a.jpg',format:'jpeg'},job)).data.length,3);
  bytes=Buffer.from([26,69,223,163]);
  assert.equal((await context.read({url:'https://cdn.example/a.webm',format:'webm'},job)).data.length,4);
});

function slowVideo(delays) {
  const { mediaWorker } = require('./helpers/media-worker');
  const bytes = fs.readFileSync(path.join(__dirname, 'fixtures/video/source.mp4'));
  const timers = new Map();
  let now = 0;
  const worker = mediaWorker({ fetch: async (_url, { signal }) => {
    let index = 0;
    const step = Math.ceil(bytes.length / delays.length);
    return {
      ok: true, headers: new Headers({ 'Content-Length': String(bytes.length), 'Content-Type': 'video/mp4' }),
      body: { getReader: () => ({
        releaseLock() {},
        async read() {
          if (index === delays.length) return { done: true };
          now += delays[index];
          for (const [fn, due] of timers) if (due <= now) { timers.delete(fn); fn(); }
          signal.throwIfAborted();
          const start = step * index++;
          return { done: false, value: bytes.subarray(start, start + step) };
        }
      }) }
    };
  } });
  worker.context.setTimeout = (fn, delay) => {
    if (delay === 250) { fn(); return; }
    timers.set(fn, now + delay);
    return fn;
  };
  worker.context.clearTimeout = fn => timers.delete(fn);
  const run = () => worker.run({ url: 'https://video.twimg.com/amplify_video/123/vid/avc1/160x90/sample.mp4', videoMedia: true });
  return { worker, run, bytes, timers };
}

test('video transfers lasting more than a minute complete while bytes continue arriving', async () => {
  const { worker, run, bytes, timers } = slowVideo([40000, 40000, 40000]);
  const result = await run();
  assert.equal(result.ok, true);
  assert.equal(worker.downloads.length, 1);
  assert.deepEqual(worker.downloads[0].bytes, bytes);
  assert.ok(worker.progress.some(event => event.percent === 33 && /MB/.test(event.detail)));
  assert.equal(timers.size, 0);
});

test('a stalled video still times out and never saves a partial file', async () => {
  const { worker, run, timers } = slowVideo([10000, 61000]);
  const result = await run();
  assert.equal(result.ok, false);
  assert.equal(result.failed[0].code, 'timeout');
  assert.doesNotMatch(result.error + result.failed[0].error, /image|图片/i);
  assert.equal(worker.downloads.length, 0);
  assert.equal(timers.size, 0);
});
