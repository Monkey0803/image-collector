/* Lossless fMP4 track muxing: preserve sample bytes and fragment-relative offsets. */
(function (root) {
  'use strict';
  function boxes(bytes, start = 0, end = bytes.length) {
    const result = [];
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let offset = start; offset < end;) {
      if (offset + 8 > end) throw new Error('Truncated MP4 box');
      let size = view.getUint32(offset);
      const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
      let header = 8;
      if (size === 1) {
        if (offset + 16 > end) throw new Error('Truncated MP4 extended size');
        size = Number(view.getBigUint64(offset + 8)); header = 16;
      } else if (!size) size = end - offset;
      if (!Number.isSafeInteger(size) || size < header || offset + size > end) throw new Error('Invalid MP4 box size');
      result.push({ type, start: offset, end: offset + size, data: offset + header });
      offset += size;
    }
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
  const api = { mergeTracks, assertCompleteFile, splitFile };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.Mp4Mux = api;
})(globalThis);
