const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveScope, selectionState, matchesTaskFilter, normalizeGridSize } = require('../workbench-core.js');
const items = [{ id: 'a', url: 'a.jpg' }, { id: 'b', url: 'b.jpg' }, { id: 'c', url: 'c.mp4' }];
test('empty selection downloads a snapshot of all filtered results', () => {
  const result = resolveScope(items, items.slice(0, 2), new Set(), 'id');
  assert.deepEqual(result.targets, items.slice(0, 2));
  assert.equal(result.selected, false);
  assert.equal(result.hiddenCount, 0);
  assert.notEqual(result.targets, items);
});
test('selection scope includes hidden resources and ignores stale IDs', () => {
  const result = resolveScope(items, [items[0]], new Set(['a', 'c', 'deleted']), 'id');
  assert.deepEqual(result.targets, [items[0], items[2]]);
  assert.equal(result.selected, true);
  assert.equal(result.hiddenCount, 1);
});
test('library scope uses URL identity and survives an empty filter result', () => {
  const result = resolveScope(items, [], new Set(['b.jpg']), 'url');
  assert.deepEqual(result.targets, [items[1]]);
  assert.equal(result.hiddenCount, 1);
  assert.deepEqual(resolveScope([], [], new Set(), 'url').targets, []);
});
test('stale selections fall back to filtered results', () => {
  assert.equal(resolveScope(items, items, new Set(['gone']), 'id').selected, false);
});
test('select all is indeterminate only for a subset of filtered results', () => {
  assert.deepEqual(selectionState(items, new Set(['a']), 'id'), { checked: false, indeterminate: true });
  assert.deepEqual(selectionState(items, new Set(['a', 'b', 'c']), 'id'), { checked: true, indeterminate: false });
  assert.deepEqual(selectionState([], new Set(['a']), 'id'), { checked: false, indeterminate: false });
});
test('task filters include paused/queued and partial failure, without dropping cancelled', () => {
  for (const status of ['queued', 'running', 'paused']) assert.ok(matchesTaskFilter(status, 'active'));
  for (const status of ['failed', 'partial']) assert.ok(matchesTaskFilter(status, 'failed'));
  assert.ok(matchesTaskFilter('completed', 'completed'));
  assert.ok(matchesTaskFilter('started', 'active'));
  assert.equal(matchesTaskFilter('started', 'completed'), false);
  assert.ok(matchesTaskFilter('cancelled', 'all'));
  assert.equal(matchesTaskFilter('cancelled', 'completed'), false);
});
test('old or malformed grid preferences default to standard', () => {
  for (const value of [undefined, null, 'unknown', {}, 0]) assert.equal(normalizeGridSize(value), 'standard');
  for (const value of ['small', 'standard', 'large']) assert.equal(normalizeGridSize(value), value);
});
