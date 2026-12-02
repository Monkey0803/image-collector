const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { createCipheriv } = require('node:crypto');
const fixtures = path.join(__dirname, '..', 'fixtures', 'video');
const ts = [0, 1, 2].map((index) => fs.readFileSync(path.join(fixtures, 'ts', `index${index}.ts`)));

async function startMediaServer(port = 0) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('Access-Control-Allow-Origin', '*');
    const send = (bytes, mime = 'application/octet-stream', ranges = true) => {
      res.setHeader('Content-Type', mime);
      const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
      if (match && ranges) {
        const start = Number(match[1]);
        const end = Math.min(bytes.length - 1, match[2] ? Number(match[2]) : bytes.length - 1);
        if (start > end) { res.writeHead(416).end(); return; }
        res.statusCode = 206;
        res.setHeader('Content-Range', `bytes ${start}-${end}/${bytes.length}`);
        bytes = bytes.subarray(start, end + 1);
      }
      res.setHeader('Content-Length', bytes.length);
      res.end(bytes);
    };
    const playlist = (text) => send(Buffer.from(text), 'application/vnd.apple.mpegurl');
    if (url.pathname === '/') {
      send(Buffer.from('<!doctype html><meta charset="utf-8"><title>Media download QA</title><h1>4.2 second media fixture</h1><video controls src="/source.mp4"></video><p>HLS TS, HLS separate audio/video, DASH separate audio/video</p><script>Promise.all(["/ts/index.m3u8","/hls/master.m3u8","/dash/manifest.mpd"].map(url=>fetch(url).then(r=>r.text())));</script>'), 'text/html'); return;
    }
    if (url.pathname === '/redirect/master.m3u8') { res.writeHead(302, { Location: '/hls/master.m3u8' }).end(); return; }
    if (url.pathname === '/missing.ts') { res.writeHead(404).end(); return; }
    if (url.pathname === '/slow.ts') { res.writeHead(200, { 'Content-Type': 'video/mp2t' }); res.write(Buffer.from([0x47])); return; }
    if (url.pathname === '/slow.m3u8') { playlist('#EXTM3U\n#EXTINF:4,\n/slow.ts\n#EXT-X-ENDLIST'); return; }
    if (url.pathname === '/incomplete.m3u8') {
      playlist('#EXTM3U\n#EXTINF:2,\n/ts/index0.ts\n#EXTINF:2,\n/missing.ts\n#EXTINF:0.2,\n/ts/index2.ts\n#EXT-X-ENDLIST'); return;
    }
    if (url.pathname === '/bad.mp4') { send(Buffer.from('<html>Access denied</html>'), 'text/html'); return; }
    if (url.pathname === '/live.m3u8') { playlist('#EXTM3U\n#EXTINF:2,\n/ts/index0.ts'); return; }
    if (url.pathname === '/drm.m3u8') { playlist('#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://license"\n#EXTINF:2,\n/ts/index0.ts\n#EXT-X-ENDLIST'); return; }
    if (url.pathname === '/range.m3u8' || url.pathname === '/range-ignored.m3u8') {
      const resource = url.pathname === '/range.m3u8' ? '/range.ts' : '/range-ignored.ts';
      playlist(`#EXTM3U\n${ts.map((bytes, index) => `#EXTINF:${index === 2 ? 0.2 : 2},\n#EXT-X-BYTERANGE:${bytes.length}${index === 0 ? '@0' : ''}\n${resource}`).join('\n')}\n#EXT-X-ENDLIST`); return;
    }
    if (url.pathname === '/range.ts' || url.pathname === '/range-ignored.ts') { send(Buffer.concat(ts), 'video/mp2t', url.pathname === '/range.ts'); return; }
    if (url.pathname === '/encrypted.m3u8') {
      playlist('#EXTM3U\n#EXT-X-MEDIA-SEQUENCE:7\n#EXT-X-KEY:METHOD=AES-128,URI="/key1.bin"\n#EXTINF:2,\n/encrypted0.ts\n#EXT-X-KEY:METHOD=AES-128,URI="/key2.bin"\n#EXTINF:2,\n/encrypted1.ts\n#EXT-X-KEY:METHOD=NONE\n#EXTINF:0.2,\n/ts/index2.ts\n#EXT-X-ENDLIST'); return;
    }
    const key = /^\/key([12])\.bin$/.exec(url.pathname);
    if (key) { send(Buffer.alloc(16, Number(key[1]))); return; }
    const encrypted = /^\/encrypted([01])\.ts$/.exec(url.pathname);
    if (encrypted) {
      const index = Number(encrypted[1]);
      const iv = Buffer.alloc(16); iv.writeUInt32BE(index + 7, 12);
      const cipher = createCipheriv('aes-128-cbc', Buffer.alloc(16, index + 1), iv);
      send(Buffer.concat([cipher.update(ts[index]), cipher.final()])); return;
    }
    const file = path.join(fixtures, url.pathname);
    if (!file.startsWith(fixtures + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404).end(); return; }
    const mime = file.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : file.endsWith('.mpd') ? 'application/dash+xml' : file.endsWith('.ts') ? 'video/mp2t' : 'video/mp4';
    send(fs.readFileSync(file), mime);
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return { server, base: `http://127.0.0.1:${server.address().port}` };
}

module.exports = { startMediaServer };
