/* Pure view helpers; shared by page/library UI and Node behavioral tests. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./download-lifecycle') : root.DownloadLifecycle);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.WorkbenchCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, (DownloadLifecycle) => {
  function resolveScope(all, filtered, selectedKeys, key) {
    const selected = all.filter((item) => selectedKeys.has(item[key]));
    const visibleKeys = new Set(filtered.map((item) => item[key]));
    return {
      targets: (selected.length ? selected : filtered).slice(),
      selected: selected.length > 0,
      selectedCount: selected.length,
      hiddenCount: selected.filter((item) => !visibleKeys.has(item[key])).length
    };
  }
  function selectionState(filtered, selectedKeys, key) {
    const count = filtered.filter((item) => selectedKeys.has(item[key])).length;
    return { checked: filtered.length > 0 && count === filtered.length, indeterminate: count > 0 && count < filtered.length };
  }
  function matchesTaskFilter(status, filter) {
    const statuses = DownloadLifecycle.statusesForFilter(filter);
    return !statuses || statuses.includes(status);
  }
  function normalizeGridSize(value) {
    return ['small', 'standard', 'large'].includes(value) ? value : 'standard';
  }
  return { resolveScope, selectionState, matchesTaskFilter, normalizeGridSize };
});
