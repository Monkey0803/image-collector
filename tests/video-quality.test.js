const test = require('node:test');
const assert = require('node:assert/strict');
const media = require('../media-core');
const video = require('../video-core');
test('X resolution choices stay within the same clip and exclude audio or playlists', () => {
  const base = 'https://video.twimg.com/ext_tw_video/123/pu/';
  const image = { url: base + 'vid/avc1/1280x720/full.mp4?tag=1', candidateUrls: [
    base + 'vid/640x360/low.mp4', base + 'pl/master.m3u8', base + 'aud/mp4a/track.mp4',
    'https://video.twimg.com/ext_tw_video/456/pu/vid/800x450/other.mp4'
  ] };
  const variants = media.xVideoVariants(image);
  assert.deepEqual(media.directVideoVariants({ ...image, size: 7400000 }).map(item => item.size), [0, 0]);
  assert.deepEqual(variants.map(item => item.height), [720, 360]);
  assert.equal(media.chooseVideoVariant(variants, 480).url, image.candidateUrls[0]);
});

test('quality limit never silently upgrades above the requested resolution', () => {
  const variants = [{ height: 1080, bandwidth: 2000 }, { height: 720, bandwidth: 1000 }, { height: 360, bandwidth: 500 }];
  assert.equal(media.chooseVideoVariant(variants, 720).height, 720);
  assert.equal(media.chooseVideoVariant(variants, 240), null);
  assert.equal(media.chooseVideoVariant([{ bandwidth: 1000 }], 720), null);
});
test('HLS uses the selected resolution limit', () => {
  const playlist = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000,RESOLUTION=1920x1080\nhigh.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=1000,RESOLUTION=640x360\nlow.m3u8';
  assert.equal(video.parsePlaylist(playlist, 'https://cdn.test/master.m3u8', '', { maxHeight: 480 }).best.height, 360);
  assert.equal(video.parsePlaylist(playlist, 'https://cdn.test/master.m3u8', '', { maxHeight: 240 }).best, null);
});
test('DASH keeps audio paired with selected video and exposes available variants', () => {
  const xml = '<MPD type="static" mediaPresentationDuration="PT2S"><Period><AdaptationSet mimeType="video/mp4"><SegmentTemplate initialization="init-$RepresentationID$.mp4" media="$RepresentationID$-$Number$.m4s" duration="1"/><Representation id="high" width="1920" height="1080" bandwidth="2000"/><Representation id="low" width="640" height="360" bandwidth="500"/></AdaptationSet><AdaptationSet mimeType="audio/mp4"><SegmentTemplate initialization="audio.mp4" media="audio-$Number$.m4s" duration="1"/><Representation id="audio" bandwidth="128"/></AdaptationSet></Period></MPD>';
  const result = video.parsePlaylist(xml, 'https://cdn.test/master.mpd', '', { maxHeight: 480 });
  assert.equal(result.variants.length, 2); assert.equal(result.tracks.length, 2);
  assert.match(result.tracks[0].map.uri, /init-low/);
  assert.match(video.parsePlaylist(xml, 'https://cdn.test/master.mpd', '', { maxHeight: 240 }).error, /quality/i);
});

const { mediaWorker } = require('./helpers/media-worker');
const source = require('node:fs').readFileSync(__dirname + '/fixtures/video/source.mp4');
const mux = require('../mp4-mux');
const clipUrl = 'https://cdn.test/video.mp4';

test('codec labels normalize known formats and omit missing metadata', () => {
  assert.deepEqual(media.codecLabels('avc1.64001e,mp4a.40.2'), ['H.264', 'AAC']);
  assert.deepEqual(media.codecLabels('hvc1.2.4, av01.0, vp09.00,unknown'), ['H.265', 'AV1', 'VP9']);
  assert.deepEqual(media.codecLabels(''), []);
  assert.deepEqual(media.codecLabels('mp4a.69'), []);
});

test('video metadata skips mdat, handles a tail moov, and limits concurrent probes', async () => {
  const totals = new Map();
  let active = 0, peak = 0;
  const { context } = mediaWorker({ fetch: async (url, options) => {
    active++;
    peak = Math.max(peak, active);
    await new Promise(resolve => setImmediate(resolve));
    active--;
    const [start, end] = options.headers.Range.slice(6).split('-').map(Number);
    const data = source.subarray(start, end + 1);
    totals.set(url, (totals.get(url) || 0) + data.length);
    return new Response(data, { status: 206, headers: {
      'Content-Type': 'video/mp4', 'Content-Range': 'bytes ' + start + '-' + (start + data.length - 1) + '/' + source.length
    } });
  } });
  const variants = await context.inspectVideoChoices({url:clipUrl, candidateUrls:[clipUrl+'?b',clipUrl+'?c']},context.beginJob(null));
  assert.equal(variants.length,3);
  assert.equal(peak,2);
  for (const item of variants) {
    assert.equal(item.size,source.length);
    assert.equal(item.width,160);
    assert.equal(item.height,90);
    assert.deepEqual(media.codecLabels(item.codecs), ['H.264','AAC']);
    assert.equal(item.audioMode,'muxed');
    assert.ok(totals.get(item.url) < source.length);
  }
});

test('ignored range response is cancelled before consuming the payload', async () => {
  let cancelled = 0;
  const { context } = mediaWorker({ fetch: async () => ({ status:200, headers:new Headers({
    'Content-Type':'video/mp4','Content-Length':'9000000'
  }),body:{ cancel:async()=>{cancelled++;} } }) });
  const [item] = await context.inspectVideoChoices({url:clipUrl},context.beginJob(null));
  assert.equal(cancelled,1);
  assert.equal(item.size,9000000);
  assert.equal(item.audioMode,undefined);
});

test('unsupported and truncated MP4s cannot be misreported as silent', () => {
  assert.throws(() => mux.movieMetadata(source.subarray(0, 100)));
  assert.throws(() => mux.locateMovie(new Uint8Array([0,0,0,4,109,111,111,118]),0,8));
});

test('closing the preview aborts active metadata requests and stops queued work', async () => {
  let count = 0;
  const { context } = mediaWorker({ fetch: (url, options) => new Promise((resolve, reject) => {
    count++;
    options.signal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')));
  }) });
  const job = context.beginJob(null);
  const reading = context.inspectVideoChoices({ url: clipUrl, candidateUrls: [clipUrl+'?b',clipUrl+'?c'] }, job);
  await new Promise(resolve => setImmediate(resolve));
  job.cancelled = true;
  for (const controller of job.controllers) controller.abort();
  await reading;
  assert.equal(count,2);
  assert.equal(job.controllers.size,0);
});

test('explicit video selections use distinct cache entries', () => {
  const image = { url:clipUrl, videoMedia:true, preferredUrl:clipUrl+'?low' };
  assert.equal(media.videoCacheKey(image),image.preferredUrl);
  const stream = { url:'https://cdn.test/master.m3u8' };
  assert.notEqual(media.videoCacheKey(stream), media.videoCacheKey({...stream, requestedVideoHeight:720}));
});
