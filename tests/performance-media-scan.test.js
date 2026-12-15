// Behavioural coverage for the 3.7.1 page-side media sniffing fix.
//
// Instagram / X / Facebook play video through MSE: <video>.src is a blob: URL,
// so DOM-only scanning never sees the real media address. The real URLs only
// exist in PerformanceResourceTiming. These tests execute the real injected
// collector in a VM with a simulated page + performance timeline, so the fix is
// verified by behaviour rather than source-text assertions.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const popup = fs.readFileSync(path.join(__dirname, '..', 'popup.js'), 'utf8');

function collectSource() {
  const start = popup.indexOf('async function collectPageImages(options = {}) {');
  const end = popup.indexOf('\nfunction matchesSharedMetricFilters', start);
  assert.notEqual(start, -1, 'collectPageImages start marker missing');
  assert.notEqual(end, -1, 'collectPageImages end marker missing');
  return popup.slice(start, end);
}

// Build a minimal page environment. querySelectorAll returns no DOM media, so
// the only way a video can appear in the result is via performance sniffing.
function collectorContext(resourceUrls, extra = {}) {
  const self = {};
  const context = {
    MediaCore: extra.withoutCore ? undefined : require('../media-core.js'),
    URL,
    Date,
    Math,
    Set,
    Map,
    WeakMap,
    Promise,
    Array,
    Object,
    JSON,
    String,
    Number,
    RegExp,
    console,
    document: {
      baseURI: extra.baseURI || 'https://www.instagram.com/',
      documentElement: {},
      body: {},
      images: extra.images || [],
      createElement: () => ({ setAttribute() {}, appendChild() {}, style: {} }),
      querySelector: () => null,
      querySelectorAll: (selector) => selector === 'script[type="application/json"]' ? (extra.scripts || []).map(textContent => ({textContent})) : []
    },
    location: {
      href: extra.pageUrl || 'https://www.instagram.com/p/sample/',
      hostname: extra.hostname || 'www.instagram.com'
    },
    window: { self, top: self, innerHeight: 800, scrollY: 0, scrollTo() {} },
    performance: {
      getEntriesByType: (type) => (type === 'resource' ? resourceUrls.map((name) => ({ name })) : [])
    },
    __imageCollectorXMedia: extra.media || []
  };
  vm.createContext(context);
  return context;
}

function runCollector(resourceUrls, extra = {}) {
  const context = collectorContext(resourceUrls, extra);
  vm.runInContext(`${collectSource()}\nthis.run = collectPageImages;`, context);
  return context.run({ fast: true, timeLimitMs: 5000, language: 'en', limit: 0, scanRules: {} });
}

test('tab scanning loads the shared rules in each frame before running the serialized collector', async () => {
  const frames = [
    collectorContext(['https://video.twimg.com/ext_tw_video/123/pu/vid/1280x720/clip.mp4'], { withoutCore: true }),
    collectorContext(['https://example.com/second.webm'], { withoutCore: true })
  ];
  const targets = [];
  const panel = { YouTubeCore: require('../youtube-core.js'), state: { scanLimit: 500, autoScroll: false, language: 'en', scanRules: {}, siteAdapters: [] },
    t: (key) => key, withTimeout: (work) => work(),
    chrome: { scripting: { async executeScript({ target, files, func, args }) {
      if (files?.includes('x-media-core.js')) {
        assert.deepEqual({ ...target }, { tabId: 42 });
        return [];
      }
      targets.push(target);
      if (files) {
        for (const frame of frames) {
          for (const file of files) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), frame);
        }
        return [];
      }
      return Promise.all(frames.map(async (frame) => {
        frame.__args = args;
        const result = await vm.runInContext(`(${func.toString()})(...__args)`, frame);
        return { result };
      }));
    } } } };
  vm.createContext(panel);
  const start = popup.indexOf('async function scanOneTab(');
  const end = popup.indexOf('\nasync function scanPage(', start);
  vm.runInContext(`${collectSource()}\n${popup.slice(start, end)}\nthis.scan = scanOneTab;`, panel);
  const result = await panel.scan({ id: 42, url: 'https://x.com/home', title: 'X' }, 1, false, 0);
  assert.equal(result.images.length, 2);
  assert.ok(result.images.every((image) => image.videoMedia && image.tabId === 42));
  assert.equal(result.images[0].format, 'mp4');
  assert.equal(result.images[1].format, 'webm');
  assert.equal(targets.length, 2);
  assert.ok(targets.every((target) => target.tabId === 42 && target.allFrames === true));
});

test('an upgraded X image must measure the original rather than trust thumbnail dimensions', async () => {
  const src = 'https://pbs.twimg.com/media/photo?format=jpg&name=small';
  const image = { src, currentSrc: src, naturalWidth: 383, naturalHeight: 680,
    getAttribute: (name) => name === 'src' ? src : null, closest: () => null };
  const result = await runCollector([], { images: [image] });
  assert.equal(result.images[0].url, 'https://pbs.twimg.com/media/photo?format=jpg&name=orig');
  assert.equal(result.images[0].dimensionsResolved, false);
});

test('X API media survives a delayed DOM and supplies full video variants', async () => {
  const result = await runCollector([], { hostname: 'x.com', pageUrl: 'https://x.com/a/status/123', media: [
    { url: 'https://pbs.twimg.com/media/photo.jpg?name=orig', type: 'photo', width: 2160, height: 3840 },
    { url: 'https://video.twimg.com/ext_tw_video/123/pu/vid/1280x720/full.mp4', type: 'video', kind: 'direct', width: 1280, height: 720 }
  ] });
  assert.equal(result.images.length, 2);
  assert.equal(result.images[0].original, true);
  assert.equal(result.images[0].width, 2160);
  assert.equal(result.images[1].videoSniffed, true);
  assert.equal(result.images[1].sniffKind, 'direct');
});

test('X keeps one playable file when the API and player report different URLs for one clip', async () => {
  const root = 'https://video.twimg.com/ext_tw_video/123/pu/';
  const result = await runCollector([root + 'pl/master.m3u8', root + 'pl/avc1/low.m3u8', root + 'vid/320x180/low.mp4'],
    { hostname: 'x.com', media: [{ type: 'video', kind: 'direct', url: root + 'vid/1280x720/full.mp4' }] });
  assert.deepEqual(Array.from(result.images, image => image.url), [root + 'vid/1280x720/full.mp4']);
});

test('X playback chunks are not offered as complete video files', async () => {
  const result = await runCollector([
    'https://video.twimg.com/ext_tw_video/123/pu/vid/avc1/720x1280/chunk.m4s',
    'https://video.twimg.com/amplify_video/123/vid/avc1/720x1280/segment.mp4',
    'https://video.twimg.com/ext_tw_video/123/pu/pl/master.m3u8'
  ]);
  assert.equal(result.images.length, 1);
  assert.equal(result.images[0].sniffKind, 'manifest');
});

// ------------------------------------------------------------------ core fix

test('MSE video URLs from performance timeline surface in the result grid', async () => {
  const result = await runCollector([
    'https://scontent-hkg3-1.xx.fbcdn.net/v/t50/123456/abc.mp4?stp=dst-mp4&_nc_cat=1',
    'https://scontent-hkg3-1.xx.fbcdn.net/v/t50/123456/manifest.mpd?_nc_cat=1',
    // An actual image on the same CDN must NOT be treated as video.
    'https://scontent-hkg3-1.xx.fbcdn.net/v/t51/2885/photo.jpg?stp=dst-jpg',
    // blob: URLs are unreachable from the extension and must be skipped.
    'blob:https://www.instagram.com/6f1c2f1e-1234'
  ]);
  const videos = result.images.filter((image) => image.videoMedia);
  assert.equal(videos.length, 2, `expected 2 videos, got ${JSON.stringify(result.images.map((i) => i.url))}`);
  assert.ok(videos.some((v) => /\.mp4/.test(v.url) && v.sniffKind === 'direct'));
  assert.ok(videos.some((v) => /\.mpd/.test(v.url) && v.sniffKind === 'manifest'));
  assert.ok(videos.every((v) => v.sniffPlatform === 'instagram'));
  assert.ok(videos.every((v) => v.videoSniffed === true));
  assert.ok(videos.every((v) => v.dimensionsResolved === true));
  assert.ok(!result.images.some((i) => /t51\/2885/.test(i.url)), 'CDN image must be excluded');
  assert.ok(!result.images.some((i) => i.url.startsWith('blob:')), 'blob URL must be excluded');
});

// ------------------------------------------------------------------ platforms

test('all four platforms are recognised from their media requests', async () => {
  const result = await runCollector([
    'https://video.weibo.com/media/play?livephoto=https%3A%2F%2Fus.sinaimg.cn%2Fa.mov',
    'https://scontent-hkg3-1.xx.fbcdn.net/v/t50/123/abc.mp4?stp=dst-mp4',
    'https://video.twimg.com/ext_tw_video/123/pu/pl/abc.m3u8',
    'https://video-hkg3-1.fbcdn.net/v/t42/17999999/abc.mp4?_nc_cat=1'
  ]);
  const byPlatform = Object.fromEntries(result.images.filter((i) => i.videoMedia).map((i) => [i.sniffPlatform, i]));
  assert.ok(byPlatform.weibo, 'Weibo video missing');
  assert.ok(byPlatform.instagram, 'Instagram video missing');
  assert.ok(byPlatform.twitter, 'X/Twitter video missing');
  assert.ok(byPlatform.facebook, 'Facebook video missing');
  assert.equal(byPlatform.twitter.sniffKind, 'manifest', 'm3u8 must route to segment download');
});

test('unrelated media requests are ignored', async () => {
  const result = await runCollector([
    'https://cdn.example.com/photo.jpg',
    'https://cdn.example.com/random.bin',
    'https://scontent-hkg3-1.xx.fbcdn.net/v/t51/2885/story.jpg'
  ]);
  assert.equal(result.images.filter((i) => i.videoMedia).length, 0);
});

test('duplicate media requests collapse into one result', async () => {
  const url = 'https://scontent-hkg3-1.xx.fbcdn.net/v/t50/123/abc.mp4?stp=dst-mp4';
  const result = await runCollector([url, url, url]);
  assert.equal(result.images.filter((i) => i.videoMedia).length, 1);
});

test('DASH segments of one clip collapse to a single card', async () => {
  // A single Instagram clip produces many segment requests with different
  // signatures / sequence numbers. They must not flood the result grid.
  const result = await runCollector([
    'https://scontent-hkg3-1.xx.fbcdn.net/v/t50/123/clip.mp4?stp=dst-mp4&seq=0',
    'https://scontent-hkg3-1.xx.fbcdn.net/v/t50/123/clip.mp4?stp=dst-mp4&seq=1',
    'https://scontent-hkg3-1.xx.fbcdn.net/v/t50/123/clip.mp4?stp=dst-mp4&seq=2',
    // A genuinely different clip on the same CDN is still kept.
    'https://scontent-hkg3-1.xx.fbcdn.net/v/t50/456/other.mp4?stp=dst-mp4&seq=0'
  ]);
  const videos = result.images.filter((i) => i.videoMedia);
  assert.equal(videos.length, 2, `expected 2 distinct clips, got ${videos.map((v) => v.url).join(', ')}`);
  assert.ok(videos.some((v) => /\/t50\/123\//.test(v.url)));
  assert.ok(videos.some((v) => /\/t50\/456\//.test(v.url)));
});

// ------------------------------------------------------------------ track split

test('audio-only DASH tracks are never offered as video', async () => {
  // Weibo publishes the soundtrack as .../clip.mp4?label=dash_audio&template=0x0.null
  // Offering it as a video card yields a silent player on a black frame.
  const result = await runCollector([
    'https://f.video.weibocdn.com/o0/clip.mp4?label=dash_audio&template=0x0.null&media_id=5368173491322959',
    'https://f.video.weibocdn.com/o0/other.m4a?media_id=1',
    'https://f.video.weibocdn.com/o0/third.mp4?mime=audio%2Fmp4&media_id=2'
  ]);
  assert.equal(result.images.filter((i) => i.videoMedia).length, 0, JSON.stringify(result.images.map((i) => i.url)));
});

test('the video rendition wins over the audio track of the same clip', async () => {
  const result = await runCollector([
    'https://f.video.weibocdn.com/o0/clip.mp4?label=dash_audio&template=0x0.null&media_id=1',
    'https://f.video.weibocdn.com/o0/clip.mp4?label=dash_video&template=1280x720&media_id=1'
  ]);
  const videos = result.images.filter((i) => i.videoMedia);
  assert.equal(videos.length, 1, JSON.stringify(videos.map((v) => v.url)));
  assert.match(videos[0].url, /label=dash_video/);
  assert.equal(videos[0].sniffPlatform, 'weibo');
});

test('the highest resolution rendition wins for the same clip', async () => {
  const result = await runCollector([
    'https://f.video.weibocdn.com/o0/clip.mp4?label=dash_video&template=640x360&media_id=2',
    'https://f.video.weibocdn.com/o0/clip.mp4?label=dash_video&template=1920x1080&media_id=2'
  ]);
  const videos = result.images.filter((i) => i.videoMedia);
  assert.equal(videos.length, 1, JSON.stringify(videos.map((v) => v.url)));
  assert.match(videos[0].url, /template=1920x1080/);
});

test('serialized Meta scanner extracts complete progressive files and excludes isolated DASH tracks', async () => {
  const partial='https://scontent-hkg1-1.cdninstagram.com/track.mp4?efg='+Buffer.from(JSON.stringify({vencode_tag:'dash_vp9_q30'})).toString('base64url');
  const full='https://scontent-hkg1-1.cdninstagram.com/full.mp4';
  const payload=JSON.stringify({require:[{video_versions:[{url:full,width:720,height:1280}]}]});
  const result=await runCollector([partial],{scripts:[payload]});
  assert.equal(result.images.length,1);
  assert.equal(result.images[0].url,full);
  assert.equal(result.images[0].width,720);
  assert.equal(result.images[0].sniffKind,'direct');
});

test('Weibo long image keeps both fallback sizes and excludes decorative social assets', async () => {
  const image = (src) => ({ src, currentSrc: src, naturalWidth: 300, naturalHeight: 1900,
    getAttribute: (key) => key === 'src' ? src : null, closest: () => null });
  const host = 'https://wx1.sinaimg.cn/';
  const result = await runCollector([], { hostname: 'weibo.com', images:
    ['mw690/post.jpg', 'thumbnail/post.jpg', 'avatars/user.jpg', 'placeholder.png'].map((path) => image(host + path)) });
  assert.equal(result.images.length, 1);
  assert.equal(result.images[0].url, host + 'large/post.jpg');
  assert.ok(result.images[0].candidateUrls.includes(host + 'thumbnail/post.jpg'));
  assert.ok(result.images[0].candidateUrls.includes(host + 'mw690/post.jpg'));
});

test('Instagram carousel chooses full candidates, skips recommendations and unrelated posts', async () => {
  const photo = (id) => ({ image_versions2: { candidates: [320, 1440].map((width) => ({ width, height: width, url: 'https://s.cdninstagram.com/' + id + '-' + width + '.jpg' })) } });
  const scripts = [JSON.stringify({ items: [{code: 'sample', carousel_media: [photo(1), photo(2)]},
    {code: 'other', carousel_media: [photo(3)]}], recommendations: {carousel_media: [photo(4)]} })];
  const result = await runCollector([], { scripts });
  assert.equal(result.images.length, 2);
  assert.ok(result.images.every((item) => item.width === 1440 && item.candidateUrls.length === 2));
});

test('Facebook album keeps independent numeric clips and attributes shared CDN to current site', async () => {
  const scripts = [JSON.stringify({album: {photos: {nodes: [{image: {uri: 'https://s.fbcdn.net/photo.jpg', width: 1024, height: 768}}]}}})];
  const result = await runCollector(['https://scontent-a.xx.fbcdn.net/v/t50/1.mp4', 'https://scontent-a.xx.fbcdn.net/v/t50/2.mp4'], { scripts, hostname: 'www.facebook.com', pageUrl: 'https://www.facebook.com/photos/1' });
  assert.equal(result.images.length, 3);
  assert.equal(result.images.filter((item) => item.sniffPlatform === 'facebook').length, 2);
});

test('X detail route retains all photos of the requested tweet and best timed video', async () => {
  const tweet = (id, names) => ({ __typename: 'Tweet', rest_id: id, legacy: { extended_entities: { media: names.map((name) => ({ type: 'photo', media_url_https: 'https://pbs.twimg.com/media/' + name + '.jpg' })) } } });
  const pageUrl = 'https://x.com/user/status/123';
  const media = require('../x-media-core').extractMedia([tweet('123', ['a', 'b']), tweet('456', ['other'])], pageUrl);
  assert.equal(media.length, 2);
  const result = await runCollector(['320x180/low', '1920x1080/high'].map((part) => 'https://video.twimg.com/ext_tw_video/123/pu/vid/' + part + '.mp4'), { hostname: 'x.com', pageUrl, media });
  assert.equal(result.images.length, 3);
  assert.match(result.images[2].url, /high/);
});

test('incremental scroll collects virtualized rows, stops at three idle rounds and restores scroll', async () => {
  const image = (id) => ({ src: 'https://example.org/' + id + '.png', getAttribute(name) { return name === 'src' ? this.src : null; }, closest: () => null });
  const context = collectorContext([], { images: [image('a')] });
  let passes = 0;
  context.document.documentElement.scrollHeight = 9000;
  context.window.scrollY = 10;
  context.window.scrollTo = (_, y) => {
    context.window.scrollY = y;
    if (++passes === 1) context.document.images = [image('b')];
  };
  context.setTimeout = (fn) => fn();
  vm.runInContext(collectSource(), context);
  const result = await context.collectPageImages({ autoScroll: true });
  assert.deepEqual(Array.from(result.images, (entry) => entry.url), ['https://example.org/a.png','https://example.org/b.png']);
  assert.equal(passes, 5);
  assert.equal(context.window.scrollY, 10);
  context.document.images = [image('a'),image('b'),image('c')];
  const first = await context.collectPageImages({ limit: 2 });
  assert.ok(first.reasons.includes('limit'));
  const next = await context.collectPageImages({ limit: 2, known: first.images.map((entry) => entry.url) });
  assert.equal(next.images.length, 1);
  assert.equal(next.images[0].url, 'https://example.org/c.png');
});

test('picture lazy source, density variants, original size and CSS URL with parentheses', async () => {
  const source = { getAttribute: (name) => name === 'data-lazy-srcset' ? '/small.jpg 1x, /large.jpg 2x' : null };
  const picture = { querySelectorAll: () => [source] };
  const image = { src: '/fallback.jpg', width: 320, getAttribute: (name) => name === 'src' ? '/fallback.jpg' : null, closest: (selector) => selector === 'picture' ? picture : null };
  const context = collectorContext([], { images: [image], hostname: 'example.org', baseURI: 'https://example.org/' });
  const element = { getBoundingClientRect: () => ({width:20,height:20}), getAttribute: (key) => key === 'data-bg' ? '/lazy.png' : null };
  context.document.querySelectorAll = (selector) => selector === '*' ? [element] : [];
  context.getComputedStyle = () => ({ backgroundImage: 'url("/cover(1).jpg")' });
  vm.runInContext(collectSource(), context);
  const result = await context.collectPageImages();
  assert.deepEqual(Array.from(result.images, (entry) => new URL(entry.url).pathname), ['/large.jpg','/cover(1).jpg','/lazy.png']);
  assert.ok(result.images[0].candidateUrls.includes('https://example.org/small.jpg'));
  assert.ok(result.images.every((entry) => !entry.dimensionsResolved));
});

test('confirmed X post drops recommendations, timing hits and icons, retaining quoted video', async () => {
  const pageUrl = 'https://x.com/example/status/123';
  const photo = { type: 'photo', media_url_https: 'https://pbs.twimg.com/media/primary.jpg' };
  const video = { type: 'video', video_info: { variants: [{ url: 'https://video.twimg.com/clip.mp4' }] } };
  const media = require('../x-media-core').extractMedia({
    __typename: 'Tweet', rest_id: '123', legacy: { extended_entities: { media: [photo] } },
    quoted_status_result: { result: { __typename: 'Tweet', rest_id: '456', legacy: { extended_entities: { media: [video] } } } }
  }, pageUrl).map(item => ({ ...item, pageUrl }));
  media.push({ type: 'photo', url: 'https://pbs.twimg.com/media/unrelated.jpg', pageUrl });
  const src = 'https://example.com/icon16.png';
  const result = await runCollector(['https://video.twimg.com/recommendation.mp4'], { hostname: 'x.com', pageUrl, media,
    images: [{ src, currentSrc: src, getAttribute: () => null, closest: () => null }] });
  assert.deepEqual(Array.from(result.images, image => image.url), ['https://pbs.twimg.com/media/primary?format=jpg&name=orig', video.video_info.variants[0].url]);
});

test('a video poster remains a picture while the clip is a video and a Live Photo uses animation labels', async () => {
  const context = collectorContext([]);
  const video = {
    currentSrc: 'https://cdn.test/clip.mp4',
    getAttribute: name => name === 'poster' ? 'https://cdn.test/poster.jpg' : null,
    querySelectorAll: () => [], getBoundingClientRect: () => ({ width: 360, height: 640 })
  };
  const live = { getAttribute: name => name === 'data-livephoto' ? 'https://cdn.test/live.mov' : null };
  context.document.querySelectorAll = selector => selector === 'video' || selector === 'video[poster]' ? [video]
    : selector.startsWith('[videoSrc]') ? [live] : [];
  vm.runInContext(collectSource() + '\nthis.run = collectPageImages;', context);
  const result = await context.run({ fast: true, scanRules: { scanVideoPosters: true } });
  assert.deepEqual(Array.from(result.images, context.MediaCore.mediaKind), ['image', 'video', 'animated']);
});
