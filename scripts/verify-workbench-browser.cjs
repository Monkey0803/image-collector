// Real unpacked-extension QA in an isolated Chromium profile. No account/site data.
// PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE optionally select an existing runtime.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const root = path.resolve(__dirname, '..');
const { verifyReliability, waitForBrowser } = require('./browser-reliability-checks.cjs');
const { verifyInteractionRecovery } = require('./browser-interaction-checks.cjs');
const { verifyAgentsFollowup } = require('./browser-agents-checks.cjs');
const { verifyUIContract } = require('./browser-ui-checks.cjs');
const { verifyLargeLibrary } = require('./browser-library-checks.cjs');
const { verifyLibrarySafety } = require('./browser-safety-checks.cjs');
const { verifyCollectionWorkflows, verifyPublicSamples } = require('./browser-collection-checks.cjs');

(async () => {
  const output = process.env.COLLECTOR_QA_OUTPUT ? path.resolve(process.env.COLLECTOR_QA_OUTPUT) : fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-qa-'));
  fs.mkdirSync(output, { recursive: true });
  const profile = path.join(output, 'profile');
  const preferences = path.join(profile, 'Default', 'Preferences');
  fs.mkdirSync(path.dirname(preferences), { recursive: true });
  const prefs = fs.existsSync(preferences) ? JSON.parse(fs.readFileSync(preferences, 'utf8')) : {};
  prefs.download = { ...prefs.download, default_directory: path.join(output, 'downloads'), prompt_for_download: false };
  fs.writeFileSync(preferences, JSON.stringify(prefs));
  const errors = [];
  const pendingResponses = new Map();
  const controls = { allowProtected: false, protectedReferers: [], linkFail: true, staticPng: null, hasPending: (key) => pendingResponses.has(key), finishSlow: (key) => { const finish = pendingResponses.get(key); assert.ok(finish, `pending response ${key}`); finish(); } };
  const server = http.createServer((req, res) => {
    if (req.url === '/qa-static.avif') {
      const bytes = fs.readFileSync(path.join(root, 'tests/fixtures/still.avif'));
      res.writeHead(200, { 'Content-Type': 'image/avif', 'Content-Length': bytes.length }); res.end(bytes); return;
    }
    if (req.url.startsWith('/qa-static.png')) {
      const bytes = controls.staticPng || fs.readFileSync(path.join(root, 'icons/icon-128.png'));
      res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': bytes.length }); res.end(bytes); return;
    }
    if (req.url === '/qa-links-fail' && controls.linkFail) { res.writeHead(503, { 'Content-Type': 'text/html' }); res.end('<title>Temporary failure</title>Try again'); return; }
    if (req.url === '/qa-refresh-page') { res.setHeader('Content-Type', 'text/html'); res.end('<title>Refresh source</title><img src="/image-refresh.svg">'); return; }
    if (req.url === '/qa-slow-page') {
      res.writeHead(200, { 'Content-Type': 'text/html' }); res.write('<title>Slow collection page</title>');
      pendingResponses.set('p2-links', () => res.end('<img src="/image-stop.svg">')); res.once('close', () => pendingResponses.delete('p2-links')); return;
    }
    if (req.url.startsWith('/qa-slow.svg')) {
      const key = new URL(req.url, 'http://localhost').searchParams.get('key');
      const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10" fill="red"/></svg>');
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Content-Length': bytes.length });
      res.write(bytes.subarray(0, 30)); pendingResponses.set(key, () => res.end(bytes.subarray(30)));
      res.once('close', () => pendingResponses.delete(key));
    } else if (req.url === '/qa-protected') {
      controls.protectedReferers.push(req.headers.referer || '');
      const expected = `http://127.0.0.1:${server.address().port}/`;
      if (!controls.allowProtected || req.headers.referer !== expected) { res.writeHead(403); res.end('Forbidden'); }
      else { const bytes = fs.readFileSync(path.join(root, 'tests/fixtures/video/source.mp4')); res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Length': bytes.length }); res.end(bytes); }
    } else if (req.url === '/source.mp4' || req.url === '/source.mp4?second') {
      const bytes = fs.readFileSync(path.join(root, 'tests/fixtures/video/source.mp4'));
      res.setHeader('Content-Type', 'video/mp4'); res.setHeader('Content-Length', bytes.length); res.end(bytes);
    } else if (req.url.startsWith('/image-')) {
      const index = Number(req.url.match(/\d+/)?.[0] || 0);
      res.setHeader('Content-Type', 'image/svg+xml');
      res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="hsl(${index * 29} 25% 45%)"/><circle cx="400" cy="270" r="150" fill="#faf2dc"/><text x="260" y="510" font-size="60">Gallery ${index}</text></svg>`);
    } else {
      res.setHeader('Content-Type', 'text/html');
      res.end('<html><head><title>Gallery QA</title></head><body>' + Array.from({ length: 18 }, (_, i) => `<img src="/image-${i}.svg" width="160" height="120">`).join('') + '</body></html>');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  let context;
  let page;
  try {
    context = await chromium.launchPersistentContext(profile, {
      headless: true, channel: 'chromium', executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
      args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
      locale: 'en-US', viewport: { width: 400, height: 900 }, acceptDownloads: true,
      downloadsPath: path.join(output, 'downloads')
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    // Start the language-toggle journey in Chinese even on English CI hosts.
    // The English browser locale also verifies that the saved preference wins.
    await worker.evaluate(() => chrome.storage.local.set({ onboardingDismissed: true, language: 'zh' }));
    const source = await context.newPage(); await source.goto(`http://127.0.0.1:${server.address().port}`);
    page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { errors.push(error.message); console.error('PAGE ERROR:', error.message); });
    await page.goto(`chrome-extension://${id}/popup.html`);
    await page.waitForFunction(() => document.body.getAttribute('aria-busy') === 'false');
    assert.equal(await page.evaluate(() => state.language), 'zh', 'saved language overrides the browser locale');
    await source.bringToFront(); await page.evaluate(() => scanPage());
    await page.waitForFunction(() => state.images.length === 18 && !els.refresh.disabled);
    assert.equal(await page.locator('#imageGrid > article').count(), 18);
    console.log('PASS: real scanner populated 18 cards');
    if (process.env.COLLECTOR_QA_FOCUS === 'incremental') {
      await verifyIncrementalScan({ page, source, output });
      assert.deepEqual(errors, []);
      return;
    }
    if (['public', 'social', 'facebook', 'facebook-alternate'].includes(process.env.COLLECTOR_QA_FOCUS)) {
      await verifyPublicSamples({ page, context, output });
      return;
    }
    if (process.env.COLLECTOR_QA_FOCUS === 'p1-p2') {
      await verifyLibrarySafety({ page, output, fixtureBase: `http://127.0.0.1:${server.address().port}` });
      await verifyCollectionWorkflows({ page, context, output, controls, fixtureBase: `http://127.0.0.1:${server.address().port}` });
      assert.deepEqual(errors, []);
      return;
    }

    await verifyGallery({ page, output });

    // Test counts, selection outside filters, and actual worker download calls.
    // Measure the synchronous selection handler in one browser task. Background
    // metadata refreshes may legitimately replace a card between protocol calls.
    const selectionRetainsCard = await page.locator('#imageGrid .card-check').first().evaluate((checkbox) => {
      const card = checkbox.closest('article');
      checkbox.click();
      return card === document.querySelector('#imageGrid > article');
    });
    assert.equal(selectionRetainsCard, true, 'selection keeps existing resource nodes');
    await page.locator('#imageGrid .card-check').first().check();
    assert.equal(await page.locator('#selectAll').evaluate((node) => node.indeterminate), true);
    const selectedUrl = await page.evaluate(() => selectedImages()[0].url);
    await page.locator('#pageSearchToggle').click();
    await page.locator('#searchInput').fill('no-match-at-all');
    await page.waitForFunction(() => state.filtered.length === 0);
    assert.match(await page.locator('.wb-hidden-selection').innerText(), /1/);
    assert.equal(await page.locator('#downloadButton').isEnabled(), true);
    await page.evaluate(() => {
      window.qaDownloadCalls = [];
      const original = chrome.runtime.sendMessage.bind(chrome.runtime);
      chrome.runtime.sendMessage = (...args) => { if (['downloadImages', 'downloadZip'].includes(args[0]?.type)) window.qaDownloadCalls.push(args[0]); return original(...args); };
    });
    await page.locator('#downloadButton').click();
    await page.waitForFunction(() => window.qaDownloadCalls.length === 1 && !state.downloadSubmitting);
    assert.deepEqual(await page.evaluate(() => qaDownloadCalls[0].images.map((item) => item.url)), [selectedUrl]);
    await page.locator('.wb-selection-actions [data-action="clear"]').click();
    assert.equal(await page.locator('#downloadButton').isDisabled(), true);
    await page.locator('#searchInput').fill(''); await page.waitForFunction(() => state.filtered.length === 18);
    await page.locator('#imageGrid .card-check').first().check();
    await page.locator('[aria-controls="downloadSettingsPanel"]').click();
    await page.locator('#downloadSettingsPanel .settings-field select').first().selectOption('zip');
    await page.keyboard.press('Escape');
    assert.match(await page.locator('#downloadButton').innerText(), /ZIP/);
    await page.locator('#downloadButton').click();
    await page.waitForFunction(() => qaDownloadCalls.length === 2 && !state.downloadSubmitting);
    assert.equal(await page.evaluate(() => qaDownloadCalls[1].type), 'downloadZip');
    console.log('PASS: hidden selection and file/ZIP actions use the displayed range');

    // Preview interaction, trap, and restored keyboard position.
    const thumbnail = page.locator('#imageGrid .thumbnail-wrap').first();
    await thumbnail.focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('#previewModal').isVisible(), true);
    await page.waitForFunction(() => els.previewImage.naturalWidth > 0);
    await page.locator('#zoomIn').click();
    assert.ok(await page.locator('.preview-stage').evaluate((stage) => {
      const media = stage.querySelector('img');
      return stage.scrollWidth > stage.clientWidth && media.getBoundingClientRect().left >= stage.getBoundingClientRect().left - 1;
    }), 'zoomed media scrolls from its left edge');
    await page.locator('#zoomReset').click();
    assert.equal(await page.evaluate(() => state.previewZoom), 1);
    await page.locator('#togglePreviewDetails').click();
    assert.ok(await page.locator('#previewDetails').isVisible());
    await page.locator('#togglePreviewDetails').click();
    const previewCheck = page.locator('#previewSelect');
    assert.equal(await previewCheck.isChecked(), true);
    await page.keyboard.press('ArrowRight');
    assert.equal(await previewCheck.isChecked(), false);
    await previewCheck.check();
    assert.equal(await page.evaluate(() => state.selected.size), 2);
    await previewCheck.uncheck();
    await page.locator('#closePreview').focus(); await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'previewDownload');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#imageGrid .thumbnail-wrap').nth(1).evaluate((node) => node === document.activeElement), true);
    await thumbnail.focus(); await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.evaluate(() => state.previewIndex), 17);
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => state.previewIndex), 0);
    await page.keyboard.press('Escape');
    assert.equal(await thumbnail.evaluate((node) => node === document.activeElement), true);
    assert.equal(await page.evaluate(() => state.selected.size), 1);
    console.log('PASS: thumbnail keyboard preview, focus trap, and focus return');

    // Library uses real IndexedDB records produced by the scan.
    await page.locator('#libraryViewButton').click();
    await page.locator('#libraryScope').selectOption('all');
    await page.waitForFunction(() => state.libraryResults.length === 18);
    const libraryCardUrl = await page.locator('#libraryGrid .library-card').first().getAttribute('data-resource-url');
    const libraryCard = page.locator(`#libraryGrid .library-card[data-resource-url=${JSON.stringify(libraryCardUrl)}]`);
    await libraryCard.locator('.library-card-check').check();
    await page.locator('#librarySearchToggle').click();
    await page.locator('#librarySearch').fill('no-match-at-all');
    await page.waitForFunction(() => state.libraryResults.length === 0);
    assert.equal(await page.locator('#downloadButton').isEnabled(), true);
    assert.match(await page.locator('.wb-hidden-selection').innerText(), /1/);
    await page.locator('#clearLibraryViewFilters').click();
    await page.waitForFunction(() => state.libraryResults.length === 18);
    // Size sliders must also reset when clearing an empty filtered library.
    await page.evaluate(() => { applyLibraryMetricPreset('size-medium'); });
    await page.waitForFunction(() => state.libraryResults.length === 0);
    await page.locator('#clearLibraryViewFilters').click();
    await page.waitForFunction(() => state.libraryResults.length === 18);
    assert.equal(await page.locator('#libraryMinSizeRange').inputValue(), '0');
    await libraryCard.locator('.wb-card-edit > summary').click();
    const tag = libraryCard.locator('.tag-editor input'); await tag.fill('draft');
    await page.evaluate(() => refreshLibraryData());
    assert.equal(await tag.inputValue(), 'draft');
    assert.equal(await tag.evaluate((node) => node === document.activeElement), true);
    assert.equal(await libraryCard.locator('.wb-card-edit').evaluate((node) => node.open), true);
    await tag.fill('qa-tag'); await tag.press('Enter');
    await page.waitForFunction(() => [...state.libraryRecords.values()].some((item) => item.tags.includes('qa-tag')));
    await page.waitForTimeout(60);
    assert.equal(await tag.evaluate((node) => node === document.activeElement), true);
    assert.equal(await tag.inputValue(), '');
    assert.equal(await libraryCard.locator('.wb-card-edit').evaluate((node) => node.open), true);
    console.log('PASS: library hidden selection, complete filter reset, editor drafts/focus survive refresh');

    // Task tabs, history date headings, settings translation anchors.
    await page.locator('#taskViewButton').click();
    await page.waitForFunction(() => state.taskRecords.length >= 2);
    await page.locator('[data-task-filter="failed"]').click();
    await page.waitForFunction(() => state.taskTotal === 0);
    assert.equal(await page.locator('#taskList .task-item').count(), 0);
    await page.locator('[data-task-filter="completed"]').click();
    await page.waitForFunction(() => state.taskTotal >= 2 && state.taskRecords.every((item) => item.status === 'completed'));
    assert.ok(await page.locator('#taskList .task-item').count() >= 2);
    await page.locator('#historyViewButton').click();
    await page.waitForSelector('.wb-history-date');
    const recent = page.locator('#recentPreviews button').first();
    await recent.click();
    assert.ok(await page.locator('#previewModal').isVisible());
    await page.keyboard.press('Escape');
    assert.ok(await recent.evaluate((node) => node === document.activeElement));
    await page.locator('#settingsViewButton').click();
    await page.locator('#languageButton').click();
    assert.equal(await page.locator('[data-settings-card="rules"] h3').textContent(), 'Custom scan rules');
    assert.equal(await page.locator('[data-settings-card="sites"] h3').textContent(), 'Site adapters & auto archive');
    assert.equal(await page.locator('#workbenchDownload').isVisible(), false);
    console.log('PASS: task categories, dated history, stable settings labels');

    await page.locator('#pageViewButton').click();
    await page.locator('#pageViewButton').focus(); await page.keyboard.press('ArrowRight');
    assert.equal(await page.locator('#libraryView').isVisible(), true);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'libraryViewButton');
    await page.evaluate(() => switchView('page'));
    await page.evaluate(() => { document.querySelector('#pageView').scrollTop = 180; });
    const oldScroll = await page.locator('#pageView').evaluate((node) => node.scrollTop);
    await page.evaluate(() => { switchView('settings'); switchView('page'); });
    assert.equal(await page.locator('#pageView').evaluate((node) => node.scrollTop), oldScroll);
    await page.evaluate(() => {
      clearTimeout(state.dynamicScanTimer); state.dynamicScanTimer = null; state.dynamicScanPasses = 2; state.scanId += 1;
      window.qaOriginalImages = state.images;
      state.images = Array.from({ length: 1000 }, (_, index) => ({ ...qaOriginalImages[0], id: `qa-${index}`, url: qaOriginalImages[0].url + '?qa=' + index }));
      state.selected.clear(); state.pageRenderLimit = 120; applyFilters();
    });
    assert.equal(await page.locator('#imageGrid > article').count(), 120);
    await page.locator('#selectAll').check();
    assert.match(await page.locator('#downloadButton').innerText(), /1000/);
    await page.locator('#loadMoreImages').click();
    assert.equal(await page.locator('#imageGrid > article').count(), 240);
    await page.locator('#imageGrid .thumbnail-wrap').nth(239).click();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.activeElement === els.grid.children[240]?.querySelector('.thumbnail-wrap'));
    assert.equal(await page.locator('#imageGrid > article').count(), 360);
    await page.evaluate(() => { state.images = qaOriginalImages; state.selected.clear(); state.pageRenderLimit = 120; els.refresh.disabled = false; setLoading(false); updateScanStats(); updateScanStatus(); applyFilters(); document.querySelector('#pageView').scrollTop = 0; });
    console.log('PASS: keyboard tabs, view scroll restoration, 1000-result selection and batched rendering');

    // Mixed-media rendering uses the existing real MP4 fixture, without changing the scanner.
    await page.evaluate(() => {
      const first = state.images[0];
      state.images = [...state.images, { ...first, id: 'qa-video', name: '', alt: '动态图', url: new URL('/source.mp4', first.url).href, displayUrl: '', format: 'mp4', mime: 'video/mp4', videoSniffed: true, sniffKind: 'direct', width: 320, height: 240 }];
      applyFilters();
    });
    assert.equal(await page.locator('#imageGrid > article').count(), 19);
    await page.locator('#videoQuickFilter').click();
    assert.equal(await page.locator('#imageGrid > article').count(), 1);
    await page.locator('#imageGrid .thumbnail-wrap').click();
    await page.waitForFunction(() => els.previewVideo.readyState >= 2 && !els.previewVideo.hidden);
    assert.equal(await page.locator('#previewVideo').isVisible(), true);
    const zh = await page.evaluate(() => state.language === 'zh');
    const label = zh ? '视频' : 'Video';
    const action = zh ? '下载视频' : 'Download video';
    assert.equal(await page.locator('#previewTitle').innerText(), label);
    assert.equal(await page.locator('#previewAnimatedBadge').innerText(), label);
    assert.equal(await page.locator('#previewDownload').innerText(), action);
    assert.equal(await page.locator('#imageGrid .single-download').first().getAttribute('aria-label'), action);
    assert.equal(await page.locator('#inspectVideoQualities').count(), 0);
    assert.equal(await page.locator('#availableVideoQuality').isVisible(), true);
    const mixed = await page.evaluate(() => {
      const video = state.preview;
      const motion = { ...video, animated: true, url: video.url + '?second' };
      state.previewList = [video, motion, state.images[0]];
      state.previewIndex = 0;
      const read = () => [els.previewDownload.textContent, els.previewAnimatedBadge.hidden,
        document.querySelector('.video-quality').hidden, els.previewVideo.hidden];
      navigatePreview(1);
      const animation = read();
      navigatePreview(1);
      const photo = read();
      navigatePreview(1);
      return [animation, photo, read()];
    });
    assert.deepEqual(mixed, [
      [zh ? '下载动态图' : 'Download animated image', false, true, false],
      [zh ? '下载图片' : 'Download image', true, true, true],
      [action, false, false, false]
    ]);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { state.images = qaOriginalImages; clearAllFilters(); });
    await page.waitForFunction(() => state.filtered.length === 18);
    console.log('PASS: mixed image/video grid, video quick filter and real MP4 preview');

    await verifyReliability({ page, context, root, output, fixtureBase: `http://127.0.0.1:${server.address().port}`, controls });

    const pagination = await page.evaluate(async () => {
      const priorFailures = (await ImageCollectorDB.listDownloadsPage({ filter: 'failed' })).total;
      for (let index = 0; index < 73; index++) await ImageCollectorDB.saveDownload({ id: `history-${index}`, jobId: `history-${index}`, createdAt: 1000 + index, status: index < 3 ? 'failed' : 'completed', count: 1, failedItems: index < 3 ? [{ url: state.images[0].url, error: 'qa failure' }] : [] });
      const first = await ImageCollectorDB.listDownloadsPage({ filter: 'all', limit: 50 });
      const second = await ImageCollectorDB.listDownloadsPage({ filter: 'all', limit: 50, before: first.nextCursor });
      const failed = await ImageCollectorDB.listDownloadsPage({ filter: 'failed', limit: 50 });
      return { first: first.items.length, second: second.items.length, firstIds: first.items.map((item) => item.id), secondIds: second.items.map((item) => item.id), failed: failed.total, priorFailures, total: first.total };
    });
    assert.equal(pagination.first, 50);
    assert.equal(pagination.first + pagination.second, pagination.total);
    assert.equal(new Set([...pagination.firstIds, ...pagination.secondIds]).size, pagination.total);
    assert.equal(pagination.failed, pagination.priorFailures + 3);
    console.log('PASS: native IndexedDB task pagination includes old failures beyond 50 records');
    await page.evaluate(() => { changeTaskFilter('all'); switchView('tasks'); });
    await page.waitForFunction(() => state.taskRecords.length === 50 && state.taskNextCursor);
    const firstTaskIds = await page.evaluate(() => state.taskRecords.map((record) => record.id));
    await page.locator('#nextTaskPage').click();
    await page.waitForFunction(() => state.taskPageHistory.length === 1 && state.taskRecords.length < 50);
    const oldTaskIds = await page.evaluate(() => state.taskRecords.map((record) => record.id));
    assert.ok(oldTaskIds.includes('history-0'));
    await page.evaluate(async () => { await ImageCollectorDB.saveDownload({ id: 'qa-newest', status: 'completed', createdAt: Date.now() + 1000 }); await loadTasks(); });
    assert.deepEqual(await page.evaluate(() => state.taskRecords.map((record) => record.id)), oldTaskIds);
    await page.locator('#previousTaskPage').click();
    await page.waitForFunction(() => !state.taskPageHistory.length && state.taskRecords.some((record) => record.id === 'qa-newest'));
    assert.ok(firstTaskIds.length === 50);
    await page.locator('[data-task-filter="failed"]').click();
    await page.waitForFunction(() => state.taskRecords.some((record) => record.id === 'history-0') && state.taskFilter === 'failed');
    await page.evaluate(() => {
      window.qaReportId = null;
      const original = chrome.downloads.download.bind(chrome.downloads);
      chrome.downloads.download = async (request) => { const id = await original(request); if (request.filename.startsWith('image-collector-errors-')) window.qaReportId = id; return id; };
    });
    await page.locator('#exportFailureReport').click();
    const report = await waitForBrowser(page, async () => {
      if (!window.qaReportId) return false;
      const item = (await chrome.downloads.search({ id: qaReportId }))[0];
      return item?.state === 'complete' ? item : false;
    });
    const failureReport = JSON.parse(fs.readFileSync(report.filename, 'utf8'));
    for (const id of ['history-0', 'history-1', 'history-2']) assert.ok(failureReport.failures.some((item) => item.taskId === id));
    fs.copyFileSync(report.filename, path.join(output, 'verified-failure-report.json'));
    const oldCalls = await page.evaluate(() => qaDownloadCalls.length);
    await page.locator('#retryAllTasks').click();
    await page.waitForFunction((count) => qaDownloadCalls.slice(count).filter((call) => call.images.some((image) => image.url.endsWith('/image-0.svg'))).length >= 3, oldCalls);
    const retryCalls = await page.evaluate((count) => qaDownloadCalls.slice(count), oldCalls);
    assert.ok(retryCalls.filter((call) => call.images.some((image) => image.url.endsWith('/image-0.svg'))).length >= 3);
    console.log('PASS: task paging UI, stable older page on insertion, full-history report and retry all');


    await verifyLargeLibrary({ page, context, output, extensionId: id, fixtureBase: `http://127.0.0.1:${server.address().port}` });

    // Layout matrix across every view and supported mode.
    let layoutChecks = 0;
    for (const width of [320, 400, 600]) {
      await page.setViewportSize({ width, height: 900 });
      for (const language of ['zh', 'en']) for (const theme of ['light', 'dark']) {
        await page.evaluate(({ language, theme }) => { state.language = language; state.themeMode = theme; applyAppearance(); applyLanguage(); }, { language, theme });
        for (const view of ['page', 'library', 'tasks', 'history', 'settings']) {
          await page.evaluate((view) => switchView(view), view);
          await page.waitForTimeout(60);
          const bounds = await page.evaluate(() => {
            const view = document.querySelector('.app-shell > section:not([hidden]), #pageView:not([hidden])');
            const footer = document.querySelector('#workbenchDownload');
            return { width: innerWidth, scroll: document.documentElement.scrollWidth, footerBottom: footer.hidden ? 0 : footer.getBoundingClientRect().bottom, footerHeight: footer.hidden ? 0 : footer.getBoundingClientRect().height, viewWidth: view?.clientWidth, viewScrollWidth: view?.scrollWidth };
          });
          assert.ok(bounds.scroll <= width, JSON.stringify({ view, language, theme, bounds }));
          assert.ok(bounds.footerBottom <= 900, 'footer stays on screen');
          assert.ok(bounds.viewScrollWidth <= bounds.viewWidth + 1, JSON.stringify({ view, language, theme, bounds }));
          assert.equal(await page.locator('.view-tab.active').count(), 1);
          assert.equal(await page.locator('.view-tab.active').getAttribute('aria-controls'), view === 'tasks' ? 'taskView' : view + 'View');
          layoutChecks++;
        }
      }
    }
    for (const width of [320, 400]) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => { state.gridSize = 'standard'; state.view = 'page'; switchView('page'); updateWorkbench(); });
      const columns = await page.locator('#imageGrid').evaluate((node) => getComputedStyle(node).gridTemplateColumns.split(' ').length);
      assert.equal(columns, 2, `standard grid at ${width}px`);
    }
    await page.evaluate(() => { state.compactMode = true; applyAppearance(); applyBrowserTextScale(1.5); state.language = 'en'; applyLanguage(); });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator('#pageToolsToggle').click();
    await page.locator('[data-grid-control] select').first().selectOption('large');
    assert.equal(await worker.evaluate(async () => (await chrome.storage.local.get('gridSize')).gridSize), 'large');
    for (const theme of ['light', 'dark']) {
      await page.evaluate((theme) => { state.themeMode = theme; applyAppearance(); }, theme);
      const contrast = await page.locator('#downloadButton').evaluate((node) => {
        const luminance = (color) => {
          const rgb = color.match(/[\d.]+/g).slice(0, 3).map(Number).map((n) => n / 255).map((n) => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
          return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
        };
        const style = getComputedStyle(node); const foreground = luminance(style.color); const background = luminance(style.backgroundColor);
        return (Math.max(foreground, background) + .05) / (Math.min(foreground, background) + .05);
      });
      assert.ok(contrast >= 4.5, `${theme} primary action contrast ${contrast}`);
      assert.equal(await page.locator('#sortSelect').evaluate((node) => getComputedStyle(node).backgroundRepeat), 'no-repeat');
    }
    console.log(`PASS: ${layoutChecks} layout combinations, two-column defaults, enlarged text, compact/reduced motion grid persistence and primary-action contrast`);

    await verifyLibrarySafety({ page, output, fixtureBase: `http://127.0.0.1:${server.address().port}` });
    await verifyCollectionWorkflows({ page, context, output, controls, fixtureBase: `http://127.0.0.1:${server.address().port}` });
    await verifyUIContract({ page, source, output });
    await verifyAgentsFollowup({ page, context, output });
    await verifyInteractionRecovery({ page, output });

    // Capture the main result and settings views for visual review.
    await page.setViewportSize({ width: 400, height: 900 });
    await page.evaluate(() => { state.language = 'zh'; state.themeMode = 'light'; state.gridSize = 'standard'; state.compactMode = false; state.selected.clear(); applyAppearance(); applyBrowserTextScale(1); applyLanguage(); updateScanStats(); updateScanStatus(); switchView('page'); render(); document.querySelector('#toast').classList.remove('show'); document.querySelector('#downloadProgress').hidden = true; });
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(output, 'current-page.png') });
    await page.locator('#settingsViewButton').click();
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(output, 'settings.png') });
    await page.evaluate(() => { state.themeMode = 'dark'; applyAppearance(); switchView('page'); });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(output, 'current-page-dark.png') });
    await verifyIncrementalScan({ page, source, output });
    assert.deepEqual(errors, [], 'no uncaught extension errors');
    console.log(`Artifacts: ${output}`);
  } catch (error) {
    if (page) { await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {}); console.error('Failure artifacts:', output); }
    throw error;
  } finally {
    if (context) await context.close();
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });

async function verifyGallery({ page, output }) {
  const area = page.locator('#imageGrid');
  const first = area.locator('.thumbnail-wrap').first();
  const flowLayout = async () => {
    await page.waitForFunction(() => [...els.grid.children].every((card) => card.style.getPropertyValue('--media-rows')));
    const boxes = await area.locator('article').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().toJSON()));
    for (const [index, a] of boxes.entries()) {
      for (const b of boxes.slice(index + 1)) {
        assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, 'gallery cards do not overlap');
      }
    }
  };
  await flowLayout();
  const original = await first.boundingBox();
  assert.ok(original.width > original.height, 'landscape fixture preserves its aspect ratio');
  assert.equal(await area.locator('.card-name').first().isVisible(), false);
  await page.locator('#pageLayout').click();
  const square = await first.boundingBox();
  assert.ok(Math.abs(square.width - square.height) < 1, 'square mode');
  await page.locator('#pageToolsToggle').click();
  await page.locator('#pageTools [data-gallery-info]').check();
  assert.ok(await area.locator('.card-name').first().isVisible());
  await waitForBrowser(page, async () => {
    const options = await chrome.storage.local.get(['galleryLayout', 'galleryInfo']);
    return options.galleryLayout === 'square' && options.galleryInfo;
  });
  await page.locator('#pageTools [data-gallery-info]').uncheck();
  await page.locator('#pageToolsToggle').click();
  await page.locator('#pageLayout').click();
  await page.keyboard.press('/');
  assert.equal(await page.evaluate(() => document.activeElement === els.searchInput), true);
  await page.locator('#pageSearchToggle').click();
  await page.locator('#captureToggle').click();
  assert.ok(await page.locator('#multiPagePanel').isVisible());
  assert.ok(await page.locator('#linkImportPanel').isVisible());
  await page.locator('#captureToggle').click();
  const settings = page.locator('[aria-controls="downloadSettingsPanel"]');
  await settings.click();
  assert.ok(await page.locator('#outputSummary').isVisible());
  await page.keyboard.press('Escape');
  assert.ok(await settings.evaluate((node) => node === document.activeElement));
  const filters = page.locator('#openPageFilters');
  const top = (await first.boundingBox()).y;
  await filters.click();
  assert.equal((await first.boundingBox()).y, top);
  assert.ok(await page.locator('#aspectVisualTabs').isVisible());
  assert.equal(await page.locator('#filterPreset').isVisible(), false);
  await page.locator('#filterPanel summary').click();
  assert.ok(await page.locator('#filterPreset').isVisible());
  await page.keyboard.press('Escape');
  assert.ok(await filters.evaluate((node) => node === document.activeElement));
  await flowLayout();
  await page.screenshot({ path: path.join(output, 'gallery.png') });
  console.log('PASS: masonry, square mode, metadata, saved preferences, search shortcut and expandable controls');
}

async function verifyIncrementalScan({ page, source, output }) {
  await source.bringToFront();
  await source.evaluate(() => {
    document.body.innerHTML = '<picture><source data-lazy-srcset="/image-100.svg 1x, /image-200.svg 2x"><img class="post" src="/image-1.svg"></picture>' +
      '<img data-hires="/image-3.svg"><div data-bg="/image-4.svg"></div><iframe srcdoc=\'<img src="/image-5.svg">\'></iframe>';
  });
  await source.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.images.length === 1);
  await page.evaluate(async () => {
    switchView('page');
    state.autoScroll = false; state.tabScope = 'current'; state.scanLimit = 2;
    state.scanRules = normalizeScanRules({}); state.siteAdapters = [];
    await scanPage();
    clearTimeout(state.dynamicScanTimer); state.dynamicScanTimer = null;
    state.selected.add(state.images[0].id); render();
  });
  const selected = await page.evaluate(() => selectedImages()[0].url);
  await page.locator('#continueScan').click();
  await page.waitForFunction(() => !els.refresh.disabled && state.images.some((item) => item.url.endsWith('/image-4.svg')));
  const matches = await page.evaluate(() => state.images.map((item) => new URL(item.url).pathname).sort());
  assert.deepEqual(matches, ['/image-200.svg', '/image-3.svg', '/image-4.svg', '/image-5.svg']);
  assert.equal(await page.evaluate(() => selectedImages()[0].url), selected);
  await page.locator('[data-quick="large"]').click();
  assert.equal(await page.evaluate(() => state.filtered.length), 0);
  await page.locator('[data-quick="large"]').click();
  await page.evaluate(() => openPreviewFromList(state.images.find((image) => image.url.endsWith('/image-200.svg'))));
  await page.locator('#togglePreviewDetails').click();
  const candidate = page.locator('#previewCandidateChoice');
  await candidate.selectOption({ index: 1 });
  await page.waitForFunction(() => els.previewImage.src === state.preview.preferredUrl);
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const url = new URL('/source.mp4', state.images[0].url).href;
    openPreviewFromList({ url, format: 'mp4', sniffKind: 'direct', videoMedia: true, candidateUrls: [url, url + '?second', url + '?label=audio'] });
  });
  await page.locator('#togglePreviewDetails').click();
  assert.equal(await candidate.isVisible(), false);
  const qualities = page.locator('#availableVideoQuality');
  assert.equal(await qualities.locator('option').count(), 2);
  await qualities.selectOption({ index: 1 });
  await page.waitForFunction(() => state.preview.preferredUrl.endsWith('?second') && els.previewVideo.currentSrc === state.preview.preferredUrl && els.previewVideo.videoWidth > 0);
  await page.keyboard.press('Escape');
  if (!await page.locator('#editActiveSite').isVisible()) await page.locator('#captureToggle').click();
  await page.locator('#editActiveSite').click();
  await page.locator('#adapterSelector').fill('.post');
  await page.locator('#previewSite').click();
  await page.waitForFunction(() => document.querySelector('#siteResult').textContent.includes('image-200.svg'));
  assert.doesNotMatch(await page.locator('#siteResult').innerText(), /image-(1|5)\.svg/);
  assert.equal(await page.evaluate(() => state.siteAdapters.length), 0);
  await page.screenshot({ path: path.join(output, 'site-preview.png') });
  console.log('PASS: lazy picture, iframe, CSS, incremental cap, retained selection, quick filter, candidate choice and rule preview');
}
