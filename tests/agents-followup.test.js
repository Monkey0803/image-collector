const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const popup = fs.readFileSync('popup.js', 'utf8');
const library = fs.readFileSync('library.js', 'utf8');
function between(source, start, end) {
  const a = source.indexOf(start); const b = source.indexOf(end, a);
  assert.ok(a >= 0 && b > a, `Missing source region ${start}`);
  return source.slice(a, b);
}
function configurationFixture() {
  const fixture = { state: { scanRules: { includeSelectors: 'old' }, siteAdapters: [{ id: 'a' }, { id: 'b' }], smartCollections: [], syncSettings: false },
    notices: [], writes: [], syncWrites: [], failLocal: false, failSync: false, SMART_COLLECTIONS_VERSION: 1,
    document: { activeElement: null, querySelector: () => null, querySelectorAll: () => [] },
    els: { syncSettings: { checked: false } }, showToast: () => {}, t: (key) => key };
  fixture.chrome = { storage: {
    local: { set: async (payload) => { if (fixture.failLocal) throw new Error('quota'); fixture.writes.push(structuredClone(payload)); } },
    sync: { set: async (payload) => { if (fixture.failSync) throw new Error('offline'); fixture.syncWrites.push(structuredClone(payload)); } }
  } };
  fixture.WorkbenchUI = { label: (_language, key) => key, formNotice: (_host, message, retry) => fixture.notices.push({ message, retry }), clearFormNotice: () => {} };
  const context = vm.createContext(fixture);
  vm.runInContext(between(popup, 'function syncConfigurationPayload()', 'let filterRenderFrame') + between(popup, 'function safeStorageSet(', 'function notifyCollectionsChanged'), context);
  return fixture;
}

test('local save failure preserves state and retries the intended patch', async () => {
  const f = configurationFixture(); f.failLocal = true;
  const patch = { scanRules: { includeSelectors: 'new' } };
  assert.equal(await f.saveRuleConfiguration(patch), false);
  assert.equal(f.state.scanRules.includeSelectors, 'old');
  assert.equal(f.notices.at(-1).message, 'configSaveFailed');
  f.failLocal = false; await f.notices.at(-1).retry();
  assert.equal(f.state.scanRules.includeSelectors, 'new');
  assert.equal(f.writes.at(-1).scanRules.includeSelectors, 'new');
});

test('cloud failure preserves committed local state and cloud retry uses latest config', async () => {
  const f = configurationFixture(); f.failSync = true; f.state.syncSettings = true;
  assert.equal(await f.saveRuleConfiguration({ scanRules: { includeSelectors: 'saved locally' } }), true);
  assert.equal(f.state.scanRules.includeSelectors, 'saved locally');
  assert.equal(f.notices.at(-1).message, 'configSyncFailed');
  f.state.scanLimit = 1000; f.failSync = false;
  await f.notices.at(-1).retry();
  assert.equal(f.writes.at(-1).scanLimit, 1000);
  assert.equal(f.writes.at(-1).scanRules.includeSelectors, 'saved locally');
  assert.equal(f.syncWrites.at(-1).scanLimit, 1000);
  assert.equal(f.syncWrites.at(-1).scanRules.includeSelectors, 'saved locally');
});

test('queued config edits derive from the latest committed array', async () => {
  const f = configurationFixture();
  await Promise.all(['a', 'b'].map((id) => f.saveRuleConfiguration((state) => ({ siteAdapters: state.siteAdapters.filter((rule) => rule.id !== id) }))));
  assert.equal(f.state.siteAdapters.length, 0);
  assert.equal(f.writes.at(-1).siteAdapters.length, 0);
});

test('retrying an unsuccessful enable-sync action actually enables synchronization', async () => {
  const f = configurationFixture(); f.failLocal = true; f.els.syncSettings.checked = true;
  assert.equal(await f.saveRuleConfiguration({ syncSettings: true }), false);
  f.failLocal = false; await f.notices.at(-1).retry();
  assert.equal(f.state.syncSettings, true);
  assert.equal(f.els.syncSettings.checked, true);
  assert.equal(f.writes.at(-1).syncSettings, true);
});

test('membership delta uses latest metadata instead of stale preview snapshots', async () => {
  let record = { url: 'https://example.com/a.png', tags: ['old'], collectionIds: ['oldC'] };
  const original = structuredClone(record);
  const fixture = vm.createContext({
    cleanTags: (values) => [...new Set((values || []).map((value) => String(value).trim()).filter(Boolean))],
    cleanCollectionIds: (values) => [...new Set((values || []).map(String).filter(Boolean))],
    bulkUpdateImages: async (_urls, update) => { record = { ...record, ...update(record) }; return [record]; },
    bulkUpsertAndUpdateImages: async (_images, update) => { record = { ...record, ...update(record) }; return [record]; }
  });
  vm.runInContext(between(library, '  function updateImageMembership(', '  async function saveDownload'), fixture);
  for (const name of ['first', 'second']) await fixture.updateImageMembership([original], { addTags: [name], addCollectionIds: [name] }, { upsert: true });
  assert.deepEqual(Array.from(record.tags), ['old', 'first', 'second']);
  assert.deepEqual(Array.from(record.collectionIds), ['oldC', 'first', 'second']);
  await fixture.updateImageMembership([original], { removeTags: ['first'] });
  assert.deepEqual(Array.from(record.tags), ['old', 'second']);
});

test('shortcut modifier follows platform and toast durations follow outcome', () => {
  const timers = [];
  const context = vm.createContext({ navigator: {}, state: {}, els: { toast: { textContent: '', classList: { add() {}, remove() {} } } },
    updateToastPosition() {}, clearTimeout() {}, setTimeout: (_callback, duration) => { timers.push(duration); return timers.length; } });
  vm.runInContext(between(popup, 'function platformShortcutModifier(', 'function t(') + between(popup, 'function showToast(', '// Keep the size slider'), context);
  for (const platform of ['MacIntel', 'macOS', 'iPad']) assert.equal(context.platformShortcutModifier(platform), '⌘');
  for (const platform of ['Win32', 'Linux x86_64', '']) assert.equal(context.platformShortcutModifier(platform), 'Ctrl');
  context.showToast('done', { kind: 'success' }); context.showToast('notice');
  assert.deepEqual(timers, [3000, 5000]);
  assert.doesNotMatch(popup, /function openPreviewLegacy\(/);
});
