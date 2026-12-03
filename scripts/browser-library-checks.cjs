const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { waitForBrowser } = require('./browser-reliability-checks.cjs');

async function verifyLargeLibrary({ page, context, output, extensionId, fixtureBase }) {
  const metrics = await page.evaluate(async (base) => {
    clearTimeout(state.dynamicScanTimer); state.dynamicScanTimer = null; state.dynamicScanPasses = 2; state.scanId++;
    const originalRecords = await ImageCollectorDB.listImages();
    window.qaLibraryOriginalCount = originalRecords.length;
    window.qaLibrarySeedUrls = Array.from({ length: 5000 }, (_, index) => `${base}/image-${index + 100}.svg?library=1`);
    const records = qaLibrarySeedUrls.map((url, index) => ({ url, width: 800, height: 600, format: 'svg', favorite: true, contentHash: `content-${Math.floor(index / 2)}`, perceptualHash: Math.floor(index / 2).toString(2).padStart(64, '0') }));
    const seedStart = performance.now();
    await ImageCollectorDB.upsertImages(records);
    const seedMs = performance.now() - seedStart;
    let imageReads = 0; let duplicateCalls = 0; let similarCalls = 0;
    const getAll = IDBObjectStore.prototype.getAll;
    const duplicates = ImageCollectorDB.listDuplicateGroups;
    const similar = ImageCollectorDB.listSimilarGroups;
    IDBObjectStore.prototype.getAll = function (...args) { if (this.name === 'images') imageReads++; return getAll.apply(this, args); };
    ImageCollectorDB.listDuplicateGroups = (...args) => { duplicateCalls++; return duplicates(...args); };
    ImageCollectorDB.listSimilarGroups = (...args) => { similarCalls++; return similar(...args); };
    try {
      state.libraryScope = 'all'; state.librarySearch = ''; state.libraryDuplicateScope = 'all'; state.libraryRenderLimit = 120;
      const firstStart = performance.now(); await refreshLibraryData(); const firstRefreshMs = performance.now() - firstStart;
      const snapshot = await ImageCollectorDB.listImages();
      const nextStart = performance.now(); await refreshLibraryData(); const cachedRefreshMs = performance.now() - nextStart;
      state.librarySearch = 'image-100';
      const searchStart = performance.now(); await refreshLibraryData(); const searchMs = performance.now() - searchStart;
      const searchResults = state.libraryResults.length;
      state.librarySearch = ''; await refreshLibraryData();
      const card = document.querySelector('#libraryGrid > article');
      const selectStart = performance.now(); card.querySelector('.library-card-check').click(); const selectionMs = performance.now() - selectStart;
      const sameCardAfterSelect = card === document.querySelector('#libraryGrid > article');
      const loadStart = performance.now(); document.querySelector('#loadMoreLibrary').click(); const loadMoreMs = performance.now() - loadStart;
      const sameCardAfterLoad = card === document.querySelector('#libraryGrid > article');
      const loaded = document.querySelector('#libraryGrid').children.length;
      const analysisStart = performance.now(); const groups = await similar(0, snapshot); const zeroAnalysisMs = performance.now() - analysisStart;
      const cacheStart = performance.now(); const sameGroups = await similar(0, snapshot); const cachedAnalysisMs = performance.now() - cacheStart;
      const cacheIdentity = groups === sameGroups;
      const exactOnly = groups.every((group) => group.items.every((item) => item.perceptualHash === group.items[0].perceptualHash));
      await ImageCollectorDB.setTags(records[0].url, ['changed']);
      const changed = await ImageCollectorDB.listImages();
      return { count: snapshot.length, originalCount: originalRecords.length, seedMs, firstRefreshMs, cachedRefreshMs, searchMs, searchResults, selectionMs, loadMoreMs, loaded, sameCardAfterSelect, sameCardAfterLoad, imageReadsBeforeChange: imageReads - 1, duplicateCalls, similarCalls, zeroAnalysisMs, cachedAnalysisMs, cacheIdentity, exactOnly, changedSnapshot: changed !== snapshot, changedTag: changed.find((item) => item.url === records[0].url).tags.includes('changed') };
    } finally {
      IDBObjectStore.prototype.getAll = getAll;
      ImageCollectorDB.listDuplicateGroups = duplicates;
      ImageCollectorDB.listSimilarGroups = similar;
    }
  }, fixtureBase);
  assert.equal(metrics.count, metrics.originalCount + 5000);
  assert.equal(metrics.imageReadsBeforeChange, 1, 'normal refresh/search share one native IndexedDB image read');
  assert.equal(metrics.duplicateCalls, 0); assert.equal(metrics.similarCalls, 0);
  assert.equal(metrics.sameCardAfterSelect, true); assert.equal(metrics.sameCardAfterLoad, true);
  assert.equal(metrics.loaded, 240); assert.ok(metrics.searchResults > 0);
  assert.equal(metrics.cacheIdentity, true); assert.equal(metrics.exactOnly, true);
  assert.equal(metrics.changedSnapshot, true); assert.equal(metrics.changedTag, true);

  // Exercise cross-context invalidation, as background cache/hash updates do.
  const other = await context.newPage();
  try {
    await other.goto(`chrome-extension://${extensionId}/popup.html`);
    await other.waitForFunction(() => document.body.getAttribute('aria-busy') === 'false');
    const target = await page.evaluate(() => qaLibrarySeedUrls[0]);
    await other.evaluate((url) => ImageCollectorDB.setTags(url, ['cross-context']), target);
    await waitForBrowser(page, async (url) => (await ImageCollectorDB.listImages()).find((item) => item.url === url)?.tags.includes('cross-context'), target);
    await page.waitForFunction((url) => state.libraryRecords.get(url)?.tags.includes('cross-context'), target);
  } finally { await other.close(); }
  await page.evaluate(async () => {
    await ImageCollectorDB.deleteImages(qaLibrarySeedUrls);
    await ImageCollectorDB.purgeTrash(qaLibrarySeedUrls);
    state.librarySelected.clear(); state.librarySearch = ''; state.libraryScope = 'all'; state.libraryDuplicateScope = 'all'; state.libraryRenderLimit = 120;
    await refreshLibraryData();
  });
  fs.writeFileSync(path.join(output, 'library-performance.json'), JSON.stringify(metrics, null, 2));
  console.log('PASS: 5000 native IndexedDB resources share one read, skip analysis, retain cards, invalidate snapshots across contexts');
  console.log('Library measurements:', JSON.stringify(metrics));
}
module.exports = { verifyLargeLibrary };
