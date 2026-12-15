/* Only validated CDN media descriptors cross into the extension world. */
(() => {
  'use strict';
  if (globalThis.__imageCollectorXMedia) return;
  const core = globalThis.XMediaCore;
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
      const url = core.mediaUrl(item.url, item.type);
      if (!url || (item.type === 'photo' && url !== item.url)) continue;
      const media = { url, pageUrl: location.href, type: item.type, kind: /\.m3u8(?:\?|$)/i.test(url) ? 'manifest' : 'direct',
        width: Math.max(0, Math.min(100000, Number(item.width) || 0)), height: Math.max(0, Math.min(100000, Number(item.height) || 0)) };
      if (typeof item.title === 'string') media.title = Array.from(item.title.slice(0, 64)).slice(0, 32).join('');
      if (item.type === 'video') {
        media.animated = item.animated === true;
        media.posterUrl = core.mediaUrl(item.posterUrl, 'poster');
        if (media.kind === 'direct' && Array.isArray(item.candidateUrls)) {
          media.candidateUrls = [url, ...item.candidateUrls.slice(0, 11).map(raw => core.mediaUrl(raw, 'video'))
            .filter(candidate => candidate !== url && /\.mp4(?:\?|$)/i.test(candidate))];
        }
      }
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
