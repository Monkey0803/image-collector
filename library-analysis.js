/* Snapshot-keyed, on-demand image grouping. No IndexedDB or UI dependency. */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./media-core') : root.MediaCore);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.LibraryAnalysis = api;
})(globalThis, (MediaCore) => {
  function hamming(left, right) {
    if (left.length !== right.length) return Infinity;
    let distance = 0;
    for (let index = 0; index < left.length; index++) if (left[index] !== right[index]) distance++;
    return distance;
  }
  function createTree(records) {
    const roots = new Map();
    for (const record of records) {
      const hash = record.perceptualHash;
      const node = { hash, records: [record], children: new Map() };
      if (!roots.has(hash.length)) { roots.set(hash.length, node); continue; }
      let parent = roots.get(hash.length);
      for (;;) {
        const distance = hamming(hash, parent.hash);
        if (!distance) { parent.records.push(record); break; }
        if (!parent.children.has(distance)) { parent.children.set(distance, node); break; }
        parent = parent.children.get(distance);
      }
    }
    return (hash, threshold) => {
      const matches = []; const stack = roots.has(hash.length) ? [roots.get(hash.length)] : [];
      while (stack.length) {
        const node = stack.pop(); const distance = hamming(hash, node.hash);
        if (distance <= threshold) matches.push(...node.records);
        for (const [edge, child] of node.children) if (edge >= distance - threshold && edge <= distance + threshold) stack.push(child);
      }
      return matches;
    };
  }
  function createLibraryAnalysis() {
    const snapshots = new WeakMap();
    function cache(records) {
      if (!snapshots.has(records)) snapshots.set(records, { duplicate: new Map(), similar: new Map(), query: null });
      return snapshots.get(records);
    }
    function duplicates(records, strategy = 'largest-dimension') {
      const entry = cache(records);
      if (entry.duplicate.has(strategy)) return entry.duplicate.get(strategy);
      const groups = new Map();
      for (const record of records) {
        const key = record.contentHash ? `content:${record.contentHash}` : `url:${String(record.url || '').split('#')[0]}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(record);
      }
      const result = [...groups.entries()].filter(([, items]) => items.length > 1).map(([key, items]) => {
        const sorted = [...items].sort((left, right) => {
          if (strategy === 'largest-file') return (right.size || 0) - (left.size || 0);
          if (strategy === 'original') return Number(Boolean(right.original)) - Number(Boolean(left.original)) || (right.size || 0) - (left.size || 0);
          return (right.width || 0) * (right.height || 0) - (left.width || 0) * (left.height || 0) || (right.size || 0) - (left.size || 0);
        });
        return { key, exact: key.startsWith('content:'), items: sorted, keeper: sorted[0].url };
      });
      entry.duplicate.set(strategy, result); return result;
    }
    function similar(records, value = 8) {
      const threshold = MediaCore.normalizeSimilarityThreshold(value);
      const entry = cache(records);
      if (entry.similar.has(threshold)) return entry.similar.get(threshold);
      const hashed = records.filter((record) => record.perceptualHash);
      if (!entry.query) entry.query = createTree(hashed);
      const order = new Map(records.map((record, index) => [record.url, index]));
      const groups = []; const visited = new Set();
      for (const record of hashed) {
        if (visited.has(record.url)) continue;
        const items = entry.query(record.perceptualHash, threshold).sort((left, right) => order.get(left.url) - order.get(right.url));
        if (items.length > 1) { items.forEach((item) => visited.add(item.url)); groups.push({ key: `similar:${record.perceptualHash}`, distance: threshold, items }); }
      }
      entry.similar.set(threshold, groups); return groups;
    }
    return { duplicates, similar };
  }
  return { createLibraryAnalysis };
});
