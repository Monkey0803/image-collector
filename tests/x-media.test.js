const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const test = require('node:test');
const root = path.join(__dirname, '..');
const core = () => require('../x-media-core.js');
const payload = { data: { tweetResult: { result: { legacy: { extended_entities: { media: [
  { type: 'photo', media_url_https: 'https://pbs.twimg.com/media/photo.jpg', original_info: { width: 2160, height: 3840 } },
  { type: 'video', media_url_https: 'https://pbs.twimg.com/ext_tw_video_thumb/123/pu/img/a.jpg', video_info: { variants: [
    { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/ext_tw_video/123/pu/pl/master.m3u8' },
    { content_type: 'video/mp4', bitrate: 256000, url: 'https://video.twimg.com/ext_tw_video/123/pu/vid/320x180/low.mp4' },
    { content_type: 'video/mp4', bitrate: 2176000, url: 'https://video.twimg.com/ext_tw_video/123/pu/vid/1280x720/full.mp4?tag=12' }
  ] } }
] } } } } } };

test('nested X responses produce original photos and the highest bitrate complete MP4', () => {
  const items = core().extractMedia(payload);
  assert.equal(items.length, 2);
  assert.equal(items[0].url, 'https://pbs.twimg.com/media/photo?format=jpg&name=orig');
  assert.equal(items[0].width, 2160);
  assert.equal(items[1].url, 'https://video.twimg.com/ext_tw_video/123/pu/vid/1280x720/full.mp4?tag=12');
  assert.equal(items[1].kind, 'direct');
  assert.equal(items[1].width, 1280);
});

test('X media validates hosts, rejects playback chunks and falls back to HLS', () => {
  const items = core().extractMedia({ media: [
    { type: 'photo', media_url_https: 'https://pbs.twimg.com.evil.test/media/a.jpg' },
    { type: 'video', video_info: { variants: [
      { content_type: 'video/mp4', bitrate: 99999, url: 'https://video.twimg.com/a/vid/avc1/init.mp4' },
      { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/a/master.m3u8' }
    ] } }
  ] });
  assert.equal(items.length, 1);
  assert.equal(items[0].kind, 'manifest');
  assert.equal(core().isApiUrl('https://x.com/i/api/graphql/hash/TweetDetail'), true);
  assert.equal(core().isApiUrl('https://evil.test/i/api/graphql/hash/TweetDetail'), false);
});

test('codec directories do not exclude complete progressive X videos', () => {
  const url = 'https://video.twimg.com/ext_tw_video/1963188173741158400/pu/vid/avc1/720x1280/_FkhDaojCUHxT1nC.mp4?tag=12';
  assert.equal(core().mediaUrl(url, 'video'), url);
  assert.equal(require('../video-core.js').classifyVideoRequest(url).kind, 'direct');
});

test('extensionless X image URLs never appear as videos', () => {
  const VC = require('../video-core.js');
  assert.equal(VC.classifyVideoRequest('https://pbs.twimg.com/media/HYbx3NcbUAAsQv-?format=jpg&name=orig'), null);
  assert.equal(VC.classifyVideoRequest('https://video.twimg.com/ext_tw_video_thumb/123/a', { contentType: 'image/jpeg' }), null);
});

test('fetch and XHR responses reach the isolated scan cache without consuming the page response', async () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json')));
  const scripts = manifest.content_scripts;
  assert.ok(scripts?.some((entry) => entry.world === 'MAIN'));
  let listeners = [];
  const messages = [];
  const context = { URL, Map, Set, console, location: { href: 'https://x.com/a/status/123', origin: 'https://x.com' },
    chrome: { runtime: { sendMessage: async (msg) => { messages.push(msg); } } },
    addEventListener: (name, fn) => { if (name === 'message') listeners.push(fn); },
    postMessage(data) { for (const fn of listeners) fn({ source: context.window, origin: 'https://x.com', data }); },
    fetch: async () => ({ ok: true, clone: () => ({ json: async () => payload }), json: async () => payload }),
    XMLHttpRequest: class {
      open() {} addEventListener(name, fn) { this[name] = fn; }
      send() { this.responseType = 'json'; this.response = payload; this.load(); }
    }
  };
  vm.createContext(context);
  vm.runInContext('window = globalThis;', context);
  for (const entry of scripts.filter((entry) => entry.world === 'ISOLATED')) {
    for (const file of entry.js) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
  }
  for (const entry of scripts.filter((entry) => entry.world === 'MAIN')) {
    for (const file of entry.js) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context);
  }
  const response = await context.fetch('https://x.com/i/api/graphql/hash/TweetDetail');
  await new Promise(setImmediate);
  assert.deepEqual(await response.json(), payload);
  assert.equal(context.__imageCollectorXMedia.length, 2);
  const xhr = new context.XMLHttpRequest();
  xhr.open('GET', '/i/api/graphql/hash/TweetDetail'); xhr.send();
  assert.equal(context.__imageCollectorXMedia.length, 2, 'repeat responses are deduplicated');
  assert.ok(messages.some((msg) => msg.type === 'xMediaDetected'));
});

test('the isolated bridge rejects old-route responses after X SPA navigation', () => {
  let receive;
  const context = { XMediaCore: core(), URL, Map, location: { href: 'https://x.com/a/status/1', origin: 'https://x.com' },
    chrome: { runtime: { sendMessage: async () => {} } },
    addEventListener: (_, fn) => { receive = fn; } };
  vm.createContext(context);
  vm.runInContext('window = globalThis;', context);
  vm.runInContext(fs.readFileSync(path.join(root, 'x-media-bridge.js'), 'utf8'), context);
  const deliver = (pageUrl, name) => receive({ source: context.window, origin: 'https://x.com', data: {
    source: 'image-collector-x-media', pageUrl,
    media: [{ url: `https://pbs.twimg.com/media/${name}?format=jpg&name=orig`, type: 'photo' }]
  } });
  deliver('https://x.com/a/status/1', 'first');
  assert.equal(context.__imageCollectorXMedia.length, 1);
  context.location.href = 'https://x.com/b/status/2';
  deliver('https://x.com/b/status/2', 'second');
  deliver('https://x.com/a/status/1', 'late-first');
  assert.equal(context.__imageCollectorXMedia.length, 1);
  assert.match(context.__imageCollectorXMedia[0].url, /\/second\?/);
});

test('a missing MAIN parser leaves page networking functional', async () => {
  const fetch = async () => 'unchanged';
  const context = { fetch };
  vm.createContext(context);
  vm.runInContext('window = globalThis;', context);
  vm.runInContext(fs.readFileSync(path.join(root, 'x-media-observer.js'), 'utf8'), context);
  assert.equal(await context.fetch(), 'unchanged');
});

test('X animated_gif stays animated when delivered as an MP4', () => {
  const [item] = core().extractMedia({ type: 'animated_gif', video_info: { variants: [
    { url: 'https://video.twimg.com/ext_tw_video/456/pu/vid/320x180/clip.mp4' }
  ] } });
  const media = require('../media-core');
  assert.equal(media.mediaKind(item), 'animated');
  assert.equal(media.isVideoRecord(item), true);
});

test('X naming uses the owning post only, with media descriptions first and no links', () => {
  const tweet = structuredClone(payload.data.tweetResult.result);
  tweet.legacy.id_str = '123';
  tweet.legacy.full_text = '旅行随拍 https://t.co/xyz';
  tweet.legacy.extended_entities.media[0].ext_alt_text = '海边日落';
  for (const url of ['https://x.com/home', 'https://x.com/a/status/123']) {
    const items = core().extractMedia([tweet], url);
    assert.deepEqual(items.map(item => item.title), ['海边日落', '旅行随拍']);
  }
});
