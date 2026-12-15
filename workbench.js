/* Shared DOM controls. Actions stay in popup.js; labels and presentation live here. */
const WorkbenchUI = (() => {
  const messages = {
    zh: {
      retry: '重试', configSyncFailed: '已保存到本机，但同步失败。请重试同步。', configSaveFailed: '设置未能保存到本机，请重试；当前输入已保留。', submitFailed: '保存失败，输入已保留，请重试。', actionFailed: '操作未完成，请重试或取消。', inputRequired: '请输入内容', streamingSeparate: '流媒体会单独合并保存，其余项目按所选方式下载。', previousPage: '上一页', nextPage: '下一页', exports: '结果导出', downloadSettings: '下载设置', grid: '缩略图大小', small: '小', standard: '标准', large: '大', files: '文件', zip: 'ZIP',
      recent: '本次预览', language: '界面语言', moreOutput: '下载方案与高级选项', mode: '下载方式', noFavorites: '还没有收藏', favoriteHint: '点击图片上的星标，即可在这里找到它。', allDownload: '下载全部', pick: '选择', selected: '下载选中', results: '下载结果', items: '项', hidden: '项被筛选隐藏',
      keepVisible: '仅保留当前结果', clearSelection: '清除选择', viewTasks: '查看任务',
      historyActions: '恢复、打开或下载', captureTools: '采集范围、批量链接、站点规则与视频嗅探', galleryTools: '显示、排序、选择与导出', libraryTools: '筛选、整理与数据管理',
      square: '切换为方形网格', flow: '切换为瀑布流', galleryInfo: '显示文件信息', allAssets: '全部', search: '搜索', allCheck: '全选',
      scope: '采集范围', filters: '筛选', advancedFilters: '更多筛选', libraryManage: '集合与数据管理',
      duplicateTools: '重复与相似分析', batchTools: '整理选中项', mediaDetails: '地址、标签与集合',
      appearance: '外观与操作', scan: '扫描与视频', sites: '站点规则', data: '同步与数据', storage: '存储与清理',
      nextScan: '更改后下次扫描生效', saveRules: '保存后下次扫描生效', instant: '更改后立即生效',
      taskAll: '全部', taskActive: '进行中', taskFailed: '失败', taskCompleted: '已完成',
      emptyTasks: '当前分类没有任务', clearFilter: '清除全部筛选', noSelection: '未勾选时下载当前筛选结果',
      loaded: '已加载', preview: '预览', favorite: '收藏', taskQueued: '已提交下载，可在任务中查看进度',
      libraryEmpty: '还没有保存的素材', libraryEmptyHint: '在当前页收藏资源后，会保存在这里。',
      libraryFiltered: '没有符合条件的素材', libraryFilteredHint: '尝试清除筛选，或切换到全部图片。',
      clearLibraryFilters: '查看全部素材', page: '当前页面', library: '素材库', history: '历史', tasks: '任务', settings: '设置'
    },
    en: {
      retry: 'Retry', configSyncFailed: 'Saved locally, but cloud sync failed. Retry syncing.', configSaveFailed: 'Settings could not be saved locally. Your input is preserved; try again.', submitFailed: 'Could not save. Your input is preserved; try again.', actionFailed: 'The action could not be completed. Retry or cancel.', inputRequired: 'Enter a value', streamingSeparate: 'Streams are merged and saved separately; other items use the selected format.', previousPage: 'Previous', nextPage: 'Next', exports: 'Export results', downloadSettings: 'Download settings', grid: 'Thumbnail size', small: 'Small', standard: 'Standard', large: 'Large', files: 'Files', zip: 'ZIP',
      recent: 'Recently viewed', language: 'Language', moreOutput: 'Profiles and advanced options', mode: 'Download format', noFavorites: 'No favorites yet', favoriteHint: 'Star a photo to find it here.', allDownload: 'Download all', pick: 'Select', selected: 'Download selected', results: 'Download results', items: 'items', hidden: 'hidden by filters',
      keepVisible: 'Keep visible only', clearSelection: 'Clear selection', viewTasks: 'View tasks',
      historyActions: 'Restore, open or download', captureTools: 'Capture scope, links, site rules and video detection', galleryTools: 'Display, sorting, selection and export', libraryTools: 'Filter, organize and manage',
      square: 'Switch to square grid', flow: 'Switch to masonry', galleryInfo: 'Show file information', allAssets: 'All', search: 'Search', allCheck: 'All',
      scope: 'Capture scope', filters: 'Filters', advancedFilters: 'More filters', libraryManage: 'Collections & data',
      duplicateTools: 'Duplicates & similarity', batchTools: 'Organize selection', mediaDetails: 'Addresses, tags & collections',
      appearance: 'Appearance & controls', scan: 'Scanning & video', sites: 'Site rules', data: 'Sync & data', storage: 'Storage & cleanup',
      nextScan: 'Applies to the next scan', saveRules: 'Save to apply to the next scan', instant: 'Changes apply immediately',
      taskAll: 'All', taskActive: 'Active', taskFailed: 'Failed', taskCompleted: 'Completed',
      emptyTasks: 'No tasks in this category', clearFilter: 'Clear all filters', noSelection: 'Downloads filtered results when nothing is selected',
      loaded: 'Loaded', preview: 'Preview', favorite: 'Favorite', taskQueued: 'Download submitted. View progress in Tasks.',
      libraryEmpty: 'No saved media yet', libraryEmptyHint: 'Favorite resources on the Current page to save them here.',
      libraryFiltered: 'No matching media', libraryFilteredHint: 'Clear filters or switch to all images.',
      clearLibraryFilters: 'Show all media', page: 'Current', library: 'Library', history: 'History', tasks: 'Tasks', settings: 'Settings'
    }
  };
  function label(language, key) { return messages[language === 'en' ? 'en' : 'zh'][key] || key; }
  const paths = {
    flow: '<path d="M3 3h7v11H3zM14 3h7v6h-7zM3 18h7v3H3zM14 13h7v8h-7z"/>',
    square: '<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    filter: '<path d="M3 5h18M6 12h12M10 19h4"/>',
    page: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m3 16 5-5 4 4 3-3 6 6"/><circle cx="16" cy="8" r="1"/>',
    library: '<path d="M3 7h18v14H3zM5 3h14M4 5h16"/><path d="m6 17 4-4 3 3 2-2 3 3"/>',
    history: '<path d="M3 11a9 9 0 1 1 2 7M3 4v7h7M12 7v5l3 2"/>',
    tasks: '<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>',
    settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="15" cy="17" r="3"/>',
    star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>',
    search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5M6 6a8 8 0 0 1 14 6M4 12a8 8 0 0 0 14 6"/>',
    play: '<path d="m9 5 10 7-10 7z"/>',
    previous: '<path d="m15 5-7 7 7 7"/>',
    next: '<path d="m9 5 7 7-7 7"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M5 12h14M12 5v14"/>',
    edit: '<path d="m4 16 12-12 4 4L8 20H4zM14 6l4 4"/>',
    enabled: '<circle cx="12" cy="12" r="9"/><path d="m7 12 3 3 7-7"/>',
    disabled: '<circle cx="12" cy="12" r="9"/>',
    close: '<path d="m6 6 12 12M6 18 18 6"/>'
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '1.7');
    svg.setAttribute('stroke-linecap', 'round'); svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true'); svg.classList.add('wb-icon');
    svg.innerHTML = paths[name] || paths.page; // Only internal constant paths.
    return svg;
  }
  function translate(language) {
    document.querySelectorAll('[data-wb-label]').forEach((node) => { node.textContent = label(language, node.dataset.wbLabel); });
    document.querySelectorAll('[data-wb-aria]').forEach((node) => { node.setAttribute('aria-label', label(language, node.dataset.wbAria)); });
  }
  function clearFieldError(field) {
    if (!field) return;
    const id = `${field.id}Error`;
    document.getElementById(id)?.remove();
    field.removeAttribute('aria-invalid');
    const described = (field.getAttribute('aria-describedby') || '').split(/\s+/).filter((value) => value && value !== id);
    if (described.length) field.setAttribute('aria-describedby', described.join(' '));
    else field.removeAttribute('aria-describedby');
  }
  function fieldError(field, message) {
    if (!field) return;
    clearFieldError(field);
    const error = document.createElement('small'); error.id = `${field.id}Error`; error.className = 'form-error'; error.setAttribute('role', 'alert'); error.textContent = message;
    field.after(error); field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', [field.getAttribute('aria-describedby'), error.id].filter(Boolean).join(' '));
  }
  function clearFormNotice(host) { host?.querySelector(':scope > .form-notice')?.remove(); }
  function formNotice(host, message, retry, language) {
    if (!host) return;
    clearFormNotice(host);
    const notice = document.createElement('div'); notice.className = 'form-notice';
    const text = document.createElement('span'); text.setAttribute('role', 'alert'); text.textContent = message; notice.append(text);
    if (retry) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'subtle-button'; button.textContent = label(language, 'retry');
      button.addEventListener('click', async () => { button.disabled = true; try { await retry(); } finally { button.disabled = false; } }); notice.append(button);
    }
    host.append(notice);
  }
  function downloadBar(host, actions) {
    const existingSubmit = host.querySelector('#downloadButton');
    host.classList.add('wb-download-bar');
    host.innerHTML = '<div class="wb-scope" role="status" aria-live="polite"></div><div class="wb-hidden-selection" hidden></div><div class="wb-stream-note" hidden></div><div class="wb-selection-actions"><button type="button" data-action="keep" class="text-button"></button><button type="button" data-action="clear" class="text-button"></button></div><div class="wb-download-controls"><select aria-label="Download format"><option value="files">Files</option><option value="zip">ZIP</option></select><button type="button" class="primary-button wb-submit" disabled></button></div><button type="button" class="text-button wb-view-tasks"></button>';
    const description = host.querySelector('.wb-scope');
    const mode = host.querySelector('select');
    let submit = host.querySelector('.wb-submit');
    if (existingSubmit) { submit.replaceWith(existingSubmit); submit = existingSubmit; submit.classList.add('wb-submit'); }
    const keep = host.querySelector('[data-action="keep"]');
    const clear = host.querySelector('[data-action="clear"]');
    const tasks = host.querySelector('.wb-view-tasks');
    mode.addEventListener('change', () => actions.mode(mode.value));
    submit.addEventListener('click', actions.download);
    keep.addEventListener('click', actions.keep); clear.addEventListener('click', actions.clear);
    tasks.addEventListener('click', actions.tasks);
    return {
      update(scope, language, format, busy, hasTasks) {
        mode.value = format;
        mode.setAttribute('aria-label', language === 'en' ? 'Download format' : '下载方式');
        mode.options[0].textContent = label(language, 'files');
        const suffix = `${scope.targets.length} ${label(language, 'items')}`;
        const range = label(language, scope.selected ? 'selected' : scope.all ? 'allDownload' : 'results');
        submit.replaceChildren(icon('tasks'), document.createTextNode(`${range} ${suffix}${format === 'zip' ? ' · ZIP' : ''}`));
        submit.disabled = busy || !scope.targets.length;
        submit.setAttribute('aria-busy', String(busy));
        submit.setAttribute('aria-describedby', 'downloadScopeDescription');
        description.id = 'downloadScopeDescription';
        description.textContent = scope.selected ? `${range} · ${suffix}` : label(language, 'noSelection');
        const streamNote = host.querySelector('.wb-stream-note');
        streamNote.hidden = !scope.targets.some((item) => item.videoSniffed && item.sniffKind === 'manifest');
        streamNote.textContent = label(language, 'streamingSeparate');
        const notice = host.querySelector('.wb-hidden-selection');
        notice.hidden = !scope.hiddenCount;
        notice.textContent = language === 'en' ? `${scope.hiddenCount} selected ${label(language, 'hidden')}` : `其中 ${scope.hiddenCount} ${label(language, 'hidden')}`;
        keep.hidden = !scope.hiddenCount; clear.hidden = !scope.selected;
        keep.textContent = label(language, 'keepVisible'); clear.title = label(language, 'clearSelection'); clear.setAttribute('aria-label', clear.title);
        host.querySelector('.wb-selection-actions').hidden = !scope.selected;
        tasks.textContent = label(language, 'viewTasks'); tasks.hidden = !hasTasks;
      }
    };
  }
  return { label, icon, translate, downloadBar, fieldError, clearFieldError, formNotice, clearFormNotice };
})();
