const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const popup = fs.readFileSync('popup.js', 'utf8');
function fixture(sendMessage) {
  const start = popup.indexOf('function recoverTaskState()');
  const end = popup.indexOf('async function refreshCurrentDownloadTask', start);
  const context = vm.createContext({ state: { taskRecoveryPromise: null }, chrome: { runtime: { sendMessage } }, withTimeout: (work) => work(), t: (key) => key });
  vm.runInContext(popup.slice(start, end) + ';this.recover = recoverTaskState;', context);
  return context;
}
test('later task refresh rechecks the worker instead of reusing a prior successful recovery', async () => {
  let calls = 0;
  const context = fixture(async () => { calls++; return { ok: true }; });
  await context.recover(); await context.recover();
  assert.equal(calls, 2);
});
test('overlapping recovery requests share one attempt', async () => {
  let finish; let calls = 0;
  const context = fixture(() => { calls++; return new Promise((resolve) => { finish = resolve; }); });
  const first = context.recover(); const second = context.recover();
  finish({ ok: true }); await Promise.all([first, second]);
  assert.equal(calls, 1);
});
