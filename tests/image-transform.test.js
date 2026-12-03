const test = require('node:test');
const assert = require('node:assert/strict');
const transform = require('../image-transform');
test('resize preserves aspect ratio and never enlarges the source', () => {
  assert.deepEqual(transform.dimensions(2000, 1000, 640), { width: 640, height: 320 });
  assert.deepEqual(transform.dimensions(100, 200, 640), { width: 100, height: 200 });
});
test('animations are preserved even when static conversion was selected', async () => {
  const data = new TextEncoder().encode('GIF89a animated');
  const result = await transform.convert({ data, contentType: 'image/gif' }, { imageFormat: 'jpeg', imageMaxEdge: 640 });
  assert.equal(result.data, data); assert.equal(result.converted, undefined);
});
test('original setting is a byte-preserving no-op', async () => {
  const source = { data: new Uint8Array([1, 2, 3]), contentType: 'image/png' };
  assert.equal(await transform.convert(source, { imageFormat: 'original' }), source);
});
test('AVIF still images are distinct from animated AVIF sequences', () => {
  const brands = (major, compatible) => {
    const data = new Uint8Array(24); new DataView(data.buffer).setUint32(0, 24);
    data.set(new TextEncoder().encode('ftyp' + major), 4); data.set(new TextEncoder().encode(compatible), 16); return data;
  };
  assert.equal(transform.animated(brands('avif', 'avifmif1'), 'image/avif'), false);
  assert.equal(transform.animated(brands('avis', 'avifavis'), 'image/avif'), true);
});
