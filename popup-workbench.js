/* Presentation integration for the five views. Uses the existing actions/data layer. */
let workbenchBar;
let previewReturnFocus = null;
let previewReturnResource = null;
const viewScrollPositions = new Map();
const gridControls = [];
let workbenchInitialized = false;

function currentDownloadScope() {
  return state.view === 'library'
    ? WorkbenchCore.resolveScope([...state.libraryRecords.values()], state.libraryResults, state.librarySelected, 'url')
    : WorkbenchCore.resolveScope(state.images, state.filtered, state.selected, 'id');
}

// A card spans enough short grid tracks for its actual content. Native grid placement
// preserves DOM order and keyboard navigation even while a library editor grows.
const galleryObserver = new ResizeObserver((entries) => {
  const styles = getComputedStyle(document.documentElement);
  const step = parseFloat(styles.getPropertyValue('--gallery-step'));
  const gap = parseFloat(styles.getPropertyValue('--grid-gap'));
  for (const { target, borderBoxSize } of entries) {
    const height = borderBoxSize[0]?.blockSize;
    if (!height) continue;
    target.style.setProperty('--media-rows', String(Math.ceil((height + gap) / step)));
  }
});

function showGallerySearch(input) {
  const box = input.closest('.search-box');
  box.hidden = false;
  document.querySelector(`[aria-controls="${box.id}"]`).setAttribute('aria-expanded', 'true');
  if (input === els.searchInput) updatePageFilterChips();
  input.focus();
}

function showCaptureTools() {
  if (document.querySelector('#captureTools').hidden) document.querySelector('#captureToggle').click();
}

let galleryTrigger = null;
const recentPreviewUrls = new Set();

function closeGalleryDialog() {
  if (!galleryTrigger) return;
  const trigger = galleryTrigger;
  galleryTrigger = null;
  document.querySelectorAll('#galleryBody details[open]').forEach((node) => { node.open = false; });
  document.querySelector('#galleryDialog').hidden = true;
  trigger.setAttribute('aria-expanded', 'false');
  syncModalPresentation();
  restoreInteractionFocus(trigger);
}

function bindGalleryDialog(trigger, id, label, ...nodes) {
  const body = document.querySelector('#galleryBody');
  const panel = document.createElement('section');
  panel.id = id;
  panel.className = 'gallery-section';
  panel.append(...nodes);
  body.append(panel);
  trigger.setAttribute('aria-controls', id);
  trigger.setAttribute('aria-haspopup', 'dialog');
  trigger.addEventListener('click', () => {
    galleryTrigger = trigger;
    for (const child of body.children) child.hidden = child !== panel;
    panel.querySelector('details').open = false;
    document.querySelector('#galleryDialogTitle').textContent = WorkbenchUI.label(state.language, label);
    document.querySelector('#galleryDialog').hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    body.scrollTop = 0;
    syncModalPresentation();
    document.querySelector('#galleryClose').focus();
  });
}

function initGallery() {
  const capture = document.querySelector('#captureTools');
  els.grid.addEventListener('load', (event) => {
    if (event.target.matches('img.thumbnail') && event.target.closest('article') === els.grid.firstElementChild) {
      updatePageCover(event.target);
    }
  }, true);
  const stage = document.querySelector('.preview-stage');
  new ResizeObserver(() => {
    if (state.preview && state.previewZoom !== 1) updatePreviewZoom();
  }).observe(stage);
  const syncDisclosure = (button, open) => {
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  for (const id of ['captureToggle', 'pageToolsToggle', 'libraryToolsToggle']) {
    const button = document.getElementById(id);
    const panel = document.getElementById(button.getAttribute('aria-controls'));
    syncDisclosure(button, false);
    button.addEventListener('click', () => {
      syncDisclosure(button, panel.hidden);
      if (panel === capture && !panel.hidden) els.pageView.scrollTop = 0;
    });
    panel.addEventListener('toggle', (event) => {
      if (event.target.open && panel.hidden) syncDisclosure(button, true);
    }, true);
  }
  for (const id of ['page', 'library']) {
    const search = document.getElementById(id + 'SearchToggle');
    const input = id === 'page' ? els.searchInput : els.librarySearch;
    search.addEventListener('click', () => {
      if (input.closest('.search-box').hidden) showGallerySearch(input);
      else {
        syncDisclosure(search, false);
        if (input.value) {
          input.value = '';
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      }
    });
    document.getElementById(id + 'Layout').addEventListener('click', () => {
      state.galleryLayout = state.galleryLayout === 'flow' ? 'square' : 'flow';
      updateWorkbench();
      void safeStorageSet({ galleryLayout: state.galleryLayout });
    });
  }
  const settings = document.querySelector('.wb-download-settings');
  const controls = document.querySelector('.wb-download-controls');
  const options = document.createElement('button');
  options.type = 'button';
  options.className = 'icon-button gallery-action';
  options.dataset.galleryLabel = 'downloadSettings';
  options.append(WorkbenchUI.icon('more'));
  options.setAttribute('aria-expanded', 'false');
  controls.prepend(document.querySelector('#gallerySelection'), document.querySelector('.wb-selection-actions'));
  controls.append(options);
  const mode = document.createElement('label');
  mode.className = 'settings-field';
  const name = document.createElement('span');
  name.dataset.wbLabel = 'mode';
  mode.append(name, controls.querySelector('select'));
  settings.querySelector('.wb-settings-panel').prepend(document.querySelector('.wb-view-tasks'));
  bindGalleryDialog(options, 'downloadSettingsPanel', 'downloadSettings',
    mode, document.querySelector('.wb-scope'), document.querySelector('.save-option'),
    document.querySelector('#skipDownloaded').closest('label'), settings);
  settings.before(document.querySelector('#sourceRefreshStatus'));
  const filter = document.querySelector('#openPageFilters');
  bindGalleryDialog(filter, 'galleryFilters', 'filters',
    document.querySelector('#aspectVisualTabs'), els.clearFilters, els.filterPanel);
  document.querySelector('#galleryClose').addEventListener('click', closeGalleryDialog);
  const details = document.querySelector('.wb-preview-details');
  const toggle = document.querySelector('#togglePreviewDetails');
  toggle.addEventListener('click', () => { details.open = !details.open; });
  details.addEventListener('toggle', () => toggle.setAttribute('aria-expanded', String(details.open)));
  const clear = controls.querySelector('[data-action="clear"]');
  clear.className = 'icon-button gallery-action';
  clear.append(WorkbenchUI.icon('close'));
  const keep = controls.querySelector('[data-action="keep"]');
  const notice = document.querySelector('.wb-hidden-selection');
  const warning = document.createElement('div');
  warning.className = 'selection-warning';
  notice.before(warning);
  warning.append(notice, keep);
  for (const host of document.querySelectorAll('[data-grid-control]')) {
    const label = document.createElement('label');
    const info = document.createElement('input');
    info.type = 'checkbox';
    info.dataset.galleryInfo = '';
    info.addEventListener('change', () => {
      state.galleryInfo = info.checked;
      updateWorkbench();
      void safeStorageSet({ galleryInfo: state.galleryInfo });
    });
    const text = document.createElement('span');
    text.dataset.wbLabel = 'galleryInfo';
    label.append(info, text);
    host.append(label);
  }
}

function updateGallery(language, library) {
  const root = document.documentElement;
  root.dataset.gallery = state.galleryLayout;
  root.dataset.info = String(state.galleryInfo);
  for (const checkbox of document.querySelectorAll('input[data-gallery-info]')) checkbox.checked = state.galleryInfo;
  const next = state.galleryLayout === 'flow' ? 'square' : 'flow';
  for (const id of ['pageLayout', 'libraryLayout']) {
    const button = document.getElementById(id);
    if (button.dataset.layout !== next) {
      button.dataset.galleryLabel = button.dataset.layout = next;
      button.replaceChildren(WorkbenchUI.icon(next));
    }
  }
  for (const button of document.querySelectorAll('[data-gallery-label]')) {
    button.title = WorkbenchUI.label(language, button.dataset.galleryLabel);
    button.setAttribute('aria-label', button.title);
  }
  const large = document.querySelector('[data-quick="large"]');
  large.title = language === 'en' ? 'Long edge ≥ 1920 px' : '长边 ≥ 1920 像素';
  large.setAttribute('aria-label', large.title);
  for (const input of [els.selectAll, els.selectAllLibrary]) {
    input.closest('label').hidden = (input === els.selectAll) === library;
    input.nextElementSibling.textContent = WorkbenchUI.label(language, 'allCheck');
    input.setAttribute('aria-label', t('selectAll'));
  }
  document.querySelector('#pageLoadedCount').hidden = state.pageRenderLimit >= state.filtered.length;
  document.querySelector('#libraryLoadedCount').hidden = state.libraryRenderLimit >= state.libraryResults.length;
  document.querySelector('#librarySearchToggle').classList.toggle('active', Boolean(state.librarySearch));
  document.querySelector('#libraryToolsToggle').classList.toggle('active', Boolean(state.libraryCollection || state.librarySmartCollection || state.libraryDuplicateScope !== 'all' || state.libraryFormat !== 'all'));
}

function initWorkbench() {
  if (workbenchInitialized) return;
  workbenchInitialized = true;
  initOverlayPresentation();
  document.querySelectorAll('[data-ui-icon]').forEach((node) => node.replaceChildren(WorkbenchUI.icon(node.dataset.uiIcon)));
  const navigation = document.querySelector('.view-switcher');
  navigation.setAttribute('role', 'tablist');
  const tabs = [...navigation.querySelectorAll('.view-tab')];
  const views = ['page', 'library', 'history', 'tasks', 'settings'];
  tabs.forEach((tab, index) => {
    const panel = document.getElementById(views[index] === 'tasks' ? 'taskView' : views[index] + 'View');
    tab.setAttribute('role', 'tab'); tab.setAttribute('aria-controls', panel.id); tab.tabIndex = index ? -1 : 0;
    panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
  });
  navigation.addEventListener('keydown', (event) => {
    const index = tabs.indexOf(event.target);
    if (index < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    switchView(views[next]); tabs[next].focus();
  });
  const host = document.querySelector('#workbenchDownloadBar');
  workbenchBar = WorkbenchUI.downloadBar(host, {
    download: () => { state.hasSubmittedDownload = true; updateWorkbench(); return downloadImages(currentDownloadScope().targets, state.downloadFormat === 'zip'); },
    mode: (mode) => { state.downloadFormat = mode; updateWorkbench(); },
    keep: () => {
      const library = state.view === 'library';
      const keys = new Set((library ? state.libraryResults : state.filtered).map((item) => library ? item.url : item.id));
      const selection = library ? state.librarySelected : state.selected;
      for (const key of selection) if (!keys.has(key)) selection.delete(key);
      library ? renderLibrary() : render();
    },
    clear: () => { if (state.view === 'library') clearLibrarySelection(); else { state.selected.clear(); render(); } },
    tasks: () => { closeGalleryDialog(); switchView('tasks'); }
  });
  document.querySelectorAll('[data-grid-control]').forEach((host) => {
    const label = document.createElement('label'); label.className = 'wb-grid-size';
    const text = document.createElement('span'); text.dataset.wbLabel = 'grid';
    const select = document.createElement('select'); select.dataset.wbAria = 'grid';
    for (const size of ['small', 'standard', 'large']) {
      const option = document.createElement('option'); option.value = size; option.dataset.wbLabel = size; select.append(option);
    }
    select.addEventListener('change', () => {
      state.gridSize = WorkbenchCore.normalizeGridSize(select.value);
      void safeStorageSet({ gridSize: state.gridSize }); updateWorkbench();
    });
    label.append(text, select); host.append(label); gridControls.push(select);
  });
  for (const [id, name] of [['pageViewButton', 'page'], ['libraryViewButton', 'library'], ['historyViewButton', 'history'], ['taskViewButton', 'tasks'], ['settingsViewButton', 'settings']]) {
    document.querySelector(`#${id} .view-tab-icon`)?.replaceChildren(WorkbenchUI.icon(name));
  }
  document.querySelector('#refreshButton > span')?.replaceChildren(WorkbenchUI.icon('refresh'));
  for (const selector of ['#closePreview', '#batchActionClose', '#onboardingClose']) document.querySelector(selector)?.replaceChildren(WorkbenchUI.icon('close'));
  document.querySelector('#pageIcon')?.replaceChildren(WorkbenchUI.icon('page'));
  document.querySelectorAll('.video-quick-icon').forEach((node) => node.replaceChildren(WorkbenchUI.icon('play')));
  for (const [id, icon] of [['previewPrevious', 'previous'], ['previewNext', 'next'], ['zoomOut', 'minus'], ['zoomIn', 'plus']]) document.getElementById(id)?.replaceChildren(WorkbenchUI.icon(icon));
  const previewDetails = document.querySelector('#previewDetails');
  previewDetails.append(document.querySelector('.preview-actions'));
  for (const id of ['previewCopyCandidates', 'previewOpenSource', 'previewEditTags', 'previewCollectionSelect']) previewDetails.append(document.getElementById(id));
  document.querySelector('#previewSelect').addEventListener('change', (event) => {
    const image = previewGalleryItem();
    if (image) setGallerySelection(image, state.view === 'library', event.target.checked);
  });
  document.querySelector('#previewFavorite').addEventListener('click', async () => {
    if (state.preview) { await toggleFavorite(state.preview); updatePreviewActions(); }
  });
  document.querySelector('#taskFilters').addEventListener('click', (event) => {
    const button = event.target.closest('[data-task-filter]');
    if (!button) return;
    changeTaskFilter(button.dataset.taskFilter);
  });
  document.querySelector('#previousTaskPage').addEventListener('click', () => changeTaskPage(-1));
  document.querySelector('#nextTaskPage').addEventListener('click', () => changeTaskPage(1));
  for (const id of ['libraryBack', 'historyBack', 'taskEmptyAction']) {
    document.getElementById(id).addEventListener('click', () => {
      if (id === 'taskEmptyAction' && state.taskFilter !== 'all') {
        changeTaskFilter('all');
        document.querySelector('[data-task-filter="all"]').focus();
      } else {
        switchView('page');
        els.pageViewButton.focus();
      }
    });
  }
  document.querySelector('#clearLibraryViewFilters').addEventListener('click', clearLibraryViewFilters);
  // Cards use the same compact selection/metadata design in both views.
  const batch = document.createElement('details'); batch.className = 'wb-tool-panel wb-batch-panel';
  const summary = document.createElement('summary'); summary.dataset.wbLabel = 'batchTools'; batch.append(summary);
  const content = document.createElement('div'); content.className = 'wb-tool-content';
  els.libraryBatchToolbar.after(batch); content.append(els.libraryBatchToolbar); batch.append(content);
  document.querySelector('.selection-tools-content').append(document.querySelector('.page-batch-actions'));
  const pageTools = document.createElement('details'); pageTools.className = 'wb-tool-panel';
  const pageSummary = document.createElement('summary'); pageSummary.dataset.wbLabel = 'exports'; pageTools.append(pageSummary);
  const pageContent = document.createElement('div'); pageContent.className = 'wb-tool-content';
  pageContent.append(document.querySelector('#exportJson').closest('.utility-actions'), document.querySelector('.download-utility-actions'));
  pageTools.append(pageContent); document.querySelector('#pageTools').append(pageTools);
  document.querySelector('#captureTools').append(els.videoSniffPanel);
  document.querySelectorAll('[data-settings-card="rules"], [data-settings-card="sites"]').forEach((card) => {
    const hint = document.createElement('p'); hint.className = 'wb-help'; hint.dataset.wbLabel = 'saveRules'; card.append(hint);
  });
  const appearanceHint = document.createElement('p'); appearanceHint.className = 'wb-help'; appearanceHint.dataset.wbLabel = 'instant';
  document.querySelector('[data-settings-card="appearance"]').append(appearanceHint);
  initGallery();
  updateWorkbench();
}

function clearLibraryViewFilters() {
  state.libraryScope = 'all'; state.librarySearch = ''; state.libraryCollection = ''; state.librarySmartCollection = '';
  state.libraryDuplicateScope = 'all'; state.libraryFormat = 'all'; state.libraryMinWidth = ''; state.libraryMaxWidth = '';
  state.libraryMinHeight = ''; state.libraryMaxHeight = ''; state.libraryMinSize = ''; state.libraryMaxSize = '';
  for (const [id, value] of Object.entries({ libraryMinWidth: '', libraryMaxWidth: '', libraryMinHeight: '', libraryMaxHeight: '', libraryMinSize: '', libraryMaxSize: '', libraryMinAspectRange: '0.25', libraryMaxAspectRange: '5' })) document.getElementById(id).value = value;
  els.libraryMinSizeRange.value = els.libraryMinSizeRange.min;
  els.libraryMaxSizeRange.value = els.libraryMaxSizeRange.max;
  syncLibraryMetricRange('size', null, false);
  syncLibraryMetricRange('aspect', null, false);
  refreshLibraryData();
}

function updateWorkbench() {
  if (!workbenchBar) return;
  const language = state.language;
  WorkbenchUI.translate(language);
  els.resultsTitle.textContent = language === 'en' ? 'Captured media' : '采集结果';
  els.multiPageTitle.textContent = WorkbenchUI.label(language, 'scope');
  document.querySelector('#downloadAdvancedLabel').textContent = language === 'en' ? 'Advanced naming' : '高级命名设置';
  document.documentElement.dataset.gridSize = WorkbenchCore.normalizeGridSize(state.gridSize);
  gridControls.forEach((select) => { select.value = WorkbenchCore.normalizeGridSize(state.gridSize); });
  const library = state.view === 'library';
  const hasTasks = Boolean(state.hasSubmittedDownload || state.taskRecords.length);
  const scope = currentDownloadScope();
  scope.all = !library && state.images.length === scope.targets.length && !state.searchQuery && !state.quickAsset && !els.filterPanel.classList.contains('has-active-filters');
  workbenchBar.update(scope, language, state.downloadFormat || 'files', Boolean(state.downloadSubmitting), hasTasks);
  globalThis.CollectorWorkflows?.updateOutput(scope);
  document.querySelector('#workbenchDownload').hidden = !['page', 'library'].includes(state.view);
  document.querySelector('#workbenchDownload').setAttribute('aria-label', t('downloadOptions'));
  document.querySelector('#workbenchDownloadSettingsLabel').textContent = WorkbenchUI.label(language, 'moreOutput');
  document.querySelector('#galleryClose').setAttribute('aria-label', els.closePreview.getAttribute('aria-label'));
  els.filterTitle.textContent = WorkbenchUI.label(language, 'advancedFilters');
  els.clearFilters.textContent = WorkbenchUI.label(language, 'clearFilter');
  document.querySelector('#openPageFilters').classList.toggle('active', els.filterPanel.classList.contains('has-active-filters'));
  document.querySelector('.wb-batch-panel').hidden = state.librarySelected.size === 0 && state.libraryResults.length === 0;
  Object.assign(els.selectAll, WorkbenchCore.selectionState(state.filtered, state.selected, 'id'));
  Object.assign(els.selectAllLibrary, WorkbenchCore.selectionState(state.libraryResults, state.librarySelected, 'url'));
  const loadedLabel = (loaded, total) => `${WorkbenchUI.label(language, 'loaded')} ${Math.min(loaded, total)} / ${total}`;
  document.querySelector('#pageLoadedCount').textContent = loadedLabel(state.pageRenderLimit, state.filtered.length);
  document.querySelector('#libraryLoadedCount').textContent = loadedLabel(state.libraryRenderLimit, state.libraryResults.length);
  document.querySelector('.app-shell').dataset.view = state.view;
  document.querySelector('#taskEmptyAction').textContent = WorkbenchUI.label(language, state.taskFilter === 'all' ? 'page' : 'taskAll');
  document.querySelector('#taskFilters').setAttribute('aria-label', t('taskCenter'));
  document.querySelectorAll('[data-task-filter]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.taskFilter === state.taskFilter)));
  // Global identity is meaningful in every view; scanning actions only belong to Current.
  const isPage = state.view === 'page';
  const title = document.querySelector('#workspaceViewTitle');
  if (title) { title.hidden = isPage; title.textContent = WorkbenchUI.label(language, state.view); }
  document.querySelector('.topbar-identity').hidden = !isPage;
  // Page-only export helpers are separate from settings shared by page/library.
  document.querySelector('.download-note').hidden = true;
  if (library && !state.libraryResults.length) {
    const hasSaved = state.libraryRecords.size > 0;
    const favorites = state.libraryScope === 'favorites' && ![...state.libraryRecords.values()].some((record) => record.favorite);
    document.querySelector('#libraryBack').hidden = hasSaved && !favorites;
    document.querySelector('#libraryEmpty strong').textContent = WorkbenchUI.label(language, favorites ? 'noFavorites' : hasSaved ? 'libraryFiltered' : 'libraryEmpty');
    document.querySelector('#libraryEmpty > span').textContent = WorkbenchUI.label(language, favorites ? 'favoriteHint' : hasSaved ? 'libraryFilteredHint' : 'libraryEmptyHint');
    document.querySelector('#clearLibraryViewFilters').hidden = !hasSaved;
  }
  updateGallery(language, library);
  updatePageFilterChips();
  updatePreviewActions();
}

function updatePageFilterChips() {
  const host = document.querySelector('#activeFilterChips');
  const entries = [];
  for (const axis of ['width', 'height', 'size']) {
    const range = state.filterValues[axis];
    if (range.min !== null || range.max !== null) entries.push([`${t(axis === 'size' ? 'fileSize' : axis)} ${range.min ?? 0}–${range.max ?? '∞'}${axis === 'size' ? ' KB' : ' px'}`, () => { state.filterValues[axis] = { min: null, max: null }; }]);
  }
  if (state.format !== 'all') entries.push([formatLabel(state.format), () => { state.format = 'all'; }]);
  if (state.source !== 'all') entries.push([state.source, () => { state.source = 'all'; }]);
  if (state.originalOnly) entries.push([t('originalOnly'), () => { state.originalOnly = false; els.originalOnly.checked = false; }]);
  if (state.searchQuery && els.searchInput.closest('.search-box').hidden) entries.push([state.searchQuery, () => { state.searchQuery = ''; els.searchInput.value = ''; }]);
  if (state.aspectRatio !== 'all' || state.aspectRange.min > 0.25 || state.aspectRange.max < 5) entries.push([`${t('aspectRatio')} ${state.aspectRange.min}–${state.aspectRange.max}`, () => { state.aspectRatio = 'all'; state.aspectRange = { min: 0.25, max: 5 }; els.aspectRatio.value = 'all'; }]);
  // Rebuild only when the labels change, so unrelated renders preserve keyboard focus.
  const signature = JSON.stringify(entries.map(([text]) => text));
  if (host.dataset.signature === signature) return;
  host.dataset.signature = signature; host.replaceChildren();
  for (const [text, reset] of entries) {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'wb-filter-chip';
    button.replaceChildren(document.createTextNode(text), WorkbenchUI.icon('close')); button.setAttribute('aria-label', `${t('clear')} ${text}`);
    button.addEventListener('click', () => { reset(); applyFilters(); document.querySelector('#openPageFilters').focus(); }); host.append(button);
  }
  if (entries.length) {
    const clear = document.createElement('button'); clear.type = 'button'; clear.className = 'text-button'; clear.textContent = WorkbenchUI.label(state.language, 'clearFilter');
    clear.addEventListener('click', () => { clearAllFilters(); document.querySelector('#openPageFilters').focus(); }); host.append(clear);
  }
}

function decorateResourceCard(card, image, library) {
  card.classList.add('wb-resource-card'); card.dataset.resourceUrl = image.url;
  card.classList.toggle('selected', library ? state.librarySelected.has(image.url) : state.selected.has(image.id));
  const wrap = card.querySelector('.thumbnail-wrap');
  const setRatio = (width, height) => {
    if (width > 0 && height > 0) wrap.style.setProperty('--media-ratio', String(Math.max(1 / 2.2, width / height)));
  };
  setRatio(image.width, image.height);
  if (!image.width || !image.height) {
    const media = wrap.querySelector('.thumbnail');
    const updateRatio = () => {
      const width = media.naturalWidth || media.videoWidth;
      const height = media.naturalHeight || media.videoHeight;
      setRatio(width, height);
    };
    media.addEventListener(media.tagName === 'VIDEO' ? 'loadedmetadata' : 'load', updateRatio, { once: true });
    updateRatio();
  }
  galleryObserver.observe(card, { box: 'border-box' });
  wrap.tabIndex = 0; wrap.setAttribute('role', 'button');
  wrap.setAttribute('aria-label', `${WorkbenchUI.label(state.language, 'preview')} ${mediaText(image, 'type')} ${fileName(image.url)}`);
  wrap.addEventListener('click', (event) => { if (event.target === wrap) { event.stopPropagation(); openPreview(image); } });
  wrap.addEventListener('keydown', (event) => { if (event.target !== wrap || !['Enter', ' '].includes(event.key)) return; event.preventDefault(); event.stopPropagation(); openPreview(image); });
  if (wrap.dataset.mediaKind) {
    const marker = document.createElement('span'); marker.className = 'animated-marker'; marker.setAttribute('aria-hidden', 'true');
    if (wrap.dataset.mediaKind === 'video') marker.append(WorkbenchUI.icon('play'));
    else marker.textContent = mediaText(image, 'type');
    wrap.append(marker);
  }
  const favorite = card.querySelector('.card-favorite, .library-favorite');
  favorite?.replaceChildren(WorkbenchUI.icon('star'));
  const download = card.querySelector('.single-download, .library-card-actions button:last-child');
  download?.replaceChildren(WorkbenchUI.icon('tasks'));
  if (download) {
    const shell = document.createElement('div'); shell.className = 'thumbnail-shell';
    const caption = document.createElement('span');
    caption.className = 'media-caption';
    caption.textContent = card.querySelector('.card-size').textContent;
    wrap.before(shell); shell.append(wrap, caption, download); download.classList.add('single-download');
  }
  const toggle = (event) => {
    if (event.type === 'keydown' ? event.target !== card : event.target.closest('button, input, select, textarea, a, details, .thumbnail-wrap')) return;
    if (event.type === 'keydown' && !['Enter', ' '].includes(event.key)) return;
    event.preventDefault(); card.querySelector('input[type="checkbox"]').click();
  };
  card.addEventListener('click', toggle); card.addEventListener('keydown', toggle);
  if (library) {
    card.tabIndex = 0; card.setAttribute('role', 'group'); card.setAttribute('aria-label', fileName(image.url));
    const editor = document.createElement('details'); editor.className = 'wb-card-edit';
    const summary = document.createElement('summary'); summary.title = WorkbenchUI.label(state.language, 'mediaDetails');
    summary.setAttribute('aria-label', summary.title); summary.append(WorkbenchUI.icon('edit')); editor.append(summary);
    for (const node of [...card.children]) if (node.matches('.tag-list, .card-collection, .tag-editor')) editor.append(node);
    card.append(editor);
  }
}

function resourceControlKey(node, card) {
  if (node === card) return 'card';
  if (node.matches('.tag-chip')) return 'tag:' + node.textContent;
  for (const [selector, key] of [
    ['.card-check, .library-card-check', 'selection'], ['.thumbnail-wrap', 'preview'],
    ['.card-favorite, .library-favorite', 'favorite'], ['.single-download, .library-card-actions button:last-child', 'download'],
    ['.card-collection', 'collection'], ['.tag-editor input', 'tag-input'], ['.tag-editor button', 'tag-add'], ['.wb-card-edit > summary', 'details']
  ]) if (node.matches(selector)) return key;
  return 'card';
}

function rememberResourceFocus(grid) {
  const active = document.activeElement;
  const card = active?.closest('.wb-resource-card');
  const editors = [...grid.querySelectorAll('.wb-resource-card')].map((node) => {
    const details = node.querySelector('.wb-card-edit');
    const input = node.querySelector('.tag-editor input');
    return { url: node.dataset.resourceUrl, open: details?.open, draft: input?.value || '', start: input?.selectionStart, end: input?.selectionEnd };
  });
  const focus = card && grid.contains(card) ? { url: card.dataset.resourceUrl, key: resourceControlKey(active, card) } : null;
  return { editors, focus };
}
function restoreResourceFocus(grid, saved) {
  if (!saved) return;
  const cards = new Map([...grid.querySelectorAll('.wb-resource-card')].map((node) => [node.dataset.resourceUrl, node]));
  for (const editor of saved.editors) {
    const card = cards.get(editor.url); const details = card?.querySelector('.wb-card-edit'); const input = card?.querySelector('.tag-editor input');
    if (details) details.open = Boolean(editor.open);
    if (input) { input.value = editor.draft; if (editor.start !== null && editor.start !== undefined) input.setSelectionRange(editor.start, editor.end); }
  }
  if (!saved.focus) return;
  const card = cards.get(saved.focus.url);
  const target = saved.focus.key === 'card' ? card : [...(card?.querySelectorAll('input, button, select, [tabindex], summary') || [])].find((node) => resourceControlKey(node, card) === saved.focus.key);
  (target || card || grid.closest('section')?.querySelector('input, button'))?.focus({ preventScroll: true });
}
function trapPreviewFocus(event) {
  trapDialogFocus(els.previewModal, event);
}

function setGallerySelection(image, library, selected) {
  const selection = library ? state.librarySelected : state.selected;
  const key = library ? image.url : image.id;
  if (selected) selection.add(key);
  else selection.delete(key);
  if (library) renderLibrary();
  else render();
}

// A preview can also come from outside the current grid, or outlive a rescan.
function previewGalleryItem() {
  if (!state.preview) return null;
  if (state.view === 'library') return state.libraryRecords.get(state.preview.url);
  if (state.view === 'page') return state.images.find((item) => item.url === state.preview.url);
  return null;
}

function updatePreviewActions() {
  if (!state.preview) return;
  const button = document.querySelector('#previewFavorite');
  const favorite = state.libraryRecords.get(state.preview.url)?.favorite;
  const input = document.querySelector('#previewSelect');
  const image = previewGalleryItem();
  input.closest('label').hidden = !image;
  input.checked = !!image && (state.view === 'library' ? state.librarySelected.has(image.url) : state.selected.has(image.id));
  button.title = favorite ? t('removeFavorite') : mediaText(state.preview, 'favorite');
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-pressed', String(Boolean(favorite)));
}

function restorePreviewPosition(url) {
  if (!previewReturnResource || !['page', 'library'].includes(state.view)) {
    restoreInteractionFocus(previewReturnFocus);
    return;
  }
  const library = state.view === 'library';
  const grid = library ? els.libraryGrid : els.grid;
  const index = (library ? state.libraryResults : state.filtered).findIndex((item) => item.url === url);
  const limit = library ? 'libraryRenderLimit' : 'pageRenderLimit';
  const expanded = index >= state[limit];
  if (expanded) {
    state[limit] = Math.ceil((index + 1) / 120) * 120;
    if (library) renderLibrary(); else render();
  }
  const card = [...grid.children].find((node) => node.dataset.resourceUrl === url);
  const thumb = card?.querySelector('.thumbnail-wrap');
  if (url === previewReturnResource || !thumb) restoreInteractionFocus(previewReturnFocus, thumb);
  else thumb.focus({ preventScroll: true });
  const reveal = () => {
    if (thumb && card.contains(document.activeElement)) thumb.scrollIntoView({ block: 'nearest' });
  };
  // Newly appended cards receive their masonry spans after ResizeObserver runs.
  if (expanded) requestAnimationFrame(() => requestAnimationFrame(reveal));
  else reveal();
}

// Session-only references, no additional storage or background image requests.
function mediaCover(media) {
  const width = media?.naturalWidth || media?.videoWidth;
  const height = media?.naturalHeight || media?.videoHeight;
  if (!width || !height) return null;
  const canvas = document.createElement('canvas');
  const side = Math.min(width, height);
  canvas.width = canvas.height = Math.min(side, uiSpacing('--size-grid-standard'));
  canvas.setAttribute('aria-hidden', 'true');
  try {
    canvas.getContext('2d').drawImage(media, (width - side) / 2, (height - side) / 2,
      side, side, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch { return null; }
}

let pageCoverSource = '';
function updatePageCover(media) {
  const source = state.tabScope === 'current' && media?.currentSrc;
  if (source && source === pageCoverSource && els.pageIcon.firstElementChild) return;
  const cover = source && mediaCover(media);
  pageCoverSource = cover ? source : '';
  if (cover) els.pageIcon.replaceChildren(cover);
  else els.pageIcon.textContent = els.pageIcon.dataset.fallback || '';
}

function recentPreviewItems() {
  return [...recentPreviewUrls].reverse().map((url) => state.libraryRecords.get(url) ||
    state.images.find((item) => item.url === url)).filter(Boolean);
}

function renderRecentPreviews() {
  const host = document.querySelector('#recentPreviews');
  const items = recentPreviewItems();
  const thumbnails = new Map();
  for (const grid of [els.libraryGrid, els.grid]) {
    for (const card of grid.children) {
      if (recentPreviewUrls.has(card.dataset.resourceUrl)) thumbnails.set(card.dataset.resourceUrl, card.querySelector('.thumbnail'));
    }
  }
  document.querySelector('#recentBlock').hidden = !items.length;
  host.replaceChildren();
  for (const item of items) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = mediaTitle(item) || item.name || fileName(item.url);
    button.title = button.textContent;
    const cover = mediaCover(thumbnails.get(item.url));
    if (cover) {
      button.setAttribute('aria-label', button.title);
      button.replaceChildren(cover);
    }
    button.addEventListener('click', () => openPreview(item));
    host.append(button);
  }
}

function appendHistoryDate(host, timestamp, previous) {
  const date = timestamp ? new Date(timestamp).toLocaleDateString(state.language === 'en' ? 'en-US' : 'zh-CN', { year: 'numeric', month: 'short', day: 'numeric' }) : t('unknownTime');
  if (date !== previous) { const heading = document.createElement('h3'); heading.className = 'wb-history-date'; heading.textContent = date; host.append(heading); }
  return date;
}

// Keep unaffected card nodes attached, including decoded images, media and editor focus.
function reconcileResourceGrid(grid, records, library = false) {
  const existing = new Map([...grid.children].map((card) => [card.dataset.resourceUrl, card]));
  const wanted = new Set(records.map((record) => record.url));
  for (const [url, card] of existing) if (!wanted.has(url)) { galleryObserver.unobserve(card); card.remove(); }
  const collections = library ? state.collections.map((item) => [item.id, item.name]) : [];
  records.forEach((record, index) => {
    const favorite = library ? record.favorite : state.libraryRecords.get(record.url)?.favorite;
    const signature = JSON.stringify([MediaCore.downloadDescriptor(record), record.id, record.tags, record.collectionIds, favorite, collections, state.language]);
    let card = existing.get(record.url);
    if (!card || card._collectorSignature !== signature) {
      const next = library ? createLibraryCard(record) : createCard(record);
      next._collectorSignature = signature;
      if (card?.isConnected) { galleryObserver.unobserve(card); card.replaceWith(next); }
      card = next;
    }
    if (grid.children[index] !== card) grid.insertBefore(card, grid.children[index] || null);
    const selected = library ? state.librarySelected.has(record.url) : state.selected.has(record.id);
    card.classList.toggle('selected', selected);
    card.querySelector('input[type="checkbox"]').checked = selected;
  });
  if (!library) updatePageCover(grid.firstElementChild?.querySelector('img.thumbnail'));
}

// One focus and positioning implementation for every application overlay.
function isInteractionTargetAvailable(node) {
  if (!node?.isConnected || node.disabled || node.closest('[inert], [hidden]') || !node.getClientRects().length || getComputedStyle(node).visibility === 'hidden') return false;
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    if (parent.tagName === 'DETAILS' && !parent.open && !parent.querySelector(':scope > summary')?.contains(node)) return false;
  }
  return true;
}

function restoreInteractionFocus(trigger, fallback = null) {
  let menu = trigger?.closest('details:not([open])');
  while (menu && !isInteractionTargetAvailable(menu.querySelector(':scope > summary'))) menu = menu.parentElement?.closest('details:not([open])');
  const activeDialog = activeWorkbenchModal();
  const target = [trigger, menu?.querySelector(':scope > summary'), fallback,
    activeDialog?.querySelector('button:not(:disabled)'), document.querySelector('.view-tab.active')].find(isInteractionTargetAvailable);
  target?.focus();
}

function trapDialogFocus(modal, event) {
  const controls = [...modal.querySelectorAll('button, input, select, textarea, summary, video[controls], [tabindex="0"]')]
    .filter(isInteractionTargetAvailable);
  const first = controls[0]; const last = controls.at(-1);
  if (!first) { event.preventDefault(); return; }
  if (!controls.includes(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); }
  else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

function activeWorkbenchModal() {
  if (!els.batchActionModal.hidden) return els.batchActionModal;
  if (!els.previewModal.hidden) return els.previewModal;
  return galleryTrigger ? document.querySelector('#galleryDialog') : null;
}

function syncModalPresentation() {
  const active = activeWorkbenchModal();
  // Dialogs are siblings of the view content, so inert never disables the active dialog.
  for (const node of document.querySelector('.app-shell').children) node.inert = Boolean(active && node !== active && node !== els.toast);
  if (active) document.querySelectorAll('.tool-group[open]').forEach((node) => { node.open = false; });
  updateToastPosition();
}

function setPageIcon(value, url) {
  const sameSite = els.pageUrl.title === url;
  els.pageUrl.title = url;
  try { els.pageUrl.textContent = new URL(url).hostname || url; } catch { /* Multi-page labels stay intact. */ }
  els.pageIcon.dataset.fallback = value || '';
  if (sameSite && pageCoverSource && els.pageIcon.querySelector('canvas')) return;
  if (value) els.pageIcon.textContent = value;
  else els.pageIcon.replaceChildren(WorkbenchUI.icon('page'));
}

function uiSpacing(name) { return Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0; }

function updateToastPosition() {
  if (!els.toast) return;
  const active = !els.batchActionModal.hidden ? els.batchActionModal.querySelector('.batch-action-actions')
    : !els.previewModal.hidden ? els.previewModal.querySelector('.preview-footer') : galleryTrigger ? null : document.querySelector('#workbenchDownload');
  let rect = active?.getClientRects().length ? active.getBoundingClientRect() : null;
  const inset = uiSpacing('--space-4'); const gap = uiSpacing('--space-3');
  if (!els.batchActionModal.hidden) {
    const dialog = els.batchActionModal.querySelector('.batch-action-dialog').getBoundingClientRect();
    if (dialog.top >= els.toast.getBoundingClientRect().height + inset + gap) rect = dialog;
  }
  const bottom = rect ? Math.max(inset, innerHeight - rect.top + gap) : inset;
  els.toast.style.setProperty('--toast-bottom', `${Math.min(bottom, innerHeight - inset)}px`);
}

function positionToolMenu(details) {
  const menu = details.querySelector('.tool-group-content');
  if (!details.open || !menu) return;
  const anchor = details.querySelector('summary').getBoundingClientRect();
  const gap = uiSpacing('--space-1'); const inset = uiSpacing('--space-2');
  let top = inset; let bottom = innerHeight - inset;
  for (let parent = details.parentElement; parent; parent = parent.parentElement) {
    if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(parent).overflowY)) {
      const rect = parent.getBoundingClientRect(); top = Math.max(top, rect.top); bottom = Math.min(bottom, rect.bottom);
    }
  }
  if (anchor.bottom <= top || anchor.top >= bottom) { details.open = false; return; }
  const below = Math.max(0, innerHeight - anchor.bottom - gap - inset);
  const above = Math.max(0, anchor.top - gap - inset);
  const naturalHeight = menu.scrollHeight + uiSpacing('--border-width') * 2;
  const down = naturalHeight <= below || below >= above;
  const available = down ? below : above;
  menu.style.setProperty('--menu-height', `${available}px`);
  const height = menu.getBoundingClientRect().height;
  const left = Math.max(inset, Math.min(anchor.left, innerWidth - menu.getBoundingClientRect().width - inset));
  const y = down ? anchor.bottom + gap : anchor.top - gap - height;
  menu.style.setProperty('--menu-left', `${left}px`);
  menu.style.setProperty('--menu-top', `${Math.max(inset, Math.min(y, innerHeight - height - inset))}px`);
}

function initOverlayPresentation() {
  const refresh = () => {
    updateToastPosition();
    document.querySelectorAll('.tool-group[open]').forEach(positionToolMenu);
  };
  const observer = new ResizeObserver(refresh);
  for (const node of document.querySelectorAll('#workbenchDownload, .preview-footer, .batch-action-actions')) observer.observe(node);
  window.addEventListener('resize', refresh);
  document.addEventListener('scroll', refresh, true);
  document.addEventListener('toggle', (event) => {
    if (!event.target.matches('.tool-group')) return;
    const details = event.target;
    details.querySelector('summary').setAttribute('aria-expanded', String(details.open));
    if (details.open) {
      document.querySelectorAll('.tool-group[open]').forEach((other) => { if (other !== details) other.open = false; });
      positionToolMenu(details);
    }
  }, true);
  document.addEventListener('click', (event) => {
    document.querySelectorAll('.tool-group[open]').forEach((details) => { if (!details.contains(event.target)) details.open = false; });
  });
  document.addEventListener('keydown', (event) => {
    const details = document.querySelector('.tool-group[open]');
    if (event.key === 'Escape' && details) { event.preventDefault(); details.open = false; details.querySelector('summary').focus(); }
  }, true);
}
