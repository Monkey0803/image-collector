/* Pure media rules shared by the side panel, injected scanner and worker. */
(function (root) {
  'use strict';
  const VIDEO_FORMATS = Object.freeze(['mp4', 'm4v', 'mov', 'webm', 'ogv']);
  const STREAM_FORMATS = Object.freeze(['m3u8', 'mpd', 'ism', 'ismc']);
  const VIDEO_URL_PATTERN = /\.(?:mp4|m4v|mov|webm|ogv|m3u8|mpd|ism|ismc)(?:$|[?#])/i;

  function normalizeMediaUrl(rawUrl) {
    const raw = String(rawUrl || '').trim();
    try {
      const url = new URL(raw);
      if (!/(^|\.)(fbcdn\.net|cdninstagram\.com)$/.test(url.hostname) || !/\.mp4$/i.test(url.pathname)) return raw;
      // Remove only transport ranges, preserving signed query bytes and order.
      const query = url.search.slice(1).split('&').filter((part) => !/^(?:bytestart|byteend)=/i.test(part));
      return raw.split('#')[0].split('?')[0] + (query.filter(Boolean).length ? '?' + query.join('&') : '') + url.hash;
    } catch { return raw; }
  }

  function candidates(image, preferDisplay = false) {
    const originals = Array.isArray(image?.originalCandidates) ? image.originalCandidates : [];
    const urls = preferDisplay
      ? [image?.displayUrl, image?.url, image?.originalUrl, image?.sourceUrl]
      : [image?.url, ...originals, image?.originalUrl, image?.displayUrl, image?.sourceUrl];
    return [...new Set([image?.preferredUrl, ...urls, ...(Array.isArray(image?.candidateUrls) ? image.candidateUrls : [])]
      .map(normalizeMediaUrl).filter(Boolean))];
  }

  function needsReferrerFetch(image) {
    return candidates(image).some((raw) => {
      try { return /(^|\.)(sinaimg\.cn|weibocdn\.com|cdninstagram\.com|fbcdn\.net)$/.test(new URL(raw).hostname); }
      catch { return false; }
    });
  }

  function extractMetaMedia(payload, pageUrl = '') {
    const post = /instagram\.com\/(?:p|reels?)\/([^/?#]+)/i.exec(pageUrl)?.[1];
    const photos = new Map();
    const stack = [payload], seen = new Set(), found = new Map();
    let visited = 0;
    const valid = (raw) => {
      try {
        const url = new URL(raw);
        return url.protocol === 'https:' && !url.username && !url.password && /(^|\.)(fbcdn\.net|cdninstagram\.com)$/.test(url.hostname) && /\.mp4$/i.test(url.pathname) ? normalizeMediaUrl(url.href) : '';
      } catch { return ''; }
    };
    while (stack.length && visited++ < 30000 && found.size < 1000) {
      let node = stack.pop();
      if (typeof node === 'string' && node.length < 2 * 1024 * 1024 && /^[{[]/.test(node)) {
        try { node = JSON.parse(node); } catch { continue; }
      }
      if (!node || typeof node !== 'object' || seen.has(node)) continue;
      seen.add(node);
      if (post && (node.shortcode || node.code) && (node.shortcode || node.code) !== post &&
          (node.carousel_media || node.video_versions || node.image_versions2 || node.edge_sidecar_to_children)) continue;
      // Album members may only be present in the initial payload, not the visible slide.
      const album = Array.isArray(node.carousel_media) ? node.carousel_media
        : Array.isArray(node.edge_sidecar_to_children?.edges) ? node.edge_sidecar_to_children.edges.map((edge) => edge?.node)
        : Array.isArray(node.album?.photos?.nodes) ? node.album.photos.nodes : [];
      for (const item of album.slice(0, 500)) {
        if (!item || item.video_versions || item.is_video) continue;
        const sources = item.image_versions2?.candidates || item.display_resources || [item.image || item];
        if (!Array.isArray(sources)) continue;
        const candidates = sources.filter(Boolean).map((source) => ({
          url: source.url || source.src || source.uri || source.display_url,
          width: Number(source.width || source.config_width) || 0, height: Number(source.height || source.config_height) || 0
        })).filter(({ url }) => {
          try {
            const parsed = new URL(url);
            return parsed.protocol === 'https:' && !parsed.username && !parsed.password &&
              /(^|\.)(fbcdn\.net|cdninstagram\.com)$/.test(parsed.hostname) && !/\.mp4$/i.test(parsed.pathname);
          } catch { return false; }
        }).sort((a, b) => b.width * b.height - a.width * a.height);
        if (candidates.length) photos.set(candidates[0].url, { ...candidates[0], candidateUrls: candidates.map((item) => item.url) });
      }
      const versions = Array.isArray(node.video_versions) ? node.video_versions : [];
      const progressive = Array.isArray(node.progressive_urls) ? node.progressive_urls : [];
      const variants = [...versions, ...progressive].filter(Boolean).map((item) => ({
        url: valid(item.url || item.progressive_url), width: Number(item.width) || 0, height: Number(item.height) || 0,
        hd: item.metadata?.quality === 'HD'
      })).filter((item) => item.url).sort((a, b) => Number(b.hd) - Number(a.hd) || b.width * b.height - a.width * a.height);
      const legacy = valid(node.browser_native_hd_url) || valid(node.browser_native_sd_url);
      const best = variants[0] || (legacy ? {url:legacy,width:0,height:0} : null);
      if (best) {
        const previous = found.get(best.url);
        const candidateUrls = [...new Set([best.url, ...variants.map((variant) => variant.url),
          valid(node.browser_native_hd_url), valid(node.browser_native_sd_url), ...(previous?.candidateUrls || [])].filter(Boolean))];
        found.set(best.url, { url: best.url, width: best.width || previous?.width || 0,
          height: best.height || previous?.height || 0, candidateUrls: candidateUrls.slice(0, 12) });
      }
      for (const [key, value] of Object.entries(node)) if (!/^(suggested_users|related_media|recommendations|suggested_posts|related_videos)$/i.test(key) && value && (typeof value === 'object' || typeof value === 'string' && /^[{[]/.test(value))) stack.push(value);
    }
    return { videos: [...found.values()], photos: [...photos.values()] };
  }

  function extractMetaVideos(payload) {
    return extractMetaMedia(payload).videos;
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

  function metaVideoTag(rawUrl) {
    try {
      const url = new URL(rawUrl);
      if (!/(^|\.)(fbcdn\.net|cdninstagram\.com)$/.test(url.hostname)) return '';
      const encoded = url.searchParams.get('efg') || '';
      return String(JSON.parse(atob(encoded.replace(/-/g, '+').replace(/_/g, '/'))).vencode_tag || '');
    } catch { return ''; }
  }

  function isSeparateMetaTrackUrl(rawUrl) {
    return /^dash_/i.test(metaVideoTag(rawUrl));
  }

  function isAudioTrackUrl(rawUrl) {
    if (/(?:^|_)audio(?:_|$)|heaac|mp4a/i.test(metaVideoTag(rawUrl))) return true;
    return /dash_audio|(?:^|[?&])(?:label|mime|type|format)=[^&]*audio|(?:^|[?&])template=0x0(?:[.&]|$)|\.(?:m4a|aac|mp3|opus)(?:$|[?#])|\/(?:aud|pl)\/(?:mp4a|aac|opus)\//i.test(String(rawUrl || ''));
  }

  // Persist only media metadata; cache blobs and transient DOM/runtime state stay out.
  function downloadDescriptor(image = {}) {
    const result = {};
    const fields = ['url', 'preferredUrl', 'displayUrl', 'originalUrl', 'sourceUrl', 'frameUrl', 'pageUrl', 'pageTitle', 'pageName', 'name', 'alt', 'format', 'mime', 'contentType', 'source', 'sourceElement', 'kind', 'platform', 'sniffKind', 'sniffPlatform', 'posterUrl', 'pageIndex', 'width', 'height', 'size', 'videoMedia', 'videoSniffed', 'original', 'tabId', 'youtubeId', 'youtubeItag', 'contentHash'];
    for (const field of fields) if (['string', 'number', 'boolean'].includes(typeof image[field])) result[field] = image[field];
    for (const field of ['offlineRestored', 'cacheState']) if (image[field] !== undefined) result[field] = image[field];
    if (Number(image.requestedVideoHeight) > 0) result.requestedVideoHeight = Math.min(4320, Math.round(Number(image.requestedVideoHeight)));
    for (const field of ['candidateUrls', 'originalCandidates', 'pageUrls', 'pageTitles']) if (Array.isArray(image[field])) result[field] = [...new Set(image[field].filter((value) => typeof value === 'string' && value))];
    return result;
  }

  function downloadOptions(settings = {}) {
    const result = { saveAs: Boolean(settings.saveAs), zipLayout: settings.zipLayout || 'flat', filenameTemplate: settings.filenameTemplate || '{name}', conflictAction: settings.conflictAction || 'uniquify', dateFolder: Boolean(settings.dateFolder), language: settings.language === 'en' ? 'en' : 'zh' };
    if (settings.skipDownloaded !== undefined) result.skipDownloaded = Boolean(settings.skipDownloaded);
    if (settings.imageFormat !== undefined) result.imageFormat = ['png', 'jpeg', 'webp'].includes(settings.imageFormat) ? settings.imageFormat : 'original';
    if (settings.imageMaxEdge !== undefined) result.imageMaxEdge = Math.min(8192, Math.max(0, Math.round(Number(settings.imageMaxEdge) || 0)));
    if (settings.videoMaxHeight !== undefined) result.videoMaxHeight = Math.min(4320, Math.max(0, Math.round(Number(settings.videoMaxHeight) || 0)));
    return result;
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

  function chooseVideoVariant(variants, maxHeight = 0) {
    const eligible = variants.filter((item) => !maxHeight || Number(item.height) > 0 && Number(item.height) <= maxHeight);
    return eligible.sort((a, b) => (Number(b.height) || 0) - (Number(a.height) || 0) || (Number(b.bandwidth || b.bitrate) || 0) - (Number(a.bandwidth || a.bitrate) || 0))[0] || null;
  }

  function failureReason(code) {
    const value = String(code || '').toLowerCase();
    if (value === 'http-401' || value === 'server_unauthorized') return 'login';
    if (value === 'http-403' || value === 'server_forbidden') return 'access';
    if (['http-404', 'http-410', 'expired'].includes(value)) return 'expired';
    if (value === 'http-429') return 'rate';
    if (/^(network|timeout|http-5|server_down)/.test(value)) return 'network';
    return 'other';
  }
  // Weibo changes the TV route before replacing its player. The old signed
  // URL can reappear in both the DOM and a fresh range request on the new page.
  function createWeiboVideoScope() {
    const tabs = new Map();
    function filter(tabId, pageUrl, items) {
      const route = /^https?:\/\/(?:[\w-]+\.)*weibo\.com\/tv\/show\/([^?#/]+)/i.exec(pageUrl)?.[1];
      if (!route) { tabs.delete(tabId); return items; }
      let state = tabs.get(tabId);
      if (state?.route !== route) {
        state = { route, current: new Set(), previous: state?.current || new Set() };
        tabs.set(tabId, state);
      }
      return items.filter(item => {
        if (!isVideoRecord(item)) return true;
        let path;
        try { path = new URL(item.url).pathname; } catch { return true; }
        if (!/\.(?:mp4|m4v|mov|m3u8|mpd)$/i.test(path)) return true;
        if (state.previous.has(path)) return false;
        state.current.add(path);
        return true;
      });
    }
    return { filter, remove: id => tabs.delete(id) };
  }

  const api = Object.freeze({ createWeiboVideoScope, extractMetaMedia, failureReason, chooseVideoVariant, isSeparateMetaTrackUrl, extractMetaVideos, needsReferrerFetch, normalizeMediaUrl, normalizeSimilarityThreshold, downloadDescriptor, downloadOptions, retryDescriptors, failureItems, VIDEO_FORMATS, STREAM_FORMATS, candidates, formatFromUrl, isVideoRecord, isInstagramCdnUrl, isAudioTrackUrl });
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MediaCore = api;
})(globalThis);
