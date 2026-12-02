// Behavioural tests for the video sniffing core: platform detection, request
// classification, HLS master/media playlists, DASH MPD, and filename safety.
const assert = require('node:assert/strict');
const test = require('node:test');
const VideoCore = require('../video-core.js');

test('platform detection covers Weibo, Instagram, X/Twitter and Facebook', () => {
  assert.equal(VideoCore.detectPlatform('https://video.weibo.com/media/play?livephoto=x'), 'weibo');
  assert.equal(VideoCore.detectPlatform('https://livephoto.us.sinaimg.cn/abc.mov'), 'weibo');
  assert.equal(VideoCore.detectPlatform('https://scontent-cdg2-1.cdninstagram.com/v/t51/a.mp4'), 'instagram');
  assert.equal(VideoCore.detectPlatform('https://video.twimg.com/ext_tw_video/1/pl/a.m3u8'), 'twitter');
  assert.equal(VideoCore.detectPlatform('https://video.xx.fbcdn.net/v/t42/a.mp4'), 'facebook');
  assert.equal(VideoCore.detectPlatform('https://cdn.example.com/a.mp4'), '');
});

test('classifyVideoRequest accepts real video URLs and rejects static assets', () => {
  const direct = VideoCore.classifyVideoRequest('https://video.twimg.com/ext_tw_video/1/pl/1280x720/video.mp4');
  assert.ok(direct);
  assert.equal(direct.kind, 'direct');
  assert.equal(direct.platform, 'twitter');

  const manifest = VideoCore.classifyVideoRequest('https://video.twimg.com/ext_tw_video/1/pl/master.m3u8');
  assert.equal(manifest.kind, 'manifest');

  const byMime = VideoCore.classifyVideoRequest('https://video-xx-01.fbcdn.net/v/t42/abc.mp4?oh=1', { contentType: 'video/mp4' });
  assert.equal(byMime.platform, 'facebook');
  assert.equal(byMime.kind, 'direct');

  assert.equal(VideoCore.classifyVideoRequest('https://cdn.example.com/logo.png'), null);
  assert.equal(VideoCore.classifyVideoRequest('https://cdn.example.com/app.js'), null);
  assert.equal(VideoCore.classifyVideoRequest('https://cdn.example.com/page?foo=bar'), null);
  assert.equal(VideoCore.classifyVideoRequest('ftp://cdn.example.com/a.mp4'), null);
});

test('classifyVideoRequest uses page host to attribute platform-less CDN requests', () => {
  const result = VideoCore.classifyVideoRequest('https://lazy.cdn.net/stream.m3u8', { pageUrl: 'https://www.instagram.com/reel/abc/' });
  assert.equal(result.platform, 'instagram');
  assert.equal(result.kind, 'manifest');
});

test('parseHls master playlist picks the highest bandwidth variant', () => {
  const text = [
    '#EXTM3U',
    '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360',
    'low/index.m3u8',
    '#EXT-X-STREAM-INF:BANDWIDTH=2400000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"',
    'high/index.m3u8'
  ].join('\n');
  const parsed = VideoCore.parseHls(text, 'https://video.twimg.com/ext_tw_video/1/pl/master.m3u8');
  assert.equal(parsed.type, 'master');
  assert.equal(parsed.variants.length, 2);
  assert.equal(parsed.best.bandwidth, 2400000);
  assert.equal(parsed.best.height, 1080);
  assert.equal(parsed.best.url, 'https://video.twimg.com/ext_tw_video/1/pl/high/index.m3u8');
});

test('parseHls media playlist collects segments, init map and encryption', () => {
  const text = [
    '#EXTM3U',
    '#EXT-X-MEDIA-SEQUENCE:100',
    '#EXT-X-TARGETDURATION:6',
    '#EXT-X-KEY:METHOD=AES-128,URI="https://cdn.example.com/key.bin",IV=0x1234',
    '#EXT-X-MAP:URI="init.mp4"',
    '#EXTINF:5.0,',
    'seg0.m4s',
    '#EXTINF:5.0,',
    'seg1.m4s',
    '#EXT-X-ENDLIST'
  ].join('\n');
  const parsed = VideoCore.parseHls(text, 'https://cdn.example.com/hls/index.m3u8');
  assert.equal(parsed.type, 'media');
  assert.equal(parsed.segments.length, 2);
  assert.equal(parsed.encryption, 'aes-128');
  assert.equal(parsed.key.method, 'AES-128');
  assert.equal(parsed.key.uri, 'https://cdn.example.com/key.bin');
  assert.equal(parsed.map.uri, 'https://cdn.example.com/hls/init.mp4');
  assert.equal(parsed.segments[0].sequence, 100);
  assert.equal(parsed.segments[1].url, 'https://cdn.example.com/hls/seg1.m4s');
  assert.equal(parsed.duration, 10);
});

test('parseHls flags DRM and SAMPLE-AES as unsupported', () => {
  const text = [
    '#EXTM3U',
    '#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://license.example.com/asset"',
    '#EXTINF:4,',
    'seg.ts',
    '#EXT-X-ENDLIST'
  ].join('\n');
  const parsed = VideoCore.parseHls(text, 'https://cdn.example.com/index.m3u8');
  assert.equal(parsed.encryption, 'unsupported');
});

test('parseMpd expands SegmentTemplate and detects content protection', () => {
  const text = [
    '<?xml version="1.0"?>',
    '<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static">',
    '<Period><AdaptationSet>',
    '<ContentProtection schemeIdUri="urn:uuid:edef8ba9"/>',
    '<SegmentTemplate timescale="1000" duration="4000" startNumber="1" media="chunk-$Number$.m4s"/>',
    '<Representation bandwidth="1000"/>',
    '</AdaptationSet></Period></MPD>'
  ].join('');
  const parsed = VideoCore.parseMpd(text, 'https://cdn.example.com/dash/manifest.mpd');
  assert.equal(parsed.type, 'mpd');
  assert.ok(parsed.segments.length >= 1);
  assert.equal(parsed.segments[0], 'https://cdn.example.com/dash/chunk-1.m4s');
  assert.equal(parsed.encryption, 'unsupported');
});

test('streamFileName produces safe, extension-correct names', () => {
  assert.equal(VideoCore.streamFileName('https://x.com/video/abc%20def.mp4?token=1', 'm3u8'), 'abc def.mp4');
  assert.equal(VideoCore.streamFileName('https://x.com/v/master.m3u8', 'm3u8'), 'master.ts');
  assert.equal(VideoCore.safeFileName('../../etc/passwd', 'video'), 'passwd');
});
