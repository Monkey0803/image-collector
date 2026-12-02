#!/usr/bin/env bash
set -euo pipefail
project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"
mkdir -p tests/fixtures/video/{ts,hls,dash}
ffmpeg -hide_banner -loglevel error -y -f lavfi -i testsrc2=size=160x90:rate=10 -f lavfi -i sine=frequency=440:sample_rate=48000 -t 4.2 -c:v libx264 -preset ultrafast -g 20 -pix_fmt yuv420p -c:a aac tests/fixtures/video/source.mp4
ffmpeg -hide_banner -loglevel error -y -i tests/fixtures/video/source.mp4 -c copy -f hls -hls_time 2 -hls_playlist_type vod tests/fixtures/video/ts/index.m3u8
ffmpeg -hide_banner -loglevel error -y -i tests/fixtures/video/source.mp4 -map 0:v -map 0:a -c copy -f hls -hls_time 2 -hls_playlist_type vod -hls_segment_type fmp4 -master_pl_name master.m3u8 -var_stream_map 'v:0,agroup:audio,name:video a:0,agroup:audio,default:yes,name:audio' 'tests/fixtures/video/hls/%v.m3u8'
ffmpeg -hide_banner -loglevel error -y -i tests/fixtures/video/source.mp4 -map 0:v -map 0:a -c copy -f dash -seg_duration 2 tests/fixtures/video/dash/manifest.mpd
node - <<'JS'
const fs = require('node:fs');
const path = require('node:path');
for (const folder of ['ts', 'hls', 'dash']) {
  const dir = path.join('tests/fixtures/video', folder);
  for (const name of fs.readdirSync(dir).filter((name) => /\.(m3u8|mpd)$/.test(name))) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').trimEnd() + '\n');
  }
}
JS
