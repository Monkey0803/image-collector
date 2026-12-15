// Data-safety UI reuses the workbench's controls and shared confirmation dialog.
(function () {
  'use strict';
  const messages = {
    zh: {
      backup: '导出离线备份', restoreBackup: '恢复离线备份', trash: '回收站', restoreAll: '恢复全部', purgeAll: '永久清空', restore: '恢复', purge: '永久删除',
      preparing: '正在准备离线备份…', backingUp: '正在备份 {current}/{total}…', backupReady: '备份：{media} 个媒体文件，{missing} 项缺少媒体。',
      incomplete: '有 {count} 项没有本地媒体，是否尝试从来源读取后备份？读取失败的项目会明确列在备份中。',
      restored: '已恢复 {images} 项记录和 {media} 个媒体文件，保留 {retainedMedia} 个现有文件，{missing} 项缺少媒体，{conflicts} 项与现有内容冲突，已保留现有版本。',
      empty: '回收站为空', trashCount: '回收站：{count} 项。占用本地存储，永久删除后无法恢复。',
      purgeConfirm: '永久删除 {count} 项回收站素材及媒体文件？此操作不可撤销。',
      working: '处理中…', failed: '操作失败，请重试。恢复文件须为有效离线备份，且不超过 192 MiB。',
      restoredTrash: '已恢复 {count} 项素材。', backupNote: '备份包含当前素材、标签、集合及已有媒体文件；媒体总预算 120 MiB。缺失媒体会列出；不包含设置、历史或回收站。恢复合并保留现有媒体。',
      moved: '素材将移入回收站，可在素材库的数据管理中恢复。', more: '加载更多', shown: '已显示 {shown}/{total} 项'
    },
    en: {
      backup: 'Export offline backup', restoreBackup: 'Restore offline backup', trash: 'Recycle bin', restoreAll: 'Restore all', purgeAll: 'Empty permanently', restore: 'Restore', purge: 'Delete permanently',
      preparing: 'Preparing offline backup…', backingUp: 'Backing up {current}/{total}…', backupReady: 'Backup: {media} media file(s), {missing} missing.',
      incomplete: '{count} item(s) have no local media. Try fetching them before backing up? Any missing media will be listed in the backup.',
      restored: 'Restored {images} record(s) and {media} media file(s); kept {retainedMedia} existing file(s), {missing} missing, {conflicts} content conflict(s). Current versions were preserved.',
      empty: 'Recycle bin is empty', trashCount: 'Recycle bin: {count} item(s). Uses local storage; permanent deletion cannot be undone.',
      purgeConfirm: 'Permanently delete {count} recycled item(s) and their media? This cannot be undone.',
      working: 'Working…', failed: 'Operation failed. Retry with a valid offline backup no larger than 192 MiB.',
      restoredTrash: 'Restored {count} item(s).', backupNote: 'Includes current assets, tags, collections and available media within a 120 MiB media budget. Missing files are listed. Excludes settings, history and the recycle bin. Merge preserves existing media.',
      moved: 'Assets will move to the recycle bin. Restore them from library data management.', more: 'Load more', shown: 'Showing {shown}/{total}'
    }
  };
  const text = (key, values = {}) => (messages[state.language]?.[key] || messages.zh[key]).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
  const status = document.createElement('p');
  status.className = 'settings-field-hint'; status.setAttribute('role', 'status');
  document.querySelector('#exportOfflineBackup').parentElement.append(status);
  const note = document.createElement('p'); note.className = 'settings-field-hint'; status.before(note);
  let busy = false;
  let trashLimit = 50;
  let trashGeneration = 0;
  let trashCount = 0;
  function translate() {
    document.querySelectorAll('[data-safety-label]').forEach((node) => { node.textContent = text(node.dataset.safetyLabel); });
    note.textContent = text('backupNote');
    if (document.querySelector('#trashPanel').open) void refreshTrash().catch(() => {});
  }
  function syncTrashControls() {
    const panel = document.querySelector('#trashPanel');
    panel.setAttribute('aria-busy', String(busy));
    for (const button of panel.querySelectorAll('button')) button.disabled = busy || !trashCount;
  }
  async function run(button, work) {
    if (busy) return;
    const restoreFocus = document.activeElement === button && button.closest('#trashList');
    busy = true; syncTrashControls(); button.disabled = true; button.setAttribute('aria-busy', 'true');
    status.textContent = text('working');
    try { await work(); }
    catch { status.textContent = text('failed'); showToast(text('failed')); }
    finally {
      busy = false;
      button.disabled = false;
      button.removeAttribute('aria-busy');
      syncTrashControls();
      if (restoreFocus && document.activeElement === document.body) {
        (document.querySelector('#trashList button') || document.querySelector('#trashPanel > summary')).focus();
      }
    }
  }
  async function refreshTrash() {
    const generation = ++trashGeneration;
    const rows = await ImageCollectorDB.listTrash();
    if (generation !== trashGeneration) return;
    trashCount = rows.length;
    const list = document.querySelector('#trashList'); list.replaceChildren();
    document.querySelector('#trashSummary').textContent = text(rows.length ? 'trashCount' : 'empty', { count: rows.length }) + (rows.length ? ' · ' + text('shown', { shown: Math.min(trashLimit, rows.length), total: rows.length }) : '');
    // Keep a large recycle bin usable without constructing thousands of nodes.
    for (const row of rows.slice(0, trashLimit)) {
      const item = document.createElement('div'); item.className = 'history-item';
      const title = document.createElement('span'); title.className = 'history-item-copy'; title.textContent = mediaTitle(row.image) || row.image.filename || row.image.url; title.title = row.image.url;
      const actions = document.createElement('div'); actions.className = 'utility-actions';
      for (const action of ['restore', 'purge']) {
        const button = document.createElement('button'); button.type = 'button'; button.className = action === 'purge' ? 'subtle-button danger' : 'subtle-button'; button.textContent = text(action);
        button.addEventListener('click', () => action === 'restore' ? run(button, async () => {
          await ImageCollectorDB.restoreTrash([row.id]); await refresh(); status.textContent = text('restoredTrash', { count: 1 });
        }) : purge([row.id]));
        actions.append(button);
      }
      item.append(title, actions); list.append(item);
    }
    if (rows.length > trashLimit) {
      const more = document.createElement('button'); more.type = 'button'; more.className = 'subtle-button'; more.textContent = text('more');
      more.addEventListener('click', async () => { trashLimit += 50; await refreshTrash(); list.querySelectorAll('.history-item')[trashLimit - 50]?.querySelector('button')?.focus(); });
      list.append(more);
    }
    syncTrashControls();
  }
  async function refresh() { await refreshLibraryData(); await refreshTrash(); await loadStorageStats(); }
  async function purge(ids) {
    if (busy || !ids.length) return;
    await confirmUIAction(text('purgeConfirm', { count: ids.length }), async () => { await ImageCollectorDB.purgeTrash(ids); await refresh(); });
  }
  document.querySelector('#exportOfflineBackup').addEventListener('click', (event) => run(event.currentTarget, async () => {
    status.textContent = text('preparing');
    let backup = await ImageCollectorDB.exportOfflineBackup();
    if (backup.missing.length && await confirmUIAction(text('incomplete', { count: backup.missing.length }))) {
      const records = new Map(backup.images.map((image) => [image.url, image]));
      for (const [index, url] of backup.missing.entries()) {
        status.textContent = text('backingUp', { current: index + 1, total: backup.missing.length });
        await requestImageCache(records.get(url));
      }
      backup = await ImageCollectorDB.exportOfflineBackup();
    }
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    try { await chrome.downloads.download({ url, filename: `image-collector-offline-${dateStamp()}.json`, saveAs: state.saveAs, conflictAction: 'uniquify' }); }
    finally { setTimeout(() => URL.revokeObjectURL(url), 30000); }
    status.textContent = text('backupReady', { media: backup.media.length, missing: backup.missing.length });
  }));
  document.querySelector('#importOfflineBackup').addEventListener('click', () => { if (!busy) document.querySelector('#offlineBackupFile').click(); });
  document.querySelector('#offlineBackupFile').addEventListener('change', (event) => {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    void run(document.querySelector('#importOfflineBackup'), async () => {
      if (file.size > LibraryBackup.MAX_FILE_BYTES) throw new Error('Backup too large');
      const result = await ImageCollectorDB.importOfflineBackup(JSON.parse(await file.text()));
      notifyCollectionsChanged(); await refresh();
      status.textContent = text('restored', result);
    });
  });
  document.querySelector('#trashPanel').addEventListener('toggle', () => { if (document.querySelector('#trashPanel').open) void refreshTrash().catch(() => { document.querySelector('#trashSummary').textContent = text('failed'); }); });
  document.querySelector('#restoreAllTrash').addEventListener('click', (event) => run(event.currentTarget, async () => {
    const rows = await ImageCollectorDB.listTrash(); const count = await ImageCollectorDB.restoreTrash(rows.map((row) => row.id));
    await refresh(); status.textContent = text('restoredTrash', { count });
  }));
  document.querySelector('#purgeAllTrash').addEventListener('click', async () => { try { await purge((await ImageCollectorDB.listTrash()).map((row) => row.id)); } catch { status.textContent = text('failed'); } });
  new MutationObserver(translate).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  window.addEventListener('collector-library-changed', () => { if (document.querySelector('#trashPanel').open) void refreshTrash().catch(() => {}); });
  window.addEventListener('collector-trash-changed', () => { if (document.querySelector('#trashPanel').open) void refreshTrash().catch(() => {}); });
  translate();
})();
