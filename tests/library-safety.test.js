const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const { IDBFactory, IDBObjectStore, IDBKeyRange } = require(process.env.FAKE_INDEXEDDB_MODULE || 'fake-indexeddb');

function database(indexedDB = new IDBFactory()) {
  const context = vm.createContext({ indexedDB, IDBKeyRange, Blob, TextEncoder, TextDecoder, crypto: webcrypto, Uint8Array, atob, btoa, LibraryAnalysis: require('../library-analysis') });
  vm.runInContext(fs.readFileSync(require.resolve('../library-backup.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(require.resolve('../library.js'), 'utf8'), context);
  return context.ImageCollectorDB;
}
const url = 'https://example.com/photo.png';
async function seed(db) {
  await db.upsertImages([{ url, width: 20, height: 10 }]);
  await db.setTags(url, ['original']);
  await db.putCachedImage(url, new Blob(['real-media-bytes'], { type: 'image/png' }));
}
test('offline backup survives original removal with exact bytes and metadata', async () => {
  const db = database(); await seed(db);
  const backup = await db.exportOfflineBackup();
  assert.equal(backup.missing.length, 0);
  await db.clearLibrary();
  await db.importOfflineBackup(JSON.parse(JSON.stringify(backup)));
  assert.equal(await (await db.getCachedImage(url)).blob.text(), 'real-media-bytes');
  assert.deepEqual(Array.from((await db.getImage(url)).tags), ['original']);
});
test('backup reports missing media and rejects corruption before any write', async () => {
  const db = database(); await seed(db);
  const missingUrl = 'https://example.com/missing.png';
  await db.upsertImages([{ url: missingUrl }]);
  const backup = await db.exportOfflineBackup();
  assert.deepEqual(Array.from(backup.missing), [missingUrl]);
  await db.clearLibrary();
  backup.media[0].data = btoa('corrupt');
  await assert.rejects(() => db.importOfflineBackup(backup));
  assert.equal((await db.listImages()).length, 0);
});
test('deleted records and cache can be restored; newer annotations survive', async () => {
  const db = database(); await seed(db);
  assert.equal(await db.deleteImages([url, url, 'missing']), 1);
  assert.equal((await db.listImages()).length, 0);
  assert.equal(await db.getCachedImage(url), null);
  assert.equal((await db.listTrash()).length, 1);
  await db.upsertImages([{ url }]); await db.setTags(url, ['new']);
  await db.restoreTrash([url]);
  const image = await db.getImage(url);
  assert.deepEqual(Array.from(image.tags).sort(), ['new', 'original']);
  assert.equal(await (await db.getCachedImage(url)).blob.text(), 'real-media-bytes');
  assert.equal((await db.listTrash()).length, 0);
});
test('permanent deletion and clear library remove recoverable data', async () => {
  const db = database(); await seed(db); await db.deleteImages([url]);
  await db.purgeTrash([url]);
  assert.equal((await db.listTrash()).length, 0);
  await seed(db); await db.deleteImages([url]); await db.clearLibrary();
  assert.equal((await db.listTrash()).length, 0);
});
test('deleting a rescanned URL twice preserves previous recycled media and annotations', async () => {
  const db = database(); await seed(db); await db.deleteImages([url]);
  await db.upsertImages([{ url }]); await db.setTags(url, ['second']); await db.deleteImages([url]);
  await db.restoreTrash([url]);
  assert.deepEqual(Array.from((await db.getImage(url)).tags).sort(), ['original', 'second']);
  assert.equal(await (await db.getCachedImage(url)).blob.text(), 'real-media-bytes');
});
test('merging an older offline backup preserves current media while restoring annotations', async () => {
  const db = database(); await seed(db); const backup = await db.exportOfflineBackup();
  await db.setTags(url, ['current']);
  await db.putCachedImage(url, new Blob(['new-current-media'], { type: 'image/png' }));
  await db.importOfflineBackup(backup);
  assert.equal(await (await db.getCachedImage(url)).blob.text(), 'new-current-media');
  assert.deepEqual(Array.from((await db.getImage(url)).tags).sort(), ['current', 'original']);
});
test('database upgrade preserves existing version-seven records', async () => {
  const factory = new IDBFactory();
  await new Promise((resolve, reject) => {
    const request = factory.open('image-collector-library', 7);
    request.onupgradeneeded = () => { request.result.createObjectStore('images', { keyPath: 'id' }).put({ id: url, url, tags: ['legacy'], collectionIds: [] }); };
    request.onsuccess = () => { request.result.close(); resolve(); }; request.onerror = () => reject(request.error);
  });
  const db = database(factory);
  assert.deepEqual(Array.from((await db.getImage(url)).tags), ['legacy']);
  await db.deleteImages([url]); await db.restoreTrash([url]);
  assert.deepEqual(Array.from((await db.getImage(url)).tags), ['legacy']);
});
test('a failed media write aborts the entire restore without partial records', async () => {
  const db = database(); await seed(db); const backup = await db.exportOfflineBackup(); await db.clearLibrary();
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value, ...args) {
    const request = put.call(this, value, ...args);
    if (this.name === 'imageCache') this.transaction.abort();
    return request;
  };
  try { await assert.rejects(() => db.importOfflineBackup(backup)); }
  finally { IDBObjectStore.prototype.put = put; }
  assert.equal((await db.listImages()).length, 0);
  assert.equal(await db.getCachedImage(url), null);
});
test('older backup media cannot attach to a newer record after cache eviction', async () => {
  const db = database(); await seed(db); const backup = await db.exportOfflineBackup();
  await db.updateImage(url, { contentHash: 'new-content', width: 20, height: 20 });
  await db.deleteCachedImage(url);
  const result = await db.importOfflineBackup(backup);
  const current = await db.getImage(url);
  assert.equal(current.contentHash, 'new-content'); assert.equal(current.height, 20);
  assert.equal(current.offlineRestored, false); assert.equal(await db.getCachedImage(url), null);
  assert.equal(result.conflicts, 1); assert.equal(result.missing, 1);
});
test('offline backups preserve file URL and large embedded-image keys', async () => {
  const db = database();
  const urls = ['file:///tmp/photo.png', 'data:image/png;base64,' + 'A'.repeat(40000)];
  await db.upsertImages(urls.map((url) => ({ url })));
  for (const url of urls) await db.putCachedImage(url, new Blob(['media'], { type: 'image/png' }));
  const backup = await db.exportOfflineBackup(); await db.clearLibrary(); await db.importOfflineBackup(backup);
  for (const url of urls) assert.equal(await (await db.getCachedImage(url)).blob.text(), 'media');
});

test('v8 upgrade, 500 links, interruption, retry scope and deletion preserve library assets', async () => {
  const workflow = require('../collection-workflow');
  const factory = new IDBFactory();
  await new Promise((resolve, reject) => {
    const request = factory.open('image-collector-library', 8);
    request.onupgradeneeded = () => {
      const put = (name, value) => request.result.createObjectStore(name, { keyPath: 'id' }).put(value);
      put('images', { id: url, url, tags: ['legacy'], favorite: true, collectionIds: ['album'] });
      put('collections', { id: 'album', name: 'Legacy collection' });
      put('imageCache', { id: url, blob: new Blob(['legacy bytes']) });
      put('downloads', { id: 'saved', status: 'completed', browserDownloadIds: [42] });
    };
    request.onsuccess = () => { request.result.close(); resolve(); };
    request.onerror = () => reject(request.error);
  });
  const db = database(factory);
  const batch = workflow.createBatch(Array.from({ length: 500 }, (_, i) => url + '?' + i).join('\n'), 'batch');
  await db.createBatch(batch);
  for (const [index, state] of ['success', 'failed', 'success'].entries()) {
    Object.assign(batch.rows[index], { state, images: state === 'success' ? [{ url }] : [] });
    Object.assign(batch, workflow.batchStats(batch.rows));
    await db.saveBatchResult(batch, index);
  }
  batch.rows[3].state = 'running';
  const saved = await database(factory).getBatch(batch.id);
  assert.equal(saved.processed, 3);
  assert.equal(workflow.batchQueue(saved.rows, 'pending').length, 497);
  assert.equal(workflow.batchQueue(saved.rows, 'failed').length, 1);
  assert.equal(workflow.batchQueue(saved.rows, 'one', 0).length, 0);
  assert.equal(workflow.batchQueue(saved.rows, 'one', 1).length, 1);
  assert.equal(workflow.batchAssets(saved.rows).length, 1);
  await db.deleteBatch(batch.id);
  assert.equal(await db.getBatch(batch.id), null);
  assert.equal((await db.listBatches()).length, 0);
  assert.equal((await db.getImage(url)).favorite, true);
  assert.equal((await db.getImage(url)).tags[0], 'legacy');
  assert.equal((await db.getImage(url)).collectionIds[0], 'album');
  assert.equal((await db.listCollections())[0].name, 'Legacy collection');
  assert.equal(await (await db.getCachedImage(url)).blob.text(), 'legacy bytes');
  assert.equal((await db.getDownload('saved')).browserDownloadIds[0], 42);
});

test('a synchronous quota failure rolls back the link result and its entire image set', async () => {
  const workflow = require('../collection-workflow');
  const batch = workflow.createBatch('https://example.com/page', 'quota');
  const db = database();
  await db.createBatch(batch);
  Object.assign(batch.rows[0], { state: 'success', images: [{url}, {url: url + '?second'}] });
  Object.assign(batch, workflow.batchStats(batch.rows));
  const original = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value, ...args) {
    if (this.name === 'images' && value.url.endsWith('?second')) throw new Error('Quota exceeded');
    return original.call(this, value, ...args);
  };
  try { await assert.rejects(db.saveBatchResult(batch, 0)); }
  finally { IDBObjectStore.prototype.put = original; }
  const saved = await db.getBatch(batch.id);
  assert.equal(saved.processed, 0);
  assert.equal(saved.rows[0].state, 'pending');
  assert.equal((await db.listImages()).length, 0);
  await db.saveBatchResult(batch, 0);
  assert.equal((await db.listImages()).length, 2);
});
