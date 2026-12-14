/* Bounded static DASH parsing. No DOM dependency: runs in MV3 workers and Node. */
(function (root) {
  'use strict';
  const mediaCore = typeof module === 'object' && module.exports ? require('./media-core') : root.MediaCore;
  const LIMIT = 20000;
  const decode = (text) => String(text || '').replace(/&(amp|lt|gt|quot|apos);/g, (_, name) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[name]);
  const child = (node, name) => node?.children.find((item) => item.name === name);
  const children = (node, name) => node?.children.filter((item) => item.name === name) || [];
  function xml(text) {
    if (text.length > 2 * 1024 * 1024 || /<!DOCTYPE|<!ENTITY/i.test(text)) throw new Error('unsupported XML');
    const rootNode = { children: [] };
    const stack = [rootNode];
    let count = 0;
    for (const token of text.match(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g) || []) {
      if (token.startsWith('<?') || token.startsWith('<!--')) continue;
      if (token.startsWith('</')) {
        if (stack.length < 2 || stack.pop().name !== token.slice(2, -1).trim().split(':').pop()) throw new Error('invalid XML');
      } else if (token.startsWith('<')) {
        const name = /^<([\w:.-]+)/.exec(token)?.[1];
        if (!name || ++count > 100000 || stack.length > 40) throw new Error('invalid XML');
        const attrs = {};
        for (const match of token.matchAll(/([\w:.-]+)\s*=\s*(["'])(.*?)\2/g)) attrs[match[1]] = decode(match[3]);
        const node = { name: name.split(':').pop(), attrs, children: [], text: '' };
        stack[stack.length - 1].children.push(node);
        if (!token.endsWith('/>')) stack.push(node);
      } else if (stack.length > 1) stack[stack.length - 1].text += decode(token.trim());
    }
    if (stack.length !== 1) throw new Error('unclosed XML');
    return child(rootNode, 'MPD');
  }
  function seconds(value) {
    const match = /^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(value || '');
    return match ? Number(match[1] || 0) * 86400 + Number(match[2] || 0) * 3600 + Number(match[3] || 0) * 60 + Number(match[4] || 0) : 0;
  }
  function resolve(raw, base) {
    const url = new URL(raw, base);
    if (!/^https?:$/.test(url.protocol)) throw new Error('unsupported media URL');
    return url.href;
  }
  const baseOf = (node, base) => child(node, 'BaseURL')?.text ? resolve(child(node, 'BaseURL').text, base) : base;
  function range(value) {
    if (!value) return undefined;
    const match = /^(\d+)-(\d+)$/.exec(value);
    if (!match || Number(match[2]) < Number(match[1])) throw new Error('invalid byte range');
    return { offset: Number(match[1]), length: Number(match[2]) - Number(match[1]) + 1 };
  }
  function expand(template, values) {
    const result = String(template || '').replace(/\$\$/g, '\u0000').replace(/\$(RepresentationID|Bandwidth|Number|Time)(?:%0(\d+)d)?\$/g,
      (_, name, width) => String(values[name] ?? '').padStart(Math.min(Number(width) || 0, 20), '0')).replace(/\u0000/g, '$');
    if (!result || /\$[A-Za-z]/.test(result)) throw new Error('unsupported DASH template');
    return result;
  }
  function trackFor(nodes, base, duration, kind) {
    const rep = nodes[nodes.length - 1];
    let list;
    let template;
    let attrs = {};
    for (const node of nodes) {
      base = baseOf(node, base);
      if (child(node, 'SegmentBase')) throw new Error('DASH SegmentBase is not supported');
      if (child(node, 'SegmentList')) list = child(node, 'SegmentList');
      if (child(node, 'SegmentTemplate')) {
        template = child(node, 'SegmentTemplate');
        attrs = { ...attrs, ...template.attrs };
      }
    }
    const segments = [];
    let map;
    if (list) {
      const init = child(list, 'Initialization');
      if (init) map = { uri: resolve(init.attrs.sourceURL || '', base), range: range(init.attrs.range) };
      for (const node of children(list, 'SegmentURL')) {
        segments.push({ url: resolve(node.attrs.media || '', base), range: range(node.attrs.mediaRange), duration: Number(list.attrs.duration || 0) / Number(list.attrs.timescale || 1) });
      }
    } else if (template) {
      const scale = Number(attrs.timescale || 1);
      const start = Number(attrs.startNumber || 1);
      if (!Number.isSafeInteger(start) || start < 0 || !Number.isFinite(scale) || scale <= 0) throw new Error('invalid DASH timeline');
      const values = { RepresentationID: rep.attrs.id, Bandwidth: rep.attrs.bandwidth };
      if (attrs.initialization) map = { uri: resolve(expand(attrs.initialization, values), base) };
      const add = (time, length) => {
        if (segments.length >= LIMIT || !Number.isSafeInteger(time) || !Number.isSafeInteger(length) || length <= 0) throw new Error('invalid or excessive DASH timeline');
        segments.push({ url: resolve(expand(attrs.media, { ...values, Number: start + segments.length, Time: time }), base), duration: length / scale });
      };
      const timeline = [...nodes].reverse().map((node) => child(child(node, 'SegmentTemplate'), 'SegmentTimeline')).find(Boolean);
      if (timeline) {
        const entries = children(timeline, 'S');
        let time = 0;
        for (let index = 0; index < entries.length; index += 1) {
          const item = entries[index].attrs;
          if (item.t !== undefined) time = Number(item.t);
          const length = Number(item.d);
          let repeats = Number(item.r || 0);
          if (repeats === -1) {
            const end = entries[index + 1]?.attrs.t !== undefined ? Number(entries[index + 1].attrs.t)
              : duration * scale + Number(attrs.presentationTimeOffset || 0);
            if (!Number.isFinite(end) || end <= time || !Number.isFinite(length) || length <= 0) throw new Error('unbounded DASH timeline');
            repeats = Math.ceil((end - time) / length) - 1;
          }
          if (!Number.isSafeInteger(repeats) || repeats < 0 || repeats > LIMIT) throw new Error('invalid DASH repeat');
          for (let repeat = 0; repeat <= repeats; repeat += 1) { add(time, length); time += length; }
        }
      } else {
        const length = Number(attrs.duration);
        const count = Math.ceil(duration * scale / length);
        if (!duration || !Number.isFinite(count) || count <= 0 || count > LIMIT) throw new Error('unbounded DASH duration');
        for (let index = 0; index < count; index += 1) add(index * length, length);
      }
    }
    if (!map || !segments.length || segments.length > LIMIT) throw new Error('DASH initialization or segments missing');
    return { type: 'media', kind, map, segments, encryption: 'none', duration, complete: true };
  }
  function parseMpd(text, url, options = {}) {
    try {
      const mpd = xml(String(text || ''));
      if (!mpd) throw new Error('not an MPD manifest');
      if (/ContentProtection|cenc:default_KID/.test(text)) return { type: 'mpd', segments: [], encryption: 'unsupported' };
      const periods = children(mpd, 'Period');
      if (mpd.attrs.type === 'dynamic' || periods.length !== 1) throw new Error('only single-period static DASH is supported');
      const period = periods[0];
      const duration = seconds(period.attrs.duration) || seconds(mpd.attrs.mediaPresentationDuration);
      const candidates = [];
      for (const adaptation of children(period, 'AdaptationSet')) {
        for (const rep of children(adaptation, 'Representation')) {
          const mime = rep.attrs.mimeType || adaptation.attrs.mimeType || '';
          const kind = rep.attrs.contentType || adaptation.attrs.contentType || mime.split('/')[0] || 'video';
          if (!['audio', 'video'].includes(kind)) continue;
          candidates.push({ codecs: rep.attrs.codecs || adaptation.attrs.codecs || '', nodes: [mpd, period, adaptation, rep], kind, id: rep.attrs.id, height: Number(rep.attrs.height || adaptation.attrs.height || 0), width: Number(rep.attrs.width || adaptation.attrs.width || 0), bandwidth: Number(rep.attrs.bandwidth || 0) });
        }
      }
      const video = candidates.filter((item) => item.kind === 'video');
      const chosen = options.maxHeight ? mediaCore.chooseVideoVariant(video, options.maxHeight) : video.sort((a, b) => b.bandwidth - a.bandwidth)[0];
      if (video.length && !chosen) throw new Error('Requested video quality is unavailable');
      const audio = candidates.filter((item) => item.kind === 'audio').sort((a, b) => b.bandwidth - a.bandwidth)[0];
      const selected = [chosen, audio].filter(Boolean);
      const tracks = selected.map((item) => trackFor(item.nodes, url, duration, item.kind));
      if (!tracks.length) throw new Error('DASH representations missing');
      return { type: 'mpd', variants: video.map(({ id, width, height, bandwidth, codecs }) => ({
        id, width, height, bandwidth, codecs: [codecs, audio?.codecs].filter(Boolean).join(', '),
        audioMode: audio ? 'separate' : 'none',
        size: duration > 0 && bandwidth && (!audio || audio.bandwidth) ? Math.ceil(duration * (bandwidth + (audio?.bandwidth || 0)) / 8) : 0, estimated: true
      })), tracks, segments: tracks[0].segments, map: tracks[0].map, encryption: 'none', duration, complete: true };
    } catch (error) { return { type: 'mpd', segments: [], encryption: 'none', error: error.message }; }
  }
  const api = { parseMpd };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.DashCore = api;
})(globalThis);
