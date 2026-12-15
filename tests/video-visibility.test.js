// Regression coverage for the video visibility/sheet fixes: the sniff panel must
// stay visible in the flex workspace, sniffing must default on and recognise
// signature-only CDN videos, and sniffed videos must appear in the result grid
// as a dedicated, downloadable video category.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const popup = read('popup.js');
const css = read('popup.css');
const html = read('popup.html');
const sniffer = read('video-sniffer.js');
const core = read('video-core.js');
const worker = read('service-worker.js');

test('sniff panel remains in the scrollable page content', () => {
  assert.match(css, /#pageView[^}]*min-height: var\(--size-control\); overflow: auto/);
  assert.match(css, /\.video-sniff-panel \{/);
  assert.ok(html.includes('id="videoSniffPanel"'));
});

test('sniffing defaults on and keeps platform-only video candidates', () => {
  assert.match(sniffer, /let videoSniffingEnabled = true/);
  assert.match(sniffer, /VIDEO_SNIFF_STATE_KEY\]: true/);
  // A signature-only CDN URL with a known platform must survive filtering even
  // when there is no content-type and kind is still 'unknown'.
  assert.match(sniffer, /candidate\.kind === 'unknown' && candidate\.confidence < 2 && !candidate\.platform/);
});

test('signature-only and octet-stream CDN videos are classified as video', () => {
  const VC = require('../video-core.js');
  const signatureOnly = VC.classifyVideoRequest(
    'https://scontent-hkg3-2.xx.fbcdn.net/v/t50/123/abc',
    { pageUrl: 'https://www.instagram.com/' }
  );
  assert.ok(signatureOnly, 'signature-only Instagram video URL must be recognised');
  assert.equal(signatureOnly.platform, 'instagram');
  assert.equal(signatureOnly.confidence, 2);

  const octet = VC.classifyVideoRequest(
    'https://scontent-hkg3-2.xx.fbcdn.net/v/t50/123/abc',
    { contentType: 'application/octet-stream', pageUrl: 'https://www.instagram.com/' }
  );
  assert.equal(octet.kind, 'direct', 'octet-stream on a known video CDN is a direct video');

  const png = VC.classifyVideoRequest('https://cdn.example.com/a.png', {});
  assert.equal(png, null, 'ordinary images must still be excluded');
});

test('a dedicated video format tab exists and is localised in both languages', () => {
  assert.match(html, /data-format="video"/);
  assert.match(html, /id="formatVideoLabel"/);
  const zh = (popup.match(/formatVideo: '/g) || []).length;
  assert.ok(zh >= 2, 'formatVideo must be defined in both languages');
  const media = require('../media-core.js');
  assert.equal(media.formatCategory({ mime: 'video/mp4' }), 'video');
  assert.equal(media.formatCategory({ videoSniffed: true }), 'video');
});

test('sniffed videos are merged into the result grid and downloadable', () => {
  assert.match(popup, /async function mergeSniffedVideosIntoResults|function mergeSniffedVideosIntoResults/);
  assert.match(popup, /mergeSniffedVideosIntoResults\(\);[\s\S]{0,40}const dimensionMatched/);
  assert.match(popup, /videoSniffed: true/);
  // Manifest videos must be routed to the segment-join pipeline, not saved as playlist text.
  assert.match(popup, /images\.filter\(MediaCore\.isStreamManifest\)/);
  const { isStreamManifest } = require('../media-core.js');
  assert.ok(isStreamManifest({ url: 'https://cdn.test/playlist.m3u8?tag=1' }));
  assert.ok(isStreamManifest({ sniffKind: 'manifest', url: 'https://cdn.test/video' }));
  assert.equal(isStreamManifest({ url: 'https://cdn.test/clip.mp4' }), false);
  assert.match(popup, /await downloadSniffedVideo\(/);
  assert.match(worker, /video: '\.mp4', m3u8: '\.ts', mpd: '\.mp4'/);
});

test('isVideoResult classifies sniffed, MIME and stream records as video', () => {
  const context = { URL, MediaCore: require('../media-core.js') };
  vm.createContext(context);
  const start = popup.indexOf('function isVideoResult(image) {');
  const end = popup.indexOf('function isAnimatedVideoRecord(image) {', start);
  assert.notEqual(start, -1);
  assert.notEqual(end, -1);
  vm.runInContext(popup.slice(start, end), context);
  vm.runInContext('this.isVideoResult = isVideoResult;', context);
  const { isVideoResult } = context;
  assert.equal(isVideoResult({ videoSniffed: true, format: 'mp4' }), true);
  assert.equal(isVideoResult({ format: 'm3u8' }), true);
  assert.equal(isVideoResult({ mime: 'video/quicktime' }), true);
  assert.equal(isVideoResult({ format: 'jpeg' }), false);
  assert.equal(isVideoResult(null), false);
});

test('media labels, decoder and task types stay independent', () => {
  const media = require('../media-core');
  const clip = { format: 'mp4', alt: '动态图' };
  const animation = { ...clip, animated: true };
  const photo = { format: 'png' };
  assert.equal(media.formatCategory(clip), 'video');
  for (const item of [animation, { url: 'https://video.twimg.com/tweet_video/name.mp4' },
    { url: 'https://video.weibo.com/media/play?livephoto=a.mov' }]) {
    assert.equal(media.isVideoRecord(item), true);
    assert.equal(media.mediaKind(media.downloadDescriptor(item)), 'animated');
  }
  assert.equal(media.mediaKind({ format: 'webp', animated: true }), 'animated');
  assert.equal(media.mediaKind({ format: 'avif', animated: true }), 'animated');
  assert.equal(media.downloadKind({ kind: 'images', images: [clip] }), 'video');
  assert.equal(media.downloadKind({ kind: 'images', images: [animation] }), 'animated');
  assert.equal(media.downloadKind({ kind: 'images', images: [clip, photo] }), 'mixed');
  assert.equal(media.downloadKind({ kind: 'zip', images: [clip, photo] }), 'zip');
  assert.equal(media.downloadKind({ urls: ['https://cdn.test/clip.mp4'] }), 'video');
});
