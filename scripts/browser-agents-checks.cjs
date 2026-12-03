const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

async function verifyAgentsFollowup({ page, context, output }) {
  const passed = [];
  await page.setViewportSize({ width: 400, height: 900 });
  await page.evaluate(() => {
    window.agentsOriginalConfiguration = { ...syncConfigurationPayload(), syncSettings: state.syncSettings };
    state.language = 'en'; state.themeMode = 'light'; applyAppearance(); applyBrowserTextScale(1); applyLanguage();
  });
  const reveal = async (selector) => page.locator(selector).evaluate((node) => {
    for (let parent = node.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DETAILS') parent.open = true;
    node.scrollIntoView({ block: 'center' });
  });

  // Use the real handlers and IndexedDB, starting with a stale page-scan snapshot.
  await page.evaluate(async () => {
    window.agentsMedia = { ...state.images[0], tags: [], collectionIds: [] };
    window.agentsPriorTags = [...(state.libraryRecords.get(agentsMedia.url)?.tags || [])];
    window.agentsPriorCollections = [...(state.libraryRecords.get(agentsMedia.url)?.collectionIds || [])];
    const old = await ImageCollectorDB.createCollection('Existing membership');
    window.agentsCollections = [old, await ImageCollectorDB.createCollection('Membership A'), await ImageCollectorDB.createCollection('Membership B')];
    await ImageCollectorDB.updateImageMembership([agentsMedia], { addTags: ['existing-tag'], addCollectionIds: [old.id] }, { upsert: true });
    await refreshLibraryData(); switchView('page'); openPreview(agentsMedia);
    document.querySelector('#previewDetails').closest('details').open = true;
  });
  for (const tag of ['first-tag', 'second-tag']) {
    await page.locator('#previewEditTags').click();
    await page.locator('#batchActionTagInput').fill(tag); await page.locator('#batchActionConfirm').click();
    await page.waitForFunction(() => els.batchActionModal.hidden);
  }
  assert.deepEqual(await page.evaluate(() => state.libraryRecords.get(agentsMedia.url).tags), await page.evaluate(() => [...new Set([...agentsPriorTags, 'existing-tag', 'first-tag', 'second-tag'])]));
  for (const index of [1, 2]) {
    const id = await page.evaluate((index) => agentsCollections[index].id, index);
    await page.locator('#previewCollectionSelect').selectOption(id);
    await page.waitForFunction((id) => state.libraryRecords.get(agentsMedia.url).collectionIds.includes(id) && state.preview.collectionIds.includes(id), id);
  }
  assert.equal(await page.evaluate(() => state.libraryRecords.get(agentsMedia.url).collectionIds.length === new Set([...agentsPriorCollections, ...agentsCollections.map((item) => item.id)]).size), true);
  assert.equal(await page.evaluate(() => state.preview.collectionIds.length === new Set([...agentsPriorCollections, ...agentsCollections.map((item) => item.id)]).size), true);
  assert.match(await page.locator('#previewDetailsList').innerText(), /Membership A/);
  assert.match(await page.locator('#previewDetailsList').innerText(), /Membership B/);
  await page.evaluate(() => { navigatePreview(1); navigatePreview(-1); });
  assert.equal(await page.evaluate(() => state.preview.tags.includes('second-tag') && state.preview.collectionIds.includes(agentsCollections[2].id)), true);
  await page.evaluate(() => closePreview());
  const record = await page.evaluate(() => state.libraryRecords.get(agentsMedia.url));
  const worker = context.serviceWorkers()[0];
  await Promise.all([
    page.evaluate((record) => ImageCollectorDB.updateImageMembership([record], { addTags: ['panel-tag'] }, { upsert: true }), record),
    worker.evaluate((record) => ImageCollectorDB.updateImageMembership([record], { addTags: ['worker-tag'] }, { upsert: true }), record)
  ]);
  await page.evaluate(() => refreshLibraryData());
  const tags = await page.evaluate(() => state.libraryRecords.get(agentsMedia.url).tags);
  for (const tag of ['existing-tag', 'first-tag', 'second-tag', 'panel-tag', 'worker-tag']) assert.ok(tags.includes(tag), tag);
  passed.push('preview preserves existing and successive memberships; concurrent panel/worker deltas survive');

  // Field validation remains on the form independently of temporary notifications.
  await page.evaluate(() => switchView('settings')); await reveal('#saveSiteAdapter');
  await page.locator('#adapterHost').fill(''); await page.locator('#adapterSelector').fill('');
  await page.locator('#saveSiteAdapter').click();
  for (const id of ['adapterHost', 'adapterSelector']) {
    assert.equal(await page.locator(`#${id}`).getAttribute('aria-invalid'), 'true');
    assert.match(await page.locator(`#${id}`).getAttribute('aria-describedby'), new RegExp(`${id}Error`));
    assert.ok(await page.locator(`#${id}Error`).innerText());
  }
  await page.evaluate(() => els.toast.classList.remove('show'));
  assert.equal(await page.locator('#adapterHostError').isVisible(), true);
  await page.screenshot({ path: path.join(output, 'agents-site-errors.png') });
  await page.locator('#adapterHost').fill('example.org');
  assert.equal(await page.locator('#adapterHostError').count(), 0);

  await page.evaluate(() => { switchView('library'); openSmartCollectionEditor(); }); await reveal('#saveSmartCollection');
  await page.locator('#saveSmartCollection').click();
  assert.equal(await page.locator('#smartCollectionName').getAttribute('aria-invalid'), 'true');
  await page.locator('#smartCollectionName').fill('Retained smart rule');
  await page.locator('[data-remove-smart-condition]').click();
  await page.locator('#saveSmartCollection').click();
  assert.equal(await page.locator('#smartConditionList').getAttribute('aria-invalid'), 'true');
  // Removing the last row intentionally creates a fresh empty row.
  await page.locator('[data-smart-min]').fill('10');
  await page.evaluate(() => {
    window.agentsLocalSet = chrome.storage.local.set;
    window.agentsRuleCount = state.smartCollections.length;
    chrome.storage.local.set = async () => { throw new Error('Injected local storage failure'); };
  });
  await page.locator('#saveSmartCollection').click();
  await page.waitForSelector('.smart-collection-card > .form-notice');
  assert.equal(await page.locator('#smartCollectionName').inputValue(), 'Retained smart rule');
  assert.equal(await page.locator('#smartCollectionEditor').isVisible(), true);
  assert.equal(await page.evaluate(() => state.smartCollections.length === agentsRuleCount), true);
  await page.screenshot({ path: path.join(output, 'agents-save-retry.png') });
  await page.evaluate(() => { chrome.storage.local.set = agentsLocalSet; });
  await page.locator('.smart-collection-card > .form-notice button').click();
  await page.waitForFunction(() => els.smartCollectionEditor.hidden);
  assert.equal(await page.evaluate(() => state.smartCollections.length === agentsRuleCount + 1), true);
  assert.equal(await page.evaluate(async () => (await chrome.storage.local.get('smartCollections')).smartCollections.filter((rule) => rule.name === 'Retained smart rule').length), 1);
  passed.push('site and smart-rule field errors persist; local save failure retains draft and retry creates one rule');

  // Cloud failure must not roll back a successful local write or corrupt later saves.
  await page.evaluate(async () => {
    window.agentsSyncSet = chrome.storage.sync.set;
    chrome.storage.sync.set = async () => { throw new Error('Injected cloud sync failure'); };
    await saveRuleConfiguration({ syncSettings: true, scanRules: normalizeScanRules({ includeSelectors: 'img' }) }, { host: document.querySelector('.smart-collection-card') });
  });
  assert.equal(await page.evaluate(() => state.scanRules.includeSelectors), 'img');
  await page.evaluate(() => saveRuleConfiguration({ scanLimit: 1000 }, { host: document.querySelector('.smart-collection-card') }));
  assert.equal(await page.evaluate(async () => (await chrome.storage.local.get('scanRules')).scanRules.includeSelectors), 'img');
  await page.evaluate(() => { chrome.storage.sync.set = agentsSyncSet; });
  await page.locator('.smart-collection-card > .form-notice button').click();
  await page.waitForFunction(() => !document.querySelector('.smart-collection-card > .form-notice'));
  assert.equal(await page.evaluate(() => state.syncSettings), true);
  assert.equal(await page.evaluate(async () => (await chrome.storage.sync.get('scanLimit')).scanLimit), 1000);
  assert.equal(await page.evaluate(async () => (await chrome.storage.sync.get('scanRules')).scanRules.includeSelectors), 'img');
  passed.push('cloud failure preserves local commit; sync retry uses latest settings');

  // Exact destructive scope includes selected items hidden by the current search.
  await page.evaluate(async () => {
    state.libraryScope = 'all'; state.libraryCollection = ''; state.librarySmartCollection = ''; state.libraryDuplicateScope = 'all';
    const urls = state.images.slice(0, 3).map((image) => image.url); window.agentsSelectedUrls = urls;
    state.librarySelected = new Set(urls); state.librarySearch = urls[0]; await refreshLibraryData();
    void bulkUpdateLibrary('delete');
  });
  await page.waitForSelector('#batchActionModal:not([hidden])');
  const description = await page.locator('#batchActionDescription').innerText();
  assert.match(description, /3 selected resources/); assert.match(description, /2 are hidden/);
  await page.evaluate(() => showToast('Previous action completed', { kind: 'success' }));
  await page.waitForTimeout(220);
  const toast = await page.locator('#toast').boundingBox(); const confirm = await page.locator('.batch-action-dialog').boundingBox();
  assert.ok(toast.y + toast.height <= confirm.y - 11, 'toast does not cover destructive scope text');
  await page.screenshot({ path: path.join(output, 'agents-delete-scope.png') });
  await page.locator('#batchActionCancel').click();
  await page.waitForFunction(() => !state.libraryBatchBusy);
  assert.equal(await page.evaluate(() => agentsSelectedUrls.every((url) => state.libraryRecords.has(url))), true);
  passed.push('delete confirmation reports total and hidden selection; cancel preserves resources');

  await page.evaluate(async () => { state.librarySearch = ''; await refreshLibraryData(); });
  await page.evaluate(() => {
    const details = document.querySelector('.tool-group');
    for (let parent = details.parentElement; parent; parent = parent.parentElement) if (parent.tagName === 'DETAILS') parent.open = true;
    details.querySelector('summary').scrollIntoView({ block: 'center' }); details.open = true; positionToolMenu(details);
    window.agentsMenu = details;
  });
  assert.equal(await page.evaluate(() => agentsMenu.open), true);
  await page.evaluate(() => { els.libraryView.scrollTop = els.libraryView.scrollHeight; });
  await page.waitForFunction(() => !agentsMenu.open);
  passed.push('scrolling a menu anchor out of its panel closes the menu');

  const glyphs = await page.evaluate(() => [...document.querySelectorAll('button')].filter((node) => /^[×＋+✎★☆▶◷−●○↓]$/.test(node.textContent.trim())).map((node) => node.id || node.className));
  assert.deepEqual(glyphs, []);
  assert.equal(await page.locator('[data-ui-icon] svg').count() > 0, true);
  const shortcut = await page.locator('#shortcutHint').innerText();
  assert.equal(shortcut.includes('⌘/Ctrl'), false);
  passed.push('shared SVG icons replace glyph controls and shortcuts use a platform modifier');

  await page.evaluate(async () => {
    await saveRuleConfiguration(window.agentsOriginalConfiguration);
    state.librarySelected.clear(); state.librarySearch = ''; state.language = 'zh'; applyAppearance(); applyLanguage(); switchView('page');
  });
  fs.writeFileSync(path.join(output, 'agents-followup-results.json'), JSON.stringify({ passed }, null, 2));
  console.log(`PASS: AGENTS follow-up ${JSON.stringify(passed)}`);
}
module.exports = { verifyAgentsFollowup };
