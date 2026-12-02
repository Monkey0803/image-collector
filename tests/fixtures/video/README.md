# Synthetic media fixtures

Generated with FFmpeg 9.1 from `testsrc2` (160×90, 10 fps) and a 440 Hz sine wave. No downloaded or user media is included. Duration is 4.2 seconds, with H.264 video and AAC audio.

Regenerate with `bash scripts/generate-video-fixtures.sh`. `source.mp4` is progressive; `ts/` is multiplexed MPEG-TS HLS; `hls/` is fMP4 HLS with separate audio; `dash/` is static DASH with separate audio and `SegmentTimeline`.

`node scripts/serve-media-qa.js` serves these fixtures on localhost for browser downloads. Additional byte-range, rotating AES-128, missing-segment, redirect, and stalled-response fixtures are synthesized by `tests/helpers/media-server.js`.

`REQUIRE_MEDIA_TOOLS=1 bash scripts/verify.sh` requires FFmpeg/ffprobe, verifies both tracks and duration, and decodes every output packet. Without those tools, the byte-integrity and worker/HTTP tests still run.
