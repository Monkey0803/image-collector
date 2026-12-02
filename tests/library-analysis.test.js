const test = require('node:test');
const assert = require('node:assert/strict');
const { createLibraryAnalysis } = require('../library-analysis');
const records = [
  { url: 'a', width: 100, height: 100, contentHash: 'same', perceptualHash: '0'.repeat(64) },
  { url: 'b', width: 200, height: 100, contentHash: 'same', perceptualHash: '0'.repeat(64) },
  { url: 'c', width: 100, height: 100, contentHash: 'different', perceptualHash: '1' + '0'.repeat(63) }
];
test('zero groups only equal hashes while eight includes nearby hashes', () => {
  const analysis = createLibraryAnalysis();
  assert.deepEqual(analysis.similar(records, 0).map((group) => group.items.map((item) => item.url)), [['a', 'b']]);
  assert.deepEqual(analysis.similar(records, 8)[0].items.map((item) => item.url), ['a', 'b', 'c']);
});
test('analysis caches one snapshot and invalidates by snapshot identity', () => {
  const analysis = createLibraryAnalysis();
  const first = analysis.similar(records, 0);
  assert.equal(analysis.similar(records, 0), first);
  const next = [...records, { url: 'd', perceptualHash: '0'.repeat(64) }];
  assert.notEqual(analysis.similar(next, 0), first);
  assert.equal(analysis.similar(next, 0)[0].items.length, 3);
});
test('duplicate keepers follow existing dimensions/file/original strategy', () => {
  const analysis = createLibraryAnalysis();
  assert.equal(analysis.duplicates(records, 'largest-dimension')[0].keeper, 'b');
  const extra = records.map((record) => ({ ...record, size: record.url === 'a' ? 200 : 100, original: record.url === 'a' }));
  assert.equal(analysis.duplicates(extra, 'largest-file')[0].keeper, 'a');
  assert.equal(analysis.duplicates(extra, 'original')[0].keeper, 'a');
});
test('indexed similarity matches a brute-force reference for mixed hashes and thresholds', () => {
  let seed = 42;
  const randomBit = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return String(seed >>> 31); };
  const images = Array.from({ length: 100 }, (_, index) => ({ url: String(index), perceptualHash: Array.from({ length: index % 3 ? 64 : 32 }, randomBit).join('') }));
  images.push({ url: 'same', perceptualHash: images[0].perceptualHash });
  const distance = (a, b) => a.length !== b.length ? Infinity : [...a].filter((char, index) => char !== b[index]).length;
  for (const threshold of [0, 8, 16, 32]) {
    const visited = new Set(); const expected = [];
    for (const image of images) {
      if (visited.has(image.url)) continue;
      const matches = images.filter((other) => distance(image.perceptualHash, other.perceptualHash) <= threshold);
      if (matches.length > 1) { matches.forEach((item) => visited.add(item.url)); expected.push(matches.map((item) => item.url)); }
    }
    assert.deepEqual(createLibraryAnalysis().similar(images, threshold).map((group) => group.items.map((item) => item.url)), expected);
  }
});
