/* Local static-image conversion. Originals and animated media stay byte exact. */
(function (global) {
  'use strict';
  function dimensions(width, height, maxEdge) {
    if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) throw new Error('Invalid image dimensions');
    const scale = maxEdge > 0 ? Math.min(1, maxEdge / Math.max(width, height)) : 1;
    return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
  }
  function animated(data, mime) {
    const tag = (offset, size) => String.fromCharCode(...data.subarray(offset, offset + size));
    if (mime === 'image/gif' || tag(0, 3) === 'GIF' || /apng/.test(mime)) return true;
    if (mime === 'image/avif') {
      if (tag(4, 4) !== 'ftyp') throw new Error('Invalid AVIF header');
      const boxSize = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(0);
      if (boxSize < 16 || boxSize > data.length) throw new Error('Invalid AVIF brands');
      for (let at = 8; at + 4 <= boxSize; at += 4) if (at !== 12 && tag(at, 4) === 'avis') return true;
    }
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (mime === 'image/png') {
      for (let at = 8; at + 12 <= data.length;) {
        const size = view.getUint32(at); if (tag(at + 4, 4) === 'acTL') return true;
        if (size > data.length - at - 12) return true;
        at += size + 12;
      }
    }
    if (mime === 'image/webp') {
      for (let at = 12; at + 8 <= data.length;) {
        const size = view.getUint32(at + 4, true); if (['ANIM', 'ANMF'].includes(tag(at, 4))) return true;
        if (tag(at, 4) === 'VP8X' && size >= 1 && (data[at + 8] & 2)) return true;
        if (size > data.length - at - 8) return true;
        at += 8 + size + (size % 2);
      }
    }
    return false;
  }
  async function convert(source, settings = {}) {
    if ((!settings.imageFormat || settings.imageFormat === 'original') && !settings.imageMaxEdge) return source;
    const mime = String(source.contentType || '').split(';')[0].toLowerCase();
    if (!mime.startsWith('image/') || animated(source.data, mime)) return source;
    if (!['image/png', 'image/jpeg', 'image/webp', 'image/avif', 'image/bmp', 'image/svg+xml'].includes(mime)) throw new Error('Static image conversion is unavailable for this format');
    const bitmap = await global.createImageBitmap(new Blob([source.data], { type: mime }));
    try {
      if (bitmap.width * bitmap.height > 64 * 1024 * 1024) throw new Error('Image pixel limit exceeded');
      const size = dimensions(bitmap.width, bitmap.height, settings.imageMaxEdge);
      const outputMime = targetMime(mime, settings);
      const canvas = new global.OffscreenCanvas(size.width, size.height);
      const context = canvas.getContext('2d');
      if (outputMime === 'image/jpeg') { context.fillStyle = '#ffffff'; context.fillRect(0, 0, size.width, size.height); }
      context.drawImage(bitmap, 0, 0, size.width, size.height);
      const blob = await canvas.convertToBlob({ type: outputMime, quality: 0.92 });
      if (blob.type !== outputMime) throw new Error('Requested image encoder is unavailable');
      return { ...source, data: new Uint8Array(await blob.arrayBuffer()), contentType: blob.type, converted: true, ...size };
    } finally { bitmap.close(); }
  }
  function targetMime(mime, settings) {
    return ['png', 'jpeg', 'webp'].includes(settings.imageFormat) ? 'image/' + settings.imageFormat
      : ['image/png', 'image/jpeg', 'image/webp'].includes(mime) ? mime : 'image/png';
  }
  const api = { targetMime, dimensions, animated, convert };
  global.ImageTransform = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof self === 'undefined' ? globalThis : self);
