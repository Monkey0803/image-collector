const assert = require('node:assert/strict');
const test = require('node:test');
const { parseMpd } = require('../dash-core');
const wrap = (content, attrs = 'type="static" mediaPresentationDuration="PT6S"') => `<MPD ${attrs}><Period>${content}</Period></MPD>`;
const rep = (content, bandwidth = 10, id = 'v') => `<Representation id="${id}" bandwidth="${bandwidth}" mimeType="video/mp4">${content}</Representation>`;

test('DASH Time templates expand bounded negative repeats with inherited base URLs', () => {
  const parsed = parseMpd(wrap('<BaseURL>cdn/</BaseURL><AdaptationSet><BaseURL>video/</BaseURL>' + rep(
    '<SegmentTemplate timescale="10" initialization="init-$RepresentationID$.mp4" media="seg-$Time$.m4s"><SegmentTimeline><S t="0" d="20" r="-1"/></SegmentTimeline></SegmentTemplate>') + '</AdaptationSet>'), 'https://example.com/path/a.mpd');
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.map.uri, 'https://example.com/path/cdn/video/init-v.mp4');
  assert.deepEqual(parsed.segments.map((item) => item.url), [0, 20, 40].map((time) => `https://example.com/path/cdn/video/seg-${time}.m4s`));
});

test('DASH SegmentList preserves initialization and media byte ranges', () => {
  const parsed = parseMpd(wrap('<AdaptationSet>' + rep('<BaseURL>all.mp4</BaseURL><SegmentList><Initialization range="0-99"/><SegmentURL mediaRange="100-299"/></SegmentList>') + '</AdaptationSet>'), 'https://example.com/a.mpd');
  assert.equal(parsed.error, undefined);
  assert.deepEqual(parsed.map.range, { offset: 0, length: 100 });
  assert.deepEqual(parsed.segments[0], { url: 'https://example.com/all.mp4', range: { offset: 100, length: 200 }, duration: 0 });
});

test('DASH selects one highest bitrate representation per track', () => {
  const template = '<SegmentTemplate duration="2" initialization="$RepresentationID$-init.mp4" media="$RepresentationID$-$Number%03d$.m4s"/>';
  const parsed = parseMpd(wrap('<AdaptationSet>' + template + rep('', 10, 'low') + rep('', 20, 'high') + '</AdaptationSet>'), 'https://example.com/a.mpd');
  assert.equal(parsed.tracks.length, 1);
  assert.equal(parsed.segments.length, 3);
  assert.equal(parsed.segments[0].url, 'https://example.com/high-001.m4s');
});

test('DASH refuses dynamic, multi-period, unbounded, and entity-expanding documents', () => {
  for (const text of [
    '<MPD type="dynamic"><Period/></MPD>', '<MPD><Period/><Period/></MPD>',
    wrap('<AdaptationSet>' + rep('<SegmentTemplate initialization="i.mp4" media="$Number$.m4s"/>') + '</AdaptationSet>'),
    '<!DOCTYPE x [<!ENTITY x "test">]><MPD><Period/></MPD>'
  ]) assert.ok(parseMpd(text, 'https://example.com/a.mpd').error, text);
});
