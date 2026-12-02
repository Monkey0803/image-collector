/* Video sniffing + HLS/DASH download service.
 *
 * Loaded into the extension service worker with importScripts AFTER video-core.js
 * and alongside service-worker.js. It relies on the following globals provided
 * by service-worker.js at call time:
 *   enqueueJob, fetchWithTimeout, prepareImageRequest, workerText, sendProgress,
 *   finishJob, getJob, createJobId, normalizeName, normalizeConflictAction,
 *   toBase64, readableError, failureCode, saveDownloadRecord, waitForResume
 *
 * Keeping this separate makes the large video pipeline reviewable and lets the
 * core (video-core.js) be unit-tested without Chrome APIs.
 */
'use strict';

const VIDEO_SNIFF_STATE_KEY = 'videoSniffingEnabled';
const VIDEO_SNIFF_CACHE_KEY = 'videoSniffCache';
const VIDEO_SNIFF_TTL = 10 * 60 * 1000;
const VIDEO_SNIFF_PER_TAB = 200;
const VIDEO_SNIFF_MAX_TABS = 40;
const MAX_STREAM_BYTES = 512 * 1024 * 1024;
const MAX_STREAM_SEGMENTS = 20000;

let videoSniffingEnabled = true;
let videoSniffStateLoaded = false;
/** @type {Map<number, Map<string, object>>} */
const videoSniffCache = new Map();
let videoSniffPersistTimer = null;

function videoNow() { return Date.now(); }

async function loadVideoSniffState() {
  if (videoSniffStateLoaded) return;
  videoSniffStateLoaded = true;
  try {
    const result = await chrome.storage.local.get({ [VIDEO_SNIFF_STATE_KEY]: true });
    videoSniffingEnabled = Boolean(result[VIDEO_SNIFF_STATE_KEY]);
  } catch { videoSniffingEnabled = false; }
  try {
    const stored = await chrome.storage.session?.get?.({ [VIDEO_SNIFF_CACHE_KEY]: {} });
    const raw = stored?.[VIDEO_SNIFF_CACHE_KEY];
    if (raw && typeof raw === 'object') {
      for (const [tabId, list] of Object.entries(raw)) {
        if (!Array.isArray(list)) continue;
        const entries = new Map();
        for (const item of list) {
          if (item?.url && videoNow() - (item.lastSeen || 0) < VIDEO_SNIFF_TTL
            && VideoCore.classifyVideoRequest(item.url, { contentType: item.contentType, pageUrl: item.pageUrl })) entries.set(item.url, item);
        }
        if (entries.size) videoSniffCache.set(Number(tabId), entries);
      }
    }
  } catch { /* Session storage is best-effort; in-memory cache still works. */ }
}

function scheduleVideoSniffPersist() {
  if (videoSniffPersistTimer) return;
  videoSniffPersistTimer = setTimeout(() => {
    videoSniffPersistTimer = null;
    const snapshot = {};
    for (const [tabId, entries] of videoSniffCache) snapshot[String(tabId)] = [...entries.values()];
    chrome.storage.session?.set?.({ [VIDEO_SNIFF_CACHE_KEY]: snapshot }).catch?.(() => {});
  }, 1200);
}

function pruneVideoSniffCache(now = videoNow()) {
  for (const [tabId, entries] of videoSniffCache) {
    for (const [url, item] of entries) if (now - (item.lastSeen || 0) >= VIDEO_SNIFF_TTL) entries.delete(url);
    if (!entries.size) videoSniffCache.delete(tabId);
  }
  while (videoSniffCache.size > VIDEO_SNIFF_MAX_TABS) {
    const oldest = videoSniffCache.keys().next().value;
    videoSniffCache.delete(oldest);
  }
}

/** Called from chrome.webRequest.onResponseStarted / onBeforeRequest. */
function observeVideoRequest(details) {
  if (!videoSniffingEnabled) return;
  const tabId = Number(details?.tabId);
  if (!Number.isFinite(tabId) || tabId < 0) return;
  const url = String(details?.url || '');
  if (url.startsWith(chrome.runtime.getURL(''))) return;
  let contentType = '';
  for (const header of details?.responseHeaders || []) {
    if (String(header?.name || '').toLowerCase() === 'content-type') {
      contentType = String(header?.value || '').split(';')[0].trim();
      break;
    }
  }
  let pageUrl = '';
  // Tab URL lookup is async; use a cached page URL when available, otherwise
  // classify from the request URL alone. The panel can enrich with tab URL.
  pageUrl = videoTabUrls.get(tabId) || '';
  let candidate;
  try {
    candidate = VideoCore.classifyVideoRequest(url, { contentType, pageUrl });
  } catch { return; }
  if (!candidate) return;
  if (candidate.kind === 'unknown' && candidate.confidence < 2 && !candidate.platform) return;

  let entries = videoSniffCache.get(tabId);
  if (!entries) { entries = new Map(); videoSniffCache.set(tabId, entries); }
  const existing = entries.get(url);
  const now = videoNow();
  if (existing) {
    Object.assign(existing, { platform: candidate.platform || existing.platform,
      kind: candidate.kind, format: candidate.format, contentType: candidate.contentType || existing.contentType });
    existing.lastSeen = now;
    existing.hits += 1;
  } else {
    entries.set(url, {
      url,
      platform: candidate.platform,
      kind: candidate.kind,
      format: candidate.format,
      contentType: candidate.contentType,
      pageUrl,
      tabId,
      firstSeen: now,
      lastSeen: now,
      hits: 1
    });
  }
  while (entries.size > VIDEO_SNIFF_PER_TAB) {
    const oldest = entries.keys().next().value;
    entries.delete(oldest);
  }
  pruneVideoSniffCache(now);
  scheduleVideoSniffPersist();
}

const videoTabUrls = new Map();
function rememberVideoTabUrl(tabId, url) {
  if (Number.isFinite(tabId) && tabId >= 0 && url) videoTabUrls.set(tabId, url);
}

function getSniffedVideos(tabId) {
  const wanted = Number(tabId);
  const source = Number.isFinite(wanted) && wanted >= 0
    ? [[wanted, videoSniffCache.get(wanted) || new Map()]]
    : [...videoSniffCache];
  const items = [];
  for (const [id, entries] of source) {
    for (const item of entries.values()) items.push({ ...item, tabId: id });
  }
  return items.sort((a, b) => b.lastSeen - a.lastSeen);
}

function clearSniffedVideos(tabId) {
  if (Number.isFinite(Number(tabId)) && Number(tabId) >= 0) videoSniffCache.delete(Number(tabId));
  else videoSniffCache.clear();
  scheduleVideoSniffPersist();
}

async function setVideoSniffing(enabled) {
  videoSniffingEnabled = Boolean(enabled);
  try { await chrome.storage.local.set({ [VIDEO_SNIFF_STATE_KEY]: videoSniffingEnabled }); } catch { /* best effort */ }
  return videoSniffingEnabled;
}

function hexToBytes(hex) {
  const clean = String(hex || '').replace(/^0x/i, '').replace(/[^0-9a-f]/gi, '');
  if (!clean || clean.length % 2) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  return out;
}

function sequenceToIv16(sequence) {
  const iv = new Uint8Array(16);
  let value = Math.max(0, Number(sequence) || 0);
  for (let i = 15; i >= 0; i -= 1) {
    iv[i] = value & 0xff;
    value = Math.floor(value / 256);
  }
  return iv;
}

async function decryptAes128(bytes, keyBytes, ivHex, sequence) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['decrypt']);
  const iv = hexToBytes(ivHex) || sequenceToIv16(sequence);
  const decrypted = await crypto.subtle.decrypt({ name: 'AES-CBC', iv }, key, bytes);
  return new Uint8Array(decrypted);
}

async function fetchBytes(url, pageUrl, job) {
  await prepareImageRequest({ url, frameUrl: pageUrl });
  const response = await fetchWithTimeout(url, { credentials: 'omit', redirect: 'follow' }, 20000);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const total = Number(response.headers.get('content-length')) || 0;
  if (total > MAX_STREAM_BYTES) throw new Error('Stream exceeds size limit');
  if (job) {
    const controller = new AbortController();
    job.controllers?.add(controller);
  }
  const reader = response.body?.getReader;
  if (!reader) return new Uint8Array(await response.arrayBuffer());
  const streamReader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await streamReader.read();
      if (done) break;
      size += value?.byteLength || 0;
      if (size > MAX_STREAM_BYTES) throw new Error('Stream exceeds size limit');
      if (value?.byteLength) chunks.push(value);
    }
  } finally {
    streamReader.releaseLock();
  }
  const out = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { out.set(chunk, offset); offset += chunk.byteLength; }
  return out;
}

async function fetchText(url, pageUrl) {
  await prepareImageRequest({ url, frameUrl: pageUrl });
  const response = await fetchWithTimeout(url, { credentials: 'omit', redirect: 'follow' }, 15000);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

function joinChunks(chunks) {
  let total = 0;
  for (const chunk of chunks) total += chunk?.byteLength || chunk?.length || 0;
  if (total > MAX_STREAM_BYTES) throw new Error('Stream exceeds size limit');
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    const view = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
    if (view.byteLength) { out.set(view, offset); offset += view.byteLength; }
  }
  return out;
}

/**
 * Download an HLS/DASH stream, remuxing segments into a single media file.
 * DRM-protected and AES-encrypted-with-sample streams are refused explicitly.
 */
async function downloadStreamJob(media, saveAs, jobId, settings = {}) {
  const language = settings.language || 'zh';
  const job = getJob(jobId);
  const pageUrl = String(media?.pageUrl || '');
  const originalUrl = String(media?.url || '');
  await waitForResume(job);
  sendProgress(jobId, { phase: 'starting', completed: 0, total: 1, failed: 0, percent: 0, detail: workerText(language, 'videoPreparing') });

  let manifestUrl = originalUrl;
  let contentType = String(media?.contentType || '');
  let parsed = VideoCore.parsePlaylist(await fetchText(manifestUrl, pageUrl), manifestUrl, contentType);

  // Master playlist: resolve the best variant and parse its media playlist.
  if (parsed.type === 'master') {
    if (!parsed.best?.url) throw new Error(workerText(language, 'videoNoVariant'));
    manifestUrl = parsed.best.url;
    parsed = VideoCore.parsePlaylist(await fetchText(manifestUrl, pageUrl), manifestUrl, 'application/vnd.apple.mpegurl');
  }
  if (parsed.error || !parsed.segments?.length) {
    throw new Error(workerText(language, parsed.error === 'unsupported manifest' ? 'videoUnsupported' : 'videoNoSegments'));
  }
  if (parsed.encryption === 'unsupported') {
    // DRM / SAMPLE-AES cannot be assembled into a plain file in a browser extension.
    return finishJob(jobId, {
      ok: false, started: 0, failed: [{ url: originalUrl, error: workerText(language, 'videoDrmUnsupported'), code: 'drm-unsupported', stage: 'parse' }],
      error: workerText(language, 'videoDrmUnsupported'), errorCode: 'drm-unsupported'
    });
  }

  const segments = parsed.segments.slice(0, MAX_STREAM_SEGMENTS);
  const chunks = [];
  if (parsed.map?.uri) chunks.push(await fetchBytes(parsed.map.uri, pageUrl, job));

  let aesKeyBytes = null;
  if (parsed.encryption === 'aes-128' && parsed.key?.uri) {
    const keyBytes = await fetchBytes(parsed.key.uri, pageUrl, job);
    if (keyBytes.byteLength !== 16) throw new Error(workerText(language, 'videoBadKey'));
    aesKeyBytes = keyBytes;
  }

  const failed = [];
  let completed = 0;
  for (const segment of segments) {
    await waitForResume(job);
    if (job.cancelled) throw new Error(workerText(language, 'cancelTask'));
    sendProgress(jobId, {
      phase: 'downloading', completed, total: segments.length, failed: failed.length,
      percent: Math.round((completed / segments.length) * 100),
      detail: workerText(language, 'videoSegment', { current: completed + 1, total: segments.length })
    });
    try {
      let bytes = await fetchBytes(segment.url, pageUrl, job);
      if (aesKeyBytes) bytes = await decryptAes128(bytes, aesKeyBytes, segment.key?.iv || parsed.key?.iv || '', segment.sequence);
      chunks.push(bytes);
      completed += 1;
    } catch (error) {
      failed.push({ url: segment.url, error: readableError(error, workerText(language, 'videoSegmentFailed'), language), code: failureCode(error), stage: 'segment' });
    }
  }
  if (!chunks.length || failed.length > segments.length / 2) {
    return finishJob(jobId, {
      ok: false, started: 0, failed,
      error: workerText(language, 'videoSegmentsFailed'), errorCode: 'stream-segments'
    });
  }

  const bytes = joinChunks(chunks);
  const isMp4 = media.kind === 'mpd' || parsed.type === 'mpd' || Boolean(parsed.map?.uri);
  const mime = isMp4 ? 'video/mp4' : 'video/mp2t';
  // fMP4 (init segment + m4s chunks) is an MP4 container; raw TS stays .ts.
  const filename = VideoCore.streamFileName(manifestUrl, isMp4 ? 'mpd' : 'm3u8');
  const dataUrl = `data:${mime};base64,${toBase64(bytes)}`;
  const downloadId = await chrome.downloads.download({
    url: dataUrl,
    filename,
    saveAs: Boolean(saveAs),
    conflictAction: normalizeConflictAction(settings.conflictAction)
  });
  job.downloadIds.add(downloadId);
  sendProgress(jobId, { phase: 'complete', completed: segments.length, total: segments.length, failed: failed.length, percent: 100, detail: workerText(language, 'videoSubmitted') });
  const result = finishJob(jobId, {
    ok: true, started: 1, failed, completedUrls: [originalUrl],
    filename, bytes: bytes.byteLength
  });
  await saveDownloadRecord('video', [{ url: originalUrl }], result, jobId, language);
  return result;
}

// Expose to service-worker.js (same global scope) without polluting window.
if (typeof globalThis !== 'undefined') {
  globalThis.VideoSniffer = {
    loadVideoSniffState, observeVideoRequest, rememberVideoTabUrl,
    getSniffedVideos, clearSniffedVideos, setVideoSniffing,
    isEnabled: () => videoSniffingEnabled,
    downloadStreamJob,
    MAX_STREAM_BYTES
  };
}
