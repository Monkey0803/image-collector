const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

async function verifyInteractionRecovery({ page, output }) {
  const passed = [];
  await page.setViewportSize({ width: 400, height: 900 });
  await page.evaluate(async () => {
    window.interactionOriginalConfig = { ...syncConfigurationPayload(), syncSettings: state.syncSettings };
    state.language = 'en'; state.compactMode = false; applyBrowserTextScale(1); applyLanguage(); applyAppearance();
    state.selected.clear(); state.librarySelected.clear(); state.libraryScope = 'all'; state.librarySearch = '';
    window.interactionFavorite = toggleFavorite; window.interactionDownload = downloadImages;
    window.interactionActions = [];
    toggleFavorite = async (image) => { interactionActions.push(['favorite', image.url]); };
    downloadImages = async (images) => { interactionActions.push(['download', images[0].url]); };
    await refreshLibraryData(); switchView('page'); render();
  });
  for (const [view, grid] of [['page', '#imageGrid'], ['library', '#libraryGrid']]) {
    await page.evaluate((view) => switchView(view), view);
    const card = page.locator(`${grid} > article`).first();
    await card.waitFor();
    const url = await card.getAttribute('data-resource-url');
    for (const [selector, action] of [['.card-favorite, .library-favorite', 'favorite'], ['.single-download', 'download']]) {
      for (const key of ['Enter', 'Space']) {
        await card.locator(selector).focus(); await page.keyboard.press(key);
        const result = await page.evaluate(() => ({ action: interactionActions.pop(), count: interactionActions.length, selected: state.selected.size + state.librarySelected.size }));
        assert.deepEqual(result, { action: [action, url], count: 0, selected: 0 }, `${view} nested ${action} ${key}`);
      }
    }
    await card.focus(); await page.keyboard.press('Enter');
    assert.equal(await card.locator('input[type=checkbox]').isChecked(), true);
    await card.focus(); await page.keyboard.press('Space');
    assert.equal(await card.locator('input[type=checkbox]').isChecked(), false);
    await card.locator('input[type=checkbox]').focus(); await page.keyboard.press('Space');
    assert.equal(await card.locator('input[type=checkbox]').isChecked(), true);
    await card.locator('input[type=checkbox]').press('Space');
    assert.equal(await card.locator('input[type=checkbox]').isChecked(), false);
  }
  await page.evaluate(() => { toggleFavorite = interactionFavorite; downloadImages = interactionDownload; });
  passed.push('page/library card, favorite, download and checkbox keyboard actions remain independent');

  // A failed import retains both the saved configuration and every rendered control.
  await page.evaluate(() => {
    switchView('settings');
    const card = document.querySelector('[data-settings-card="migration"]');
    for (let node = card; node; node = node.parentElement) if (node.tagName === 'DETAILS') node.open = true;
    card.scrollIntoView({ block: 'center' });
    window.interactionStorageSet = chrome.storage.local.set.bind(chrome.storage.local);
    window.interactionImportBefore = { limit: state.scanLimit, theme: state.themeMode, field: els.scanLimit.value, themeField: els.themeMode.value, appearance: document.documentElement.dataset.theme };
    window.interactionImportLimit = state.scanLimit === 1000 ? 200 : 1000;
    chrome.storage.local.set = async (values) => { if (values.scanLimit === interactionImportLimit) throw new Error('injected local write failure'); return interactionStorageSet(values); };
  });
  const payload = await page.evaluate(() => ({ version: 2, settings: { ...syncConfigurationPayload(), scanLimit: interactionImportLimit, themeMode: state.themeMode === 'dark' ? 'light' : 'dark' } }));
  const importFile = page.locator('#importScanConfigFile');
  await importFile.setInputFiles({ name: 'settings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(payload)) });
  const notice = page.locator('[data-settings-card="migration"] .form-notice');
  await notice.waitFor();
  assert.deepEqual(await page.evaluate(() => ({ limit: state.scanLimit, theme: state.themeMode, field: els.scanLimit.value, themeField: els.themeMode.value, appearance: document.documentElement.dataset.theme })), await page.evaluate(() => interactionImportBefore));
  assert.notEqual(await page.evaluate(async () => (await chrome.storage.local.get('scanLimit')).scanLimit), payload.settings.scanLimit);
  await page.evaluate(() => { chrome.storage.local.set = interactionStorageSet; });
  await notice.locator('button').click();
  await page.waitForFunction((limit) => state.scanLimit === limit && els.scanLimit.value === String(limit), payload.settings.scanLimit);
  assert.equal(await page.evaluate(async () => (await chrome.storage.local.get('scanLimit')).scanLimit), payload.settings.scanLimit);
  assert.equal(await notice.count(), 0);
  await importFile.setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{invalid') });
  await notice.waitFor();
  assert.match(await notice.innerText(), /import/i);
  await page.screenshot({ path: path.join(output, 'import-recovery.png') });
  await page.evaluate(async () => { await importScanConfiguration(null, new File([JSON.stringify({ version: 2, settings: interactionOriginalConfig })], 'restore.json')); });
  passed.push('configuration import publishes only after persistence; retained file retries and invalid JSON has persistent feedback');

  const reveal = async (selector) => {
    const menu = await page.locator(selector).evaluate((node) => {
      const menu = node.closest('.tool-group');
      for (let parent = node.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DETAILS' && parent !== menu) parent.open = true;
      return Boolean(menu);
    });
    if (menu) {
      const summary = page.locator(selector).locator('xpath=ancestor::details[contains(@class,"tool-group")]/summary');
      await summary.scrollIntoViewIfNeeded();
      if (!await page.locator(selector).evaluate((node) => node.closest('.tool-group').open)) await summary.click();
    } else await page.locator(selector).scrollIntoViewIfNeeded();
  };
  await page.evaluate(async () => { switchView('library'); await refreshLibraryData(); });
  await reveal('#cleanupInvalid');
  await page.locator('#cleanupInvalid').click();
  await page.locator('#batchActionCancel').click();
  assert.equal(await page.evaluate(() => document.activeElement === els.cleanupInvalid.closest('.tool-group').querySelector('summary')), true);
  passed.push('cancel returns focus to the visible cleanup menu summary');

  // Exercise the real shared confirmation submission with each destructive caller.
  for (const [view, selector, owner, method, success] of [
    ['library', '#cleanupInvalid', 'db', 'cleanupImages', { count: 0 }],
    ['library', '#bulkDelete', 'db', 'deleteImages', null],
    ['history', '#clearHistory', 'db', 'clearHistory', null],
    ['settings', '#clearLibrary', 'db', 'clearLibrary', null],
    ['settings', '#resetSettings', 'storage', 'clear', null]
  ]) {
    await page.evaluate(async ({ view, owner, method }) => {
      switchView(view); if (view === 'library') { await refreshLibraryData(); state.librarySelected.add(state.libraryResults[0].url); renderLibrary(); }
      const target = owner === 'db' ? ImageCollectorDB : chrome.storage.local;
      window.interactionMethod = target[method]; window.interactionCalls = 0;
      target[method] = async () => { interactionCalls++; throw new Error('injected destructive write failure'); };
    }, { view, owner, method });
    await reveal(selector); await page.locator(selector).click();
    await page.locator('#batchActionConfirm').click();
    await page.locator('#batchActionError:not([hidden])').waitFor();
    assert.equal(await page.locator('#batchActionModal').isVisible(), true);
    assert.equal(await page.locator('#batchActionError').innerText(), 'The action could not be completed. Retry or cancel.');
    assert.equal(await page.locator('#batchActionCancel').isEnabled(), true);
    assert.equal(await page.locator('#batchActionConfirm').isEnabled(), true);
    assert.equal(await page.evaluate(() => interactionCalls), 1);
    if (method === 'deleteImages') assert.equal(await page.evaluate(() => state.librarySelected.size), 1);
    // A lost/disabled focus node re-enters in the requested Tab direction.
    const trap = await page.evaluate(() => {
      els.batchActionCancel.focus(); els.batchActionCancel.disabled = true;
      const event = new KeyboardEvent('keydown', { key: 'Tab', cancelable: true }); trapDialogFocus(els.batchActionModal, event);
      const forward = document.activeElement === els.batchActionClose;
      els.batchActionClose.focus(); els.batchActionClose.disabled = true;
      const backwardEvent = new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, cancelable: true }); trapDialogFocus(els.batchActionModal, backwardEvent);
      const backward = document.activeElement === els.batchActionConfirm;
      els.batchActionCancel.disabled = false; els.batchActionClose.disabled = false;
      return { forward, backward };
    });
    assert.deepEqual(trap, { forward: true, backward: true });
    if (method === 'clear') {
      await page.screenshot({ path: path.join(output, 'destructive-recovery.png') });
      await page.locator('#batchActionCancel').click(); // Successful reset intentionally reloads; test failure/cancel only.
    } else {
      await page.evaluate(({ owner, method, success }) => {
        const target = owner === 'db' ? ImageCollectorDB : chrome.storage.local;
        target[method] = async () => {
          interactionCalls++;
          if (method === 'cleanupImages') await new Promise((resolve) => { window.interactionFinishWrite = resolve; });
          return success;
        };
      }, { owner, method, success });
      await page.locator('#batchActionConfirm').click();
      if (method === 'cleanupImages') {
        await page.waitForFunction(() => els.batchActionForm.getAttribute('aria-busy') === 'true');
        assert.equal(await page.locator('#batchActionCancel').isDisabled(), true);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('#batchActionModal').isVisible(), true);
        await page.evaluate(() => confirmBatchActionDialog());
        assert.equal(await page.evaluate(() => interactionCalls), 2);
        await page.evaluate(() => interactionFinishWrite());
      }
      await page.waitForFunction(() => els.batchActionModal.hidden);
      assert.equal(await page.evaluate(() => interactionCalls), 2);
    }
    await page.evaluate(({ owner, method }) => { (owner === 'db' ? ImageCollectorDB : chrome.storage.local)[method] = interactionMethod; }, { owner, method });
  }
  passed.push('cleanup, selected delete, clear history/library and settings reset retain failed confirmation and recover without uncaught errors');

  await page.evaluate(async () => {
    switchView('library');
    await saveRuleConfiguration({ smartCollections: normalizeSmartCollections([
      { id: 'interaction-rule-a', name: 'Interaction rule A', conditions: [{ field: 'width', min: 1 }] },
      { id: 'interaction-rule-b', name: 'Interaction rule B', conditions: [{ field: 'width', min: 1 }] }
    ]) }); renderSmartCollectionManager();
  });
  const rule = (id, action) => page.locator(`[data-smart-id="interaction-rule-${id}"] [data-smart-action="${action}"]`);
  await reveal('[data-smart-id="interaction-rule-a"] [data-smart-action="toggle"]');
  await rule('a', 'toggle').focus(); await page.keyboard.press('Enter');
  await page.waitForFunction(() => !state.smartCollections[0].enabled);
  assert.equal(await rule('a', 'toggle').evaluate((node) => document.activeElement === node), true);
  await page.evaluate(() => {
    chrome.storage.local.set = async (values) => {
      if (values.smartCollections?.length === 1 && values.smartCollections[0].id === 'interaction-rule-b') {
        throw new Error('injected smart rule delete failure');
      }
      return interactionStorageSet(values);
    };
  });
  await rule('a', 'delete').click(); await page.locator('#batchActionConfirm').click();
  await page.locator('#batchActionError:not([hidden])').waitFor();
  assert.equal(await page.evaluate(() => state.smartCollections.length), 2);
  await page.locator('#batchActionCancel').click();
  assert.equal(await rule('a', 'delete').evaluate((node) => document.activeElement === node), true);
  await rule('a', 'delete').press('Enter'); await page.locator('#batchActionConfirm').click();
  await page.locator('#batchActionError:not([hidden])').waitFor();
  await page.evaluate(() => { chrome.storage.local.set = interactionStorageSet; });
  await page.locator('#batchActionConfirm').click();
  await page.waitForFunction(() => els.batchActionModal.hidden && state.smartCollections.length === 1);
  assert.equal(await rule('b', 'delete').evaluate((node) => document.activeElement === node), true);
  await rule('b', 'delete').press('Enter'); await page.locator('#batchActionConfirm').click();
  await page.waitForFunction(() => els.batchActionModal.hidden && state.smartCollections.length === 0);
  assert.equal(await page.evaluate(() => document.activeElement === els.newSmartCollection), true);
  await page.evaluate(async () => { await saveRuleConfiguration(interactionOriginalConfig); renderSmartCollectionManager(); });
  passed.push('smart rule toggle preserves focus; failed delete retains data; cancel/retry and final deletion restore a visible action');

  await page.evaluate(async () => { state.librarySelected.clear(); switchView('library'); await refreshLibraryData(); });
  await page.locator('#libraryGrid .thumbnail-wrap').first().click();
  await page.evaluate(() => { previewReturnFocus = null; previewReturnResource = null; });
  await page.locator('#closePreview').click();
  assert.equal(await page.evaluate(() => document.activeElement === els.libraryViewButton), true);
  passed.push('missing preview trigger restores the current view entry');
  fs.writeFileSync(path.join(output, 'interaction-recovery-results.json'), JSON.stringify({ passed }, null, 2));
  console.log(`PASS: interaction recovery ${JSON.stringify(passed)}`);
}
module.exports = { verifyInteractionRecovery };
