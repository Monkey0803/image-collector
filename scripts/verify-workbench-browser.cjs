// Real unpacked-extension QA in an isolated Chromium profile. No account/site data.
// PLAYWRIGHT_MODULE and CHROMIUM_EXECUTABLE optionally select an existing runtime.
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const root = path.resolve(__dirname, '..');

(async () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-qa-'));
  const profile = path.join(output, 'profile');
  const errors = [];
  const server = http.createServer((req, res) => {
    if (req.url === '/source.mp4') {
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
      headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE || undefined,
      args: [`--disable-extensions-except=${root}`, `--load-extension=${root}`],
      viewport: { width: 400, height: 900 }, acceptDownloads: true,
      downloadsPath: path.join(output, 'downloads')
    });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const id = new URL(worker.url()).host;
    await worker.evaluate(() => chrome.storage.local.set({ onboardingDismissed: true }));
    const source = await context.newPage(); await source.goto(`http://127.0.0.1:${server.address().port}`);
    page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.on('pageerror', (error) => { errors.push(error.message); console.error('PAGE ERROR:', error.message); });
    await page.goto(`chrome-extension://${id}/popup.html`);
    await page.waitForFunction(() => document.body.getAttribute('aria-busy') === 'false');
    await source.bringToFront(); await page.evaluate(() => scanPage());
    await page.waitForFunction(() => state.images.length === 18 && !els.refresh.disabled);
    assert.equal(await page.locator('#imageGrid > article').count(), 18);
    console.log('PASS: real scanner populated 18 cards');

    // Test counts, selection outside filters, and actual worker download calls.
    await page.locator('#imageGrid .card-check').first().check();
    assert.equal(await page.locator('#selectAll').evaluate((node) => node.indeterminate), true);
    const selectedUrl = await page.evaluate(() => selectedImages()[0].url);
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
    await page.locator('.wb-download-controls select').selectOption('zip');
    await page.locator('#downloadButton').click();
    await page.waitForFunction(() => qaDownloadCalls.length === 2 && !state.downloadSubmitting);
    assert.equal(await page.evaluate(() => qaDownloadCalls[1].type), 'downloadZip');
    console.log('PASS: hidden selection and file/ZIP actions use the displayed range');

    // Preview interaction, trap, and restored keyboard position.
    const thumbnail = page.locator('#imageGrid .thumbnail-wrap').first();
    await thumbnail.focus(); await page.keyboard.press('Enter');
    assert.equal(await page.locator('#previewModal').isVisible(), true);
    await page.locator('#closePreview').focus(); await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'previewDownload');
    await page.keyboard.press('Escape');
    assert.equal(await thumbnail.evaluate((node) => node === document.activeElement), true);
    assert.equal(await page.evaluate(() => state.selected.size), 1);
    console.log('PASS: thumbnail keyboard preview, focus trap, and focus return');

    // Library uses real IndexedDB records produced by the scan.
    await page.locator('#libraryViewButton').click();
    await page.locator('#libraryScope').selectOption('all');
    await page.waitForFunction(() => state.libraryResults.length === 18);
    const libraryCard = page.locator('#libraryGrid .library-card').first();
    await libraryCard.locator('.library-card-check').check();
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
    assert.equal(await page.locator('#taskList .task-item').count(), 0);
    await page.locator('[data-task-filter="completed"]').click();
    assert.ok(await page.locator('#taskList .task-item').count() >= 2);
    await page.locator('#historyViewButton').click();
    await page.waitForSelector('.wb-history-date');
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
    await page.evaluate(() => { state.images = qaOriginalImages; state.selected.clear(); state.pageRenderLimit = 120; els.refresh.disabled = false; setLoading(false); updateScanStats(); updateScanStatus(); applyFilters(); document.querySelector('#pageView').scrollTop = 0; });
    console.log('PASS: keyboard tabs, view scroll restoration, 1000-result selection and batched rendering');

    // Mixed-media rendering uses the existing real MP4 fixture, without changing the scanner.
    await page.evaluate(() => {
      const first = state.images[0];
      state.images = [...state.images, { ...first, id: 'qa-video', url: new URL('/source.mp4', first.url).href, displayUrl: '', format: 'mp4', mime: 'video/mp4', videoSniffed: true, sniffKind: 'direct', width: 320, height: 240 }];
      applyFilters();
    });
    assert.equal(await page.locator('#imageGrid > article').count(), 19);
    await page.locator('#videoQuickFilter').click();
    assert.equal(await page.locator('#imageGrid > article').count(), 1);
    await page.locator('#imageGrid .thumbnail-wrap').click();
    await page.waitForFunction(() => els.previewVideo.readyState >= 2 && !els.previewVideo.hidden);
    assert.equal(await page.locator('#previewVideo').isVisible(), true);
    await page.keyboard.press('Escape');
    await page.evaluate(() => { state.images = qaOriginalImages; clearAllFilters(); });
    await page.waitForFunction(() => state.filtered.length === 18);
    console.log('PASS: mixed image/video grid, video quick filter and real MP4 preview');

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
    assert.deepEqual(errors, [], 'no uncaught extension errors');
    console.log(`Artifacts: ${output}`);
  } catch (error) {
    if (page) { await page.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {}); console.error('Failure artifacts:', output); }
    throw error;
  } finally {
    if (context) await context.close();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
})().catch((error) => { console.error(error); process.exitCode = 1; });
