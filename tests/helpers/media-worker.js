const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const root = path.join(__dirname, '..', '..');

// Run the actual worker and queue. Only Chrome persistence/download APIs are
// substituted; HTTP fetch, manifest parsing, decryption and output bytes are real.
function mediaWorker(options = {}) {
  const downloads = [];
  const downloadRequests = [];
  const progress = [];
  const records = [];
  const tasks = new Map();
  const browserItems = new Map();
  const changed = [];
  let dispatchMessage;
  const event = { addListener() {} };
  const storage = { get: async (defaults) => ({ ...defaults }), set: async () => {} };
  const context = { URL, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView,
    AbortController, DOMException, Blob, fetch: options.fetch || fetch, crypto: webcrypto,
    btoa: (text) => Buffer.from(text, 'binary').toString('base64'), setTimeout, clearTimeout, console,
    navigator: { language: 'en' },
    ImageCollectorDB: {
      saveDownload: async (record) => { tasks.set(record.id, { ...record }); records.push(record); return record; },
      updateDownload: async (id, updates) => { const previous = tasks.get(id) || {}; const record = { ...previous, ...(typeof updates === 'function' ? updates(previous) : updates) }; tasks.set(id, record); records.push(record); return record; },
      attachBrowserDownload: async (id, item) => { const record = tasks.get(id); if (record) record.browserDownloads = [...(record.browserDownloads || []), item]; },
      updateBrowserDownload: async (id, patch) => { for (const record of tasks.values()) if (record.browserDownloads?.some((item) => item.id === id)) { record.browserDownloads = record.browserDownloads.map((item) => item.id === id ? { ...item, ...patch } : item); Object.assign(record, context.DownloadLifecycle.summarize(record)); return record; } return null; },
      listTrackedDownloads: async () => [...tasks.values()].filter((record) => record.browserDownloads?.length),
      getDownload: async (id) => tasks.get(id),
      recoverInterruptedDownloads: async () => 0
    },
    chrome: {
      runtime: { id: 'qa', getURL: (file) => `chrome-extension://qa/${file}`, onMessage: { addListener: (fn) => { dispatchMessage = fn; } },
        onInstalled: event, onStartup: event, sendMessage: async (message) => { progress.push(message); } },
      storage: { local: storage, session: storage }, tabs: { query: async () => [], onUpdated: event },
      contextMenus: { onClicked: event },
      downloads: { onDeterminingFilename: options.onDeterminingFilename, onChanged: { addListener: (listener) => changed.push(listener) }, search: async ({id}) => browserItems.has(id) ? [browserItems.get(id)] : [], download: async (request) => {
        downloadRequests.push(request);
        if (!request.url.startsWith('data:')) throw new Error('Expected fetched media bytes');
        const bytes = Buffer.from(request.url.slice(request.url.indexOf(',') + 1), 'base64');
        downloads.push({ ...request, bytes });
        if (options.outputDir) {
          fs.mkdirSync(options.outputDir, { recursive: true });
          fs.writeFileSync(path.join(options.outputDir, path.basename(request.filename)), bytes);
        }
        browserItems.set(downloads.length, { id: downloads.length, state: options.downloadState || 'complete', bytesReceived: bytes.length, totalBytes: bytes.length });
        return downloads.length;
      }, cancel: async () => {} }
    }
  };
  vm.createContext(context);
  context.importScripts = (...files) => {
    for (const file of files) if (file !== 'library.js') vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  };
  vm.runInContext(fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8'), context, { filename: 'service-worker.js' });
  vm.runInContext('this.runMedia = (media, settings = {}, id = "qa-job") => enqueueVideoDownload(media, {language:"en", ...settings}, id); this.cancel = cancelDownload; this.jobs = activeJobs;', context);
  const changeDownload = async (id, state, error) => { browserItems.set(id, { ...browserItems.get(id), state, error }); await Promise.all(changed.map((listener) => listener({ id, state: { current: state } }))); };
  const dispatch = (message) => new Promise((resolve) => dispatchMessage(message, { id: 'qa' }, resolve));
  return { context, dispatch, downloads, downloadRequests, progress, records, tasks, changeDownload, run: context.runMedia, cancel: context.cancel };
}

module.exports = { mediaWorker };
