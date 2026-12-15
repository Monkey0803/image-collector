const assert = require('node:assert/strict');
const test = require('node:test');
const { repairFacebookAac } = require('../mp4-mux');

function words(...values) {
  const bytes = Buffer.alloc(values.length * 4);
  values.forEach((n, i) => bytes.writeUInt32BE(n, 4 * i));
  return bytes;
}
function box(name, ...data) {
  const payload = Buffer.concat(data);
  return Buffer.concat([words(payload.length + 8), Buffer.from(name), payload]);
}
function fixture() {
  const entry = box('mp4a', Buffer.alloc(28), box('esds', words(0), Buffer.from([5, 2, 0x12, 0x10])));
  const table = box('stbl', box('stsd', words(0, 1), entry),
    box('stts', words(0, 3, 1, 1, 1, 1024, 1, 1025)),
    box('stsc', words(0, 2, 1, 2, 1, 2, 1, 1)),
    box('stsz', words(0, 0, 3, 2, 4, 4)), box('stco', words(0, 2, 8, 14)),
    box('sbgp', words(0, 0x726f6c6c, 1, 3, 1)));
  const audio = box('mdia', box('hdlr', words(0, 0, 0x736f756e)), box('minf', table));
  return Buffer.concat([box('mdat', Buffer.from([0x12, 0x10]), words(123, 456)), box('moov', box('trak', audio))]);
}
const url = 'https://video.xx.fbcdn.net/reel.mp4';
test('Facebook duplicate AAC configuration sample is unindexed without moving media or changing duration', () => {
  const bytes = fixture();
  const before = Buffer.from(bytes);
  assert.equal(repairFacebookAac(bytes, url), true);
  assert.deepEqual(bytes.subarray(0, 18), before.subarray(0, 18));
  for (const [type, table] of Object.entries({
    stts: [0, 2, 1, 1025, 1, 1025], stsc: [0, 1, 1, 1, 1], stco: [0, 2, 10, 14],
    stsz: [0, 0, 2, 4, 4], sbgp: [0, 0x726f6c6c, 1, 2, 1]
  })) {
    const pos = bytes.indexOf(type) + 4;
    assert.deepEqual(bytes.subarray(pos, pos + 4 * table.length), words(...table));
  }
  assert.equal(repairFacebookAac(bytes, url), false);
});
test('other hosts, nonmatching config and malformed AAC indexes stay byte-identical', () => {
  for (const pos of [null, 8, 'stts', 'stco', 'stsz', 'sbgp']) {
    const bytes = fixture();
    if (pos !== null) bytes[typeof pos === 'number' ? pos : bytes.indexOf(pos) + 12] ^= 1;
    const before = Buffer.from(bytes);
    assert.equal(repairFacebookAac(bytes, pos === null ? url.replace('.net', '.net.example') : url), false);
    assert.deepEqual(bytes, before);
  }
});
