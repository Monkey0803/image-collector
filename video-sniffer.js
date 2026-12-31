/* Video sniffing + HLS/DASH download service.
 *
 * Loaded into the extension service worker with importScripts AFTER video-core.js
 * and alongside service-worker.js. It relies on the following globals provided
 * by service-worker.js at call time:
 *   enqueueJob, fetchWithTimeout, prepareImageRequest, workerText, sendProgress,
 *   finishJob, getJob, createJobId, outputName, submitNamedDownload, normalizeConflictAction,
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
const videoTabGenerations = new Map();
const videoRequestGenerations = new Map();

function videoNow() { return Date.now(); }

async function loadVideoSniffState() {
  if (videoSniffStateLoaded) return;
  videoSniffStateLoaded = true;
  const generations = new Map(videoTabGenerations);
  try {
    const result = await chrome.storage.local.get({ [VIDEO_SNIFF_STATE_KEY]: true });
    videoSniffingEnabled = Boolean(result[VIDEO_SNIFF_STATE_KEY]);
  } catch { videoSniffingEnabled = false; }
  try {
    const stored = await chrome.storage.session?.get?.({ [VIDEO_SNIFF_CACHE_KEY]: {} });
    const raw = stored?.[VIDEO_SNIFF_CACHE_KEY];
    if (raw && typeof raw === 'object') {
      for (const [tabId, list] of Object.entries(raw)) {
        if (!Array.isArray(list) || videoTabGenerations.get(Number(tabId)) !== generations.get(Number(tabId))) continue;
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
function observeVideoRequest(details, phase = 'request') {
  if (!videoSniffingEnabled) return;
  const tabId = Number(details?.tabId);
  if (!Number.isFinite(tabId) || tabId < 0) return;
  const url = (typeof MediaCore !== 'undefined' ? MediaCore.normalizeMediaUrl : String)(details?.url || '');
  if (url.startsWith(chrome.runtime.getURL(''))) return;
  if (details.requestId) {
    const generation = videoTabGenerations.get(tabId) || 0;
    if (phase === 'response') {
      const request = videoRequestGenerations.get(details.requestId);
      videoRequestGenerations.delete(details.requestId);
      if (request && (request.tabId !== tabId || request.generation !== generation)) return;
    } else {
      videoRequestGenerations.set(details.requestId, { tabId, generation });
      if (videoRequestGenerations.size > 8000) videoRequestGenerations.delete(videoRequestGenerations.keys().next().value);
    }
  }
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
function rememberVideoTabUrl(tabId, url, newDocument = false) {
  if (!Number.isInteger(tabId) || tabId < 0 || !url) return;
  const page = String(url).split('#')[0];
  const previous = videoTabUrls.get(tabId);
  const entries = videoSniffCache.get(tabId);
  if (newDocument || (previous && previous !== page) || (!previous && entries && [...entries.values()].some((item) => String(item.pageUrl || '').split('#')[0] !== page))) {
    videoSniffCache.delete(tabId);
    videoTabGenerations.set(tabId, (videoTabGenerations.get(tabId) || 0) + 1);
    scheduleVideoSniffPersist();
  }
  videoTabUrls.set(tabId, page);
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

// Keep the abort controller alive through response-body reads, not just headers.
async function requestMedia(url, pageUrl, job, maxBytes, range, text = false, timeoutMs = 20000) {
  if (job.cancelled) throw new DOMException('Cancelled', 'AbortError');
  await prepareImageRequest({ url, frameUrl: pageUrl });
  if (job.cancelled) throw new DOMException('Cancelled', 'AbortError');
  const controller = new AbortController();
  job.controllers.add(controller);
  const deadline = startReadTimeout(controller, timeoutMs);
  try {
    const headers = range ? { Range: `bytes=${range.offset}-${range.offset + range.length - 1}` } : {};
    const response = await fetch(url, { credentials: 'omit', redirect: 'follow', signal: controller.signal, headers });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (range) {
      const expected = `bytes ${range.offset}-${range.offset + range.length - 1}/`;
      if (response.status !== 206 || !(response.headers.get('content-range') || '').startsWith(expected)) throw new Error('Server did not honor the requested byte range');
    }
    const mime = response.headers.get('content-type') || '';
    if (!text && /^(?:text\/|application\/(?:json|xml))/i.test(mime)) throw new Error(`Unexpected content type: ${mime}`);
    const declared = Number(response.headers.get('content-length')) || 0;
    if (declared > maxBytes) throw new Error('Stream exceeds size limit');
    const bytes = await readResponseBytes(response, maxBytes, text ? null : deadline.renew);
    if (!text && (!bytes.length || (declared && !response.headers.get('content-encoding') && bytes.length !== declared))) throw new Error('Incomplete media response');
    if (range && bytes.length !== range.length) throw new Error('Truncated byte range');
    if (job.cancelled) throw new DOMException('Cancelled', 'AbortError');
    return text ? { text: new TextDecoder().decode(bytes), url: response.url || url } : bytes;
  } catch (error) {
    if (deadline.expired() && !job.cancelled) throw new DOMException('Media request timed out', 'TimeoutError');
    throw error;
  } finally {
    deadline.stop();
    job.controllers.delete(controller);
  }
}

async function fetchBytes(url, pageUrl, job, budget, range) {
  const bytes = await requestMedia(url, pageUrl, job, budget.limit - budget.used, range);
  budget.used += bytes.length;
  return bytes;
}

async function fetchText(url, pageUrl, job) {
  return requestMedia(url, pageUrl, job, 2 * 1024 * 1024, null, true);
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

// Preview and download must resolve the same variants, validate tracks and merge audio.
async function assembleStream(media, job, settings, { jobId, failed = [], limit = MAX_STREAM_BYTES } = {}) {
  const language = settings.language || 'zh';
  const pageUrl = String(media.frameUrl || media.pageUrl || '');
  const originalUrl = media.url;
  const budget = { used: 0, limit: Math.min(limit, MAX_STREAM_BYTES) };
  let manifestUrl = media.preferredUrl || originalUrl;
  const fail = (message, code) => Object.assign(new Error(message), { code });
  const parseManifest = async (url, mime) => {
    const response = await fetchText(url, pageUrl, job);
    return VideoCore.parsePlaylist(response.text, response.url, mime, { maxHeight: media.requestedVideoHeight || settings.videoMaxHeight || 0 });
  };
  let parsed = await parseManifest(manifestUrl, media.contentType);
  if (media.requestedVideoHeight && parsed.variants?.length && !parsed.variants.some((variant) => variant.height === media.requestedVideoHeight)) throw fail(workerText(language, 'videoNoVariant'), 'stream-variant');
  let selected = MediaCore.chooseVideoVariant(parsed.variants || [], media.requestedVideoHeight || settings.videoMaxHeight || 0);
  let audioUrl = '';
  for (let depth = 0; parsed.type === 'master'; depth += 1) {
    if (depth >= 4 || !parsed.best?.url) throw fail(workerText(language, 'videoNoVariant'), 'stream-variant');
    if (parsed.best.height) selected = parsed.best;
    audioUrl = parsed.best.audioUrl || audioUrl;
    manifestUrl = parsed.best.url;
    parsed = await parseManifest(manifestUrl, 'application/vnd.apple.mpegurl');
  }
  let tracks = parsed.tracks || [parsed];
  if (audioUrl) {
    const audio = await parseManifest(audioUrl, 'application/vnd.apple.mpegurl');
    tracks = [...tracks, audio];
  }
  for (const track of tracks) {
    if (track.encryption === 'unsupported') throw fail(workerText(language, 'videoDrmUnsupported'), 'drm-unsupported');
    if (track.error) throw fail(workerText(language, 'videoUnsupported'), 'stream-unsupported');
    if (!track.complete) throw fail(workerText(language, 'videoLiveUnsupported'), 'stream-live');
    if (!track.segments?.length) throw fail(workerText(language, 'videoNoSegments'), 'stream-segments');
  }
  const total = tracks.reduce((sum, track) => sum + track.segments.length, 0);
  if (total > MAX_STREAM_SEGMENTS) throw fail(workerText(language, 'videoStreamLimit'), 'stream-limit');
  const keys = new Map();
  const decrypt = async (bytes, key, sequence) => {
    if (!key) return bytes;
    if (key.method !== 'AES-128' || !key.uri) throw fail(workerText(language, 'videoDrmUnsupported'), 'drm-unsupported');
    if (!keys.has(key.uri)) {
      const value = await requestMedia(key.uri, pageUrl, job, 16);
      if (value.length !== 16) throw fail(workerText(language, 'videoBadKey'), 'stream-key');
      keys.set(key.uri, value);
    }
    if (key.iv && !/^0x[0-9a-f]{1,32}$/i.test(key.iv)) throw fail(workerText(language, 'videoBadKey'), 'stream-key');
    const iv = key.iv ? '0x' + key.iv.slice(2).padStart(32, '0') : '';
    return decryptAes128(bytes, keys.get(key.uri), iv, sequence);
  };
  const downloaded = [];
  let completed = 0;
  for (const track of tracks) {
    const map = track.map || track.segments[0]?.map;
    for (const segment of track.segments) {
      if (segment.map && JSON.stringify(segment.map) !== JSON.stringify(map)) throw fail(workerText(language, 'videoChangedInit'), 'stream-unsupported');
    }
    const chunks = [];
    let init = null;
    if (map?.uri) init = await decrypt(await fetchBytes(map.uri, pageUrl, job, budget, map.range), map.key, 0);
    for (const segment of track.segments) {
      await waitForResume(job);
      if (job.cancelled) throw new DOMException('Cancelled', 'AbortError');
      if (jobId) sendProgress(jobId, { phase: 'downloading', completed, total, failed: 0, percent: Math.round(completed / total * 100),
        detail: workerText(language, 'videoSegment', { current: completed + 1, total }) });
      try {
        let bytes;
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try { bytes = await fetchBytes(segment.url, pageUrl, job, budget, segment.range); break; }
          catch (error) {
            if (attempt || job.cancelled || /HTTP (?:401|403|404|410|429)\b/.test(error.message)) throw error;
          }
        }
        chunks.push(await decrypt(bytes, segment.key, segment.sequence));
        completed += 1;
      } catch (error) {
        // Retrying a fragment as a standalone video would save an unplayable file.
        failed.push({ url: originalUrl, image: media, segmentIndex: completed + 1, error: readableError(error, workerText(language, 'videoSegmentFailed'), language), code: failureCode(error), stage: 'segment' });
        throw fail(workerText(language, 'videoSegmentsFailed'), 'stream-segments');
      }
    }
    downloaded.push({ init, segments: chunks });
  }
  const isMp4 = downloaded.every((track) => track.init);
  if (!isMp4 && downloaded.length !== 1) throw fail(workerText(language, 'videoSeparateTracksUnsupported'), 'stream-unsupported');
  let bytes;
  try { bytes = isMp4 ? Mp4Mux.mergeTracks(downloaded) : joinChunks(downloaded[0].segments); }
  catch { throw fail(workerText(language, 'videoInvalidStream'), 'stream-format'); }
  if (bytes.length > budget.limit) throw fail(workerText(language, 'videoStreamLimit'), 'stream-limit');
  if (!isMp4 && (bytes.length % 188 || bytes.some((value, index) => index % 188 === 0 && value !== 0x47))) throw fail(workerText(language, 'videoInvalidStream'), 'stream-format');
  if (job.cancelled) throw new DOMException('Cancelled', 'AbortError');
  return { bytes, isMp4, total, width: selected?.width, height: selected?.height };
}

/** Download every selected track before saving; never emit a partial file. */
async function downloadStreamJob(media, saveAs, jobId, settings = {}) {
  const language = settings.language || 'zh';
  const job = getJob(jobId);
  const originalUrl = String(media?.url || '');
  const failed = [];
  const finish = async (result) => {
    const done = finishJob(jobId, result);
    await saveDownloadRecord('video', [media], done, jobId, language, settings);
    return done;
  };
  try {
    await waitForResume(job);
    sendProgress(jobId, { phase: 'starting', completed: 0, total: 1, failed: 0, percent: 0, detail: workerText(language, 'videoPreparing') });
    const { bytes, isMp4, total, width, height } = await assembleStream(media, job, settings, { jobId, failed });
    const mime = isMp4 ? 'video/mp4' : 'video/mp2t';
    const filename = outputName(media, { contentType: mime, width, height }, settings);
    const downloadId = await submitNamedDownload({ url: `data:${mime};base64,${toBase64(bytes)}`, filename,
      saveAs: Boolean(saveAs), conflictAction: normalizeConflictAction(settings.conflictAction) });
    job.downloadIds.add(downloadId);
    if (job.cancelled) { await chrome.downloads.cancel(downloadId); throw new DOMException('Cancelled', 'AbortError'); }
    await waitForBrowserDownload(jobId, downloadId, [media], bytes.length);
    sendProgress(jobId, { phase: 'complete', completed: total, total, failed: 0, percent: 100, detail: workerText(language, 'videoSubmitted') });
    return finish({ ok: true, started: 1, failed: [], completedUrls: [originalUrl], filename, bytes: bytes.length });
  } catch (error) {
    const message = /size limit|exceeds ZIP/i.test(error.message || '') ? workerText(language, 'videoStreamLimit')
      : /byte range/i.test(error.message || '') ? workerText(language, 'videoRangeUnsupported')
      : readableError(error, workerText(language, 'videoSegmentsFailed'), language);
    sendProgress(jobId, { phase: job.cancelled ? 'cancelled' : 'failed', failed: failed.length || 1, percent: 100, detail: message });
    return finish({ ok: false, started: 0, failed, cancelled: job.cancelled, error: message,
      errorCode: typeof error.code === 'string' ? error.code : failureCode(error) });
  }
}

async function inspectVariants(media, job = { controllers: new Set() }) {
  const response = await fetchText(media.url, media.frameUrl || media.pageUrl || '', job);
  const parsed = VideoCore.parsePlaylist(response.text, response.url, media.contentType || media.mime);
  if (parsed.error || parsed.encryption === 'unsupported') throw new Error(parsed.error || 'DRM media is unsupported');
  return (parsed.variants || [{ width: media.width || 0, height: media.height || 0, size: 0 }]).map((variant) => ({ ...variant, url: media.url, sourceUrl: variant.url || media.url }));
}

// Expose to service-worker.js (same global scope) without polluting window.
if (typeof globalThis !== 'undefined') {
  globalThis.VideoSniffer = {
    loadVideoSniffState, observeVideoRequest, rememberVideoTabUrl,
    getSniffedVideos, clearSniffedVideos, setVideoSniffing,
    isEnabled: () => videoSniffingEnabled,
    downloadStreamJob, assembleStream, requestMedia, inspectVariants,
    MAX_STREAM_BYTES
  };
}
