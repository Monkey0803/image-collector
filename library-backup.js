(function (global) {
  'use strict';
  const MAX_BYTES = 120 * 1024 * 1024;
  const MAX_FILE_BYTES = 192 * 1024 * 1024;
  const MAX_RECORDS = 10000;
  const urlKey = (value) => typeof value === 'string' && /^(https?:|file:|data:(?:image|video)\/|blob:)/.test(value) && value.length <= MAX_FILE_BYTES;
  const fail = () => { throw new Error('Invalid or damaged offline backup'); };
  async function digest(blob) {
    return [...new Uint8Array(await global.crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  }
  async function encode(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 16384) binary += String.fromCharCode(...bytes.subarray(offset, offset + 16384));
    return btoa(binary);
  }
  async function create({ images, collections, media }) {
    if (images.length > MAX_RECORDS || collections.length > MAX_RECORDS) fail();
    const output = { kind: 'image-collector-offline', version: 1, exportedAt: new Date().toISOString(), images: images.map((image) => ({ ...image })), collections, media: [], missing: [] };
    const cached = new Map(media.map((entry) => [entry.id, entry]));
    let total = 0;
    for (const image of output.images) {
      const entry = cached.get(image.url);
      if (!entry?.blob?.size) { output.missing.push(image.url); continue; }
      total += entry.blob.size;
      if (total > MAX_BYTES) fail();
      image.contentHash = await digest(entry.blob);
      output.media.push({ url: image.url, mime: entry.mime || entry.blob.type, size: entry.blob.size, sha256: image.contentHash, data: await encode(entry.blob) });
    }
    if (new Blob([JSON.stringify(output)]).size > MAX_FILE_BYTES) fail();
    return output;
  }
  async function validate(data) {
    if (!data || data.kind !== 'image-collector-offline' || data.version !== 1) fail();
    if (![data.images, data.collections, data.media, data.missing].every((items) => Array.isArray(items) && items.length <= MAX_RECORDS)) fail();
    const ids = new Set(); const collectionIds = new Set();
    for (const collection of data.collections) {
      if (!collection || typeof collection.id !== 'string' || !collection.id || collectionIds.has(collection.id) || typeof collection.name !== 'string' || !collection.name.trim() || collection.name.length > 80) fail();
      collectionIds.add(collection.id);
    }
    for (const image of data.images) {
      if (!image || !urlKey(image.url) || ids.has(image.url)) fail();
      if (image.collectionIds !== undefined && (!Array.isArray(image.collectionIds) || image.collectionIds.some((id) => !collectionIds.has(id)))) fail();
      ids.add(image.url);
    }
    let total = 0; const media = []; const seen = new Set();
    for (const entry of data.media) {
      if (!entry || !ids.has(entry.url) || seen.has(entry.url) || !Number.isSafeInteger(entry.size) || entry.size <= 0 || typeof entry.data !== 'string' || typeof entry.mime !== 'string' || !/^[a-f0-9]{64}$/.test(entry.sha256)) fail();
      total += entry.size;
      if (total > MAX_BYTES || entry.data.length !== 4 * Math.ceil(entry.size / 3) || !/^[A-Za-z0-9+/]*={0,2}$/.test(entry.data)) fail();
      const binary = atob(entry.data); const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const blob = new Blob([bytes], { type: entry.mime });
      if (blob.size !== entry.size || await digest(blob) !== entry.sha256) fail();
      seen.add(entry.url); media.push({ id: entry.url, url: entry.url, blob, mime: entry.mime, size: blob.size, createdAt: Date.now(), updatedAt: Date.now() });
    }
    const missing = new Set(data.missing);
    if (missing.size !== data.missing.length || [...missing].some((id) => !ids.has(id) || seen.has(id)) || ids.size !== seen.size + missing.size) fail();
    const hashes = new Map(data.media.map((entry) => [entry.url, entry.sha256]));
    return { images: data.images.map((image) => ({ ...image, contentHash: hashes.get(image.url) || image.contentHash || '' })), collections: data.collections, media, missing: data.missing };
  }
  const api = { create, validate, MAX_FILE_BYTES };
  global.LibraryBackup = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof self === 'undefined' ? globalThis : self);
