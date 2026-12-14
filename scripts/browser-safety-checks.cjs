const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function verifyLibrarySafety({ page, output, fixtureBase }) {
  const result = await page.evaluate(async (base) => {
    const url = `${base}/image-offline.svg`;
    await ImageCollectorDB.upsertImages([{ url, width: 800, height: 600, pageUrl: base }]);
    await ImageCollectorDB.setTags(url, ['offline-original']);
    const fetched = await fetch(url); const original = new Uint8Array(await fetched.arrayBuffer());
    await ImageCollectorDB.putCachedImage(url, new Blob([original], { type: 'image/svg+xml' }));
    const backup = await ImageCollectorDB.exportOfflineBackup();
    const item = backup.media.find((entry) => entry.url === url);
    const subset = { ...backup, images: backup.images.filter((entry) => entry.url === url), collections: [], media: [item], missing: [] };
    await ImageCollectorDB.deleteImages([url]); await ImageCollectorDB.purgeTrash([url]);
    const before = (await ImageCollectorDB.listImages()).length;
    const invalid = structuredClone(subset); invalid.media[0].sha256 = '0'.repeat(64);
    let rejected = false;
    try { await ImageCollectorDB.importOfflineBackup(invalid); } catch { rejected = true; }
    const noPartialWrite = (await ImageCollectorDB.listImages()).length === before;
    const restored = await ImageCollectorDB.importOfflineBackup(subset);
    const cached = await ImageCollectorDB.getCachedImage(url);
    const exactBytes = String(new Uint8Array(await cached.blob.arrayBuffer())) === String(original);
    await ImageCollectorDB.deleteImages([url]);
    await ImageCollectorDB.upsertImages([{ url }]); await ImageCollectorDB.setTags(url, ['rescanned']); await ImageCollectorDB.deleteImages([url]);
    await ImageCollectorDB.restoreTrash([url]);
    const tags = (await ImageCollectorDB.getImage(url)).tags;
    const retainedBytes = String(new Uint8Array(await (await ImageCollectorDB.getCachedImage(url)).blob.arrayBuffer())) === String(original);
    await ImageCollectorDB.deleteImages([url]);
    // Seed enough rows to exercise the last page through actual controls.
    const urls = Array.from({ length: 51 }, (_, index) => `${base}/trash-${index}.png`);
    await ImageCollectorDB.upsertImages(urls.map((url) => ({ url })));
    await ImageCollectorDB.deleteImages(urls);
    window.qaSafety = { url, urls, backup: subset };
    switchView('library');
    return { rejected, noPartialWrite, restored, exactBytes, tags, retainedBytes };
  }, fixtureBase);
  assert.equal(result.rejected, true); assert.equal(result.noPartialWrite, true);
  assert.equal(result.restored.media, 1); assert.equal(result.exactBytes, true); assert.equal(result.retainedBytes, true);
  assert.deepEqual(result.tags.sort(), ['offline-original', 'rescanned']);
  await page.evaluate(() => {
    let node = document.querySelector('#trashPanel').parentElement;
    while (node) { if (node.tagName === 'DETAILS') node.open = true; node = node.parentElement; }
  });
  await page.locator('#trashPanel > summary').scrollIntoViewIfNeeded();
  await page.locator('#trashPanel > summary').click();
  await page.waitForFunction(() => document.querySelectorAll('#trashList .history-item').length === 50);
  await page.locator('#trashList > button').click();
  await page.waitForFunction(() => document.querySelectorAll('#trashList .history-item').length >= 52);
  const remaining = await page.locator("#trashList .history-item").count() - 1;
  const last = page.locator('#trashList .history-item').last();
  await last.locator('button').first().click();
  await page.waitForFunction((count) => document.querySelector('#trashPanel').getAttribute('aria-busy') === 'false' && document.querySelectorAll('#trashList .history-item').length === count, remaining);
  await page.evaluate(() => { state.language = 'en'; applyLanguage(); });
  await page.waitForFunction(() => document.querySelector('#purgeAllTrash').textContent === 'Empty permanently');
  for (const cancel of ['Escape', 'button']) {
    await page.locator('#purgeAllTrash').click();
    await page.waitForFunction(() => !document.querySelector('#batchActionModal').hidden && document.activeElement.id === 'batchActionCancel');
    if (cancel === 'Escape') await page.keyboard.press('Escape');
    else await page.locator('#batchActionCancel').click();
    await page.waitForFunction(() => document.querySelector('#batchActionModal').hidden && document.activeElement === document.querySelector('#trashPanel > summary'));
    assert.equal(await page.locator('#trashList .history-item').count(), remaining);
    await page.locator('#trashPanel > summary').click();
  }
  if (!await page.locator('#trashPanel').evaluate((node) => node.open)) await page.locator('#trashPanel > summary').click();
  await page.screenshot({ path: path.join(output, 'p1-recycle-bin.png') });
  await page.evaluate(async () => {
    await ImageCollectorDB.deleteImages([qaSafety.url, ...qaSafety.urls]);
    await ImageCollectorDB.purgeTrash([qaSafety.url, ...qaSafety.urls]);
    state.language = 'zh'; applyLanguage();
    document.querySelector('#trashPanel').open = false;
    await refreshLibraryData(); switchView('page');
  });
  fs.writeFileSync(path.join(output, 'p1-safety-results.json'), JSON.stringify(result, null, 2));
  console.log('PASS: native IndexedDB offline bytes, corrupt-backup atomic rejection, repeated deletion recovery, recycle-bin pagination and danger focus');
}
module.exports = { verifyLibrarySafety };
