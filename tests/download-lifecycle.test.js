const test = require('node:test');
const assert = require('node:assert/strict');
const { createDownloadLifecycle } = require('../download-lifecycle');

function fixture(initial = 'in_progress') {
  let listener;
  const items = new Map([[7, { id: 7, state: initial, bytesReceived: 0, totalBytes: 100 }]]);
  const saved = [];
  const db = {
    attachBrowserDownload: async (jobId, item) => { saved.push({ jobId, ...item }); },
    updateBrowserDownload: async (id, item) => { saved.push({ id, ...item }); return { jobId: 'job', browserDownloads: [item] }; },
    listTrackedDownloads: async () => [{ jobId: 'job', browserDownloads: [{ id: 7 }] }]
  };
  const tracker = createDownloadLifecycle({
    downloads: { search: async ({ id }) => items.has(id) ? [items.get(id)] : [], onChanged: { addListener: (fn) => { listener = fn; } } },
    db, notify: async () => {}
  });
  return { tracker, saved, change: async (state, error) => { items.set(7, { id: 7, state, error, bytesReceived: state === 'complete' ? 100 : 30, totalBytes: 100 }); await listener({ id: 7, state: { current: state } }); } };
}

test('accepted browser download stays pending until the actual file completes', async () => {
  const { tracker, saved, change } = fixture();
  let resolved = false;
  const wait = tracker.wait('job', 7, ['a.jpg']).then(() => { resolved = true; });
  await new Promise(setImmediate);
  assert.equal(resolved, false);
  assert.equal(saved[0].state, 'in_progress');
  await change('complete'); await wait;
  assert.equal(resolved, true);
  assert.ok(saved.some((item) => item.state === 'complete'));
});

test('interruption fails with browser reason and cancellation is identifiable', async () => {
  for (const code of ['NETWORK_FAILED', 'USER_CANCELED']) {
    const { tracker, change } = fixture();
    const wait = tracker.wait('job', 7, ['a.jpg']);
    const rejected = assert.rejects(wait, (error) => error.code === code);
    await new Promise(setImmediate); await change('interrupted', code); await rejected;
  }
});

test('a file that completed before registration is reconciled without waiting for another event', async () => {
  const { tracker } = fixture('complete');
  assert.equal((await tracker.wait('job', 7, ['a.jpg'])).state, 'complete');
});

test('background recovery queries persisted browser IDs', async () => {
  const { tracker, saved } = fixture('complete');
  await tracker.recover();
  assert.ok(saved.some((item) => item.id === 7 && item.state === 'complete'));
});

test('browser history removal is a traceable failure rather than a successful download', async () => {
  const { tracker } = fixture();
  await assert.rejects(tracker.wait('job', 99, ['a.jpg']), (error) => error.code === 'DOWNLOAD_MISSING');
});

const { summarize } = require('../download-lifecycle');
test('task summary stays active until browser completion and classifies partial/cancelled outcomes', () => {
  const record = { count: 2, submissionComplete: true, browserDownloads: [
    { id: 1, state: 'complete', imageUrls: ['a'] }, { id: 2, state: 'in_progress', imageUrls: ['b'] }
  ] };
  assert.equal(summarize(record).status, 'running');
  assert.equal(summarize(record).completed, 1);
  record.browserDownloads[1] = { id: 2, state: 'interrupted', error: 'NETWORK_FAILED', imageUrls: ['b'] };
  assert.equal(summarize(record).status, 'partial');
  assert.equal(summarize(record).failedItems[0].url, 'b');
  record.browserDownloads = [{ id: 1, state: 'interrupted', error: 'USER_CANCELED', imageUrls: ['a', 'b'] }];
  assert.equal(summarize(record).status, 'cancelled');
});

test('a completed ZIP confirms all included resources only after browser completion', () => {
  const record = { count: 2, submissionComplete: true, browserDownloads: [{ id: 1, state: 'complete', imageUrls: ['a', 'b'] }] };
  assert.equal(summarize(record).status, 'completed');
  assert.equal(summarize(record).completed, 2);
});

test('explicit cancellation after a successful file cannot become completed', () => {
  const result = summarize({ cancelled: true, submissionComplete: true, count: 2, failedItems: [{ url: 'b', code: 'cancelled' }], browserDownloads: [{ id: 1, imageUrls: ['a'], state: 'complete' }] });
  assert.equal(result.status, 'cancelled');
  assert.equal(result.completed, 1);
  assert.equal(result.failedItems[0].url, 'b');
});

test('erasing confirmed completed browser history does not invalidate a saved task', async () => {
  let erased;
  const updates = [];
  const tracker = createDownloadLifecycle({
    downloads: { search: async () => [{ id: 1, state: 'complete' }], onChanged: { addListener() {} }, onErased: { addListener: (fn) => { erased = fn; } } },
    db: { attachBrowserDownload: async () => {}, updateBrowserDownload: async (id, patch) => { updates.push(patch); return null; } }
  });
  await tracker.wait('job', 1, ['a']);
  const count = updates.length;
  await erased(1);
  assert.equal(updates.length, count);
});

test('known output length rejects a truncated saved file including after worker restart', async () => {
  const patches = [];
  const tracker = createDownloadLifecycle({
    downloads: { search: async () => [{ id: 7, state: 'complete', fileSize: 99 }] },
    db: {
      attachBrowserDownload: async () => {},
      updateBrowserDownload: async (_, patch) => patches.push(patch),
      listTrackedDownloads: async () => [{browserDownloads: [{id: 7, expectedBytes: 100}]}]
    }
  });
  await assert.rejects(tracker.wait('job', 7, ['video.mp4'], 100), {code: 'FILE_SIZE_MISMATCH'});
  await tracker.recover();
  assert.deepEqual(patches.map((item) => item.state), ['interrupted', 'interrupted']);
  assert.equal((await tracker.wait('other', 8, ['video.mp4'], 99)).state, 'complete');
});
