const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function verifyUIContract({ page, source, output }) {
  const views = ['page', 'library', 'history', 'tasks', 'settings'];
  const measurements = { layouts: 0, stressLayouts: 0, dialogs: 0, themes: [] };
  // Reuse actual scanner fixtures for both acceptance and screenshots.
  await source.bringToFront();
  await page.evaluate(() => { state.format = 'all'; state.source = 'all'; state.searchQuery = ''; state.selected.clear(); });
  await page.evaluate(() => scanPage());
  await page.waitForFunction(() => state.images.length >= 18 && !els.refresh.disabled);
  await page.evaluate(() => { window.uiFixture = { ...state.images[0], name: 'Long media title '.repeat(12), candidateUrls: [] }; });

  async function assertLayout(label) {
    const bounds = await page.evaluate(() => {
      const panel = document.querySelector('[role="tabpanel"]:not([hidden])');
      const footer = document.querySelector('#workbenchDownload');
      const rect = panel.getBoundingClientRect();
      const actions = [...document.querySelectorAll('.topbar button')].filter((n) => n.getClientRects().length);
      return { width: innerWidth, height: innerHeight, scroll: document.documentElement.scrollWidth,
        panelWidth: panel.clientWidth, panelScroll: panel.scrollWidth, panelHeight: rect.height,
        panelBottom: rect.bottom, footerTop: footer.hidden ? innerHeight : footer.getBoundingClientRect().top,
        footerBottom: footer.hidden ? 0 : footer.getBoundingClientRect().bottom,
        clippedButtons: actions.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.id) };
    });
    assert.ok(bounds.scroll <= bounds.width, `${label}: page overflow ${JSON.stringify(bounds)}`);
    assert.ok(bounds.panelScroll <= bounds.panelWidth + 1, `${label}: panel overflow ${JSON.stringify(bounds)}`);
    assert.ok(bounds.panelHeight >= 36 && bounds.panelBottom <= bounds.footerTop + 1, `${label}: content/footer overlap ${JSON.stringify(bounds)}`);
    assert.ok(bounds.footerBottom <= bounds.height + 1, `${label}: footer off screen`);
    assert.deepEqual(bounds.clippedButtons, [], `${label}: clipped header action`);
  }
  for (const width of [320, 360, 400, 540, 600]) for (const height of [480, 900]) {
    await page.setViewportSize({ width, height });
    for (const language of ['zh', 'en']) for (const theme of ['light', 'dark']) {
      await page.evaluate(({ language, theme }) => { state.language = language; state.themeMode = theme; state.compactMode = false; state.gridSize = 'standard'; applyAppearance(); applyBrowserTextScale(1); applyLanguage(); }, { language, theme });
      for (const view of views) {
        await page.evaluate((view) => switchView(view), view);
        await assertLayout(`${width}x${height}/${language}/${theme}/${view}`);
        measurements.layouts++;
      }
    }
  }
  for (const width of [320, 600]) for (const scale of [1, 1.5, 2]) for (const compact of [false, true]) for (const grid of ['small', 'standard', 'large']) {
    await page.setViewportSize({ width, height: 480 });
    await page.evaluate(({ scale, compact, grid }) => { state.language = 'en'; state.compactMode = compact; state.gridSize = grid; applyAppearance(); applyLanguage(); applyBrowserTextScale(scale); updateWorkbench(); }, { scale, compact, grid });
    for (const view of views) {
      await page.evaluate((view) => switchView(view), view);
      // Reveal nested form layouts as well as collapsed overview states.
      await page.evaluate(() => { if (state.view === 'settings') document.querySelectorAll('#settingsView details').forEach((n) => { n.open = true; }); });
      await assertLayout(`stress/${width}/${scale}/${compact}/${grid}/${view}`);
      measurements.stressLayouts++;
    }
  }
  for (const width of [320, 600]) for (const scale of [1, 2]) {
    await page.setViewportSize({ width, height: 480 });
    await page.evaluate((scale) => { switchView('page'); applyBrowserTextScale(scale); }, scale);
    for (const selector of ['#openPageFilters', '[aria-controls="downloadSettingsPanel"]']) {
      const trigger = page.locator(selector);
      await trigger.click();
      const panel = page.locator('.gallery-section:visible');
      await panel.locator('summary').first().click();
      const bounds = await page.locator('#galleryBody').evaluate((body) => {
        const dialog = body.parentElement.getBoundingClientRect();
        return { overflow: body.scrollWidth - body.clientWidth, top: dialog.top, bottom: dialog.bottom };
      });
      assert.ok(bounds.overflow <= 1 && bounds.top >= 11 && bounds.bottom <= 469,
        `gallery sheet ${selector} ${width} / ${scale} ${JSON.stringify(bounds)}`);
      assert.ok(await page.locator('#pageView').evaluate((node) => node.inert));
      await page.keyboard.press('Escape');
      assert.ok(await trigger.evaluate((node) => node === document.activeElement));
    }
  }
  await page.evaluate(() => { state.themeMode = 'auto'; });
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate(() => applyAppearance());
    assert.equal(await page.locator('html').getAttribute('data-theme'), scheme);
    measurements.themes.push(scheme);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(await page.locator('.spinner').first().evaluate((node) => getComputedStyle(node).animationName), 'none');

  for (const width of [320, 600]) for (const scale of [1, 2]) {
    await page.setViewportSize({ width, height: 480 });
    await page.evaluate((scale) => { state.language = 'en'; state.compactMode = false; state.gridSize = 'standard'; applyAppearance(); applyLanguage(); applyBrowserTextScale(scale); switchView('page'); document.querySelector('#pageView').scrollTop = 0; document.querySelector('#openPageFilters').focus(); openPreview(window.uiFixture); }, scale);
    const modal = page.locator('.preview-dialog');
    const box = await modal.boundingBox();
    assert.ok(box.x >= 11 && box.y >= 11 && box.y + box.height <= 469, `preview bounds ${JSON.stringify(box)}`);
    assert.ok(Math.abs(box.x + box.width / 2 - width / 2) < 1, 'preview horizontally centered');
    assert.ok(Math.abs(box.y + box.height / 2 - 240) < 1, 'preview vertically centered');
    assert.equal(await page.locator('#pageView').evaluate((node) => node.inert), true);
    await page.evaluate(() => { document.querySelector('#previewDetails').closest('details').open = true; });
    // Expanding metadata may grow/recenter the dialog. Measure both boundaries
    // in the same layout snapshot rather than comparing against the closed box.
    const expanded = await modal.evaluate((node) => ({
      dialog: node.getBoundingClientRect().toJSON(),
      footer: node.querySelector('.preview-footer').getBoundingClientRect().toJSON()
    }));
    const footer = expanded.footer;
    assert.ok(expanded.dialog.y >= 11 && expanded.dialog.bottom <= 469, `expanded preview bounds ${JSON.stringify(expanded)}`);
    assert.ok(footer.bottom <= expanded.dialog.bottom + 1, `preview actions remain in expanded dialog ${JSON.stringify(expanded)}`);
    await page.evaluate(() => { showToast('An operation completed'); });
    await page.waitForTimeout(220);
    const toastBox = await page.locator('#toast').boundingBox();
    assert.ok(toastBox.y + toastBox.height <= footer.y, 'toast avoids preview actions');
    // Nested input dialog keeps both the page and underlying preview inert.
    await page.evaluate(() => { window.uiDialogResult = null; void openBatchActionDialog('tag', 2).then((value) => { window.uiDialogResult = value; }); });
    await page.locator('#batchActionTagInput').fill('preserved draft');
    await page.locator('.batch-action-backdrop').click({ position: { x: 1, y: 1 }, force: true });
    assert.equal(await page.locator('#batchActionModal').isVisible(), true, 'backdrop cannot discard input');
    assert.equal(await page.locator('#batchActionTagInput').inputValue(), 'preserved draft');
    assert.equal(await page.locator('#previewModal').evaluate((node) => node.inert), true);
    await page.locator('#batchActionClose').focus(); await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'batchActionConfirm');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#previewModal').isVisible(), true, 'Escape closes only top dialog');
    assert.equal(await page.locator('#previewModal').evaluate((node) => node.inert), false);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#pageView').evaluate((node) => node.inert), false);
    await page.evaluate(() => { void confirmUIAction('Delete these resources?'); });
    await page.waitForFunction(() => document.activeElement.id === 'batchActionCancel');
    assert.equal(await page.locator('#batchActionConfirm').evaluate((n) => n.classList.contains('danger')), true);
    await page.keyboard.press('Escape');
    if (width === 320 && scale === 2) {
      await page.evaluate(() => openPreview(window.uiFixture));
      await page.screenshot({ path: path.join(output, 'ui-preview-320-text-200.png') });
      await page.evaluate(() => closePreview());
    }
    measurements.dialogs++;
  }
  // Real form validation, successful submit, and cancellation all use the shared implementation.
  await page.evaluate(() => { void promptUIValue('Name').then((value) => { window.uiPromptResult = value; }); });
  await page.locator('#batchActionConfirm').click();
  assert.equal(await page.locator('#batchActionTagInput').getAttribute('aria-invalid'), 'true');
  await page.locator('#batchActionTagInput').fill('QA preset');
  await page.locator('#batchActionConfirm').click();
  await page.waitForFunction(() => window.uiPromptResult === 'QA preset');
  // An actual collection-creation storage error must preserve the name for retry.
  await page.evaluate(() => {
    window.uiOriginalCreateCollection = ImageCollectorDB.createCollection;
    window.uiCreateAttempts = 0;
    ImageCollectorDB.createCollection = async (...args) => {
      if (++window.uiCreateAttempts === 1) throw new Error('Injected IndexedDB failure');
      return window.uiOriginalCreateCollection(...args);
    };
    void createNewCollection();
  });
  await page.locator('#batchActionTagInput').fill('Retained collection name');
  await page.locator('#batchActionConfirm').click();
  await page.waitForFunction(() => !els.batchActionError.hidden && !batchDialogSubmitting);
  assert.equal(await page.locator('#batchActionTagInput').inputValue(), 'Retained collection name');
  assert.equal(await page.locator('#batchActionModal').isVisible(), true);
  await page.locator('#batchActionConfirm').click();
  await page.waitForFunction(() => els.batchActionModal.hidden);
  assert.equal(await page.evaluate(() => window.uiCreateAttempts), 2);
  await page.evaluate(() => { ImageCollectorDB.createCollection = window.uiOriginalCreateCollection; state.libraryCollection = ''; });

  // The download action cannot overlap the editable controls in a library card.
  await page.evaluate(() => { switchView('library'); });
  const libraryCard = page.locator('#libraryGrid .library-card').first();
  await libraryCard.locator('.wb-card-edit').evaluate((node) => { node.open = true; });
  const libraryDownload = await libraryCard.locator('.single-download').boundingBox();
  const editor = await libraryCard.locator('.tag-editor').boundingBox();
  assert.ok(libraryDownload.y + libraryDownload.height <= editor.y, 'download stays above the tag editor');

  await page.setViewportSize({ width: 400, height: 900 });
  await page.evaluate(() => { state.language = 'zh'; state.themeMode = 'light'; state.compactMode = false; state.gridSize = 'standard'; applyAppearance(); applyBrowserTextScale(1); applyLanguage(); updateScanStats(); updateScanStatus(); render(); switchView('page'); });
  await page.evaluate(() => { showToast('Downloads remain reachable'); });
  await page.waitForTimeout(220);
  const toast = await page.locator('#toast').boundingBox(); const download = await page.locator('#workbenchDownload').boundingBox();
  assert.ok(toast.y + toast.height <= download.y - 11, 'toast avoids download footer');

  // Menu placement at narrow width, including a trigger near the lower edge.
  await page.evaluate(() => {
    switchView('library');
    const details = document.querySelector('.tool-group');
    for (let parent = details.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DETAILS') parent.open = true;
    details.open = true; details.querySelector('summary').scrollIntoView({ block: 'end' }); positionToolMenu(details);
  });
  const menu = page.locator('.tool-group[open] .tool-group-content').first();
  const menuBox = await menu.boundingBox();
  assert.ok(menuBox.x >= 7 && menuBox.x + menuBox.width <= 393 && menuBox.y >= 7 && menuBox.y + menuBox.height <= 893, `menu avoids edges ${JSON.stringify(menuBox)}`);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.tool-group[open]').count(), 0);

  // Capture actual populated views and failure presentation in both palettes.
  for (const theme of ['light', 'dark']) {
    await page.evaluate((theme) => { state.themeMode = theme; applyAppearance(); els.toast.classList.remove('show'); }, theme);
    for (const view of views) {
      await page.evaluate((view) => { switchView(view); document.querySelector('[role="tabpanel"]:not([hidden])').scrollTop = 0; }, view);
      await page.screenshot({ path: path.join(output, `ui-${view}-${theme}.png`) });
    }
    await page.evaluate(() => { switchView('page'); openPreview(window.uiFixture); previewLoadToken += 1; showPreviewError('The source media could not be loaded. Retry or open its source.'); });
    await page.screenshot({ path: path.join(output, `ui-preview-error-${theme}.png`) });
    await page.evaluate(() => closePreview());
  }
  fs.writeFileSync(path.join(output, 'ui-contract-results.json'), JSON.stringify(measurements, null, 2));
  console.log(`PASS: UI contract ${JSON.stringify(measurements)}, theme switching, focus/inert, nested dialogs, form validation, menu and toast avoidance`);
}
module.exports = { verifyUIContract };
