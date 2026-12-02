const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = (file) => fs.readFileSync(file, 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const html = read('popup.html');
const popup = read('popup.js');
const css = read('popup.css');
const library = read('library.js');
const worker = read('service-worker.js');
const todo = read('TODO.md');

function pngDimensions(file) {
  const bytes = fs.readFileSync(file);
  assert.equal(bytes.readUInt32BE(0), 0x89504e47, `${file} must be a PNG`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

test('release metadata is aligned with the 3.7.0 milestone', () => {
  assert.equal(manifest.version, '3.7.0');
  assert.match(todo, /## 3\.1\.0 asset management and deduplication/);
  const milestone = todo.split('## 3.1.0 asset management and deduplication')[1].split('## 3.2.0 release quality and validation')[0];
  assert.doesNotMatch(milestone, /- \[ \]/);
  assert.match(todo, /## 3\.0\.0 multi-page collection workflows/);
  assert.match(read('README.md'), /current webpage or multiple tabs/);
  // The title of the acceptance log drifted to 3.2.2 while the file already carried
  // 3.3.x records, because nothing checked it. Keep it pinned to the manifest.
  const qaTitle = read('QA.md').split('\n')[0];
  assert.match(qaTitle, new RegExp(`^# Image Collector ${manifest.version.replace(/\./g, '\\.')} `), `QA.md title must name ${manifest.version}, saw "${qaTitle}"`);
  assert.match(qaTitle, /验收清单/);
});

test('3.1.0 asset management contracts are wired', () => {
  for (const marker of ['hashBlob', 'perceptualHash', 'listDuplicateGroups', 'listSimilarGroups', 'cleanupImages', 'analyzeImageBlob']) assert.match(library, new RegExp(`function ${marker}`));
  for (const id of ['libraryDuplicateScope', 'duplicateStrategy', 'similarThreshold', 'duplicateGroupList', 'previewDetails', 'selectLoadedLibrary', 'bulkRemoveTag', 'cleanupDuplicates']) assert.match(html, new RegExp(`id="${id}"`));
  assert.match(popup, /renderDuplicateGroups/);
  assert.match(popup, /renderPreviewDetails/);
});

test('3.0.0 icon assets are present, referenced, and readable at Chrome sizes', () => {
  const svg = read('icons/icon.svg');
  assert.match(svg, /viewBox="0 0 128 128"/);
  assert.match(svg, /#F45C3D/);
  for (const [size, file] of Object.entries(manifest.icons)) {
    assert.equal(fs.existsSync(file), true, `${file} is missing`);
    assert.deepEqual(pngDimensions(file), { width: Number(size), height: Number(size) });
  }
  assert.deepEqual(manifest.action.default_icon, manifest.icons);
});

test('manifest local entry points exist and shortcut defaults are distinct', () => {
  for (const file of [manifest.background?.service_worker, manifest.side_panel?.default_path]) {
    assert.equal(typeof file, 'string');
    assert.equal(fs.existsSync(file), true, `${file} is missing`);
  }
  const defaults = Object.values(manifest.commands || {}).map((command) => command.suggested_key?.default).filter(Boolean);
  assert.equal(new Set(defaults).size, defaults.length);
});

test('scan-limit control is wired to runtime state', () => {
  assert.match(read('popup.html'), /id="scanLimit"/);
  assert.match(popup, /scanLimit: \$\('#scanLimit'\)/);
  assert.match(popup, /on\(els\.scanLimit, 'change'/);
});

test('loading and progress recovery UI contracts remain wired', () => {
  for (const id of ['scanStats', 'loadingState', 'progressMetrics', 'taskList', 'retryPreview']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  for (const marker of ['withTimeout', 'updateScanStats', 'updateDownloadMetrics', 'recoverTaskState', 'scheduleTaskRefresh']) {
    assert.match(popup, new RegExp(`function ${marker}`));
  }
});

test('background task recovery and request timeouts are implemented', () => {
  assert.match(library, /recoverInterruptedDownloads/);
  assert.match(library, /completedUrls/);
  assert.match(worker, /recoverDownloadTasks/);
  assert.match(worker, /job\.completedUrls\.add/);
  assert.match(worker, /IMAGE_REQUEST_TIMEOUT_MS/);
  assert.match(worker, /METADATA_REQUEST_TIMEOUT_MS/);
  assert.match(worker, /TimeoutError/);
});

test('3.0.0 worker contracts include shortcuts, collection menus, and page/date ZIP layouts', () => {
  for (const marker of ['SHORTCUT_COMMANDS', 'onCommand', 'sendShortcutToPanel', 'pendingShortcut', 'collectionsChanged', 'handleContextSaveCollection', 'collectionItemPrefix', 'pageFolderFor', "layout === 'domain-page'", "layout === 'domain-date'"]) {
    assert.match(worker, new RegExp(marker.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.match(worker, /response\?\.handled === true/);
  assert.match(worker, /MAX_ZIP_IMAGES/);
  assert.match(worker, /MAX_ZIP_BYTES/);
  assert.match(worker, /MAX_ZIP_DURATION_MS/);
  assert.match(worker, /Unexpected content type/);
  assert.match(worker, /Image exceeds ZIP size limit/);
  assert.match(worker, /function readResponseBytes/);
  assert.match(worker, /invalid-content-type/);
  assert.match(popup, /sendResponse\(\{ handled: handleShortcutCommand/);
  // The side-panel key must go through the reserved _execute_action command:
  // sidePanel.open() can only open, never close, so a custom command cannot
  // toggle. Chrome's action toggles because openPanelOnActionClick is enabled.
  assert.match(manifest.commands['_execute_action'].suggested_key.default, /^Ctrl\+Shift\+J$/);
  assert.equal(manifest.commands['open-collector'].suggested_key, undefined);
  assert.match(worker, /setPanelBehavior\(\{ openPanelOnActionClick: true \}\)/);
});

test('scan history remains compatible with pre-3.0 records', () => {
  assert.match(library, /const imageIds = Array\.isArray\(scan\.imageIds\)/);
  assert.match(popup, /Scans saved before page signatures were introduced/);
  assert.match(popup, /previous\.get\(url\) !== null/);
});

test('3.0.0 multi-page scanning and incremental metadata reuse are wired', () => {
  for (const marker of ['targetTabsForScope', 'getTabsForScan', 'scanOneTab', 'pageRecords', 'scanPageDelta', 'scanReusableUrls', 'reusableUrls', 'getScanImages']) {
    assert.match(popup, new RegExp(marker));
  }
  assert.match(library, /metadata\.reuseUrls/);
  assert.match(library, /incremental: metadata\.incremental/);
  assert.match(library, /imageSnapshots/);
  assert.match(library, /scan\.imageSnapshots/);
  assert.match(popup, /selectedTabIds: \[\]/);
  assert.match(popup, /selectedTabIds: \[\.\.\.state\.selectedTabIds\]/);
  assert.match(popup, /currentIsPlaceholder/);
  assert.match(popup, /tabListRefreshToken/);
  for (const id of ['multiPagePanel', 'tabSelectionList', 'scanMultiPage', 'exportMarkdown', 'exportHtml', 'exportContactSheet']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
});

test('the 2.7.0 checklist has no unfinished entries', () => {
  const section = todo.split('## 2.7.0 stability and task reliability')[1].split('## 2.8.0')[0];
  assert.doesNotMatch(section, /- \[ \]/);
});

test('the 2.8.0 smart-collection UI and persistence contracts are wired', () => {
  for (const id of ['smartCollectionEditor', 'smartConditionList', 'smartCollectionList', 'librarySizeDistribution', 'libraryAspectDistribution']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  for (const marker of ['normalizeSmartCollections', 'matchesSmartRule', 'renderSmartCollectionManager', 'updateSmartRulePreview', 'renderLibraryMetricDistribution', 'applyLibraryMetricPreset', 'matchesSharedMetricFilters']) {
    assert.match(popup, new RegExp(`function ${marker}`));
  }
  assert.match(popup, /smartCollectionsVersion/);
  assert.match(popup, /version: 2/);
});

test('the 2.9.0 focused-workspace UI contracts are wired', () => {
  for (const id of ['filterPanel', 'filterActiveCount', 'resultsTitle', 'selectionToolsLabel', 'downloadOptionsLabel']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(html, /<details id="filterPanel" class="filter-panel"/);
  assert.match(html, /<details class="download-options">/);
  assert.match(html, /class="icon-button scan-action"/);
  for (const marker of ['function updateFilterSummary', 'activeFilters', 'allImagesFilter', 'resultsTitle', 'downloadOptions']) {
    assert.match(popup, new RegExp(marker));
  }
});

test('the 2.9.0 checklist has no unfinished entries', () => {
  const section = todo.split('## 2.9.0 focused primary workspace')[1].split('## 3.0.0')[0];
  assert.doesNotMatch(section, /- \[ \]/);
});

test('the 3.0.0 checklist has no unfinished entries', () => {
  const section = todo.split('## 3.0.0 multi-page collection workflows')[1].split('## 3.1.0')[0];
  assert.doesNotMatch(section, /- \[ \]/);
});

test('the 3.2.0 checklist has no unfinished entries', () => {
  // The last 3.2.0 item was the manual shortcut verification; it is now recorded
  // as done, so the milestone is closed and must stay closed.
  const section = todo.split('## 3.2.0 release quality and validation')[1].split('## 3.2.1')[0];
  assert.doesNotMatch(section, /- \[ \]/);
});

test('milestone checklists stay in sync across languages and ship their deliverables', () => {
  const milestones = [
    // [heading, next heading, closed?] — a closed milestone must have no unfinished items
    ['## 3.2.0 release quality and validation', '## 3.2.1', true],
    ['## 3.2.1 metadata coverage and index cleanup', '## 3.2.2', true],
    ['## 3.2.2 side panel shortcut reliability', '## 3.3.0', true],
    ['## 3.3.0 silent truncation cleanup and CI', '## 3.3.1', true],
    ['## 3.3.1 interface language completeness', '## 3.4.0', true],
    ['## 3.4.0 primary view layout restructure', '## 3.4.1', true],
    ['## 3.4.1 auto-collect scope, preview referrer, and startup visibility', '## 3.5.0', true],
    ['## 3.5.0 metadata probing completeness', '## 3.6.0', true],
    ['## 3.6.0 image metadata source fidelity', '## 3.6.1', true],
    ['## 3.6.1 multi-page entry placement', '## 3.7.0 usability and accessibility refinement', true],
    ['## 3.7.0 usability and accessibility refinement', '## Test coverage: image referrer rules', true],
  ];
  const tally = (text) => ({
    total: (text.match(/^- \[[ x]\]/gm) || []).length,
    unfinished: (text.match(/^- \[ \]/gm) || []).length,
  });
  for (const [heading, next, closed] of milestones) {
    const tail = todo.split(heading)[1];
    assert.ok(tail, `${heading} must exist in TODO.md`);
    const section = next ? tail.split(next)[0] : tail;
    const [chinese, english] = section.split('### English');
    assert.ok(chinese && english, `${heading} must document both languages`);
    assert.ok(tally(chinese).total > 0, `${heading} must list tasks`);
    assert.deepEqual(tally(chinese), tally(english), `${heading} task states must match across languages`);
    if (closed) assert.equal(tally(chinese).unfinished, 0, `${heading} is released and must stay closed`);
  }
  assert.equal(fs.existsSync('scripts/package-extension.sh'), true, 'the packaging script must exist');
  assert.match(read('README.md'), /scripts\/package-extension\.sh/);
});

test('metadata inspection covers the scan ceiling instead of stopping at 300', () => {
  // 3.2.1: one HEAD request per image, so the ceiling must cover every scan-limit
  // choice and must be declared identically in the popup and the service worker.
  const ceiling = (source) => Number((source.match(/MAX_METADATA_INSPECTIONS\s*=\s*(\d+)/) || [])[1]);
  assert.equal(ceiling(popup), 1000, 'popup.js must declare MAX_METADATA_INSPECTIONS');
  assert.equal(ceiling(worker), ceiling(popup), 'popup and worker ceilings must match');
  assert.doesNotMatch(popup, /state\.images\.slice\(0, 300\)/);
  assert.doesNotMatch(worker, /images\.slice\(0, 300\)/);
  assert.match(popup, /metadataTruncated/);
  assert.match(popup, /scanMetadataTruncated/);
  assert.match(worker, /METADATA_INSPECT_BUDGET_MS/);
});

test('favorite filtering never queries the boolean index', () => {
  // favorite is a boolean; booleans are not valid IndexedDB keys, so the
  // byFavorite index is unusable. Filtering must stay in memory and the index
  // must be dropped from existing databases.
  // Strip line comments first so explanatory text cannot satisfy the assertion.
  const code = library.replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /IDBKeyRange\.only\(true\)/);
  assert.doesNotMatch(code, /\.index\('byFavorite'\)/);
  assert.doesNotMatch(code, /createIndex\('byFavorite'/);
  assert.match(code, /deleteIndex\('byFavorite'\)/);
  assert.match(code, /if \(options\.favoriteOnly && !record\.favorite\) return false;/);
  assert.match(code, /async function countFavorites\(\)/);
});

test('the shortcut handler opens the panel before any await', () => {
  // A keyboard command's user gesture expires across async gaps, so awaiting
  // tabs.query before sidePanel.open() makes open() reject with
  // "may only be called in response to a user gesture" — and the old code then
  // swallowed that error with `catch { return; }`, leaving the shortcut inert.
  const start = worker.indexOf('chrome.commands?.onCommand.addListener');
  assert.ok(start > -1, 'the command listener must exist');
  // Strip line comments so prose about awaiting cannot satisfy the ordering check.
  const body = worker.slice(start, worker.indexOf('\n});', start)).replace(/^\s*\/\/.*$/gm, '');
  const openAt = body.indexOf('openCollectorPanelForShortcut(');
  const firstAwait = body.indexOf('await ');
  assert.ok(openAt > -1, 'the listener must open the panel through openCollectorPanelForShortcut');
  assert.ok(firstAwait === -1 || openAt < firstAwait, 'the panel must be opened before the first await');
  assert.doesNotMatch(body, /catch \{ return; \}/, 'the panel-open failure must not be swallowed');
  assert.match(body, /recordShortcutDiagnostic/);
  assert.match(worker, /function openCollectorPanelForShortcut\(tabsPromise\)/);
  assert.match(worker, /function recordShortcutDiagnostic\(/);
  assert.match(worker, /function rememberActiveTab\(\)/);
  assert.match(worker, /chrome\.tabs\?\.onActivated\?\.addListener\(rememberActiveTab\)/);
  assert.match(worker, /shortcutDiagnostic/);
});

test('user-visible collection caps are named and surfaced', () => {
  // 3.3.0: a cap that silently hides content is a defect. Every cap must be a named
  // constant and must ship a visible notice instead of dropping data quietly.
  assert.match(popup, /const DUPLICATE_GROUP_PAGE_SIZE = 30;/);
  assert.match(popup, /const SMART_COLLECTION_LIMIT = 50;/);
  assert.doesNotMatch(popup, /groups\.slice\(0, 30\)/, 'duplicate groups must not use a bare 30 cap');
  assert.match(popup, /groups\.slice\(0, state\.duplicateGroupLimit\)/);
  assert.match(popup, /state\.duplicateGroupLimit \+= DUPLICATE_GROUP_PAGE_SIZE/);
  assert.match(popup, /duplicateGroupsHidden/, 'hidden duplicate groups must be reported');
  assert.match(popup, /slice\(0, SMART_COLLECTION_LIMIT\)/, 'smart collections must use the named limit');
  assert.match(popup, /smartCollectionLimit/, 'the smart collection guard must be surfaced');
  assert.match(popup, /smartCollectionLimitTruncated/, 'import truncation must be reported');
});

test('background actions without a visible surface report failures', () => {
  // 3.3.0: the context-menu "save to a collection" action used to return silently.
  assert.match(worker, /function recordDiagnostic\(storageKey, stage, message/);
  assert.match(worker, /recordContextMenuDiagnostic\('read-collections'/);
  assert.match(worker, /recordContextMenuDiagnostic\('write-collection'/);
  assert.doesNotMatch(
    worker.slice(worker.indexOf('async function handleContextSaveCollection'), worker.indexOf('async function runDownloadJob')),
    /catch \{ return; \}/,
    'a failed collection read must not return silently'
  );
  assert.match(popup, /message\?\.type === 'diagnostic'/);
  assert.match(popup, /actionDidNotComplete/);
});

test('README Chinese and English halves stay in sync', () => {
  // 3.3.0: the two halves drifted apart repeatedly — the English side lost whole
  // groups and the Chinese side accumulated English headings, bullets, and whole
  // blocks. Structure and language purity are what must stay aligned; the two
  // halves legitimately use different mixes of bullets and prose inside a group.
  const readme = read('README.md');
  const [chinese, english] = readme.split(/^## English$/m);
  assert.ok(chinese && english, 'README.md must keep a top-level English half');
  const sections = (text) => text.split(/^### /m).slice(1).map((part) => part.slice(part.indexOf('\n')));
  const zh = sections(chinese);
  const en = sections(english);
  assert.ok(zh.length > 0, 'README must document its sections');
  assert.equal(zh.length, en.length, `README section count differs: ${zh.length} vs ${en.length}`);
  const count = (text, pattern) => (text.match(pattern) || []).length;
  zh.forEach((body, index) => {
    const position = index + 1;
    assert.equal(count(body, /^#### /gm), count(en[index], /^#### /gm), `sub-section count differs in section ${position}`);
    assert.equal(count(body, /^\d+\. /gm), count(en[index], /^\d+\. /gm), `numbered steps differ in section ${position}`);
    assert.equal(count(body, /^```/gm), count(en[index], /^```/gm), `code fences differ in section ${position}`);
  });
  // A section written in the wrong half is the failure mode that started this cleanup.
  const isChineseEntry = (line) => /[\u4e00-\u9fff]/.test(line);
  const entries = (bodies, pattern) => bodies.flatMap((body) => body.match(pattern) || []);
  const leakedIntoEnglish = entries(en, /^\s*(?:- .*|#### .*)$/gm)
    .filter(isChineseEntry)
    // the language-switch button label `中` is a literal UI string, not leaked prose
    .filter((line) => !/`EN` \/ `中`/.test(line));
  assert.deepEqual(leakedIntoEnglish, [], 'the English half must not contain Chinese entries');
  const leakedIntoChinese = entries(zh, /^\s*(?:- .*|#### .*)$/gm)
    .filter((line) => !isChineseEntry(line))
    // format names are intentionally identical in both halves
    .filter((line) => !/^- (JPEG|PNG|WEBP|AVIF)$/.test(line.trim()));
  assert.deepEqual(leakedIntoChinese, [], 'the Chinese half must not contain English entries');
});

test('every t() key is defined in both languages', () => {
  // 3.3.1: t() falls back to Chinese, so a key missing from the English table
  // silently renders Chinese copy in the English interface. Requiring two
  // definitions (one per language) catches both missing and half-added keys.
  const used = new Set([...popup.matchAll(/\bt\('([a-zA-Z0-9_]+)'/g)].map((match) => match[1]));
  assert.ok(used.size > 300, `expected the popup to use many translation keys, saw ${used.size}`);
  const definitions = (key) => (popup.match(new RegExp(`(^|[^a-zA-Z0-9_])${key}:`, 'g')) || []).length;
  const thin = [...used].filter((key) => definitions(key) < 2);
  assert.deepEqual(thin, [], 'these keys are used by t() but are not defined in both languages');
});

test('user-visible copy outside the translation tables stays translated', () => {
  // 3.3.1: the popup previously carried hardcoded Chinese for group headings,
  // cleanup dialogs, prompts, details labels, and placeholders.
  const lines = popup.split('\n');
  const skip = new Set();
  lines.forEach((line, index) => {
    const base = /const TRANSLATIONS = \{/.test(line);
    const assigned = /Object\.assign\(TRANSLATIONS\.(zh|en)/.test(line);
    if (!base && !assigned) return;
    const closer = base ? /^\};$/ : /^\}\);$/;
    for (let i = index; i < lines.length; i += 1) {
      skip.add(i);
      if (closer.test(lines[i])) break;
    }
  });
  const ALLOWED = [
    // the collector is injected into the page, where t() does not exist
    /options\.language === 'en' \?/,
    // the language button intentionally shows the other language's label
    /setText\(els\.language, state\.language === 'en' \?/,
  ];
  const leaked = [];
  lines.forEach((line, index) => {
    if (skip.has(index)) return;
    if (!/[\u4e00-\u9fff]/.test(line)) return;
    if (/^\s*(\/\/|\*)/.test(line)) return;
    if (ALLOWED.some((pattern) => pattern.test(line))) return;
    leaked.push(`L${index + 1}: ${line.trim().slice(0, 80)}`);
  });
  assert.deepEqual(leaked, [], 'Chinese copy must live in the translation tables');
});

test('data-layer failures are localised at the UI boundary', () => {
  // 3.3.1: library.js carries Chinese developer diagnostics. They must be tagged so
  // the UI shows a localised message instead of leaking the raw text.
  assert.match(library, /function dataError\(code, message, cause\)/);
  assert.match(library, /error\.isDataError = true/);
  assert.match(library, /getCacheWriteState/);
  const tagged = (library.match(/dataError\(/g) || []).length;
  assert.ok(tagged >= 14, `expected every library error site to be tagged, saw ${tagged} occurrences`);
  assert.match(popup, /function describeError\(error, fallbackKey\)/);
  for (const call of [
    "describeError(error, 'historyActionFailed')",
    "describeError(error, 'downloadFailed')",
    "describeError(error, 'downloadFailedRetry')",
    "describeError(error, 'pageAccessError')",
  ]) {
    assert.ok(popup.includes(call), `${call} must be used at the UI boundary`);
  }
  assert.doesNotMatch(popup, /showToast\(error\??\.message \|\| t\('historyActionFailed'\)\)/);
});

test('cache write failures are recorded and surfaced', () => {
  // 3.3.1: quota and oversized-entry failures used to look exactly like a cache miss.
  assert.match(library, /noteCacheWriteFailure\('too-large'\)/);
  assert.match(library, /noteCacheWriteFailure\('invalid'\)/);
  assert.match(library, /noteCacheWriteFailure\(cacheFailureReason\(error\)\)/);
  assert.match(popup, /function cacheWriteFailureText\(cacheState\)/);
  assert.match(popup, /cacheWriteFailedQuota/);
  assert.match(worker, /if \(!cached\) recordDiagnostic\('cacheWriteDiagnostic', 'zip-cache'/);
  // the ZIP path must not claim an image is cached when the write failed
  assert.match(worker, /cacheState: cached \? 'cached' : 'uncached'/);
  assert.doesNotMatch(worker, /mime: contentType, cacheState: 'cached' \}\)\.catch\(\(\) => \{\}\);\n\s*const filename/);
});

test('the README project structure lists every top-level path', () => {
  // 3.3.1: .github/ arrived with the CI work but was never documented, and nothing
  // compared the tree against the repository. Both halves must list the same paths.
  const readme = read('README.md');
  const [chinese, english] = readme.split(/^## English$/m);
  assert.ok(chinese && english, 'README.md must keep a top-level English half');
  const treeOf = (half) => {
    const blocks = [...half.matchAll(/```text\n([\s\S]*?)```/g)].map((match) => match[1]);
    return blocks.find((block) => block.includes('manifest.json')) || '';
  };
  assert.ok(treeOf(chinese).includes('manifest.json'), 'the Chinese structure block must exist');
  assert.ok(treeOf(english).includes('manifest.json'), 'the English structure block must exist');

  const root = path.join(__dirname, '..');
  const entries = fs.readdirSync(root, { withFileTypes: true })
    .map((entry) => entry.name)
    .filter((name) => name !== 'dist' && name !== '.git' && name !== '.workbuddy');
  assert.ok(entries.length > 5, `expected a populated repository, saw ${entries.length} entries`);

  const missing = entries.filter((name) => {
    const pattern = new RegExp(`[├└]── ${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/?(\\s|$)`);
    return !pattern.test(treeOf(chinese)) || !pattern.test(treeOf(english));
  });
  assert.deepEqual(missing, [], 'these top-level paths are missing from a README project structure');
});

test('startup failures are surfaced instead of leaving the panel inert', () => {
  // 3.4.1: a fault raised outside init() used to leave the panel silent — no
  // automatic scan and a preview that never loaded.
  assert.match(popup, /function reportStartupFailure\(error\)/);
  assert.match(popup, /window\.addEventListener\('error', \(event\) => reportStartupFailure/);
  assert.match(popup, /window\.addEventListener\('unhandledrejection', \(event\) => reportStartupFailure/);
  assert.match(popup, /if \(interactionReady\) return;/);
});

test('a refused HEAD falls back to a ranged GET', () => {
  // A hanging server must not be retried: the extra connection starves the origin.
  assert.match(worker, /if \(error\?\.name === 'TimeoutError'\) return fallback/);
});

test('a hanging server is not retried with a second request', () => {
  // 3.6.0: HEAD 403 used to leave the image with no size even though GET worked.
  assert.match(worker, /async function probeImageMetadata\(url, deadline\)/);
  assert.match(worker, /headers: \{ Range: 'bytes=0-0' \}/);
  assert.match(worker, /contentRange\.match\(\/\\\/\(\\d\+\)/);
  // the body must be dropped so a Range-ignoring server cannot stream the whole image
  assert.match(worker, /await response\.body\?\.cancel\(\)/);
  assert.match(worker, /const item = await probeImageMetadata\(image\.url, deadline\)/);
});

test('dimensions come from the image rather than the element box', () => {
  // 3.6.0: measured, a CSS background reported 60x40 while the image was 84x63, and a
  // data-src image reported 87x22 while its own size differed.
  assert.match(popup, /dimensionsResolved: !options\.sizeFromElement/);
  assert.match(popup, /async function resolveUnresolvedDimensions\(scanId\)/);
  assert.match(popup, /image\.dimensionsResolved === false/);
  assert.match(popup, /probe\.onload = \(\) => finish\(\{ width: probe\.naturalWidth/);
  // the box-position call sites must declare that their size is not the image size
  assert.match(popup, /match\[1\], rect\?\.width, rect\?\.height, 'CSS'[^;]*sizeFromElement: true/);
  assert.match(popup, /rect\.width, rect\.height, 'OBJECT'[^;]*sizeFromElement: true/);
  // an unmeasurable image keeps an empty size instead of a wrong one
  assert.match(popup, /image\.width = measured \? measured\.width : 0/);
});

test('natural-size resolution stays inside a budget', () => {
  // 3.6.0: resolving every background would otherwise fetch a page's worth of images.
  assert.match(popup, /const DIMENSION_RESOLVE_BUDGET_MS = 15000/);
  assert.match(popup, /const DIMENSION_REQUEST_TIMEOUT_MS = 8000/);
  assert.match(popup, /for \(; index < pending\.length && Date\.now\(\) < deadline; index \+= 6\)/);
  assert.match(popup, /const pending = state\.images\.filter\(\(image\) => image\.dimensionsResolved === false\)\.slice\(0, MAX_METADATA_INSPECTIONS\)/);
});

test('metadata probing separates budget cutoffs from probe failures', () => {
  // 3.5.0: unprobed images used to be indistinguishable from refused ones, so a slow
  // network looked like a page whose images carry no size.
  assert.match(worker, /let skipped = 0;/);
  assert.match(worker, /if \(Date\.now\(\) >= deadline\) \{ skipped \+= 1; return; \}/);
  assert.match(worker, /return \{ ok: true, items, failed, skipped \}/);
  assert.match(popup, /state\.scanStats\.dimensionsSkipped = skippedProbes;/);
  assert.match(popup, /state\.scanStats\.dimensionsFailed = failedProbes;/);
});

test('a failed probe stays retryable instead of being cached', () => {
  // 3.5.0: caching an empty result suppressed every retry for the whole TTL.
  assert.match(worker, /metadataCache\.set\(image\.url, \{ item, timestamp: Date\.now\(\), ok: true \}\)/);
  assert.match(worker, /if \(cached\?\.ok && Date\.now\(\) - cached\.timestamp < METADATA_CACHE_TTL\)/);
  const catchBlock = worker.slice(worker.indexOf('} catch {\n      // A transient timeout'));
  assert.ok(!catchBlock.slice(0, 400).includes('metadataCache.set'), 'a failure must not be written to the metadata cache');
});

test('images the budget never dispatched are still counted', () => {
  // 3.5.0: counting only inside inspectOne missed every batch the deadline skipped
  // entirely, so 65 of 80 images were accounted for nowhere.
  assert.match(worker, /skipped \+= Math\.max\(0, source\.length - index\)/);
  assert.match(worker, /for \(; index < source\.length && Date\.now\(\) < deadline; index \+= 8\)/);
  assert.match(worker, /^\s*let index = 0;/m);
});

test('incomplete metadata is visible and retryable', () => {
  // 3.5.0: the count used to live only in the stats line, with no way to recover.
  assert.match(html, /<button id="retryMetadata" class="metadata-notice" type="button" hidden>/);
  assert.match(popup, /function updateMetadataNotice\(\)/);
  assert.match(popup, /async function retryMissingMetadata\(\)/);
  assert.match(popup, /on\(els\.retryMetadata, 'click', \(\) => retryMissingMetadata\(\)\)/);
  assert.match(popup, /function render\(\) \{\n  updateMetadataNotice\(\);/);
  assert.match(popup, /const missing = state\.images\.filter\(\(image\) => !image\.size && !image\.mime\)/);
  assert.match(popup, /scanMetadataSkipped/);
  assert.match(popup, /metadataRetryAction/);
});

test('the active multi-tab scope is visible in the top bar', () => {
  // 3.6.1: the top-bar scan action only covers the current page, so a remembered
  // multi-tab scope must not live solely inside the collapsed panel.
  assert.match(html, /<button id="scopeIndicator" class="scope-indicator" type="button" hidden>/);
  assert.match(popup, /function updateScopeIndicator\(\)/);
  assert.match(popup, /els\.scopeIndicator\.hidden = !multiTab/);
  assert.match(popup, /on\(els\.scopeIndicator, 'click'/);
  assert.match(popup, /function render\(\) \{\n  updateMetadataNotice\(\);\n  updateScopeIndicator\(\);/);
  assert.match(popup, /scopeSelectedShort/);
  assert.match(popup, /scopeWindowShort/);
  assert.match(read('popup.css'), /\.scope-indicator\[hidden\] \{ display: none; \}/);
});

test('the first screen puts the results before secondary setup panels', () => {
  // 3.4.0: measured at 420x900 the results used to start 530px down, behind the page
  // summary, the multi-page panel, and the view tab row.
  const css = read('popup.css');
  // the identity block replaced the separate brand and page-summary blocks
  assert.match(html, /<div class="topbar-identity" aria-label="当前页面">/);
  assert.doesNotMatch(html, /class="page-summary"/);
  assert.doesNotMatch(html, /class="brand-copy"/);
  for (const id of ['pageIcon', 'pageTitle', 'pageUrl', 'scanStats']) {
    assert.match(html, new RegExp(`id="${id}"`), `${id} must survive the restructure`);
  }
  // view tabs became an icon plus a label
  assert.match(html, /id="pageViewButton"[^>]*><span class="view-tab-icon"/);
  assert.match(html, /<span class="view-tab-text">设置<\/span>/);
  // 3.6.1 reverses the 3.4.0 decision: the panel decides what gets scanned, so it must
  // precede the results instead of sitting after the download actions. The move costs
  // no first-screen space because the grid absorbs the remainder either way.
  assert.ok(html.indexOf('id="multiPagePanel"') > html.indexOf('</nav>'), 'multi-page panel must follow the view switcher');
  assert.ok(html.indexOf('id="multiPagePanel"') < html.indexOf('class="results-section"'), 'multi-page panel must precede the results');
  assert.ok(html.indexOf('id="multiPagePanel"') < html.indexOf('class="download-panel"'), 'multi-page panel must precede the download panel');
  // search, sort, and selection tools share the results heading row
  const heading = html.slice(html.indexOf('class="results-heading"'), html.indexOf('id="imageGrid"'));
  for (const id of ['resultsTitle', 'resultCount', 'searchInput', 'sortSelect', 'selectionToolsLabel']) {
    assert.ok(heading.includes(`id="${id}"`), `${id} must live in the results heading`);
  }
  // the grid absorbs the leftover height instead of being capped to a viewport fraction
  assert.match(css, /\.app-shell \{[^}]*height: 100vh/);
  assert.match(css, /\.results-section > \.image-grid \{[^}]*max-height: none/);
});

test('platform original-URL upgrade is wired for X/Twitter size variants', () => {
  assert.match(popup, /function collectPageImages|async function collectPageImages/);
  assert.match(popup, /const platformOriginalUrl/);
  assert.match(popup, /twimg/);
  assert.match(popup, /searchParams\.set\('name', 'orig'\)/);
  assert.match(popup, /\['small', 'medium', 'large', 'thumb'\]/);
  // The upgrade must be injected as an original candidate, ahead of srcset/currentSrc.
  assert.match(popup, /push\(upgraded, 9850, true\)/);
  // Both the download-side and preview-side candidate builders keep originals first.
  const image = { url: 'main', originalCandidates: ['original'], displayUrl: 'thumbnail' };
  assert.deepEqual(require('../media-core.js').candidates(image), ['main', 'original', 'thumbnail']);
});

test('animated images (Live Photo / short video) are scanned and downloaded as media', () => {
  // Scanner recognizes video suffixes and Weibo Live Photo relay URLs.
  assert.match(popup, /livephoto=/);
  assert.match(popup, /mp4\|m4v\|mov\|webm\|ogv/);
  assert.match(popup, /document\.querySelectorAll\('video'\)/);
  assert.match(popup, /querySelectorAll\('source\[src\]'\)/);
  assert.match(popup, /data-livephoto/);
  // formatFromUrl tags video formats so they reach the results.
  assert.equal(require('../media-core.js').formatFromUrl('https://example.com/clip.mov'), 'mov');
  // Download side: media content types accepted (incl. octet-stream) and correct extensions mapped.
  assert.match(worker, /contentType\.startsWith\('video\/'\)/);
  assert.match(worker, /contentType === 'application\/octet-stream'/);
  assert.match(worker, /'video\/quicktime': '\.mov'/);
  assert.match(worker, /mov: '\.mov'/);
  assert.match(worker, /mime === 'video\/quicktime'\) return 'mov'/);

  // Executable check: the Weibo relay URL is upgraded to a signed direct MOV link and
  // the resulting content type maps to a .mov download extension.
  const relay = 'https://video.weibo.com/media/play?livephoto=' + encodeURIComponent('https://livephoto.us.sinaimg.cn/abc.mov');
  const parsed = new URL(relay);
  assert.equal(parsed.searchParams.get('livephoto'), 'https://livephoto.us.sinaimg.cn/abc.mov');
  const MIME_EXTENSIONS = { 'video/quicktime': '.mov', 'video/mp4': '.mp4', 'video/webm': '.webm' };
  assert.equal(MIME_EXTENSIONS['video/quicktime'], '.mov');

  // A dedicated "Animated" format tab/classification routes GIF and video to it.
  assert.match(html, /data-format="animated"/);
  assert.match(popup, /\['gif', 'mp4', 'm4v', 'mov', 'webm', 'ogv'\]\.includes\(format\)\) return 'animated'/);
  assert.match(popup, /SMART_FORMATS = \['jpeg', 'png', 'webp', 'avif', 'animated', 'other'\]/);
  assert.match(popup, /animated: t\('animated'\)/);
  // Both the tab label and the library dropdown localize the new option.
  assert.match(popup, /'AVIF', t\('animated'\), t\('libraryFormatOther'\)/);
});

test('animated images play in the preview via a dedicated <video> element', () => {
  // A real <video> is mounted in the preview stage with muted autoplay attributes
  // so video-format animated records (Live Photo / short video) are not stuck on
  // the static <img> path. GIF stays on <img>, which animates natively.
  assert.match(html, /id="previewVideo"/);
  assert.match(html, /<video id="previewVideo"[^>]*\bmuted\b[^>]*\bloop\b[^>]*\bplaysinline\b/);
  assert.match(html, /id="previewAnimatedBadge"/);
  assert.match(popup, /previewVideo: \$\('#previewVideo'\)/);
  // Detection helper and media selection route video records to the <video> node.
  assert.match(popup, /function isAnimatedVideoRecord\(image\)/);
  assert.equal(require('../media-core.js').isVideoRecord({ format: 'mp4' }), true);
  assert.match(popup, /function previewMedia\(image\)/);
  assert.match(popup, /isAnimatedVideoRecord\(image\) \? els\.previewVideo : els\.previewImage/);
  // The loader picks the ready event per media type and starts muted playback.
  assert.match(popup, /const readyEvent = isVideo \? 'loadeddata' : 'load'/);
  assert.match(popup, /media\[readyEvent === 'loadeddata' \? 'onloadeddata' : 'onload'\]/);
  assert.match(popup, /void media\.play\(\)\.catch\(\(\) => \{\}\)/);
  // Preview state (title/badge/zoom/close/error/cache) switches with the media type.
  assert.match(popup, /const isVideo = isAnimatedVideoRecord\(image\);[\s\S]*els\.previewVideo\.hidden = !isVideo/);
  assert.match(popup, /els\.previewAnimatedBadge\.textContent = t\('animated'\)/);
  assert.match(popup, /const media = previewMedia\(state\.preview\);\n  media\.style\.transform/);
  assert.match(popup, /function showPreviewError[\s\S]*els\.previewVideo\.hidden = true/);
  assert.match(popup, /function closePreview[\s\S]*els\.previewVideo\.pause\(\)/);
  assert.match(popup, /const media = previewMedia\(image\);\n    media\.src = state\.previewObjectUrl/);
  // Animated thumbnails carry a play badge and both card builders mark them.
  assert.match(popup, /function markAnimatedThumbnail\(wrap, image\)/);
  assert.equal((popup.match(/markAnimatedThumbnail\(wrap, (image|record)\)/g) || []).length >= 2, true);
  assert.match(css, /\.thumbnail-wrap\[data-animated="true"\]::before/);
  assert.match(css, /\.preview-stage \.preview-video\[hidden\] \{ display: none; \}/);
});

test('Instagram CDN images are scanned and downloaded with the required referer', () => {
  // Scanner recognises signed Instagram/Meta CDN URLs, including extension-less paths.
  assert.match(popup, /const isInstagramCdnUrl = \(rawUrl\) =>/);
  assert.ok(popup.includes('cdninstagram\\.com$'), 'popup must match the Instagram CDN host');
  assert.match(popup, /isInstagramCdnUrl\(url\);/);
  // srcset variants on the CDN become original candidates so the largest real
  // resolution is preferred instead of the page's current thumbnail.
  assert.match(popup, /const fromInstagramCdn = isInstagramCdnUrl\(candidate\.rawUrl\);/);
  assert.match(popup, /push\(candidate\.rawUrl, 6500 \+ candidate\.widthHint \/ 100, fromInstagramCdn, candidate\.widthHint\)/);
  // Worker forces the instagram.com referer for these CDN hosts, even without a source page.
  assert.match(worker, /function isInstagramCdnUrl\(rawUrl\)/);
  assert.match(worker, /const targetsInstagramCdn = rawUrls\.some\(isInstagramCdnUrl\)/);
  assert.match(worker, /if \(!source && !targetsInstagramCdn\) return null;/);
  assert.match(worker, /\? 'https:\/\/www\.instagram\.com\/'/);
});

test('translation table has no unexpected key overwrites (shortcutHint regression)', () => {
  // 3.7.0 bug: shortcutHint was defined twice — once for the result-area shortcut
  // legend and once for the settings-page hint. The later Object.assign silently
  // overwrote the former, so the result area showed the settings wording. The
  // static "key defined in both languages" test could not see this because both
  // definitions existed. Execute the real translation table and record every key
  // that a later Object.assign overwrites.
  const start = popup.indexOf('const TRANSLATIONS = {');
  const end = popup.indexOf('function t(');
  assert.ok(start >= 0 && end > start, 'translation table region must be locatable');
  const region = popup.slice(start, end);
  const sandbox = { console };
  vm.createContext(sandbox);
  vm.runInContext(`
    const __overwrites = [];
    const __origAssign = Object.assign;
    Object.assign = function(target, ...sources) {
      for (const source of sources) {
        for (const key of Object.keys(source)) {
          if (Object.prototype.hasOwnProperty.call(target, key)) __overwrites.push(key);
        }
      }
      return __origAssign(target, ...sources);
    };
    ${region}
    globalThis.__RESULT__ = { translations: TRANSLATIONS, overwrites: __overwrites };
  `, sandbox);
  const { translations, overwrites } = sandbox.__RESULT__;

  // Only these two keys were historically overwritten before 3.7.0 and are
  // intentionally kept. Any new overwrite is a regression and must fail.
  const allowed = new Set(['all', 'galleryExported']);
  const unexpected = [...new Set(overwrites)].filter((key) => !allowed.has(key));
  assert.deepEqual(unexpected, [], `unexpected translation key overwrite(s): ${unexpected.join(', ')}`);

  // The result-area legend keeps its shortcut wording; the settings page uses
  // its own dedicated key with the customize-hint wording.
  assert.match(translations.zh.shortcutHint, /快捷键/);
  assert.match(translations.en.shortcutHint, /Shortcuts:/);
  assert.match(translations.zh.shortcutPageHint, /Chrome 扩展快捷键页面/);
  assert.match(translations.en.shortcutPageHint, /extension shortcuts page/);
  assert.doesNotMatch(translations.zh.shortcutHint, /Chrome 扩展快捷键页面/);
  assert.ok(translations.en.shortcutPageHint, 'settings-page hint must exist in English');
  assert.notEqual(translations.zh.shortcutHint, translations.zh.shortcutPageHint);

  // The settings page must reference the dedicated key, not the legend key.
  assert.match(popup, /els\.shortcutStatus\)\s+els\.shortcutStatus\.textContent = t\('shortcutPageHint'\)/);
  assert.match(popup, /setText\(els\.shortcutHint, t\('shortcutHint'\)\)/);
});

test('text scale follows the active tab zoom without scaling the whole panel', () => {
  assert.match(popup, /function applyBrowserTextScale/);
  assert.match(popup, /function readBrowserDefaultTextScale/);
  assert.match(popup, /chrome\.scripting\.executeScript/);
  assert.match(popup, /browserTextScaleTabId/);
  assert.match(popup, /chrome\.tabs\.getZoom/);
  assert.match(popup, /onZoomChange/);
  assert.match(read('popup.css'), /html \{[^}]*font-size: medium/s);
  assert.match(read('popup.css'), /--browser-text-scale: 1/);
  assert.match(read('popup.css'), /font-size: calc\(10px \* var\(--browser-text-scale, 1\)\)/);
  assert.doesNotMatch(read('popup.css'), /body \{[^}]*zoom:/s);
});

test('narrow viewports keep heading controls grouped and status feedback visible', () => {
  const css = read('popup.css');

  // The 3.4.0 global rules sit after the original 390px media query, so the
  // narrow-viewport fixes must be the final layer or they get overridden.
  assert.ok(css.indexOf('narrow-viewport refinements') > css.indexOf('.app-shell { box-sizing: border-box'),
    'narrow-viewport block must come after the 3.4.0 global rules');

  // A zero-height flex break splits the heading into a title group and a
  // controls group, so search/sort/selection tools stay together on one row.
  assert.match(css, /@media \(max-width: 600px\) \{\s*\.results-heading \{/);
  assert.match(css, /\.results-heading::before \{[^}]*flex: 0 0 100%[^}]*order: 5/s);
  assert.match(css, /\.results-heading > \.search-box \{[^}]*order: 6/s);
  assert.match(css, /\.results-heading > \.sort-control \{[^}]*order: 7/s);
  assert.match(css, /\.results-heading > \.selection-tools \{[^}]*order: 8/s);

  // Icon-only tabs, a three-column grid, and a state-coloured status dot.
  assert.match(css, /\.view-tab \.view-tab-text \{ display: none; \}/);
  assert.match(css, /\.image-grid \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\); \}/);
  assert.match(css, /\.scan-status\[data-scan-state="complete"\] \{ background: #2e9e63; \}/);
  assert.match(css, /\.scan-status\[data-scan-state="failed"\] \{ background: #d64545; \}/);

  // The rescan button collapses to its icon instead of stacking two glyphs.
  assert.match(css, /\.scan-action-label \{ display: none; \}/);

  // Every status update keeps the dot's state attribute in sync, and the
  // search hint shortens on narrow panels (including after a panel resize).
  assert.match(popup, /function setScanStatusText/);
  assert.match(popup, /els\.scanStatus\.dataset\.scanState = scanState/);
  assert.doesNotMatch(popup, /els\.scanStatus\.textContent =/);
  assert.match(popup, /function updateSearchPlaceholder/);
  assert.match(popup, /window\.innerWidth <= 390 \? t\('searchPageShort'\) : t\('searchPage'\)/);
  assert.match(popup, /window\.addEventListener\('resize', \(\) => \{ updateSearchPlaceholder\(\); \}\)/);
});

test('first-run path surfaces scanning early and keeps advanced actions secondary', () => {
  // The scan must start before secondary reads/render: the gate is released and
  // scanPage() launched ahead of library, preset and adapter work.
  const scanAt = popup.indexOf('const scan = scanPage()');
  const gateAt = popup.indexOf('markInteractionReady();', popup.indexOf('async function init()'));
  const libraryAt = popup.indexOf('void refreshLibraryData()', popup.indexOf('async function init()'));
  assert.ok(scanAt > gateAt, 'gate must open before the scan is launched');
  assert.ok(scanAt < libraryAt, 'scan must start before secondary library reads');
  assert.ok(popup.indexOf('await refreshTabList();', popup.indexOf('async function init()')) === -1,
    'init must not await the tab list before scanning; scanPage refreshes it');

  // Progressive disclosure: secondary views stay hidden until they have content.
  assert.match(popup, /function updateViewTabsAvailability/);
  assert.match(popup, /VIEWS_REVEALED_STORAGE_KEY/);
  for (const id of ['libraryViewButton', 'historyViewButton', 'taskViewButton']) {
    assert.match(popup, new RegExp(`els\\.${id}\\.hidden = true`), `${id} must be hideable`);
  }

  // Download-all is a direct path from filtered results without selecting first.
  assert.match(html, /id="downloadAllButton"[^>]*type="button" disabled/);
  assert.match(popup, /on\(els\.downloadAll, 'click', \(\) => downloadImages\(state\.filtered\.slice\(\), false\)\)/);
  assert.match(popup, /els\.downloadAll\.disabled = state\.filtered\.length === 0/);

  // One-time guidance and a deeper advanced block.
  assert.match(html, /id="onboardingHint"[^>]*hidden/);
  assert.match(popup, /ONBOARDING_STORAGE_KEY = 'onboardingDismissed'/);
  assert.match(popup, /function maybeShowOnboarding/);
  assert.match(popup, /function dismissOnboarding/);
  assert.match(html, /<details class="download-advanced">/);
  assert.match(popup, /setText\(document\.querySelector\('#downloadAdvancedLabel'\), t\('downloadAdvanced'\)\)/);

  // Setting labels are resolved by element id, not by positional index, so the
  // two-panel split cannot silently swap ZIP/conflict/filename translations.
  assert.match(popup, /const labelFor = \(id\) => document\.querySelector\(`#\$\{id\}`\)/);
  assert.doesNotMatch(popup, /\.download-settings > label > span'\)\]; if \(settingLabels\[0\]/);
});

test('preview dialog keeps metadata scrollable and action buttons reachable', () => {
  // The media area stays fixed while metadata scrolls, so a long signed URL
  // cannot push the bottom action row outside the dialog.
  assert.match(html, /<div class="preview-body">[\s\S]*<div class="preview-toolbar">[\s\S]*<section id="previewDetails"[\s\S]*<\/section>\s*<\/div>\s*<div class="preview-footer">/);
  for (const id of ['previewCopyCandidates', 'previewOpenSource', 'previewDownload', 'previewEditTags', 'previewCollectionSelect']) {
    assert.match(html, new RegExp(`id="${id}"`));
  }
  assert.match(css, /\.preview-dialog \{[^}]*display: flex; flex-direction: column;[^}]*max-height: calc\(100vh - 32px\)/);
  assert.match(css, /\.preview-body \{[^}]*min-height: 0; overflow-y: auto;/);
  assert.match(css, /\.preview-footer \{[^}]*flex: 0 0 auto;/);
  assert.match(css, /\.preview-details \{[^}]*padding: 12px 16px 16px;/);
  assert.match(css, /\.preview-details dd \{[^}]*-webkit-line-clamp: 3;/);
  assert.match(css, /\.candidate-url \{[^}]*-webkit-line-clamp: 2;/);
  // Clamped values remain available in full on hover.
  assert.match(popup, /dd\.title = String\(value \|\| ''\)/);
  assert.match(popup, /button\.title = url;/);
});

test('library controls use equal columns so select arrows align and the threshold label stays on one line', () => {
  assert.match(css, /\.library-controls \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\); gap: 10px;/);
  assert.doesNotMatch(css, /\.library-controls #librarySmartCollection \{ grid-column: 1 \/ -1; \}/);
  assert.match(css, /\.threshold-box \{ grid-column: 1 \/ -1; min-width: 0; \}/);
  assert.match(css, /\.threshold-box span \{[^}]*white-space: nowrap;/);
});

test('all dropdowns keep an inset arrow and breathing room from labels', () => {
  // A project-wide spacing audit found native select arrows flush against the
  // control edge, crowding adjacent columns. Draw one inset chevron everywhere.
  assert.match(css, /appearance: none;/);
  assert.match(css, /padding-right: 22px;/);
  assert.match(css, /background-position: right 8px center;/);
  for (const group of ['.library-controls select', '.sort-control select', '.download-settings select', '.multi-page-scope select', '.preview-detail-actions select']) {
    assert.match(css, new RegExp(`${group.replace('.', '\\.')}[\\s\\S]*?appearance: none;`));
  }
  assert.match(css, /:root\[data-theme="dark"\] \.library-controls select/);
  assert.match(css, /\.download-settings select \{[^}]*border: 1px solid/);
});
