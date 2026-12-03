const test = require('node:test');
const assert = require('node:assert/strict');
const { mediaWorker } = require('./helpers/media-worker');
const url = 'https://example.com/a.png';
test('cancelled requests never return cached bytes', async () => {
  const worker = mediaWorker(); const job = { cancelled: true, controllers: new Set() };
  worker.context.ImageCollectorDB.getCachedImage = async () => ({ blob: new Blob(['cached']), mime: 'image/png' });
  await assert.rejects(() => worker.context.readImageWithFallback({ url, offlineRestored: true }, job), /cancel/i);
  assert.equal(worker.downloads.length, 0);
});
test('cancellation during network reading does not recover through the cache', async () => {
  const worker = mediaWorker(); const job = { cancelled: false, controllers: new Set() }; let reads = 0;
  worker.context.ImageCollectorDB.getCachedImage = async () => { reads++; return { blob: new Blob(['cached']), mime: 'image/png' }; };
  worker.context.readImageFromNetwork = async () => { job.cancelled = true; throw new Error('Cancelled'); };
  await assert.rejects(() => worker.context.readImageWithFallback({ url }, job), /cancel/i);
  assert.equal(reads, 0);
});
test('cancellation during conversion prevents submitting a native file', async () => {
  const worker = mediaWorker(); const job = { cancelled: false, controllers: new Set() };
  worker.context.readImageWithFallback = async () => ({ url, contentType: 'image/png', data: new Uint8Array([1]) });
  worker.context.ImageTransform.convert = async (source) => { job.cancelled = true; return source; };
  await assert.rejects(() => worker.context.downloadVideoByFetch({ url }, false, {}, job), /cancel/i);
  assert.equal(worker.downloads.length, 0);
});
