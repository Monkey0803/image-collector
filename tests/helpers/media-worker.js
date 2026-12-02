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
  const event = { addListener() {} };
  const storage = { get: async (defaults) => ({ ...defaults }), set: async () => {} };
  const context = { URL, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView,
    AbortController, DOMException, Blob, fetch: options.fetch || fetch, crypto: webcrypto,
    btoa: (text) => Buffer.from(text, 'binary').toString('base64'), setTimeout, clearTimeout, console,
    navigator: { language: 'en' },
    ImageCollectorDB: {
      saveDownload: async (record) => { records.push(record); },
      updateDownload: async (_, record) => { records.push(record); return record; }
    },
    chrome: {
      runtime: { id: 'qa', getURL: (file) => `chrome-extension://qa/${file}`, onMessage: event,
        onInstalled: event, onStartup: event, sendMessage: async (message) => { progress.push(message); } },
      storage: { local: storage, session: storage }, tabs: { query: async () => [], onUpdated: event },
      contextMenus: { onClicked: event },
      downloads: { download: async (request) => {
        downloadRequests.push(request);
        if (!request.url.startsWith('data:')) throw new Error('Expected fetched media bytes');
        const bytes = Buffer.from(request.url.slice(request.url.indexOf(',') + 1), 'base64');
        downloads.push({ ...request, bytes });
        if (options.outputDir) {
          fs.mkdirSync(options.outputDir, { recursive: true });
          fs.writeFileSync(path.join(options.outputDir, path.basename(request.filename)), bytes);
        }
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
  return { context, downloads, downloadRequests, progress, records, run: context.runMedia, cancel: context.cancel };
}

module.exports = { mediaWorker };
