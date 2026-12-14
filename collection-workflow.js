/* Pure collection identity, completed-download matching and pasted-link rules. */
(function (global) {
  'use strict';
  function identities(image = {}) {
    const keys = [];
    if (image.contentHash) keys.push(`hash:${image.contentHash}`);
    if (image.youtubeId && image.youtubeItag) keys.push(`youtube:${image.youtubeId}:${image.youtubeItag}`);
    try {
      const url = new URL(image.url);
      url.hash = '';
      keys.push(`url:${url.href}`);
      // Strip only known transport signatures on known media CDNs. Keep all
      // representation selectors (including stp, name, format and efg).
      if (/(^|\.)(cdninstagram\.com|fbcdn\.net|sinaimg\.cn|weibocdn\.com)$/.test(url.hostname)) {
        for (const key of [...url.searchParams.keys()]) {
          if (/^(oh|oe|expires|expire|signature|sig|token|_nc_.*)$/i.test(key)) url.searchParams.delete(key);
        }
        url.searchParams.sort(); keys.push(`asset:${url.href}`);
      }
    } catch { /* Unusable URLs cannot establish an identity. */ }
    return keys.map((key) => key + (image.requestedVideoHeight ? `:quality=${image.requestedVideoHeight}` : ''));
  }
  function outputKey(settings = {}) {
    settings ||= {};
    return JSON.stringify([settings.imageFormat || 'original', Number(settings.imageMaxEdge) || 0, Number(settings.videoMaxHeight) || 0]);
  }
  function downloadIdentities(image) {
    const keys = identities(image);
    return image.contentHash ? keys.filter((key) => key.startsWith('hash:')) : keys;
  }
  function downloadIndex(records, settings) {
    const confirmed = new Set();
    for (const record of records) {
      if (outputKey(record.options) !== outputKey(settings)) continue;
      const completed = new Set((record.browserDownloads || []).filter((item) => item.state === 'complete').flatMap((item) => item.imageUrls || []));
      for (const image of record.images || []) if (completed.has(image.url)) downloadIdentities(image).forEach((key) => confirmed.add(key));
    }
    return confirmed;
  }
  function partitionDownloads(images, records, settings) {
    const confirmed = downloadIndex(records, settings);
    const skipped = []; const pending = [];
    for (const image of images) (downloadIdentities(image).some((key) => confirmed.has(key)) ? skipped : pending).push(image);
    return { pending, skipped };
  }
  function matchFresh(previous, candidates) {
    const keys = new Set(identities(previous));
    const matches = candidates.filter((image) => previous.contentHash && image.contentHash ? previous.contentHash === image.contentHash : identities({ ...image, requestedVideoHeight: previous.requestedVideoHeight }).some((key) => keys.has(key)));
    return matches.length === 1 ? matches[0] : null;
  }
  function parseLinks(value) {
    const lines = String(value || '').split(/\s+/).filter(Boolean);
    if (lines.length > 500) throw new Error('At most 500 links per batch');
    const items = []; const invalid = []; const seen = new Set(); let duplicates = 0;
    for (const raw of lines) {
      try {
        const url = new URL(raw);
        if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error('HTTP(S) required');
        const media = /\.(?:jpe?g|png|webp|avif|gif|svg|bmp|ico|mp4|m4v|mov|webm|ogv|m3u8|mpd)$/i.test(url.pathname);
        if (media) url.hash = '';
        if (seen.has(url.href)) { duplicates++; continue; }
        seen.add(url.href);
        items.push({ url: url.href, kind: media ? 'media' : 'page' });
      } catch { invalid.push(raw); }
    }
    return { items, invalid, duplicates };
  }
  function mediaLink(raw) {
    const media = typeof module === 'object' && module.exports ? require('./media-core') : global.MediaCore;
    const parsed = parseLinks(raw);
    if (parsed.items.length !== 1 || parsed.items[0].kind !== 'media' || parsed.invalid.length) throw new Error('Invalid media URL');
    const url = parsed.items[0].url;
    const manifest = /\.(m3u8|mpd)$/i.exec(new URL(url).pathname);
    const format = manifest ? manifest[1].toLowerCase() : media.formatFromUrl(url);
    return { url, candidateUrls: [url], format, videoMedia: media.isVideoRecord({ url, format }), videoSniffed: Boolean(manifest), sniffKind: manifest ? 'manifest' : 'direct' };
  }
  function createBatch(input, id, now = Date.now()) {
    const { items, duplicates, invalid } = parseLinks(input);
    const rows = items.map((item) => ({ ...item, state: 'pending', images: [] }));
    // Rejected input may contain credentials. Persist positions, never rejected strings.
    const positions = invalid.map((_, index) => index + 1);
    return { id, createdAt: now, updatedAt: now, rows, total: rows.length, duplicates, invalid: positions, processed: 0, failed: 0, found: 0 };
  }
  function batchQueue(rows, mode, index) {
    return rows.filter((row, i) => mode === 'one' ? i === index && row.state === 'failed'
      : mode === 'failed' ? row.state === 'failed' : row.state === 'pending');
  }
  function batchStats(rows) {
    const failed = rows.filter((row) => row.state === 'failed').length;
    const processed = failed + rows.filter((row) => row.state === 'success').length;
    return { failed, processed, found: rows.reduce((count, row) => count + row.images.length, 0) };
  }
  function batchAssets(rows) {
    const seen = new Set();
    const assets = [];
    for (const row of rows) if (row.state === 'success') {
      for (const image of row.images) {
        const keys = downloadIdentities(image);
        if (keys.some((key) => seen.has(key))) continue;
        keys.forEach((key) => seen.add(key));
        assets.push(image);
      }
    }
    return assets;
  }
  const api = { createBatch, batchQueue, batchStats, batchAssets, mediaLink, identities, downloadIdentities, downloadIndex, partitionDownloads, matchFresh, parseLinks, outputKey };
  global.CollectionWorkflow = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof self === 'undefined' ? globalThis : self);
