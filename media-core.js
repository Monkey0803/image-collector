/* Pure media rules shared by the side panel, injected scanner and worker. */
(function (root) {
  'use strict';
  const VIDEO_FORMATS = Object.freeze(['mp4', 'm4v', 'mov', 'webm', 'ogv']);
  const STREAM_FORMATS = Object.freeze(['m3u8', 'mpd', 'ism', 'ismc']);
  const VIDEO_URL_PATTERN = /\.(?:mp4|m4v|mov|webm|ogv|m3u8|mpd|ism|ismc)(?:$|[?#])/i;

  function candidates(image, preferDisplay = false) {
    const originals = Array.isArray(image?.originalCandidates) ? image.originalCandidates : [];
    const urls = preferDisplay
      ? [image?.displayUrl, image?.url, image?.originalUrl, image?.sourceUrl]
      : [image?.url, ...originals, image?.originalUrl, image?.displayUrl, image?.sourceUrl];
    return [...new Set([...urls, ...(Array.isArray(image?.candidateUrls) ? image.candidateUrls : [])]
      .map((url) => String(url || '').trim()).filter(Boolean))];
  }

  function formatFromUrl(rawUrl) {
    try {
      const url = new URL(rawUrl);
      const hint = url.searchParams.get('format') || url.searchParams.get('fm') || url.pathname.split('.').pop() || '';
      const extension = hint.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (extension === 'jpg' || extension === 'jpeg') return 'jpeg';
      if (['png', 'gif', 'webp', 'avif', 'svg'].includes(extension) || VIDEO_FORMATS.includes(extension)) return extension;
      if (STREAM_FORMATS.includes(extension)) return 'video';
    } catch { /* Malformed addresses have no format hint. */ }
    return 'other';
  }

  function isVideoRecord(image) {
    if (!image) return false;
    if (image.videoMedia || image.videoSniffed) return true;
    const format = String(image.format || '').toLowerCase();
    if (format === 'video' || VIDEO_FORMATS.includes(format) || STREAM_FORMATS.includes(format)) return true;
    const mime = String(image.mime || image.contentType || '').toLowerCase();
    if (/^video\//.test(mime) || /mpegurl|dash\+xml/.test(mime)) return true;
    return candidates(image).some((url) => VIDEO_URL_PATTERN.test(url) || /[?&]livephoto=/i.test(url));
  }

  function isInstagramCdnUrl(rawUrl) {
    try {
      const host = new URL(String(rawUrl || '')).hostname.toLowerCase();
      return /(^|\.)cdninstagram\.com$/.test(host) || /^scontent-[^.]+\.[^.]+\.fbcdn\.net$/.test(host);
    } catch { return false; }
  }

  function isAudioTrackUrl(rawUrl) {
    return /dash_audio|(?:^|[?&])(?:label|mime|type|format)=[^&]*audio|(?:^|[?&])template=0x0(?:[.&]|$)|\.(?:m4a|aac|mp3|opus)(?:$|[?#])|\/(?:aud|pl)\/(?:mp4a|aac|opus)\//i.test(String(rawUrl || ''));
  }

  // Persist only media metadata; cache blobs and transient DOM/runtime state stay out.
  function downloadDescriptor(image = {}) {
    const result = {};
    const fields = ['url', 'displayUrl', 'originalUrl', 'sourceUrl', 'frameUrl', 'pageUrl', 'pageTitle', 'pageName', 'name', 'alt', 'format', 'mime', 'contentType', 'source', 'sourceElement', 'kind', 'platform', 'sniffKind', 'sniffPlatform', 'posterUrl', 'width', 'height', 'size', 'videoMedia', 'videoSniffed', 'original', 'tabId'];
    for (const field of fields) if (['string', 'number', 'boolean'].includes(typeof image[field])) result[field] = image[field];
    for (const field of ['candidateUrls', 'originalCandidates', 'pageUrls', 'pageTitles']) if (Array.isArray(image[field])) result[field] = [...new Set(image[field].filter((value) => typeof value === 'string' && value))];
    return result;
  }

  function downloadOptions(settings = {}) {
    return { saveAs: Boolean(settings.saveAs), zipLayout: settings.zipLayout || 'flat', filenameTemplate: settings.filenameTemplate || '{name}', conflictAction: settings.conflictAction || 'uniquify', dateFolder: Boolean(settings.dateFolder), language: settings.language === 'en' ? 'en' : 'zh' };
  }

  function failureItems(record = {}) {
    const stored = (record.failedItems || []).filter((item) => item?.url);
    if (stored.length || record.status !== 'failed') return stored;
    const completed = new Set(record.kind === 'zip' ? [] : record.completedUrls || []);
    return (record.urls || []).filter((url) => !completed.has(url)).map((url) => ({ url, candidateUrls: [url], error: record.error || 'Download failed', code: record.errorCode || 'unknown', stage: 'download' }));
  }

  function retryDescriptors(record = {}) {
    const originals = new Map((record.images || []).map((image) => [image.url, image]));
    return failureItems(record).map((item) => {
      const descriptor = downloadDescriptor(item.image || originals.get(item.url) || { url: item.url, candidateUrls: item.candidateUrls || [item.url] });
      descriptor.url = item.url;
      descriptor.candidateUrls = [...new Set([...candidates(descriptor), ...(item.candidateUrls || [])])];
      if (record.kind === 'video' || descriptor.kind === 'manifest') {
        const stream = descriptor.kind === 'manifest' || descriptor.sniffKind === 'manifest' || descriptor.candidateUrls.some((url) => /\.(?:m3u8|mpd)(?:$|[?#])/i.test(url));
        descriptor.videoSniffed = true;
        descriptor.sniffKind = stream ? 'manifest' : 'direct';
        descriptor.sniffPlatform = descriptor.sniffPlatform || descriptor.platform || '';
      }
      return descriptor;
    });
  }

  function normalizeSimilarityThreshold(value) {
    if (value === undefined || value === null || value === '' || !['number', 'string'].includes(typeof value)) return 8;
    const number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(32, Math.floor(number))) : 8;
  }

  const api = Object.freeze({ normalizeSimilarityThreshold, downloadDescriptor, downloadOptions, retryDescriptors, failureItems, VIDEO_FORMATS, STREAM_FORMATS, candidates, formatFromUrl, isVideoRecord, isInstagramCdnUrl, isAudioTrackUrl });
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MediaCore = api;
})(globalThis);
