/* Video sniffing and stream parsing core.
 *
 * Pure logic shared by the service worker (network sniffing + HLS download) and
 * the side panel (classification display). Kept free of Chrome APIs so it can be
 * executed in Node for behavioural tests. Exposed as a UMD module:
 * Load media-core.js first in browser environments:
 *   - importScripts('media-core.js', 'video-core.js') -> self.VideoCore
 *   - <script src="video-core.js"> after media-core.js -> window.VideoCore
 *   - require('./video-core.js')     -> module.exports
 */
(function (root, factory) {
  'use strict';
  const mediaCore = typeof module === 'object' && module.exports ? require('./media-core.js') : root.MediaCore;
  const dashCore = typeof module === 'object' && module.exports ? require('./dash-core.js') : root.DashCore;
  const api = factory(mediaCore, dashCore);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.VideoCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (mediaCore, dashCore) {
  'use strict';

  // Streaming / progressive media extensions recognised as video candidates.
  const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'ogv', 'ts', 'm4s', 'm3u8', 'mpd', 'ism', 'ismc'];
  const MANIFEST_EXTENSIONS = ['m3u8', 'mpd', 'ism', 'ismc'];
  const DIRECT_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'ogv', 'ts'];
  const VIDEO_MIME = /^(video\/|application\/(?:vnd\.apple\.mpegurl|mpegurl|dash\+xml|ogg|x-mpegURL))/i;

  // Platform definitions for the four requested sites. Each host pattern is a
  // suffix match on the request URL host (or, via pageHost, the embedding page).
  const VIDEO_PLATFORMS = [
    {
      id: 'weibo', label: { zh: '微博', en: 'Weibo' },
      hosts: ['weibo.com', 'weibo.cn', 'sinaimg.cn', 'sina.com.cn', 'sina.cn'],
      // Weibo relays video through /media/play and livephoto parameters.
      signals: [/video\.weibo\.com/, /livephoto/i, /\/media\/play/i, /us\.sinaimg\.cn\/\w+\/\w+\.mp4/i],
      strongSignals: [/video\.weibo\.com/, /livephoto/i, /\/media\/play/i]
    },
    {
      id: 'instagram', label: { zh: 'Instagram', en: 'Instagram' },
      // Do NOT add the generic `fbcdn.net` here: Meta video CDNs are shared with
      // Facebook and are disambiguated by the `scontent-` strong signal above.
      hosts: ['instagram.com', 'cdninstagram.com', 'meta.com'],
      // Instagram/Meta image+video CDN: scontent-* hosts and cdninstagram.com.
      signals: [/cdninstagram\.com/, /\.fbcdn\.net/, /scontent-/, /\.mp4/i],
      // `scontent-` is Meta-specific; facebook's own video CDN uses video-*.fbcdn.net.
      strongSignals: [/cdninstagram\.com/, /^https?:\/\/scontent-[^.]+\./i]
    },
    {
      id: 'twitter', label: { zh: 'X / Twitter', en: 'X / Twitter' },
      hosts: ['twitter.com', 'x.com', 'twimg.com', 'twimg.cn', 't.co'],
      signals: [/video\.twimg\.com/, /\.m3u8/i, /ext_tw_video/],
      strongSignals: [/video\.twimg\.com/, /ext_tw_video/]
    },
    {
      id: 'facebook', label: { zh: 'Facebook', en: 'Facebook' },
      hosts: ['facebook.com', 'fb.com', 'fbcdn.net', 'facebook.net'],
      signals: [/\.fbcdn\.net/, /video\.facebook\.com/, /\/v\/.*\.mp4/i],
      // Facebook video CDN uses video-xx-xx.fbcdn.net, distinct from scontent-*.
      strongSignals: [/^https?:\/\/video-[a-z0-9-]+\.fbcdn\.net/i, /^https?:\/\/video\.[a-z0-9.-]*fbcdn\.net/i, /video\.facebook\.com/]
    }
  ];

  function hostnameOf(rawUrl) {
    try {
      const parsed = new URL(String(rawUrl || ''));
      return parsed.hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  }

  function extensionOf(rawUrl) {
    let pathname = '';
    try {
      const parsed = new URL(String(rawUrl || ''));
      pathname = parsed.pathname;
    } catch {
      pathname = String(rawUrl || '').split(/[?#]/)[0];
    }
    const last = pathname.split('/').pop() || '';
    const match = last.match(/\.([a-z0-9]+)$/i);
    return match ? match[1].toLowerCase() : '';
  }

  function hostMatches(host, pattern) {
    return host === pattern || host.endsWith('.' + pattern);
  }

  function detectPlatform(rawUrl, pageUrl) {
    const url = String(rawUrl || '');
    const requestHost = hostnameOf(url);
    const pageHost = hostnameOf(pageUrl);
    // First pass: platform-exclusive URL signals. Several platforms share Meta's
    // fbcdn.net, so a generic host match alone would mislabel Facebook video as
    // Instagram (or vice versa). Strong signals disambiguate those cases.
    for (const platform of VIDEO_PLATFORMS) {
      if ((platform.strongSignals || []).some((re) => re.test(url))) return platform.id;
    }
    // Second pass: host match — the request host first, then the embedding page.
    for (const platform of VIDEO_PLATFORMS) {
      const hostHit = platform.hosts.some((pattern) => hostMatches(requestHost, pattern) || (pageHost && hostMatches(pageHost, pattern)));
      if (hostHit) return platform.id;
    }
    return '';
  }

  function isVideoMime(contentType) {
    return VIDEO_MIME.test(String(contentType || '').split(';')[0].trim());
  }

  /**
   * Classify a network request as a video candidate.
   * Returns null for non-video requests, otherwise a descriptor:
   *   { url, platform, kind: 'manifest'|'direct'|'unknown', format, confidence }
   */
  function classifyVideoRequest(rawUrl, options) {
    const opts = options || {};
    const url = String(rawUrl || '');
    if (!/^https?:\/\//i.test(url)) return null;
    // YouTube playback requests may be SABR or isolated ranges/tracks. Complete
    // candidates are supplied only by the scoped player-data adapter.
    if (/(^|\.)googlevideo\.com$/.test(hostnameOf(url))) return null;
    if (mediaCore.isAudioTrackUrl(url) || mediaCore.isSeparateMetaTrackUrl(url)) return null;
    // X MSE chunks (including .mp4 init fragments) are not standalone clips.
    if (/^video\.twimg\.(com|cn)$/.test(hostnameOf(url))
      && (/\.(?:m4s|ts|aac)(?:$|[?#])/i.test(url) || /\/(?:init|segment|chunk)(?:[-_\d.]|\.mp4(?:$|[?#]))/i.test(url))) return null;
    if (/\.(?:css|js|json|png|jpe?g|gif|webp|svg|woff2?|ico|wasm)(?:$|[?#])/i.test(url)) return null;

    const extension = extensionOf(url);
    const contentType = String(opts.contentType || '').split(';')[0].trim();
    if (/^(?:image|audio|text)\//i.test(contentType) || /json|javascript|wasm/i.test(contentType)) return null;
    const platform = /(^|\.)(facebook\.com|instagram\.com)$/.test(hostnameOf(opts.pageUrl))
      ? (hostnameOf(opts.pageUrl).endsWith('facebook.com') ? 'facebook' : 'instagram')
      : detectPlatform(url, opts.pageUrl);
    const mimeHit = isVideoMime(contentType);
    const extHit = VIDEO_EXTENSIONS.includes(extension);
    const opaqueMeta = /(^|\.)(fbcdn\.net|cdninstagram\.com)$/.test(hostnameOf(url))
      && /\/(?:v\/t(?:50|42|40|30|16|20)\/|o1\/v\/t2\/f2\/m\d+\/)/i.test(url);
    const signalHit = (!['facebook', 'instagram'].includes(platform) || opaqueMeta || extHit || mimeHit) && Boolean(platform) && VIDEO_PLATFORMS.find((p) => p.id === platform).signals.some((re) => re.test(url));

    // A signature-less CDN URL (Instagram/Facebook) can still be a video: on those
    // hosts a video content-type or a platform video signal is authoritative.
    if (!mimeHit && !extHit && !signalHit) return null;

    let kind = 'unknown';
    if (MANIFEST_EXTENSIONS.includes(extension) || /mpegurl|dash\+xml/i.test(contentType)) kind = 'manifest';
    else if (DIRECT_EXTENSIONS.includes(extension) || /^video\//i.test(contentType) || (/^application\/octet-stream/i.test(contentType) && signalHit)) kind = 'direct';

    const confidence = mimeHit ? 3 : (extHit ? 2 : (signalHit ? 2 : 1));
    return {
      url,
      platform,
      kind,
      format: extension || (kind === 'manifest' ? 'm3u8' : 'video'),
      confidence,
      contentType
    };
  }

  function absoluteUrl(ref, baseUrl) {
    try {
      return new URL(String(ref || '').trim(), baseUrl).href;
    } catch {
      return '';
    }
  }

  function parseAttributes(text) {
    const attrs = {};
    // EXT-X-KEY / EXT-X-MAP / EXT-X-STREAM-INF: comma-separated key=value, values
    // may be quoted and may themselves contain commas (e.g. CODECS="a,b").
    const re = /([A-Z0-9\-]+)=("[^"]*"|[^,]*)/gi;
    let match;
    while ((match = re.exec(String(text || '')))) {
      attrs[match[1].toUpperCase()] = match[2].replace(/^"|"$/g, '');
    }
    return attrs;
  }

  /**
   * Parse an HLS playlist. Detects master vs media, picks the best variant for a
   * master playlist, and returns segments + encryption + media init information.
   * Result: { type:'master'|'media', error?, variants?, segments?, key?, map?,
   *           encryption: 'none'|'aes-128'|'unsupported', duration, bandwidth }
   */
  function parseHls(text, baseUrl, options = {}) {
    const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (!lines.some((line) => line.startsWith('#EXTM3U'))) {
      return { type: 'unknown', error: 'not an m3u8 playlist', segments: [], encryption: 'none', duration: 0 };
    }

    const audio = lines.filter((line) => line.startsWith('#EXT-X-MEDIA:'))
      .map((line) => parseAttributes(line.slice('#EXT-X-MEDIA:'.length)))
      .filter((attrs) => attrs.TYPE === 'AUDIO');
    const variants = [];
    for (let i = 0; i < lines.length; i += 1) {
      if (!lines[i].startsWith('#EXT-X-STREAM-INF:')) continue;
      const attrs = parseAttributes(lines[i].slice('#EXT-X-STREAM-INF:'.length));
      const uri = lines[i + 1] && !lines[i + 1].startsWith('#') ? lines[i + 1] : '';
      if (!uri) continue;
      if (/^(?:mp4a|opus|ac-3|ec-3)[^,]*$/i.test(attrs.CODECS || '') && !attrs.RESOLUTION) continue;
      const renditions = audio.filter((item) => item['GROUP-ID'] === attrs.AUDIO);
      const rendition = renditions.find((item) => item.DEFAULT === 'YES') || renditions[0];
      variants.push({
        url: absoluteUrl(uri, baseUrl),
        bandwidth: Number(attrs.BANDWIDTH || attrs.AVERAGE_BANDWIDTH || 0) || 0,
        width: Number(attrs.RESOLUTION?.split('x')[0]) || 0,
        height: Number(attrs.RESOLUTION?.split('x')[1]) || 0,
        codecs: attrs.CODECS || '',
        audioMode: rendition?.URI ? 'separate' : /mp4a|opus|ac-3|ec-3/i.test(attrs.CODECS || '') ? 'muxed' : 'unknown',
        audioUrl: rendition?.URI ? absoluteUrl(rendition.URI, baseUrl) : ''
      });
    }
    if (variants.length) {
      variants.sort((a, b) => (b.bandwidth - a.bandwidth) || (b.height - a.height));
      return { type: 'master', variants, best: options.maxHeight ? mediaCore.chooseVideoVariant(variants, options.maxHeight) : variants[0], segments: [], encryption: 'none', duration: 0 };
    }

    const segments = [];
    let key = null;
    let map = null;
    let duration = 0;
    let sequence = 0;
    let encryption = 'none';
    let pendingDuration = null;
    let pendingRange = null;
    let previousRange = null;
    let error = '';
    const rangeOf = (value, previous, uri) => {
      const match = /^(\d+)(?:@(\d+))?$/.exec(value);
      if (!match || Number(match[1]) <= 0) throw new Error('invalid byte range');
      const offset = match[2] === undefined ? (previous?.url === uri ? previous.offset + previous.length : NaN) : Number(match[2]);
      if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('missing byte range offset');
      return { offset, length: Number(match[1]) };
    };
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      if (line.startsWith('#EXT-X-MEDIA-SEQUENCE:')) {
        sequence = Number(line.split(':')[1]) || 0;
      } else if (line.startsWith('#EXT-X-KEY:')) {
        const attrs = parseAttributes(line.slice('#EXT-X-KEY:'.length));
        const method = String(attrs.METHOD || '').toUpperCase();
        if (!method || method === 'NONE') {
          key = null;
        } else if (method === 'AES-128' && (!attrs.KEYFORMAT || attrs.KEYFORMAT === 'identity')) {
          key = { method, uri: attrs.URI ? absoluteUrl(attrs.URI, baseUrl) : '', iv: attrs.IV || '' };
          if (encryption !== 'unsupported') encryption = 'aes-128';
        } else {
          // SAMPLE-AES / SAMPLE-AES-CTR and DRM (Widevine, FairPlay, PlayReady)
          // cannot be assembled into a plain file by an extension.
          key = { method, uri: attrs.URI || '', iv: attrs.IV || '', keyformat: attrs.KEYFORMAT || '' };
          encryption = 'unsupported';
        }
      } else if (line.startsWith('#EXT-X-MAP:')) {
        const attrs = parseAttributes(line.slice('#EXT-X-MAP:'.length));
        if (attrs.URI) {
          map = { uri: absoluteUrl(attrs.URI, baseUrl), byterange: attrs.BYTERANGE || '', key: key ? { ...key } : null };
          try { if (attrs.BYTERANGE) map.range = rangeOf(attrs.BYTERANGE, null, map.uri); } catch (e) { error = e.message; }
          if (key && !key.iv) error = 'encrypted initialization requires an explicit IV';
        }
      } else if (line.startsWith('#EXTINF:')) {
        pendingDuration = Number((line.split(':')[1] || '').split(',')[0]);
        if (!Number.isFinite(pendingDuration) || pendingDuration < 0) error = 'invalid segment duration';
      } else if (line.startsWith('#EXT-X-BYTERANGE:')) {
        pendingRange = line.slice('#EXT-X-BYTERANGE:'.length);
      } else if (line === '#EXT-X-DISCONTINUITY' || line === '#EXT-X-GAP') {
        error = 'unsupported discontinuous or missing segments';
      } else if (!line.startsWith('#') && pendingDuration !== null) {
        const segment = { url: absoluteUrl(line, baseUrl), sequence: sequence + segments.length,
          duration: pendingDuration, key: key ? { ...key } : null, map: map ? { ...map } : null };
        try {
          if (pendingRange) segment.range = rangeOf(pendingRange, previousRange, segment.url);
        } catch (e) { error = e.message; }
        previousRange = segment.range ? { ...segment.range, url: segment.url } : null;
        duration += pendingDuration;
        segments.push(segment);
        if (segments.length > 20000) { error = 'too many segments'; break; }
        pendingDuration = null;
        pendingRange = null;
      }
    }
    if (pendingDuration !== null) error = 'missing segment URI';
    return { type: 'media', segments, key, map, encryption, duration, sequence, error,
      complete: lines.includes('#EXT-X-ENDLIST') };
  }

  function parseMpd(text, baseUrl, options = {}) {
    return dashCore.parseMpd(text, baseUrl, options);
  }

  function parsePlaylist(text, url, contentType, options = {}) {
    const lower = String(url || '').toLowerCase();
    const mime = String(contentType || '').toLowerCase();
    if (lower.includes('.m3u8') || mime.includes('mpegurl') || /#EXTM3U/.test(String(text || ''))) {
      return parseHls(text, url, options);
    }
    if (lower.includes('.mpd') || mime.includes('dash+xml') || /<mpd[\s>]/i.test(String(text || ''))) {
      return parseMpd(text, url, options);
    }
    return { type: 'unknown', segments: [], encryption: 'none', duration: 0, error: 'unsupported manifest' };
  }

  function safeFileName(raw, fallback) {
    const base = String(raw || '').split(/[?#]/)[0].split('/').pop() || '';
    let decoded = base;
    try { decoded = decodeURIComponent(base); } catch { /* keep raw */ }
    const cleaned = decoded.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/\s+/g, ' ').trim();
    if (!cleaned || cleaned === '.' || cleaned === '..') return fallback || 'video';
    return cleaned.slice(0, 160);
  }

  function streamFileName(url, kind) {
    const ext = kind === 'mpd' ? 'mp4' : (kind === 'm3u8' ? 'ts' : (extensionOf(url) || 'mp4'));
    const name = safeFileName(url, 'video');
    // A manifest URL's own extension (.m3u8/.mpd) must not become the saved
    // file extension — the downloaded bytes are a remuxed media container.
    if (/\.(m3u8|mpd|ism|ismc)$/i.test(name)) return name.replace(/\.[^.]+$/, `.${ext}`);
    return /\.[a-z0-9]+$/i.test(name) ? name : `${name}.${ext}`;
  }

  return {
    VIDEO_EXTENSIONS, MANIFEST_EXTENSIONS, DIRECT_EXTENSIONS, VIDEO_PLATFORMS,
    hostnameOf, extensionOf, detectPlatform, isVideoMime, classifyVideoRequest,
    absoluteUrl, parseAttributes, parseHls, parseMpd, parsePlaylist,
    safeFileName, streamFileName
  };
});
