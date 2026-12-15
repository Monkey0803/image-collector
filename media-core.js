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

  function candidateValues(image, preferDisplay) {
    const originals = Array.isArray(image?.originalCandidates) ? image.originalCandidates : [];
    const urls = preferDisplay
      ? [image?.displayUrl, image?.url, image?.originalUrl, image?.sourceUrl]
      : [image?.url, ...originals, image?.originalUrl, image?.displayUrl, image?.sourceUrl];
    return [image?.preferredUrl, ...urls, ...(Array.isArray(image?.candidateUrls) ? image.candidateUrls : [])];
  }

  function candidates(image, preferDisplay = false) {
    return [...new Set(candidateValues(image, preferDisplay).map(normalizeMediaUrl).filter(Boolean))];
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
      if (['png', 'gif', 'apng', 'webp', 'avif', 'svg'].includes(extension) || VIDEO_FORMATS.includes(extension)) return extension;
      if (STREAM_FORMATS.includes(extension)) return 'video';
    } catch { /* Malformed addresses have no format hint. */ }
    return 'other';
  }

  function xClipKey(url) {
    return /^https:\/\/video\.twimg\.(?:com|cn)\/((?:ext_tw_video|amplify_video)\/\d+)\//i.exec(url)?.[1] || '';
  }

  function xVideoVariants(image) {
    const clip = xClipKey(image.url);
    if (!clip || isStreamManifest(image)) return [];
    return candidates(image).flatMap(url => {
      if (xClipKey(url) !== clip || !/\.mp4(?:[?#]|$)/i.test(url) || isAudioTrackUrl(url)) return [];
      const size = /\/vid\/(?:[\w.-]+\/)?(\d+)x(\d+)\//i.exec(url);
      return size ? [{ url, width: Number(size[1]), height: Number(size[2]) }] : [];
    });
  }

  function directVideoVariants(image) {
    const x = xVideoVariants(image);
    const urls = [image.url, ...(image.candidateUrls || []), image.preferredUrl].filter(Boolean);
    const variants = x.length ? x : [...new Set(urls)].filter(url => url === image.url ||
      (/^https?:\/\/.*\.mp4(?:[?#]|$)/i.test(url) && !isAudioTrackUrl(url) && !isSeparateMetaTrackUrl(url)))
      .map(url => url === image.url ? { url, width: image.width, height: image.height } : { url });
    return variants.map(item => ({
      // A merged record's size may belong to a different rendition.
      ...item, size: !x.length && variants.length === 1 && item.url === image.url ? image.size : 0,
      codecs: /\/vid\/(avc1|hvc1|hev1|vp09|av01)\//i.exec(item.url)?.[1] || ''
    }));
  }

  function videoCacheKey(image) {
    if (isStreamManifest(image)) {
      const height = image.requestedVideoHeight || image.previewMaxHeight;
      return height ? image.url + '#quality=' + height : image.url;
    }
    return image.preferredUrl && isVideoRecord(image) ? image.preferredUrl : image.url;
  }

  function codecLabels(value) {
    const names = { avc1: 'H.264', avc3: 'H.264', hvc1: 'H.265', hev1: 'H.265', av01: 'AV1',
      vp09: 'VP9', vp9: 'VP9', 'mp4a.40': 'AAC', opus: 'Opus', 'ac-3': 'AC-3', 'ec-3': 'E-AC-3',
      aac: 'AAC', 'h.264': 'H.264', 'h.265': 'H.265', av1: 'AV1', flac: 'FLAC' };
    return [...new Set(String(value || '').split(',').map(raw => {
      const codec = raw.trim().toLowerCase();
      return names[codec] || names[codec.split('.').slice(0, 2).join('.')] || names[codec.split('.')[0]];
    }).filter(name => typeof name === 'string'))];
  }

  function isStreamManifest(image) {
    return image?.sniffKind === 'manifest' || image?.kind === 'manifest' || /\.(?:m3u8|mpd)(?:[?#]|$)/i.test(image?.url);
  }

  function isVideoRecord(image) {
    if (!image) return false;
    if (image.videoMedia || image.videoSniffed || image.youtubeId || isStreamManifest(image)) return true;
    const format = String(image.format || '').toLowerCase();
    if (format === 'video' || VIDEO_FORMATS.includes(format) || STREAM_FORMATS.includes(format)) return true;
    const mime = String(image.mime || image.contentType || '').toLowerCase();
    if (/^video\//.test(mime) || /mpegurl|dash\+xml/.test(mime)) return true;
    return candidateValues(image).some((url) => VIDEO_URL_PATTERN.test(url) || /[?&]livephoto=/i.test(url));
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

  // Presentation is independent of the decoder. Live Photos and X GIFs
  // can require an HTMLVideoElement without being ordinary video clips.
  function isGeneratedMediaLabel(value) {
    return /^(动态图|动图|视频|视频（网络）|Animated(?: image)?|Video(?: \(network\))?)$/i.test(value);
  }

  function mediaKind(item) {
    if (!item) return 'image';
    if (item.animated === true || /^(gif|apng)$/i.test(item.format) || /^image\/(gif|apng)\b/i.test(item.mime || item.contentType)
        || /[?&]livephoto=|^https?:\/\/livephoto\.[\w.-]*sinaimg\.cn\/|^https?:\/\/video\.twimg\.(com|cn)\/tweet_video\//i.test(item.url)) return 'animated';
    if (isVideoRecord(item)) return 'video';
    return /\.(gif|apng)(?:[?#]|$)|[?&](?:format|fm)=(?:gif|apng)(?:&|$)/i.test(item.url) ? 'animated' : 'image';
  }

  function formatCategory(item) {
    const kind = mediaKind(item);
    if (kind !== 'image') return kind;
    const format = String(item?.format || formatFromUrl(item?.url)).toLowerCase();
    if (format === 'jpg') return 'jpeg';
    return ['jpeg', 'png', 'webp', 'avif'].includes(format) ? format : 'other';
  }

  function downloadKind(record) {
    if (record.kind === 'zip') return 'zip';
    const items = record.images?.length ? record.images : (record.urls || []).map(url => ({ url }));
    const kinds = new Set(items.map(mediaKind));
    if (kinds.size > 1) return 'mixed';
    if (record.kind === 'video' && !kinds.has('animated')) return 'video';
    return kinds.values().next().value || 'image';
  }

  // Persist only media metadata; cache blobs and transient DOM/runtime state stay out.
  function downloadDescriptor(image = {}) {
    const result = {};
    const fields = ['url', 'preferredUrl', 'displayUrl', 'originalUrl', 'sourceUrl', 'frameUrl', 'pageUrl', 'pageTitle', 'pageName', 'name', 'title', 'alt', 'format', 'mime', 'contentType', 'source', 'sourceElement', 'kind', 'platform', 'sniffKind', 'sniffPlatform', 'posterUrl', 'pageIndex', 'width', 'height', 'size', 'animated', 'videoMedia', 'videoSniffed', 'original', 'tabId', 'youtubeId', 'youtubeItag', 'contentHash'];
    for (const field of fields) if (['string', 'number', 'boolean'].includes(typeof image[field])) result[field] = image[field];
    for (const field of ['offlineRestored', 'cacheState']) if (image[field] !== undefined) result[field] = image[field];
    if (Number(image.requestedVideoHeight) > 0) result.requestedVideoHeight = Math.min(4320, Math.round(Number(image.requestedVideoHeight)));
    for (const field of ['candidateUrls', 'originalCandidates', 'pageUrls', 'pageTitles']) if (Array.isArray(image[field])) result[field] = [...new Set(image[field].filter((value) => typeof value === 'string' && value))];
    return result;
  }

  function namingMode(settings = {}) {
    if (['smart', 'original', 'custom'].includes(settings.namingMode)) return settings.namingMode;
    const template = String(settings.filenameTemplate || '').trim();
    return template && template !== '{name}' ? 'custom' : 'smart';
  }

  function usefulLabel(raw) {
    const value = String(raw || '').replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim();
    const stem = value.replace(/\.(?:jpe?g|png|gif|webp|mp4|mov|webm|m3u8|mpd|ts|svg|avif)$/i, '');
    if (!/[\p{L}]/u.test(stem) || isGeneratedMediaLabel(stem) ||
        /^(?:下载|下载图片|下载视频|图片|图像|首页|主页|未命名|无标题|download|image|img|video|photo|file|untitled|media|master|index|manifest|playlist|stream|home|x|twitter|instagram|facebook|youtube|blob|default)[\d\s_().-]*$/i.test(stem) ||
        /^[a-f\d-]{16,}$/i.test(stem) ||
        (/^[\w-]{12,}$/.test(stem) && /[a-z]/.test(stem) && /[A-Z]/.test(stem) && /\d/.test(stem) && (!/[a-z]{5}/.test(stem) || /[A-Z]{2}.*[A-Z]{2}/.test(stem)))) return '';
    return value;
  }

  function namingFields(image) {
    const host = url => {
      try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
    };
    const source = host(image.url);
    const page = host(image.pageUrl) || host(image.frameUrl);
    const sites = [
      [/(^|\.)(?:twimg\.com|twimg\.cn|x\.com|twitter\.com)$/, 'X'],
      [/(^|\.)(?:youtube\.com|youtu\.be|googlevideo\.com|ytimg\.com)$/, 'YouTube'],
      [/(^|\.)(?:instagram\.com|cdninstagram\.com)$/, 'Instagram'],
      [/(^|\.)(?:facebook\.com|fbcdn\.net)$/, 'Facebook'],
      [/(^|\.)(?:weibo\.com|weibo\.cn|sinaimg\.cn)$/, 'Weibo']
    ];
    const platform = host => sites.find(([pattern]) => pattern.test(host))?.[1];
    const site = image.youtubeId ? 'YouTube' : platform(page) || platform(source) || page || source || 'Media';
    const title = [image.title, image.alt, image.youtubeId && image.name ? image.name.replace(/\.mp4$/i, '') : '', image.pageTitle, image.pageName]
      .map(value => usefulLabel(String(value || '').replace(/\s*(?:\/|[-|–—])\s*(?:X|Twitter|YouTube|Instagram|Facebook)$/i, '')))
      .find(value => value && value.toLowerCase() !== site.toLowerCase() && value !== image.name && value !== image.youtubeId);
    const resolution = image.width > 0 && image.height > 0 ? image.width + 'x' + image.height : '';
    let key = image.youtubeId || xClipKey(image.url);
    if (!key) {
      try {
        const url = new URL(image.url);
        for (const param of [...url.searchParams.keys()]) {
          if (/^(?:token|sig|signature|expire[sd]?|auth|x-amz-.+|utm_.+)$/i.test(param)) url.searchParams.delete(param);
        }
        key = url.origin + url.pathname + url.search;
      } catch { key = String(image.url || image.name || ''); }
    }
    let hash = 2166136261;
    for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
    return { site, title: Array.from(title || '').slice(0, 32).join('').trim(), resolution, id: (hash & 65535).toString(16).padStart(4, '0') };
  }

  function downloadOptions(settings = {}) {
    const result = { saveAs: Boolean(settings.saveAs), zipLayout: settings.zipLayout || 'flat', filenameTemplate: settings.filenameTemplate || '{name}', conflictAction: settings.conflictAction || 'uniquify', dateFolder: Boolean(settings.dateFolder), language: settings.language === 'en' ? 'en' : 'zh' };
    if (settings.namingMode !== undefined) result.namingMode = namingMode(settings);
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

  const api = Object.freeze({ namingMode, usefulLabel, namingFields, videoCacheKey, directVideoVariants, codecLabels, isGeneratedMediaLabel, mediaKind, formatCategory, downloadKind, xVideoVariants, xClipKey, isStreamManifest, createWeiboVideoScope, extractMetaMedia, failureReason, chooseVideoVariant, isSeparateMetaTrackUrl, extractMetaVideos, needsReferrerFetch, normalizeMediaUrl, normalizeSimilarityThreshold, downloadDescriptor, downloadOptions, retryDescriptors, failureItems, VIDEO_FORMATS, STREAM_FORMATS, candidates, formatFromUrl, isVideoRecord, isInstagramCdnUrl, isAudioTrackUrl });
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.MediaCore = api;
})(globalThis);
