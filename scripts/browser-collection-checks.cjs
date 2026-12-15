const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { startMediaServer } = require('../tests/helpers/media-server');
const { waitForBrowser, zipEntries } = require('./browser-reliability-checks.cjs');

async function verifyCollectionWorkflows({ page, context, output, controls, fixtureBase }) {
  const evidence = {};
  const timeline = await context.newPage();
  try {
    const url = 'https://x.com/qa/status/123';
    await timeline.route('**/*', route => route.request().url() === url
      ? route.fulfill({ contentType: 'text/html', body: '<article data-testid="tweet"><video></video></article>' })
      : route.abort());
    await timeline.goto(url);
    await timeline.evaluate(() => {
      document.querySelector('video').__reactFiber$qa = { return: { memoizedProps: { tweet: {
        id_str: '123', extended_entities: { media: [{ type: 'video', video_info: { variants: [
          { url: 'https://video.twimg.com/ext_tw_video/123/pu/vid/640x360/full.mp4', bitrate: 1000 },
          { url: 'https://video.twimg.com/ext_tw_video/123/pu/vid/320x180/low.mp4', bitrate: 500 }
        ] } }] }
      } } } };
    });
    for (let pass = 0; pass < 2; pass++) {
      const items = await page.evaluate(async url => {
        const [tab] = await chrome.tabs.query({ url });
        return (await scanOneTab(tab, state.scanId, true, 0)).images;
      }, url);
      assert.equal(items.length, 1);
      assert.equal(items[0].sniffKind, 'direct');
      assert.match(items[0].url, /full\.mp4$/);
      assert.equal(items[0].candidateUrls.length, 2);
    }
    console.log('PASS: repeated X scan recovered mounted video and alternate MP4 without API replay');
  } finally { await timeline.close(); }
  const png = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(800, 400); const ctx = canvas.getContext('2d'); ctx.fillStyle = '#ea492d'; ctx.fillRect(0, 0, 800, 400);
    const blob = await canvas.convertToBlob({ type: 'image/png' });
    return btoa(String.fromCharCode(...new Uint8Array(await blob.arrayBuffer())));
  });
  controls.staticPng = Buffer.from(png, 'base64');
  const image = { url: fixtureBase + '/qa-static.png', format: 'png', mime: 'image/png', width: 800, height: 400 };
  const submit = async (jobId, images, settings = {}, type = 'downloadImages') => {
    const response = await page.evaluate((message) => chrome.runtime.sendMessage(message), { type, jobId, images, language: 'en', ...settings });
    assert.equal(response.queued, true);
    return waitForBrowser(page, async (id) => { const task = await ImageCollectorDB.getDownload(id); return task?.submissionComplete && ['completed', 'partial', 'failed', 'cancelled'].includes(task.status) ? task : null; }, jobId);
  };
  const bytesFor = async (record) => {
    assert.equal(record.status, 'completed', record.error);
    const filename = await page.evaluate(async (id) => (await chrome.downloads.search({ id }))[0]?.filename, record.browserDownloads[0].id);
    return fs.readFileSync(filename);
  };
  // Playwright's allowAndName substitutes GUIDs, hiding Chrome's filename handling.
  const session = await context.newCDPSession(page);
  const downloadPath = path.join(output, 'downloads');
  await session.send('Browser.setDownloadBehavior', { behavior: 'default', downloadPath, eventsEnabled: true });
  const sample = { ...image, name: '下载.png', pageUrl: 'https://x.com/home', alt: '旅行随拍' };
  async function checkName(item, settings, pattern, id) {
    const [preview] = await page.evaluate(({ item, settings }) => chrome.runtime.sendMessage({
      type: 'previewOutputPaths', images: [item], settings
    }), { item, settings });
    assert.match(preview, pattern);
    const record = await submit(id, [item], settings);
    await bytesFor(record);
    const actual = await page.evaluate(async id => (await chrome.downloads.search({ id }))[0].filename, record.browserDownloads[0].id);
    console.log('Filename check', preview, path.basename(actual));
    assert.equal(path.basename(actual), preview);
    assert.equal(record.browserDownloads[0].filename, preview);
  }
  await checkName(sample, { imageFormat: 'webp', imageMaxEdge: 320 }, /^X_旅行随拍_320x160_[a-f0-9]{4}\.webp$/, 'smart-webp');
  const initial = await submit('p2-original', [image]); const original = await bytesFor(initial);
  assert.deepEqual(original, controls.staticPng);
  const skipped = await submit('p2-skip', [image], { skipDownloaded: true });
  assert.equal(skipped.skipped, 1); assert.equal(skipped.browserDownloads.length, 0);
  const forced = await submit('p2-force', [image], { skipDownloaded: false }); assert.deepEqual(await bytesFor(forced), original);
  evidence.deduplication = { skipped: skipped.skipped, forced: forced.browserDownloads.length };
  const converted = await submit('p2-webp', [image], { skipDownloaded: true, imageFormat: 'webp', imageMaxEdge: 640, filenameTemplate: '{filename}' });
  const webp = await bytesFor(converted); assert.equal(webp.subarray(8, 12).toString(), 'WEBP');
  const dimensions = await page.evaluate(async (bytes) => { const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/webp' })); const result = [bitmap.width, bitmap.height]; bitmap.close(); return result; }, [...webp]);
  assert.deepEqual(dimensions, [640, 320]);
  fs.writeFileSync(path.join(output, 'p2-converted.webp'), webp);
  const zipped = await submit('p2-converted-zip', [image], { imageFormat: 'jpeg', imageMaxEdge: 640, filenameTemplate: '{filename}', zipLayout: 'format' }, 'downloadZip');
  const zip = zipEntries(await bytesFor(zipped)); assert.equal(zip.length, 1); assert.match(zip[0].name, /^jpeg\/.*\.jpg$/);
  assert.equal(zip[0].bytes.readUInt16BE(0), 0xffd8);
  const smartZip = await submit('smart-zip', [sample], { imageFormat: 'jpeg', imageMaxEdge: 640, zipLayout: 'format' }, 'downloadZip');
  assert.match(zipEntries(await bytesFor(smartZip))[0].name, /^jpeg\/X_旅行随拍_640x320_[a-f0-9]{4}\.jpg$/);
  const cachedOriginal = await page.evaluate(async (url) => [...new Uint8Array(await (await ImageCollectorDB.getCachedImage(url)).blob.arrayBuffer())], image.url);
  assert.deepEqual(Buffer.from(cachedOriginal), original);
  evidence.conversion = { webp: dimensions, jpegZip: zip[0].name, originalCachePreserved: true };
  const avif = await submit('p2-static-avif', [{ url: fixtureBase + '/qa-static.avif', format: 'avif', mime: 'image/avif', width: 640, height: 320 }], { imageFormat: 'jpeg', imageMaxEdge: 320 });
  const avifJpeg = await bytesFor(avif);
  assert.equal(avifJpeg.readUInt16BE(0), 0xffd8);
  const avifDimensions = await page.evaluate(async (bytes) => { const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' })); const size = [bitmap.width, bitmap.height]; bitmap.close(); return size; }, [...avifJpeg]);
  assert.deepEqual(avifDimensions, [320, 160]); evidence.conversion.staticAvifToJpeg = avifDimensions;
  const restoredImage = await page.evaluate(async (image) => {
    await ImageCollectorDB.upsertImages([image]);
    const backup = await ImageCollectorDB.exportOfflineBackup();
    const subset = { ...backup, images: backup.images.filter((item) => item.url === image.url), collections: [], media: backup.media.filter((item) => item.url === image.url), missing: [] };
    await ImageCollectorDB.deleteImages([image.url]); await ImageCollectorDB.purgeTrash([image.url]);
    await ImageCollectorDB.importOfflineBackup(subset);
    return ImageCollectorDB.getImage(image.url);
  }, image);
  await context.setOffline(true);
  try {
    const offlineFile = await submit('p1-restored-offline-file', [restoredImage]);
    assert.deepEqual(await bytesFor(offlineFile), original);
    const offlineZip = await submit('p1-restored-offline-zip', [restoredImage], {}, 'downloadZip');
    assert.deepEqual(zipEntries(await bytesFor(offlineZip))[0].bytes, original);
    evidence.offlineRestoration = { fileBytesExact: true, zipBytesExact: true };
  } finally { await context.setOffline(false); }

  await page.evaluate(() => { switchView('page'); document.querySelector('#linkImportPanel').open = true; });
  await page.locator('#linkImportInput').fill(`${fixtureBase}/qa-refresh-page\n${image.url}\n${image.url}\n${fixtureBase}/qa-links-fail\nchrome://settings`);
  await page.locator('#collectLinks').click();
  await page.waitForFunction(() => !document.querySelector('#collectLinks').disabled && /失败 1|failed 1/.test(document.querySelector('#linkImportStatus').textContent));
  assert.equal(await page.locator('#linkImportResults .history-item').count(), 4);
  assert.match(await page.locator('#linkImportStatus').innerText(), /重复 1|duplicates 1/);
  controls.linkFail = false;
  await page.locator('#retryLinks').click();
  await page.waitForFunction(() => !document.querySelector('#collectLinks').disabled && /失败 0|failed 0/.test(document.querySelector('#linkImportStatus').textContent));
  assert.equal(await page.locator('#retryLinks').isDisabled(), true);
  await page.locator('#batchFilter').selectOption('success');
  assert.equal(await page.locator('#linkImportResults .history-item').count(), 3);
  await page.locator('#batchFilter').selectOption('all');
  evidence.batchLinks = { partialFailureAndRetry: true, duplicateCount: 1, invalidCount: 1 };
  await page.locator('#linkImportInput').fill(`${fixtureBase}/qa-slow-page\n${image.url}?after-stop=1`);
  await page.locator('#collectLinks').click();
  const stopDeadline = Date.now() + 15000;
  while (!controls.hasPending('p2-links') && Date.now() < stopDeadline) await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(controls.hasPending('p2-links'), true);
  await page.locator('#cancelLinks').click(); controls.finishSlow('p2-links');
  await page.waitForFunction(() => !document.querySelector('#collectLinks').disabled && /已停止|Stopped/.test(document.querySelector('#linkImportStatus').textContent));
  assert.equal(await page.locator('#linkImportResults .history-item').nth(1).locator('button').count(), 0);
  await page.locator('#resumeLinks').click();
  await page.waitForFunction(() => !document.querySelector('#collectLinks').disabled && /成功 2|Succeeded 2/.test(document.querySelector('#linkImportStatus').textContent));
  evidence.batchLinks.stoppedAndResumed = true;
  const sourceResult = await page.evaluate(async (base) => {
    const url = base + '/image-refresh.svg';
    await ImageCollectorDB.setTags(url, ['keep-me']);
    const original = await ImageCollectorDB.getImage(url);
    const refreshed = await CollectorWorkflows.refreshSource(original);
    let refused = false;
    try { await CollectorWorkflows.refreshSource({ ...original, url: base + '/unrelated.jpg', contentHash: '' }); } catch { refused = true; }
    return { candidate: refreshed.originalCandidates[0], tags: (await ImageCollectorDB.getImage(url)).tags, refused };
  }, fixtureBase);
  assert.equal(sourceResult.candidate, fixtureBase + '/image-refresh.svg'); assert.ok(sourceResult.tags.includes('keep-me')); assert.equal(sourceResult.refused, true);
  evidence.sourceRefresh = sourceResult;
  await page.evaluate(async (base) => {
    const image = await ImageCollectorDB.getImage(base + '/image-refresh.svg');
    await ImageCollectorDB.saveDownload({ id: 'p2-refresh-source-task', kind: 'images', status: 'failed', urls: [image.url], images: [image], count: 1, options: { filenameTemplate: 'refreshed_{name}', language: 'zh' }, failedItems: [{ url: image.url, image, code: 'NETWORK', error: 'Injected source failure', stage: 'download' }] });
    state.taskFilter = 'all'; state.taskPageCursor = null; state.taskPageHistory = []; switchView('tasks'); await loadTasks();
  }, fixtureBase);
  await page.locator('[data-task-filter="failed"]').click();
  await page.locator('#taskReason').selectOption('network');
  await page.waitForFunction(() => state.taskReason === 'network' && state.taskRecords.every((row) => row.failedItems.some((item) => MediaCore.failureReason(item.code) === 'network')));
  const failedTask = page.locator('[data-task-id="p2-refresh-source-task"]');
  await failedTask.locator('.task-failure-summary > summary').click();
  await failedTask.locator('.task-failure-list button').click();
  await page.waitForFunction(() => /已刷新|Source URL refreshed/.test(document.querySelector('[data-task-id="p2-refresh-source-task"]').textContent));
  await failedTask.getByRole('button', { name: /^重试$|^Retry$/ }).click();
  const sourceRetryId = await page.evaluate(() => state.downloadJobId);
  const sourceRetry = await waitForBrowser(page, async (id) => { const record = await ImageCollectorDB.getDownload(id); return record?.status === 'completed' ? record : null; }, sourceRetryId);
  assert.equal(sourceRetry.options.filenameTemplate, 'refreshed_{name}');
  assert.equal(sourceRetry.images[0].originalCandidates[0], fixtureBase + '/image-refresh.svg');
  assert.deepEqual(await bytesFor(sourceRetry), Buffer.from(await page.evaluate(async (url) => [...new Uint8Array(await (await fetch(url)).arrayBuffer())], fixtureBase + '/image-refresh.svg')));
  evidence.sourceRefresh.failedTaskContextAndNativeRetry = true;
  await page.evaluate(() => switchView('page'));

  const mediaServer = await startMediaServer();
  try {
    await page.locator('#linkImportInput').fill(`${mediaServer.base}/hls/master.m3u8\n${mediaServer.base}/dash/manifest.mpd`);
    await page.locator('#collectLinks').click();
    await page.waitForFunction(() => !document.querySelector('#collectLinks').disabled && document.querySelectorAll('#linkImportResults .history-item').length === 2);
    const streamEvidence = [];
    for (const [index, extension] of [[0, 'm3u8'], [1, 'mpd']]) {
      await page.locator('#linkImportResults .history-item').nth(index).locator('button').first().click();
      const id = await page.evaluate(() => state.downloadJobId);
      const task = await waitForBrowser(page, async (id) => { const task = await ImageCollectorDB.getDownload(id); return task?.submissionComplete && ['completed', 'failed'].includes(task.status) ? task : null; }, id);
      const bytes = await bytesFor(task);
      assert.equal(task.images[0].sniffKind, 'manifest');
      assert.match(task.browserDownloads[0].filename, /\.mp4$/);
      assert.doesNotMatch(task.browserDownloads[0].filename, /^(?:download|master|manifest)\./i);
      const file = path.join(output, `p2-pasted-${extension}.mp4`); fs.writeFileSync(file, bytes);
      const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'json', file], { encoding: 'utf8' });
      if (probe.error) throw probe.error;
      assert.equal(probe.status, 0, probe.stderr); const info = JSON.parse(probe.stdout);
      assert.ok(info.streams.some((item) => item.codec_type === 'video')); assert.ok(info.streams.some((item) => item.codec_type === 'audio'));
      const decode = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0', '-f', 'null', '-'], { encoding: 'utf8' });
      if (decode.error) throw decode.error;
      assert.equal(decode.status, 0, decode.stderr); assert.equal(decode.stderr, '');
      streamEvidence.push({ type: extension, bytes: bytes.length, audioVideoDecoded: true });
    }
    await checkName({ ...sample, name: '下载.mp4', url: mediaServer.base + '/source.mp4', mime: 'video/mp4',
      format: 'mp4', videoMedia: true, width: 160, height: 90 }, {}, /^X_旅行随拍_160x90_[a-f0-9]{4}\.mp4$/, 'smart-mp4');
    await session.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath, eventsEnabled: true });
    await session.detach();
    const openDirect = () => page.evaluate(url => openPreview({ url, format: 'mp4', videoMedia: true }), mediaServer.base + '/source.mp4');
    await openDirect();
    await page.waitForFunction(() => /160 × 90.*H\.264.*AAC.*KB/.test(document.querySelector('#availableVideoQuality').textContent));
    assert.equal(await page.locator('#previewCandidateChoice').isVisible(), false);
    assert.doesNotMatch(await page.locator('#availableVideoQuality').innerText(), /未知|unknown/i);
    await page.keyboard.press('Escape');
    await openDirect();
    assert.match(await page.locator('#availableVideoQuality').innerText(), /160 × 90.*H\.264.*AAC/);
    await page.keyboard.press('Escape');
    console.log('PASS: automatic MP4 track details, size, and repeated preview');
    await page.evaluate(url => openPreview({ url, format: 'mpd', videoMedia: true }), mediaServer.base + '/dash/manifest.mpd');
    await page.waitForFunction(() => els.previewVideo.videoWidth > 0 && els.previewVideo.currentSrc.startsWith('blob:'));
    await page.keyboard.press('Escape');
    const stream = { url: mediaServer.base + '/hls/master.m3u8', videoMedia: true, videoSniffed: true, sniffKind: 'manifest', format: 'm3u8' };
    await page.evaluate((image) => openPreview(image), stream);
    await page.waitForFunction(() => els.previewVideo.videoWidth > 0 && els.previewVideo.currentSrc.startsWith('blob:'));
    assert.equal(await page.locator('#inspectVideoQualities').count(), 0);
    await page.waitForFunction(() => !document.querySelector('#availableVideoQuality').hidden);
    assert.match(await page.locator('#availableVideoQuality').innerText(), /160 × 90.*H\.264.*AAC.*(独立音轨|Separate audio)/);
    await page.locator('#availableVideoQuality').selectOption('0');
    assert.equal(await page.evaluate(() => state.preview.requestedVideoHeight), 90);
    await page.keyboard.press('Escape');
    const response = await page.evaluate((media) => chrome.runtime.sendMessage({ type: 'downloadStream', media: { ...media, requestedVideoHeight: 240 }, jobId: 'p2-unavailable-quality', language: 'en' }), stream);
    assert.equal(response.queued, true);
    const unavailable = await waitForBrowser(page, async () => { const task = await ImageCollectorDB.getDownload('p2-unavailable-quality'); return task?.status === 'failed' ? task : null; });
    assert.equal(unavailable.browserDownloads.length, 0);
    evidence.streams = streamEvidence; evidence.unavailableQualityRejected = true;
  } finally { mediaServer.server.closeAllConnections(); await new Promise((resolve) => mediaServer.server.close(resolve)); }

  // UI preferences must reach actual submitted task descriptors.
  await page.locator('[aria-controls="downloadSettingsPanel"]').click();
  await page.evaluate(() => {
    for (let node = document.querySelector('#imageOutputFormat'); node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
  });
  await page.evaluate(() => {
    for (let node = document.querySelector('#namingMode'); node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
  });
  assert.equal(await page.locator('#namingMode').inputValue(), 'smart');
  await page.locator('#namingMode').selectOption('custom');
  await page.locator('#filenameTemplate').waitFor();
  assert.match(await page.locator('#filenameTemplateHint').innerText(), /\{resolution\}/);
  await page.locator('#namingMode').selectOption('original');
  assert.equal(await page.locator('#filenameTemplate').isVisible(), false);
  await page.locator('#namingMode').selectOption('smart');
  await page.locator('#imageOutputFormat').selectOption('png'); await page.locator('#imageMaxEdge').selectOption('640'); await page.locator('#skipDownloaded').check();
  assert.equal(await page.evaluate(() => state.outputPreferences.imageFormat), 'png');
  await page.evaluate((image) => downloadImages([image], false), image);
  const uiTaskId = await page.evaluate(() => state.downloadJobId);
  const uiTask = await waitForBrowser(page, async (id) => { const task = await ImageCollectorDB.getDownload(id); return task?.status === 'completed' ? task : null; }, uiTaskId);
  assert.equal(uiTask.options.imageFormat, 'png'); assert.equal(uiTask.options.imageMaxEdge, 640);
  const pngFile = await bytesFor(uiTask); assert.deepEqual([...pngFile.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  await page.screenshot({ path: path.join(output, 'p2-links-output.png') });
  await page.locator('#saveProfile').click();
  await page.locator('#batchActionTagInput').fill('QA PNG');
  await page.locator('#batchActionConfirm').click();
  await page.waitForFunction(() => document.querySelector('#downloadProfile').value);
  await page.locator('#renameProfile').click();
  await page.locator('#batchActionTagInput').fill('QA PNG 640');
  await page.locator('#batchActionConfirm').click();
  await page.waitForFunction(() => document.querySelector('#downloadProfile').selectedOptions[0].textContent === 'QA PNG 640');
  await page.locator('#imageOutputFormat').selectOption('jpeg');
  await page.locator('#applyProfile').click();
  await page.waitForFunction(() => state.outputPreferences.imageFormat === 'png');
  await page.locator('#deleteProfile').click();
  await page.locator('#batchActionConfirm').click();
  await page.waitForFunction(() => !document.querySelector('#downloadProfile').value);
  const planned = await page.evaluate((image) => chrome.runtime.sendMessage({
    type: 'previewOutputPaths', images: [image, image], zip: true,
    settings: { imageMaxEdge: 640, imageFormat: 'webp', zipLayout: 'format', filenameTemplate: '{width}x{height}' }
  }), { ...image, width: 800, height: 400 });
  assert.deepEqual(planned, ['webp/640x320.webp', 'webp/640x320-2.webp']);
  evidence.profileAndPaths = planned;
  let layouts = 0;
  for (const language of ['zh', 'en']) for (const theme of ['light', 'dark']) for (const width of [320, 360, 400, 540, 600]) for (const height of [480, 900]) for (const scale of [1, 1.5, 2]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(({ language, theme, scale }) => { state.language = language; state.themeMode = theme; applyLanguage(); applyAppearance(); applyBrowserTextScale(scale); }, { language, theme, scale });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    assert.equal(overflow, false, `${language} ${theme} ${width}x${height} text ${scale} controls must fit`);
    // The two independent scroll regions must keep their primary actions reachable.
    for (const selector of ['#collectLinks', '#imageOutputFormat', '#videoMaxHeight']) {
      await page.locator(selector).scrollIntoViewIfNeeded();
      const box = await page.locator(selector).boundingBox(); assert.ok(box && box.y >= 0 && box.y + box.height <= height + 1, selector);
    }
    layouts++;
  }
  // A second extension document simulates closing and reopening the side panel.
  const openPanel = async () => {
    const other = await context.newPage();
    other.on('pageerror', (error) => console.error('Panel error', error.message));
    await other.goto(page.url());
    await other.waitForFunction(() => document.body.getAttribute('aria-busy') === 'false');
    await other.evaluate(() => { document.querySelector('#linkImportPanel').open = true; });
    return other;
  };
  const first = await openPanel();
  const links = Array.from({ length: 500 }, (_, i) => fixtureBase + '/image-resume-' + i + '.png');
  links[1] = fixtureBase + '/qa-refresh-page';
  await first.evaluate(() => {
    const save = ImageCollectorDB.saveBatchResult;
    ImageCollectorDB.saveBatchResult = async (...args) => { await save(...args); await new Promise(() => {}); };
  });
  await first.locator('#linkImportInput').fill(links.join('\n'));
  await first.locator('#collectLinks').click();
  await waitForBrowser(first, async () => (await ImageCollectorDB.listBatches()).some((batch) => batch.total === 500 && batch.processed === 1));
  await first.close();
  const reopened = await openPanel();
  await reopened.waitForFunction(() => document.querySelector('#resumeLinks').disabled === false);
  const before = await reopened.evaluate(async () => (await ImageCollectorDB.listBatches())[0]);
  assert.equal(before.total, 500);
  assert.equal(before.processed, 1);
  await reopened.locator('#resumeLinks').click();
  await reopened.waitForFunction(() => !document.querySelector('#collectLinks').disabled && document.querySelector('#linkImportStatus').textContent.includes('500/500'), null, { timeout: 90000 });
  await reopened.evaluate(() => { switchView('tasks'); document.querySelector('#batchRecords').open = true; });
  await reopened.locator('#batchList .danger').first().click();
  await reopened.locator('#batchActionConfirm').click();
  await waitForBrowser(reopened, async (id) => !(await ImageCollectorDB.getBatch(id)), before.id);
  assert.ok(await reopened.evaluate((url) => ImageCollectorDB.getImage(url), links[0]));
  await reopened.close();
  evidence.resumedLinks = 500;
  evidence.newControlLayouts = layouts;
  evidence.uiPreferences = true;
  await page.evaluate(async () => {
    state.outputPreferences = { skipDownloaded: false, imageFormat: 'original', imageMaxEdge: 0, videoMaxHeight: 0 }; await chrome.storage.local.set({ outputPreferences: state.outputPreferences });
    for (const [id, value] of [['imageOutputFormat', 'original'], ['imageMaxEdge', '0'], ['videoMaxHeight', '0']]) document.querySelector('#' + id).value = value;
    document.querySelector('#skipDownloaded').checked = false; document.querySelector('#linkImportPanel').open = false;
    state.language = 'zh'; state.themeMode = 'light'; applyLanguage(); applyAppearance(); applyBrowserTextScale(1);
  });
  await page.setViewportSize({ width: 400, height: 900 });
  fs.writeFileSync(path.join(output, 'p2-workflow-results.json'), JSON.stringify(evidence, null, 2));
  console.log('PASS: native saved-file dedup/force, real WebP resize/JPEG ZIP, original-cache preservation, pasted-page partial retry, source matching and output controls');
}
// Opt in explicitly. Public pages only, using the same isolated profile as the local suite.
async function verifyPublicSamples({ page, context, output }) {
  const samples = [
    'https://weibo.com/tv/show/1034:5370817886748697',
    'https://www.instagram.com/p/DgX8EUzjaaS/',
    'https://www.instagram.com/reel/Dfc1mYxFevS/',
    'https://x.com/linbai489068/status/2127265152445899221',
    'https://x.com/thsottiaux/status/2127630384460668973',
    'https://www.facebook.com/reel/1829357628128416/',
    'https://www.youtube.com/watch?v=jNQXAC9IVRw',
    'https://www.youtube.com/shorts/k5Z7sFwFF7Q'
  ];
  const report = [];
  await page.evaluate(() => switchView('tasks'));
  const alternate = process.env.COLLECTOR_QA_FOCUS === 'facebook-alternate';
  for (const url of samples) {
    if ((alternate || process.env.COLLECTOR_QA_FOCUS === 'facebook') && !url.includes('facebook.com')) continue;
    if (process.env.COLLECTOR_QA_FOCUS === 'social' && url.includes('youtube.com')) continue;
    const tab = await context.newPage();
    const row = { url };
    try {
      const response = await tab.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
      row.http = response?.status();
      row.redirected = new URL(tab.url()).pathname !== new URL(url).pathname;
      if (response && !response.ok() || row.redirected) continue;
      await tab.waitForFunction(() => document.images.length || document.querySelector('video'), null, { timeout: 5000 }).catch(() => {});
      Object.assign(row, await page.evaluate(async (url) => {
        const [target] = await chrome.tabs.query({ active: true, currentWindow: true });
        const id = YouTubeCore.videoId(url);
        const same = target && new URL(target.url).origin === new URL(url).origin &&
          new URL(target.url).pathname.replace(/\/$/, '') === new URL(url).pathname.replace(/\/$/, '');
        if (!same || id && YouTubeCore.videoId(target.url) !== id) throw new Error('Navigation changed');
        const result = await scanOneTab(target, state.scanId, true, 0);
        const videos = result.images.filter(isVideoResult);
        const isPhoto = url.includes('instagram.com/p/');
        const isReel = url.includes('/reel/');
        const sample = isPhoto ? result.images.filter((image) => !isVideoResult(image) && MediaCore.isInstagramCdnUrl(image.url))
          .sort((a,b) => b.width * b.height - a.width * a.height)[0] :
          isReel ? videos.find((video) => video.quality === 12000) : null;
        if (sample) openPreviewFromList(sample);
        return { sample: sample ? isPhoto ? 'photo' : 'reel' : '', candidates: result.images.length, videos: videos.length, youtube: videos.some((item) => item.youtubeId === id && id) };
      }, url));
      if (alternate && row.sample) {
        await page.evaluate(() => { document.querySelector('#previewDetails').closest('details').open = true; });
        await page.locator(row.sample === 'photo' ? '#previewCandidateChoice' : '#availableVideoQuality').selectOption({ index: 1 });
        row.alternate = true;
      }
      if (row.youtube || row.sample) {
        if (row.youtube) await page.evaluate(async (url) => {
          const { videos } = await chrome.runtime.sendMessage({ type: 'resolveYouTubeVideo', pageUrl: url });
          const video = videos?.at(-1);
          if (!video) throw new Error('No complete variant');
          openPreviewFromList(video);
        }, url);
        await page.waitForFunction((photo) => photo ? els.previewImage.naturalWidth > 0 :
          els.previewVideo.videoWidth > 0 && els.previewVideo.readyState >= 2, row.sample === 'photo', { timeout: 90000 });
        row.preview = true;
        const terminal = () => waitForBrowser(page, async () => {
          const task = await ImageCollectorDB.getDownload(state.downloadJobId);
          return ['completed', 'failed'].includes(task?.status) ? task : null;
        }, null, { timeout: 120000 });
        // Require an explicit resolution to exercise a fresh network read even after preview.
        if (row.youtube) await page.evaluate(() => { state.preview.requestedVideoHeight = state.preview.height; });
        let record;
        try {
          if (row.youtube) await context.setOffline(true);
          await page.locator('#previewDownload').click();
          record = await terminal();
        } finally { await context.setOffline(false); }
        if (row.youtube) row.offline = record.status;
        if (record.status === 'failed') {
          await page.evaluate(async (id) => retryTask(await ImageCollectorDB.getDownload(id)), record.id);
          record = await terminal();
          row.retry = record.status;
        }
        row.download = record.status;
        if (record.status === 'completed') {
          const file = await page.evaluate(async (id) => (await chrome.downloads.search({ id }))[0].filename, record.browserDownloads[0].id);
          const { execFileSync } = require('node:child_process');
          execFileSync('ffmpeg', ['-v', 'error', '-xerror', '-i', file, '-map', '0:v:0', ...(row.sample === 'photo' ? [] : ['-map', '0:a:0']), '-f', 'null', '-']);
          row.decoded = true;
          row.size = fs.statSync(file).size;
        }
      }
    } catch (error) { row.error = error.message.split('\n')[0].slice(0, 140); }
    finally {
      await page.evaluate(() => { if (state.preview) closePreview(); });
      await tab.close();
      report.push(row);
      console.log(row);
      fs.writeFileSync(path.join(output, 'public-samples.json'), JSON.stringify(report, null, 2));
    }
  }
}
module.exports = { verifyCollectionWorkflows, verifyPublicSamples };
