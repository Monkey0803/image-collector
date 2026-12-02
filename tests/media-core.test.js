const assert = require('node:assert/strict');
const test = require('node:test');
const MediaCore = require('../media-core.js');

test('preview and download share original-first candidates with an explicit thumbnail preference', () => {
  const image = { url: ' main ', originalCandidates: ['original', 'main'], originalUrl: 'original',
    displayUrl: 'thumbnail', sourceUrl: 'source', candidateUrls: ['source', '', null, 'fallback'] };
  assert.deepEqual(MediaCore.candidates(image), ['main', 'original', 'thumbnail', 'source', 'fallback']);
  assert.deepEqual(MediaCore.candidates(image, true), ['thumbnail', 'main', 'original', 'source', 'fallback']);
  assert.deepEqual(MediaCore.candidates(null), []);
});

test('format parsing treats query formats, progressive files and streams consistently', () => {
  for (const [url, format] of [
    ['https://pbs.twimg.com/media/a?format=jpg&name=orig', 'jpeg'],
    ['https://example.com/a.MOV?token=1', 'mov'],
    ['https://example.com/master.m3u8?token=1', 'video'],
    ['https://example.com/a.mpd', 'video'], ['not a url', 'other']
  ]) assert.equal(MediaCore.formatFromUrl(url), format, url);
});

test('record classification agrees for scan, preview and download markers', () => {
  for (const image of [
    { videoMedia: true }, { videoSniffed: true }, { format: 'mp4' }, { format: 'video' },
    { mime: 'video/quicktime' }, { contentType: 'application/vnd.apple.mpegurl' },
    { url: 'https://example.com/a.webm?token=1' },
    { originalCandidates: ['https://example.com/a.mov'] },
    { url: 'https://video.weibo.com/media/play?livephoto=encoded' }
  ]) assert.equal(MediaCore.isVideoRecord(image), true, JSON.stringify(image));
  for (const image of [null, { format: 'jpeg' }, { mime: 'image/jpeg' }, { mime: 'application/octet-stream' }]) {
    assert.equal(MediaCore.isVideoRecord(image), false, JSON.stringify(image));
  }
});

test('Instagram CDN detection does not accept lookalike domains', () => {
  assert.equal(MediaCore.isInstagramCdnUrl('https://scontent-hkg3-1.xx.fbcdn.net/a'), true);
  assert.equal(MediaCore.isInstagramCdnUrl('https://cdninstagram.com/a'), true);
  assert.equal(MediaCore.isInstagramCdnUrl('https://cdninstagram.com.evil.test/a'), false);
  assert.equal(MediaCore.isInstagramCdnUrl('not a url'), false);
});

test('audio-only renditions are excluded consistently from page and network video detection', () => {
  for (const url of [
    'https://video.twimg.com/amplify_video/123/aud/mp4a/0/0/64000/audio.mp4',
    'https://video.twimg.com/amplify_video/123/pl/mp4a/64000/audio.m3u8',
    'https://example.com/clip.mp4?label=dash_audio',
    'https://example.com/clip.mp4?mime=audio%2Fmp4'
  ]) {
    assert.equal(MediaCore.isAudioTrackUrl(url), true);
    assert.equal(require('../video-core.js').classifyVideoRequest(url), null);
  }
  assert.equal(MediaCore.isAudioTrackUrl('https://video.twimg.com/123/vid/avc1/720x1280/clip.mp4'), false);
});

test('similarity threshold accepts zero and normalizes invalid or out-of-range input consistently', () => {
  for (const value of [0, '0']) assert.equal(MediaCore.normalizeSimilarityThreshold(value), 0);
  assert.equal(MediaCore.normalizeSimilarityThreshold(8), 8);
  assert.equal(MediaCore.normalizeSimilarityThreshold(32), 32);
  assert.equal(MediaCore.normalizeSimilarityThreshold(100), 32);
  assert.equal(MediaCore.normalizeSimilarityThreshold(-5), 0);
  for (const value of [undefined, null, '', 'bad', NaN, Infinity]) assert.equal(MediaCore.normalizeSimilarityThreshold(value), 8);
});
