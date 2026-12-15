/* X response parsing shared by the page observer and isolated bridge. */
(function (root) {
  'use strict';
  function mediaUrl(raw, type) {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' || url.username || url.password) return '';
      if (type === 'photo') {
        if (!/^pbs\.twimg\.(com|cn)$/.test(url.hostname) || !url.pathname.startsWith('/media/')) return '';
        url.pathname = url.pathname.replace(/:(?:small|medium|large|thumb|orig|\d+x\d+)$/i, '');
        const extension = /\.(jpe?g|png|webp|gif)$/i.exec(url.pathname);
        if (extension) {
          url.pathname = url.pathname.slice(0, -extension[0].length);
          url.searchParams.set('format', extension[1].toLowerCase().replace('jpeg', 'jpg'));
        }
        url.searchParams.set('name', 'orig');
      } else {
        if (!/^video\.twimg\.(com|cn)$/.test(url.hostname)) return '';
        if (!/\.(mp4|m3u8)$/i.test(url.pathname) || /\/(?:init|segment|chunk)(?:[-_\d.]|\.mp4$)/i.test(url.pathname)) return '';
      }
      url.hash = '';
      return url.href;
    } catch { return ''; }
  }
  function isApiUrl(raw) {
    try {
      const url = new URL(raw, 'https://x.com');
      return url.protocol === 'https:' && /(^|\.)(x|twitter)\.com$/.test(url.hostname)
        && /^\/(?:i\/api\/|1\.1\/|2\/)/.test(url.pathname);
    } catch { return false; }
  }
  function extractMedia(payload, pageUrl = '') {
    const status = /\/status\/(\d+)/.exec(pageUrl)?.[1];
    const found = new Map();
    const stack = [payload];
    const seen = new Set();
    // Bound traversal of potentially large timeline responses.
    while (stack.length && seen.size < 30000 && found.size < 1000) {
      const node = stack.pop();
      if (!node || typeof node !== 'object' || seen.has(node)) continue;
      seen.add(node);
      const tweetId = node.legacy?.id_str || (node.__typename === 'Tweet' ? node.rest_id : '');
      if (status && tweetId) {
        if (String(tweetId) !== status) continue;
        // A quoted post may own the only video shown by the requested post.
        const own = node.legacy?.extended_entities?.media || node.legacy?.entities?.media;
        const quoted = node.quoted_status_result?.result || node.legacy?.quoted_status;
        const media = extractMedia([own, quoted]);
        if (media.length) return media.map(item => ({ ...item, statusId: status }));
      }
      if (node.type === 'photo') {
        const url = mediaUrl(node.media_url_https || node.media_url, 'photo');
        if (url) found.set(url, { url, type: 'photo', width: Number(node.original_info?.width) || 0, height: Number(node.original_info?.height) || 0 });
      } else if (node.type === 'video' || node.type === 'animated_gif') {
        const variants = (Array.isArray(node.video_info?.variants) ? node.video_info.variants : [])
          .map((variant) => ({ ...variant, url: mediaUrl(variant.url, 'video') })).filter((variant) => variant.url);
        variants.sort((a, b) => Number(/\.mp4(?:\?|$)/i.test(b.url)) - Number(/\.mp4(?:\?|$)/i.test(a.url))
          || (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
        const best = variants[0];
        if (best) {
          const dimensions = /\/(\d+)x(\d+)\//.exec(best.url);
          found.set(best.url, { url: best.url, type: 'video', kind: /\.m3u8(?:\?|$)/i.test(best.url) ? 'manifest' : 'direct',
            width: Number(dimensions?.[1]) || 0, height: Number(dimensions?.[2]) || 0 });
        }
      }
      // Reverse to preserve page order with a LIFO traversal.
      const values = Object.values(node);
      for (let index = values.length - 1; index >= 0; index -= 1) {
        if (values[index] && typeof values[index] === 'object') stack.push(values[index]);
      }
    }
    return [...found.values()];
  }
  const api = { mediaUrl, isApiUrl, extractMedia };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.XMediaCore = api;
})(globalThis);
