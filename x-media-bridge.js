/* Only validated CDN media descriptors cross into the extension world. */
(() => {
  'use strict';
  const cache = new Map();
  let cacheRoute = '';
  globalThis.__imageCollectorXMedia = [];
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== location.origin || event.data?.source !== 'image-collector-x-media') return;
    if (!Array.isArray(event.data.media)) return;
    const route = new URL(location.href).pathname;
    try { if (new URL(event.data.pageUrl).pathname !== route) return; } catch { return; }
    if (cacheRoute !== route) { cache.clear(); cacheRoute = route; }
    const fresh = [];
    for (const item of event.data.media.slice(0, 1000)) {
      if (!item || !['photo', 'video'].includes(item.type)) continue;
      let url;
      try {
        const parsed = new URL(item.url);
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password) continue;
        if (item.type === 'photo') {
          if (!/^pbs\.twimg\.(com|cn)$/.test(parsed.hostname) || !parsed.pathname.startsWith('/media/') || parsed.searchParams.get('name') !== 'orig') continue;
        } else if (!/^video\.twimg\.(com|cn)$/.test(parsed.hostname) || !/\.(mp4|m3u8)$/i.test(parsed.pathname)) continue;
        url = parsed.href;
      } catch { continue; }
      const media = { url, pageUrl: location.href, type: item.type, kind: /\.m3u8(?:\?|$)/i.test(url) ? 'manifest' : 'direct',
        width: Math.max(0, Math.min(100000, Number(item.width) || 0)), height: Math.max(0, Math.min(100000, Number(item.height) || 0)) };
      const status = /\/status\/(\d+)/.exec(route)?.[1];
      if (status && item.statusId === status) media.statusId = status;
      const previous = cache.get(url);
      if (previous?.statusId && !media.statusId) continue;
      if (!previous || previous.statusId !== media.statusId) fresh.push(media);
      cache.set(url, media);
    }
    while (cache.size > 1000) cache.delete(cache.keys().next().value);
    globalThis.__imageCollectorXMedia = [...cache.values()];
    if (fresh.length) {
      try { void chrome.runtime.sendMessage({ type: 'xMediaDetected', media: fresh }).catch(() => {}); } catch { /* Extension reloaded. */ }
    }
  });
})();
