const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

// waitForFunction treats a returned Promise as truthy in this runtime; poll resolved values.
async function waitForBrowser(page, predicate, argument, { timeout = 15000 } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await page.evaluate(predicate, argument);
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('Timed out waiting for resolved browser state');
}

function zipEntries(bytes) {
  const result = []; let offset = 0;
  while (offset + 30 <= bytes.length && bytes.readUInt32LE(offset) === 0x04034b50) {
    assert.equal(bytes.readUInt16LE(offset + 8), 0, 'fixture ZIP uses stored entries');
    const size = bytes.readUInt32LE(offset + 18);
    const nameSize = bytes.readUInt16LE(offset + 26); const extraSize = bytes.readUInt16LE(offset + 28);
    const start = offset + 30 + nameSize + extraSize;
    result.push({ name: bytes.subarray(offset + 30, offset + 30 + nameSize).toString(), bytes: bytes.subarray(start, start + size) });
    offset = start + size;
  }
  return result;
}

async function verifyReliability({ page, context, root, output, fixtureBase, controls }) {
  const waitTask = (jobId, status) => waitForBrowser(page, async ({ jobId, status }) => (await ImageCollectorDB.getDownload(jobId))?.status === status, { jobId, status });
  const getTask = (jobId) => page.evaluate((id) => ImageCollectorDB.getDownload(id), jobId);
  const submit = (jobId, images, settings = {}) => page.evaluate(({ jobId, images, settings }) => chrome.runtime.sendMessage({ type: 'downloadImages', jobId, images, language: 'en', ...settings }), { jobId, images, settings });
  const filename = (id) => page.evaluate(async (id) => (await chrome.downloads.search({ id }))[0]?.filename, id);
  const evidence = { downloads: [], recovery: false, cancellation: false, retry: false };

  const completed = await page.evaluate(() => ImageCollectorDB.listAllDownloads('completed'));
  const direct = completed.find((record) => record.kind === 'images');
  const archive = completed.find((record) => record.kind === 'zip');
  assert.ok(direct && archive);
  for (const record of [direct, archive]) {
    const saved = await filename(record.browserDownloads[0].id);
    const bytes = fs.readFileSync(saved);
    const expected = Buffer.from(await (await fetch(record.images[0].url)).arrayBuffer());
    if (record.kind === 'zip') {
      const entries = zipEntries(bytes); assert.equal(entries.length, 1); assert.deepEqual(entries[0].bytes, expected);
    } else assert.deepEqual(bytes, expected);
    fs.copyFileSync(saved, path.join(output, record.kind === 'zip' ? 'verified.zip' : 'verified.svg'));
    evidence.downloads.push({ kind: record.kind, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
  }
  console.log('PASS: actual saved file and ZIP entry bytes match synthetic source');

  // Leave an HTTP response pending, then explicitly terminate the worker target.
  const slow = await submit('qa-restart', [{ url: fixtureBase + '/qa-slow.svg?key=restart', pageUrl: fixtureBase }]);
  assert.equal(slow.queued, true);
  await waitForBrowser(page, async () => (await ImageCollectorDB.getDownload('qa-restart'))?.browserDownloads?.length === 1);
  assert.equal((await getTask('qa-restart')).status, 'running');
  const cdp = await context.newCDPSession(page);
  const version = new Promise((resolve) => {
    cdp.on('ServiceWorker.workerVersionUpdated', ({ versions }) => {
      const worker = versions.find((item) => item.scriptURL.endsWith('/service-worker.js') && item.runningStatus === 'running');
      if (worker) resolve(worker.versionId);
    });
  });
  await cdp.send('ServiceWorker.enable');
  const versionId = await Promise.race([version, new Promise((_, reject) => setTimeout(() => reject(new Error('Worker version not observed')), 5000))]);
  await cdp.send('ServiceWorker.stopWorker', { versionId });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'recoverDownloadTasks' }));
  const afterRestart = await getTask('qa-restart');
  assert.equal(afterRestart.status, 'running');
  controls.finishSlow('restart');
  await waitTask('qa-restart', 'completed');
  await cdp.detach(); evidence.recovery = true;
  console.log('PASS: pending native browser download survives actual worker termination/restart');

  await submit('qa-cancel', [
    { url: fixtureBase + '/image-1.svg', pageUrl: fixtureBase },
    { url: fixtureBase + '/qa-slow.svg?key=cancel', pageUrl: fixtureBase },
    { url: fixtureBase + '/image-2.svg', pageUrl: fixtureBase }
  ]);
  await waitForBrowser(page, async () => (await ImageCollectorDB.getDownload('qa-cancel'))?.browserDownloads?.length === 2);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'cancelDownload', jobId: 'qa-cancel' }));
  await waitTask('qa-cancel', 'cancelled');
  const cancelled = await getTask('qa-cancel');
  assert.equal(cancelled.completed, 1);
  assert.ok(cancelled.failedItems.some((item) => item.url.includes('/image-2.svg')), 'unsubmitted resource remains retryable');
  evidence.cancellation = true;
  // Erasing history is not deleting a successfully saved file.
  const done = await getTask('qa-restart');
  await page.evaluate((id) => chrome.downloads.erase({ id }), done.browserDownloads[0].id);
  await page.waitForTimeout(100);
  assert.equal((await getTask('qa-restart')).status, 'completed');
  console.log('PASS: cancellation preserves unsubmitted items and clearing history preserves completion');

  const protectedUrl = fixtureBase + '/qa-protected';
  await submit('qa-referrer', [{ url: protectedUrl, pageUrl: fixtureBase + '/post', frameUrl: fixtureBase + '/frame', mime: 'video/mp4', videoMedia: true, name: 'protected-video', candidateUrls: [protectedUrl] }], { filenameTemplate: 'source_{name}', conflictAction: 'overwrite' });
  await waitTask('qa-referrer', 'failed');
  controls.allowProtected = true;
  const nativeWorker = context.serviceWorkers().find((worker) => worker.url().endsWith('/service-worker.js'));
  await nativeWorker.evaluate(() => {
    globalThis.qaNativeDownloadNames = [];
    globalThis.qaOriginalDownload = chrome.downloads.download.bind(chrome.downloads);
    chrome.downloads.download = (request) => { qaNativeDownloadNames.push(request.filename); return qaOriginalDownload(request); };
  });
  await page.evaluate(async () => {
    state.filenameTemplate = 'changed_{name}'; state.conflictAction = 'uniquify';
    await retryTask(await ImageCollectorDB.getDownload('qa-referrer'));
  });
  const retried = await waitForBrowser(page, async () => (await ImageCollectorDB.listAllDownloads('completed')).find((record) => record.submissionComplete && record.images?.[0]?.url.endsWith('/qa-protected')));
  if (!retried) {
    const diagnostic = await page.evaluate(() => ImageCollectorDB.listAllDownloads('all'));
    fs.writeFileSync(path.join(output, 'protected-tasks.json'), JSON.stringify({ diagnostic, referers: controls.protectedReferers }, null, 2));
    console.error('Protected task diagnostic', diagnostic.map((record) => ({ id: record.id, status: record.status, phase: record.phase, complete: record.submissionComplete, url: record.images?.[0]?.url, error: record.error })));
  }
  assert.equal(retried.options.filenameTemplate, 'source_{name}');
  assert.equal(retried.images[0].frameUrl, fixtureBase + '/frame');
  assert.ok(controls.protectedReferers.includes(fixtureBase + '/'));
  const protectedFile = await filename(retried.browserDownloads[0].id);
  assert.ok((await nativeWorker.evaluate(() => qaNativeDownloadNames)).includes('source_protected-video.mp4'));
  await nativeWorker.evaluate(() => { chrome.downloads.download = qaOriginalDownload; });
  // Playwright's allowAndName policy stores files under GUIDs; check requested name separately.
  assert.deepEqual(fs.readFileSync(protectedFile), fs.readFileSync(path.join(root, 'tests/fixtures/video/source.mp4')));
  fs.copyFileSync(protectedFile, path.join(output, 'verified-retry.mp4'));
  await page.evaluate(() => { state.filenameTemplate = '{name}'; state.conflictAction = 'uniquify'; });
  evidence.retry = true;
  console.log('PASS: failed protected video retries with original Referer, type and filename options');
  fs.writeFileSync(path.join(output, 'download-reliability.json'), JSON.stringify(evidence, null, 2));
}
module.exports = { verifyReliability, waitForBrowser, zipEntries };
