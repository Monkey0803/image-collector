/* Lossless fMP4 track muxing: preserve sample bytes and fragment-relative offsets. */
(function (root) {
  'use strict';
  function boxHeader(bytes, offset, available) {
    if (offset + 8 > bytes.length) throw new Error('Truncated MP4 box');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let size = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const header = size === 1 ? 16 : 8;
    if (size === 1) size = Number(view.getBigUint64(offset + 8));
    else if (!size) size = available;
    if (!Number.isSafeInteger(size) || size < header || size > available) throw new Error('Invalid MP4 box size');
    return { type, start: offset, end: offset + size, data: offset + header };
  }

  function boxes(bytes, start = 0, end = bytes.length) {
    const result = [];
    for (let offset = start; offset < end;) {
      const box = boxHeader(bytes, offset, end - offset);
      result.push(box);
      offset = box.end;
    }
    return result;
  }

  // A partial response may stop inside mdat. Skip its payload by absolute offset.
  function locateMovie(bytes, offset, total) {
    for (let at = 0; at + 8 <= bytes.length;) {
      const box = boxHeader(bytes, at, total - offset - at);
      if (box.type === 'moov') return { offset: offset + at, length: box.end - at };
      at = box.end;
      if (at + 8 > bytes.length) return { offset: offset + at };
    }
    return null;
  }

  function movieMetadata(bytes) {
    const movie = boxes(bytes).find(box => box.type === 'moov');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const children = box => boxes(bytes, box.data, box.end);
    const child = (box, type) => children(box).find(part => part.type === type);
    const tracks = children(movie).filter(box => box.type === 'trak');
    const result = {};
    const codecs = new Set();
    let audio = false;
    for (const track of tracks) {
      const mdia = child(track, 'mdia');
      const handler = child(mdia, 'hdlr');
      if (!handler || handler.data + 12 > handler.end) throw new Error('Missing track handler');
      const type = String.fromCharCode(...bytes.subarray(handler.data + 8, handler.data + 12));
      if (type !== 'vide' && type !== 'soun') continue;
      audio ||= type === 'soun';
      const table = child(child(mdia, 'minf'), 'stbl');
      const stsd = child(table, 'stsd');
      const [entry] = boxes(bytes, stsd.data + 8, stsd.end);
      if (!entry) continue;
      if (type === 'vide' && entry.data + 28 <= entry.end) {
        result.width = view.getUint16(entry.data + 24);
        result.height = view.getUint16(entry.data + 26);
      }
      if (entry.type === 'mp4a') {
        // mp4a alone is not proof of AAC. Read the ES decoder configuration.
        const start = entry.data + 28;
        if (start >= entry.end || view.getUint16(entry.data + 8)) continue;
        const es = boxes(bytes, start, entry.end).find(box => box.type === 'esds');
        if (!es) continue;
        let pos = es.data + 4;
        const descriptor = tag => {
          if (bytes[pos++] !== tag) return false;
          for (let i = 0; i < 4 && pos < es.end; i++) if (!(bytes[pos++] & 128)) return true;
          return false;
        };
        if (!descriptor(3)) continue;
        pos += 2;
        const flags = bytes[pos++];
        if (flags & 128) pos += 2;
        if (flags & 64) pos += 1 + bytes[pos];
        if (flags & 32) pos += 2;
        if (descriptor(4) && pos < es.end && [0x40, 0x66, 0x67, 0x68].includes(bytes[pos])) codecs.add('AAC');
      } else codecs.add(entry.type);
    }
    if (result.width && result.height) result.audioMode = audio ? 'muxed' : 'none';
    result.codecs = [...codecs].join(',');
    return result;
  }

  function join(chunks) {
    const size = chunks.reduce((sum, bytes) => sum + bytes.length, 0);
    const out = new Uint8Array(size);
    let offset = 0;
    for (const bytes of chunks) { out.set(bytes, offset); offset += bytes.length; }
    return out;
  }
  function box(type, chunks) {
    const data = join(chunks);
    const bytes = new Uint8Array(data.length + 8);
    new DataView(bytes.buffer).setUint32(0, bytes.length);
    bytes.set([...type].map((letter) => letter.charCodeAt(0)), 4);
    bytes.set(data, 8);
    return bytes;
  }
  function mergeTracks(tracks) {
    if (!tracks.length) throw new Error('No MP4 tracks');
    const trackBoxes = [];
    const trexBoxes = [];
    const states = [];
    let main;
    let nextId = 1;
    for (const track of tracks) {
      const init = new Uint8Array(track.init);
      const top = boxes(init);
      const moov = top.find((item) => item.type === 'moov');
      const ftyp = top.find((item) => item.type === 'ftyp');
      if (!moov || !ftyp) throw new Error('Missing fMP4 initialization');
      const parts = boxes(init, moov.data, moov.end);
      const mvex = parts.find((item) => item.type === 'mvex');
      if (!mvex) throw new Error('Expected fragmented MP4');
      const ids = new Map();
      for (const trak of parts.filter((item) => item.type === 'trak')) {
        const bytes = init.slice(trak.start, trak.end);
        const tkhd = boxes(bytes, 8).find((item) => item.type === 'tkhd');
        if (!tkhd) throw new Error('Missing MP4 track header');
        const offset = tkhd.data + (bytes[tkhd.data] === 1 ? 20 : 12);
        const view = new DataView(bytes.buffer);
        const oldId = view.getUint32(offset);
        if (ids.has(oldId)) throw new Error('Duplicate MP4 track ID');
        ids.set(oldId, nextId);
        view.setUint32(offset, nextId++);
        trackBoxes.push(bytes);
      }
      for (const trex of boxes(init, mvex.data, mvex.end).filter((item) => item.type === 'trex')) {
        const bytes = init.slice(trex.start, trex.end);
        const view = new DataView(bytes.buffer);
        const id = ids.get(view.getUint32(12));
        if (!id) throw new Error('Unknown MP4 track default');
        view.setUint32(12, id);
        trexBoxes.push(bytes);
      }
      if (!ids.size || trexBoxes.length < trackBoxes.length) throw new Error('Missing MP4 track defaults');
      if (!main) main = { init, ftyp, parts };
      states.push({ ids, segments: track.segments });
    }
    const headers = main.parts.filter((item) => !['trak', 'mvex'].includes(item.type)).map((item) => {
      const bytes = main.init.slice(item.start, item.end);
      if (item.type === 'mvhd') new DataView(bytes.buffer).setUint32(bytes.length - 4, nextId);
      return bytes;
    });
    const chunks = [main.init.slice(main.ftyp.start, main.ftyp.end), box('moov', [...headers, ...trackBoxes, box('mvex', trexBoxes)])];
    const count = Math.max(...states.map((track) => track.segments.length));
    let sequence = 1;
    for (let index = 0; index < count; index += 1) {
      for (const track of states) {
        if (!track.segments[index]) continue;
        const bytes = new Uint8Array(track.segments[index]);
        const top = boxes(bytes);
        if (!top.some((item) => item.type === 'moof') || !top.some((item) => item.type === 'mdat')) throw new Error('Invalid MP4 media fragment');
        const view = new DataView(bytes.buffer);
        for (const sidx of top.filter((item) => item.type === 'sidx')) {
          const id = track.ids.get(view.getUint32(sidx.data + 4));
          if (!id) throw new Error('Unknown MP4 segment index track');
          view.setUint32(sidx.data + 4, id);
        }
        for (const moof of top.filter((item) => item.type === 'moof')) {
          const parts = boxes(bytes, moof.data, moof.end);
          const mfhd = parts.find((item) => item.type === 'mfhd');
          if (mfhd) view.setUint32(mfhd.data + 4, sequence++);
          const trafs = parts.filter((item) => item.type === 'traf');
          for (const traf of trafs) {
            const entries = boxes(bytes, traf.data, traf.end);
            const tfhd = entries.find((item) => item.type === 'tfhd');
            const tfdt = entries.find((item) => item.type === 'tfdt');
            const trun = entries.find((item) => item.type === 'trun');
            if (!tfhd || !tfdt || !trun) throw new Error('Incomplete MP4 fragment headers');
            const flags = view.getUint32(tfhd.data) & 0xffffff;
            if ((flags & 1) || (trafs.length > 1 && !(flags & 0x020000)) || !(view.getUint32(trun.data) & 1)) throw new Error('Unsupported absolute MP4 fragment addressing');
            const id = track.ids.get(view.getUint32(tfhd.data + 4));
            if (!id) throw new Error('Unknown MP4 fragment track');
            view.setUint32(tfhd.data + 4, id);
          }
        }
        // A trailing random-access index contains absolute file offsets that
        // become stale after muxing. Fragment-local sidx/offsets remain valid.
        chunks.push(...top.filter((item) => item.type !== 'mfra').map((item) => bytes.subarray(item.start, item.end)));
      }
    }
    return join(chunks);
  }
  function assertCompleteFile(bytes) {
    const top = boxes(bytes);
    if (!top.some((item) => item.type === 'moov') || !top.some((item) => item.type === 'mdat')) throw new Error('Incomplete MP4: missing initialization or media data');
  }
  // Some Facebook progressive MP4s list AudioSpecificConfig as a one-tick
  // sample before the first real AAC frame. Keep mdat and all offsets stable.
  function repairFacebookAac(bytes, url) {
    let host;
    try { host = new URL(url).hostname; } catch { return false; }
    if (!/(^|\.)fbcdn\.net$/i.test(host)) return false;
    // Unknown nested box layouts must not break otherwise playable downloads.
    try { return removeAacConfigSample(bytes); } catch { return false; }
  }
  function removeAacConfigSample(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const read = (offset) => view.getUint32(offset);
    const child = (parent, type, skip = 0) => parent && boxes(bytes, parent.data + skip, parent.end).find(b => b.type === type);
    const top = boxes(bytes);
    const movie = top.find(b => b.type === 'moov');
    if (!movie || top.some(b => b.type === 'moof')) return false;
    for (const track of boxes(bytes, movie.data, movie.end).filter(b => b.type === 'trak')) {
      const media = child(track, 'mdia');
      const handler = child(media, 'hdlr');
      if (!handler || handler.end - handler.data < 12 || read(handler.data + 8) !== 0x736f756e) continue; // soun
      const table = child(child(media, 'minf'), 'stbl');
      if (!table) continue;
      const parts = boxes(bytes, table.data, table.end);
      if (parts.some(b => !['stsd','stts','stsc','stsz','stco','sgpd','sbgp','free'].includes(b.type))) continue;
      const get = type => parts.find(b => b.type === type);
      const desc = get('stsd');
      if (!desc || desc.end - desc.data < 8 || read(desc.data + 4) !== 1) continue;
      const entry = child(desc, 'mp4a', 8);
      if (!entry || entry.end - entry.data < 28 || view.getUint16(entry.data + 8) !== 0) continue;
      const esds = child(entry, 'esds', 28);
      const sizes = get('stsz'), times = get('stts'), runs = get('stsc'), offsets = get('stco');
      const valid = (b, stride, min, header = 8) => b && b.end - b.data >= header + min * stride &&
        read(b.data) === 0 && b.end - b.data === header + read(b.data + header - 4) * stride;
      if (!esds || !valid(sizes, 4, 2, 12) || !valid(times, 8, 2) || !valid(runs, 12, 2) || !valid(offsets, 4, 2)) continue;
      const count = read(sizes.data + 8), start = read(offsets.data + 8);
      if (read(sizes.data + 4) !== 0 || read(sizes.data + 12) !== 2 || read(sizes.data + 16) <= 2 ||
          read(times.data + 8) !== 1 || read(times.data + 12) !== 1 || read(times.data + 16) !== 1 ||
          read(times.data + 20) !== 1024 || ![1,2,1,2,1,1].every((v,i) => read(runs.data + 8 + i * 4) === v) ||
          !top.some(b => b.type === 'mdat' && start >= b.data && start + 2 + read(sizes.data + 16) <= b.end)) continue;
      // DecoderSpecificInfo tag, length 2 in short or four-byte descriptor encoding.
      let match = false;
      for (let i = esds.data + 4; i + 3 < esds.end; i++) {
        if (bytes[i] !== 5) continue;
        let pos = i + 1;
        while (pos < i + 4 && bytes[pos] === 0x80) pos++;
        if (pos + 2 < esds.end && bytes[pos] === 2 && view.getUint16(pos + 1) === view.getUint16(start)) match = true;
      }
      const groups = parts.filter(b => b.type === 'sbgp');
      if (!match || groups.some(b => !valid(b, 8, 1, 12) || read(b.data + 8) !== 1 || read(b.data + 12) !== count)) continue;

      const updated = parts.map(b => {
        const remove = b === sizes ? 4 : b === times ? 8 : b === runs ? 12 : 0;
        const header = b === sizes ? 12 : 8;
        const data = join([bytes.subarray(b.data, b.data + header), bytes.subarray(b.data + header + remove, b.end)]);
        const out = new DataView(data.buffer);
        if (remove) out.setUint32(header - 4, read(b.data + header - 4) - 1);
        if (b === runs) out.setUint32(8, 1);
        if (b === times) out.setUint32(12, 1025); // preserve track duration and subsequent timestamps
        if (b === offsets) out.setUint32(8, start + 2);
        if (b.type === 'sbgp') out.setUint32(12, count - 1);
        return box(b.type, [data]);
      });
      const replacement = join([...updated, box('free', [new Uint8Array(16)])]);
      if (replacement.length !== table.end - table.data) continue;
      bytes.set(replacement, table.data);
      return true;
    }
    return false;
  }
  function splitFile(bytes) {
    const top = boxes(bytes);
    const first = top.findIndex(item => item.type === 'moof');
    if (first < 0 || !top.some(item => item.type === 'moov') || !top.some(item => item.type === 'mdat')) throw new Error('Expected complete fragmented MP4');
    // Initialization ends at moov; keep styp/sidx with their media fragments
    // so all fragment-relative offsets still describe the original bytes.
    const moov = top.find(item => item.type === 'moov');
    if (moov.end > top[first].start) throw new Error('Invalid MP4 initialization order');
    return {init:bytes.slice(0,moov.end),segments:[bytes.slice(moov.end)]};
  }
  const api = { locateMovie, movieMetadata, mergeTracks, assertCompleteFile, repairFacebookAac, splitFile };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Mp4Mux = api;
})(globalThis);
