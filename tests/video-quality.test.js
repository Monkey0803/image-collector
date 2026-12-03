const test = require('node:test');
const assert = require('node:assert/strict');
const media = require('../media-core');
const video = require('../video-core');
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
