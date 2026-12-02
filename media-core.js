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

  const api = Object.freeze({ VIDEO_FORMATS, STREAM_FORMATS, candidates, formatFromUrl, isVideoRecord, isInstagramCdnUrl, isAudioTrackUrl });
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MediaCore = api;
})(globalThis);
