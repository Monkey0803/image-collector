/* Runs in MAIN at document_start: inspect only copies of X API responses. */
(() => {
  'use strict';
  const core = globalThis.XMediaCore;
  if (!core) return; // Never replace page networking without a ready parser.
  const publish = (payload, pageUrl) => {
    try {
      const media = core.extractMedia(payload, pageUrl);
      if (media.length) window.postMessage({ source: 'image-collector-x-media', media, pageUrl }, location.origin);
    } catch { /* An unexpected response must not affect the page. */ }
  };
  if (typeof document !== 'undefined' && document.readyState !== 'loading') {
    try { publish(core.renderedTweets(document), location.href); } catch { /* DOM structure varies. */ }
  }
  if (globalThis.__imageCollectorXObserver) return;
  globalThis.__imageCollectorXObserver = true;
  const nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = function (...args) {
      const pageUrl = location.href;
      const result = Reflect.apply(nativeFetch, this, args);
      const url = typeof args[0] === 'string' || args[0] instanceof URL ? String(args[0]) : args[0]?.url;
      if (core.isApiUrl(url)) {
        void result.then((response) => {
          if (response.ok) return response.clone().json().then((payload) => publish(payload, pageUrl));
        }).catch(() => {});
      }
      return result;
    };
  }
  const proto = window.XMLHttpRequest?.prototype;
  if (proto) {
    const nativeOpen = proto.open;
    proto.open = function (method, url, ...rest) {
      const pageUrl = location.href;
      // once=true also supports XHR objects reused for a later request.
      if (core.isApiUrl(String(url))) this.addEventListener('load', () => {
        try {
          if (this.responseType === 'json') publish(this.response, pageUrl);
          else if (!this.responseType || this.responseType === 'text') publish(JSON.parse(this.responseText), pageUrl);
        } catch { /* Ignore non-JSON responses. */ }
      }, { once: true });
      return Reflect.apply(nativeOpen, this, [method, url, ...rest]);
    };
  }
})();
