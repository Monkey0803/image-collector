const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { startMediaServer } = require('./helpers/media-server');
const { spawnSync } = require('node:child_process');
const { mediaWorker } = require('./helpers/media-worker');

const fixtures = path.join(__dirname, 'fixtures', 'video');
const output = fs.mkdtempSync(path.join(os.tmpdir(), 'collector-stream-test-'));
let server;
let base;
test.before(async () => { ({ server, base } = await startMediaServer()); });
test.after(async () => { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); });

function inspect(download, name, expectedDuration = 4.2) {
  const file = path.join(output, name);
  fs.writeFileSync(file, download.bytes);
  const result = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type', '-of', 'json', file], { encoding: 'utf8' });
  // Binary fixtures and exact byte comparisons still run in dependency-free CI.
  if (result.error?.code === 'ENOENT') {
    assert.notEqual(process.env.REQUIRE_MEDIA_TOOLS, '1', 'ffprobe is required for full media validation');
    return;
  }
  assert.equal(result.status, 0, result.stderr);
  const info = JSON.parse(result.stdout);
  assert.ok(info.streams.some((stream) => stream.codec_type === 'video'));
  assert.ok(info.streams.some((stream) => stream.codec_type === 'audio'), 'output must retain audio');
  assert.ok(Math.abs(Number(info.format.duration) - expectedDuration) < 0.25, JSON.stringify(info));
  const decode = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-map', '0', '-f', 'null', '-'], { encoding: 'utf8' });
  assert.equal(decode.status, 0, decode.stderr);
  assert.equal(decode.stderr, '', 'every audio/video packet must decode');
}

test('progressive download saves the complete original MP4 byte for byte', async () => {
  const worker = mediaWorker();
  const result = await worker.run({ url: base + '/source.mp4', kind: 'direct', format: 'mp4' });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(worker.downloads[0].bytes, fs.readFileSync(path.join(fixtures, 'source.mp4')));
  inspect(worker.downloads[0], 'direct.mp4');
});

test('HLS transport stream merges every segment into a fully decodable file', async () => {
  const worker = mediaWorker();
  const result = await worker.run({ url: base + '/ts/index.m3u8', kind: 'manifest' });
  assert.equal(result.ok, true, JSON.stringify(result));
  const expected = Buffer.concat([0, 1, 2].map((index) => fs.readFileSync(path.join(fixtures, 'ts', `index${index}.ts`))));
  assert.deepEqual(worker.downloads[0].bytes, expected);
  inspect(worker.downloads[0], 'hls.ts');
});

test('a missing segment never produces a successful truncated download', async () => {
  const worker = mediaWorker();
  const result = await worker.run({ url: base + '/incomplete.m3u8', kind: 'manifest' });
  assert.equal(result.failed[0].url, base + '/incomplete.m3u8');  assert.equal(result.failed[0].stage, 'segment');
  assert.equal(result.ok, false);
  assert.equal(worker.downloads.length, 0);
});

test('HLS separate audio and video merge into one decodable MP4', async () => {
  const worker = mediaWorker();
  const result = await worker.run({ url: base + '/hls/master.m3u8', kind: 'manifest' });
  assert.equal(result.ok, true, JSON.stringify(result));
  inspect(worker.downloads[0], 'hls-av.mp4');
});

test('DASH timeline representations download and merge complete audio and video', async () => {
  const worker = mediaWorker();
  const result = await worker.run({ url: base + '/dash/manifest.mpd', kind: 'manifest' });
  assert.equal(result.ok, true, JSON.stringify(result));
  inspect(worker.downloads[0], 'dash-av.mp4');
});

test('HLS byte ranges reconstruct the exact transport stream', async () => {
  const worker = mediaWorker();
  const result = await worker.run({ url: base + '/range.m3u8', kind: 'manifest' });
  assert.equal(result.ok, true, JSON.stringify(result));
  const expected = Buffer.concat([0, 1, 2].map((index) => fs.readFileSync(path.join(fixtures, 'ts', `index${index}.ts`))));
  assert.deepEqual(worker.downloads[0].bytes, expected);
});

test('AES-128 key rotation and METHOD=NONE retain every original segment', async () => {
  const worker = mediaWorker();
  const result = await worker.run({ url: base + '/encrypted.m3u8', kind: 'manifest' });
  assert.equal(result.ok, true, JSON.stringify(result));
  const expected = Buffer.concat([0, 1, 2].map((index) => fs.readFileSync(path.join(fixtures, 'ts', `index${index}.ts`))));
  assert.deepEqual(worker.downloads[0].bytes, expected);
  inspect(worker.downloads[0], 'aes.ts');
});

test('manifest redirects resolve relative initialization, audio and segment URLs at their final location', async () => {
  const worker = mediaWorker();
  const result = await worker.run({ url: base + '/redirect/master.m3u8', kind: 'manifest' });
  assert.equal(result.ok, true, JSON.stringify(result));
  inspect(worker.downloads[0], 'redirect.mp4');
});

test('live, DRM, and ignored-range responses never save incomplete files', async () => {
  for (const name of ['live', 'drm', 'range-ignored']) {
    const worker = mediaWorker();
    const result = await worker.run({ url: `${base}/${name}.m3u8`, kind: 'manifest' });
    assert.equal(result.ok, false, name);
    assert.equal(worker.downloads.length, 0, name);
  }
});

test('cancelling while a segment body stalls aborts the actual fetch and clears controllers', async () => {
  let ready;
  const responseStarted = new Promise((resolve) => { ready = resolve; });
  const worker = mediaWorker({ fetch: async (url, options) => {
    const response = await fetch(url, options);
    if (url.endsWith('/slow.ts')) ready();
    return response;
  } });
  const pending = worker.run({ url: base + '/slow.m3u8', kind: 'manifest' }, {}, 'cancel-case');
  await responseStarted;
  const job = worker.context.jobs.get('cancel-case');
  assert.equal(job.controllers.size, 1);
  worker.cancel('cancel-case');
  const result = await pending;
  assert.equal(result.ok, false);
  assert.equal(result.cancelled, true);
  assert.equal(job.controllers.size, 0);
  assert.equal(worker.downloads.length, 0);
});

test('an HTML response to a progressive video URL is reported as a failure', async () => {
  const worker = mediaWorker();
  const result = await worker.run({ url: base + '/bad.mp4', kind: 'direct', format: 'mp4' });
  assert.equal(result.ok, false);
  assert.equal(worker.downloads.length, 0);
  assert.equal(worker.downloadRequests.length, 0, 'must not fall back to saving the raw error URL');
});

test('cancelling a stalled progressive body does not retry or submit a download', async () => {
  let ready;
  const responseStarted = new Promise((resolve) => { ready = resolve; });
  let requests = 0;
  const worker = mediaWorker({ fetch: async (url, options) => {
    requests += 1;
    const response = await fetch(url, options);
    ready();
    return response;
  } });
  const pending = worker.run({ url: base + '/slow.ts', kind: 'direct', format: 'video' }, {}, 'cancel-direct');
  await responseStarted;
  const job = worker.context.jobs.get('cancel-direct');
  worker.cancel('cancel-direct');
  const result = await pending;
  assert.equal(result.cancelled, true);
  assert.equal(requests, 1);
  assert.equal(job.controllers.size, 0);
  assert.equal(worker.downloadRequests.length, 0);
});

test('the real media queue does not succeed before browser completion', async () => {
  const worker = mediaWorker({ downloadState: 'in_progress' });
  let settled = false;
  const pending = worker.run({ url: base + '/source.mp4', kind: 'direct', format: 'mp4' }).then((result) => { settled = true; return result; });
  while (!worker.downloads.length) await new Promise((resolve) => setTimeout(resolve, 5));
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(settled, false);
  assert.equal(worker.tasks.get('qa-job').status, 'running');
  await worker.changeDownload(1, 'complete');
  assert.equal((await pending).ok, true);
  assert.equal(worker.tasks.get('qa-job').status, 'completed');
});

test('UI submission acknowledges the durable queue before a slow browser download finishes', async () => {
  const worker = mediaWorker({ downloadState: 'in_progress' });
  const accepted = worker.dispatch({ type: 'downloadImages', jobId: 'slow-ui', language: 'en', images: [{ url: base + '/source.mp4', format: 'mp4' }] });
  const response = await Promise.race([accepted, new Promise((resolve) => setTimeout(() => resolve('timeout'), 100))]);
  try {
    assert.equal(response.queued, true);
    assert.equal(response.jobId, 'slow-ui');
  } finally {
    while (!worker.downloads.length) await new Promise((resolve) => setTimeout(resolve, 5));
    await worker.changeDownload(1, 'complete');
    await accepted;
  }
});

test('YouTube downloads refresh expired sources and mux resolved public AVC/AAC tracks', async () => {
  const id='jNQXAC9IVRw';
  const tracks=[0,1].map(index=>Buffer.concat([
    fs.readFileSync(path.join(fixtures,'dash',`init-stream${index}.m4s`)),
    ...[1,2,3].map(segment=>fs.readFileSync(path.join(fixtures,'dash',`chunk-stream${index}-${String(segment).padStart(5,'0')}.m4s`)))
  ]));
  let resolves=0;
  const worker=mediaWorker({fetch:async(url,options)=>{
    if(url==='https://www.youtube.com/youtubei/v1/player?prettyPrint=false') {
      resolves++;
      return new Response(JSON.stringify({playabilityStatus:{status:'OK'},videoDetails:{videoId:id,title:'Public test'},streamingData:{adaptiveFormats:[
        {itag:137,url:'https://media.googlevideo.com/videoplayback?itag=137',mimeType:'video/mp4; codecs="avc1.640028"',width:320,height:180,contentLength:String(tracks[0].length)},
        {itag:140,url:'https://media.googlevideo.com/videoplayback?itag=140',mimeType:'audio/mp4; codecs="mp4a.40.2"',bitrate:128000,contentLength:String(tracks[1].length)}
      ]}}),{headers:{'content-type':'application/json'}});
    }
    const itag=new URL(url).searchParams.get('itag');
    if(!['137','140'].includes(itag)) throw new Error('Expired URL must be replaced before fetching');
    return new Response(tracks[itag==='137'?0:1],{headers:{'content-type':itag==='137'?'video/mp4':'audio/mp4'}});
  }});
  const result=await worker.run({url:'https://media.googlevideo.com/videoplayback?expired=1',youtubeId:id,youtubeItag:137,format:'mp4',videoMedia:true});
  assert.equal(result.ok,true,JSON.stringify(result));assert.equal(resolves,1);assert.equal(worker.downloads.length,1);
  inspect(worker.downloads[0],'youtube-public-av.mp4');
});
