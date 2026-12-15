/* X response parsing shared by the page observer and isolated bridge. */
(function (root) {
  'use strict';
  function mediaUrl(raw, type) {
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' || url.username || url.password) return '';
      if (type === 'poster') {
        if (!/^pbs\.twimg\.(com|cn)$/.test(url.hostname) || !/^\/(?:ext_tw_video|amplify_video|tweet_video)_thumb\//.test(url.pathname)) return '';
      } else if (type === 'photo') {
        if (!/^pbs\.twimg\.(com|cn)$/.test(url.hostname) || !url.pathname.startsWith('/media/')) return '';
        url.pathname = url.pathname.replace(/:(?:small|medium|large|thumb|orig|\d+x\d+)$/i, '');
        const extension = /\.(jpe?g|png|webp|gif)$/i.exec(url.pathname);
        if (extension) {
          url.pathname = url.pathname.slice(0, -extension[0].length);
          url.searchParams.set('format', extension[1].toLowerCase().replace('jpeg', 'jpg'));
        }
        url.searchParams.set('name', 'orig');
      } else {
        if (/\/(?:aud|pl\/(?:mp4a|aac|opus))\//i.test(url.pathname)) return '';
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
  function caption(value) {
    if (typeof value !== 'string') return '';
    return Array.from(value.slice(0, 512).replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim()).slice(0, 32).join('');
  }

  function extractMedia(payload, pageUrl = '', captions = new WeakMap()) {
    const status = /\/status\/(\d+)/.exec(pageUrl)?.[1];
    const found = new Map();
    const stack = [payload];
    const seen = new Set();
    // Bound traversal of potentially large timeline responses.
    while (stack.length && seen.size < 30000 && found.size < 1000) {
      const node = stack.pop();
      if (!node || typeof node !== 'object' || seen.has(node)) continue;
      seen.add(node);
      const tweetId = node.legacy?.id_str || (node.extended_entities && node.id_str) || (node.__typename === 'Tweet' ? node.rest_id : '');
      const tweet = node.legacy || node;
      const own = tweet.extended_entities?.media || tweet.entities?.media || tweet.mediaDetails;
      if (Array.isArray(own) && tweet.full_text) {
        const description = caption(tweet.full_text);
        for (const item of own.slice(0, 12)) if (item && typeof item === 'object') captions.set(item, description);
      }
      if (status && tweetId) {
        if (String(tweetId) !== status) continue;
        // A quoted post may own the only video shown by the requested post.
        const quoted = node.quoted_status_result?.result || tweet.quoted_status;
        const media = extractMedia([own, quoted], '', captions);
        if (media.length) return media.map(item => ({ ...item, statusId: status }));
      }
      const title = caption(node.ext_alt_text) || captions.get(node);
      if (node.type === 'photo') {
        const url = mediaUrl(node.media_url_https || node.media_url, 'photo');
        if (url) found.set(url, { url, title, type: 'photo', width: Number(node.original_info?.width) || 0, height: Number(node.original_info?.height) || 0 });
      } else if (node.type === 'video' || node.type === 'animated_gif') {
        const variants = (Array.isArray(node.video_info?.variants) ? node.video_info.variants : [])
          .map((variant) => ({ ...variant, url: mediaUrl(variant.url, 'video') })).filter((variant) => variant.url);
        variants.sort((a, b) => Number(/\.mp4(?:\?|$)/i.test(b.url)) - Number(/\.mp4(?:\?|$)/i.test(a.url))
          || (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
        const best = variants[0];
        if (best) {
          const dimensions = /\/(\d+)x(\d+)\//.exec(best.url);
          found.set(best.url, { url: best.url, title, type: 'video', kind: /\.m3u8(?:\?|$)/i.test(best.url) ? 'manifest' : 'direct',
            animated: node.type === 'animated_gif', posterUrl: mediaUrl(node.media_url_https, 'poster'),
            candidateUrls: variants.map(v => v.url).filter(url => /\.mp4(?:\?|$)/i.test(url)).slice(0, 12),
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
  // Already-mounted X players use blob: URLs. Read only their owning tweet's
  // media fields when the initial API response predates the extension.
  function renderedTweets(doc) {
    const tweets = [];
    for (const element of Array.from(doc.querySelectorAll('article[data-testid="tweet"], [data-testid="videoPlayer"], video')).slice(0, 120)) {
      const key = Object.keys(element).find(name => name.startsWith('__reactFiber$'));
      let fiber = key && element[key];
      for (let depth = 0; fiber && depth < 40; depth++, fiber = fiber.return) {
        const tweet = fiber.memoizedProps?.tweet;
        if (!tweet) continue;
        const data = tweet.legacy || tweet;
        const id = data.id_str || tweet.rest_id;
        const media = data.extended_entities?.media || data.mediaDetails || data.entities?.media;
        const quoted = tweet.quoted_status_result?.result || data.quoted_status;
        if (!id || (!media && !quoted)) continue;
        tweets.push({ legacy: { id_str: id, full_text: caption(data.full_text), extended_entities: { media }, quoted_status: quoted } });
        break;
      }
    }
    return tweets;
  }
  const api = { mediaUrl, isApiUrl, extractMedia, renderedTweets };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.XMediaCore = api;
})(globalThis);
