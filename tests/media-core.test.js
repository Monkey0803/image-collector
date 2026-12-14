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

test('Meta video byte ranges normalize to a complete URL without changing signed fields', () => {
  const raw = 'https://scontent-hkg4-1.xx.fbcdn.net/a.mp4?sig=a%2Fb&bytestart=100&byteend=200';
  assert.equal(MediaCore.normalizeMediaUrl(raw), 'https://scontent-hkg4-1.xx.fbcdn.net/a.mp4?sig=a%2Fb');
  assert.equal(MediaCore.normalizeMediaUrl('https://example.com/a.mp4?bytestart=1'), 'https://example.com/a.mp4?bytestart=1');
  assert.deepEqual(MediaCore.candidates({ url: raw }), [MediaCore.normalizeMediaUrl(raw)]);
});

test('Meta encoded DASH audio tracks are excluded from videos', () => {
  const url = 'https://scontent-hkg4-1.xx.fbcdn.net/a.mp4?efg=' + Buffer.from(JSON.stringify({vencode_tag: 'dash_ln_heaac_vbr3_audio'})).toString('base64url');
  assert.equal(MediaCore.isAudioTrackUrl(url), true);
  assert.equal(require('../video-core').classifyVideoRequest(url, {pageUrl: 'https://www.facebook.com/'}), null);
});

test('standalone MP4 requires initialization and media boxes, fragments cannot pass', () => {
  const Mux = require('../mp4-mux');
  const box = (type) => Buffer.concat([Buffer.from([0,0,0,8]), Buffer.from(type)]);
  assert.throws(() => Mux.assertCompleteFile(Buffer.concat([box('moof'),box('mdat')])), /Incomplete MP4/);
  assert.throws(() => Mux.assertCompleteFile(Buffer.from([1,2,3])), /Truncated/);
  assert.doesNotThrow(() => Mux.assertCompleteFile(Buffer.concat([box('ftyp'),box('moov'),box('mdat')])));
});

test('embedded Meta payloads choose full progressive files including nested JSON strings', () => {
  const meta = { id: 'clip', videoDeliveryResponseResult: {progressive_urls:[
    {progressive_url:'https://video-hkg1-1.xx.fbcdn.net/full-sd.mp4',metadata:{quality:'SD'}},
    {progressive_url:'https://video-hkg1-1.xx.fbcdn.net/full-hd.mp4',metadata:{quality:'HD'}}
  ]}};
  const result=MediaCore.extractMetaVideos({payload:JSON.stringify(meta), instagram:{pk:'ig',video_versions:[
    {url:'https://scontent-hkg1-1.cdninstagram.com/low.mp4',width:360,height:640},
    {url:'https://scontent-hkg1-1.cdninstagram.com/full.mp4',width:720,height:1280}
  ]}});
  assert.deepEqual(MediaCore.candidates(result.find((v) => v.url.includes('fbcdn.net'))), [
    'https://video-hkg1-1.xx.fbcdn.net/full-hd.mp4', 'https://video-hkg1-1.xx.fbcdn.net/full-sd.mp4'
  ]);
  assert.deepEqual(result.map(x=>x.url).sort(), ['https://scontent-hkg1-1.cdninstagram.com/full.mp4','https://video-hkg1-1.xx.fbcdn.net/full-hd.mp4']);
  assert.deepEqual(MediaCore.extractMetaVideos({video_versions:[{url:'https://evil.example/file.mp4'}]}),[]);
});

test('known hotlink image hosts use the Referer-aware fetch download path', () => {
  assert.equal(MediaCore.needsReferrerFetch({url:'https://wx1.sinaimg.cn/large/a.jpg'}),true);
  assert.equal(MediaCore.needsReferrerFetch({url:'https://example.com/a.jpg'}),false);
});

test('Meta separate DASH renditions are not offered as complete direct videos', () => {
  const url = (tag) => 'https://scontent-hkg4-1.xx.fbcdn.net/a.mp4?efg=' + Buffer.from(JSON.stringify({vencode_tag:tag})).toString('base64url');
  assert.equal(MediaCore.isSeparateMetaTrackUrl(url('dash_r2av1-r1gen2vp9-adv_q30')),true);
  assert.equal(MediaCore.isSeparateMetaTrackUrl(url('xpv_progressive.FACEBOOK..C3.720.dash_h264-basic-gen2_720p')),false);
  assert.equal(require('../video-core').classifyVideoRequest(url('dash_r2av1-r1gen2vp9-adv_q30'),{pageUrl:'https://www.facebook.com/'}),null);
});

test('failure filters distinguish sign-in, restriction, stale links, throttling and network errors', () => {
  assert.deepEqual(['http-401','http-403','http-410','http-429','NETWORK_FAILED','timeout','unknown'].map(MediaCore.failureReason),
    ['login','access','expired','rate','network','network','other']);
});
test('choosing an original candidate preserves fallback and retry ordering', () => {
  const image = { url: 'https://example.com/thumb.jpg', preferredUrl: 'https://example.com/full.jpg' };
  assert.deepEqual(MediaCore.candidates(MediaCore.downloadDescriptor(image)), [image.preferredUrl, image.url]);
});
