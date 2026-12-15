/* Browser download events are the authority for saved/interrupted files. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DownloadLifecycle = api;
})(typeof globalThis === 'undefined' ? this : globalThis, () => {
  function statusesForFilter(filter) {
    const groups = { active: ['queued', 'running', 'paused', 'started'], failed: ['failed', 'partial'], completed: ['completed'] };
    return groups[filter] || null;
  }
  function summarize(record) {
    const entries = record.browserDownloads || [];
    const completedUrls = [...new Set(entries.filter((item) => item.state === 'complete').flatMap((item) => item.imageUrls || []))];
    const interrupted = entries.filter((item) => item.state === 'interrupted');
    const pending = entries.some((item) => item.state === 'in_progress');
    const browserFailures = interrupted.flatMap((item) => (item.imageUrls || []).map((url) => ({ url, candidateUrls: [url], stage: 'download', code: item.error || 'DOWNLOAD_INTERRUPTED', error: item.error || 'DOWNLOAD_INTERRUPTED' })));
    const failures = new Map((record.failedItems || []).filter((item) => !item.browserDownload).map((item) => [item.url, item]));
    for (const item of browserFailures) { const previous = failures.get(item.url); failures.set(item.url, { ...previous, ...item, candidateUrls: previous?.candidateUrls || item.candidateUrls, image: previous?.image || (record.images || []).find((image) => image.url === item.url), browserDownload: true }); }
    const failedItems = [...failures.values()];
    const cancelled = interrupted.length > 0 && interrupted.every((item) => item.error === 'USER_CANCELED') && !completedUrls.length && failedItems.every((item) => item.browserDownload);
    const terminal = Boolean(record.submissionComplete) && !pending;
    const paused = pending && entries.filter((item) => item.state === 'in_progress').every((item) => item.paused);
    const status = !terminal ? (paused ? 'paused' : 'running') : record.cancelled ? 'cancelled' : failedItems.length ? (completedUrls.length ? 'partial' : cancelled ? 'cancelled' : 'failed') : 'completed';
    const bytesReceived = entries.reduce((sum, item) => sum + Math.max(0, Number(item.bytesReceived) || 0), 0);
    const totalBytes = entries.reduce((sum, item) => sum + Math.max(0, Number(item.totalBytes) || 0), 0);
    return { status, phase: terminal ? (status === 'partial' ? 'complete' : status === 'completed' ? 'complete' : status) : 'downloading',
      completed: completedUrls.length, completedUrls, failedItems, failed: failedItems.length, bytesReceived, totalBytes,
      percent: terminal ? 100 : totalBytes > 0 ? Math.min(99, Math.round(bytesReceived / totalBytes * 100)) : Math.min(99, Math.round(completedUrls.length / Math.max(1, record.count || 1) * 100)),
      completedAt: terminal ? Date.now() : 0 };
  }

  function createDownloadLifecycle({ downloads, db, notify = async () => {} }) {
    const waiters = new Map();
    const confirmed = new Set();
    const updates = new Map();
    const errorFor = (item) => Object.assign(new Error(item.error || 'DOWNLOAD_INTERRUPTED'), { code: item.error || 'DOWNLOAD_INTERRUPTED' });
    function settle(id, item) {
      const waiter = waiters.get(id);
      if (!waiter || item.state === 'in_progress') return;
      waiters.delete(id);
      if (item.state === 'complete') waiter.resolve(item);
      else waiter.reject(errorFor(item));
    }
    function sync(id, expectedBytes = waiters.get(id)?.expectedBytes) {
      const work = (updates.get(id) || Promise.resolve()).catch(() => {}).then(async () => {
        const found = await downloads.search({ id });
        const item = found[0] || { id, state: 'interrupted', error: 'DOWNLOAD_MISSING' };
        const patch = { id, state: item.state || 'in_progress', error: item.error || '', paused: Boolean(item.paused), bytesReceived: Number(item.bytesReceived) || 0, totalBytes: Number(item.totalBytes) || 0 };
        if (patch.state === 'complete' && item.filename) patch.filename = item.filename.split(/[\\/]/).pop();
        // fileSize is the browser's post-save length. Never compare against an estimated source size.
        if (patch.state === 'complete' && expectedBytes > 0 && Number(item.fileSize) >= 0 && item.fileSize != null && Number(item.fileSize) !== expectedBytes) {
          patch.state = 'interrupted';
          patch.error = 'FILE_SIZE_MISMATCH';
        }
        const record = await db.updateBrowserDownload(id, patch).catch(() => null);
        if (record) await notify(record).catch(() => {});
        if (patch.state === 'complete') confirmed.add(id);
        settle(id, patch);
        return patch;
      });
      updates.set(id, work);
      work.finally(() => { if (updates.get(id) === work) updates.delete(id); }).catch(() => {});
      return work;
    }
    downloads.onChanged?.addListener((delta) => sync(delta.id).catch(() => {}));
    downloads.onErased?.addListener((id) => confirmed.has(id) ? Promise.resolve() : sync(id).catch(() => {}));
    async function wait(jobId, id, imageUrls, expectedBytes = 0) {
      let resolve; let reject;
      const completion = new Promise((yes, no) => { resolve = yes; reject = no; });
      // Attach a rejection handler immediately: an event can arrive during persistence.
      completion.catch(() => {});
      waiters.set(id, { resolve, reject, expectedBytes });
      await db.attachBrowserDownload(jobId, { id, imageUrls: [...imageUrls], expectedBytes, state: 'in_progress', bytesReceived: 0, totalBytes: 0 }).catch(() => null);
      try { await sync(id); } catch (error) { waiters.delete(id); reject(error); }
      return completion;
    }
    async function recover() {
      const records = await db.listTrackedDownloads();
      for (const record of records) {
        for (const item of record.browserDownloads || []) await sync(item.id, item.expectedBytes).catch(() => {});
      }
    }
    return { wait, recover, sync };
  }
  return { createDownloadLifecycle, summarize, statusesForFilter };
});
