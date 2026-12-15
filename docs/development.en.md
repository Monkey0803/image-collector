# Image Collector developer guide

[Home](../README.en.md) · [简体中文](development.md) · [User guide](guide.en.md)

## Run locally

The Manifest V3 extension runs without a build step. Clone it with Git and use Node.js 20 or 22 and npm for the test dependencies.

```bash
git clone https://github.com/Monkey0803/image-collector.git
cd image-collector
npm ci --ignore-scripts
```

Open `chrome://extensions/` in a separate Chrome profile. Enable Developer mode and use **Load unpacked** to select the repository root containing `manifest.json`. After edits, reload the extension and refresh the test page. Inspect the side panel and service worker separately in DevTools.

## Contributing and verification

Read the [project conventions](../AGENTS.md) and [UI specification](UI_SPEC.md). Media candidates, formats and type detection share `media-core.js`. Page and library cards share thumbnail components. Check all callers when changing shared behavior and add regression coverage. Keep both languages and relative links in sync when editing documentation.

Install FFmpeg and ffprobe to run the CI checks for UI conventions, Node tests, media tracks and full decoding, packaging and whitespace. Database tests use the development dependency `fake-indexeddb`.

```bash
REQUIRE_MEDIA_TOOLS=1 bash scripts/verify.sh
```

For quick checks, `bash scripts/verify.sh` allows media tests to skip when tools are missing. Run `node scripts/serve-media-qa.js` for HLS and DASH downloads in Chrome. See the [media fixtures](../tests/fixtures/video/README.md).

### Browser regression tests

Use the same Playwright and Chromium versions as CI. The isolated profile covers scanning, saved file and ZIP contents, task recovery and cancellation, retries, pagination, a 5,000-item library and responsive layouts.

```bash
npm install --prefix /tmp/collector-browser-tools --no-save --ignore-scripts playwright@1.65.2
/tmp/collector-browser-tools/node_modules/.bin/playwright install chromium
PLAYWRIGHT_MODULE=/tmp/collector-browser-tools/node_modules/playwright node scripts/verify-workbench-browser.cjs
```

Set `CHROMIUM_EXECUTABLE` to use an existing browser. Choose a fresh `COLLECTOR_QA_OUTPUT` directory for screenshots, downloads and performance data. The script removes its test profile. Record signed-in site checks separately using the [QA checklist](../QA.md) and review [data boundaries](../SECURITY.md) before sharing results.

## Packaging and releases

To run packaging on its own, use the command below.

```bash
bash scripts/package-extension.sh
```

The script validates the manifest, assets and JavaScript syntax, writes `dist/image-collector-<version>.zip` and refreshes `dist/image-collector-<version>/`. Load that directory to test the packaged extension in Chrome. Repackage and reload after changes.

1. Align the manifest version, version tests and [release notes](releases/3.8.0.md). Check the manifest and runtime files in the ZIP.
2. Verify the target commit is on `main` and passes both Node versions and browser CI. Document gaps in coverage.
3. For a release, create an annotated `vX.Y.Z` tag at the verified commit. Include the ZIP and SHA-256 checksum in [GitHub Releases](https://github.com/Monkey0803/image-collector/releases), then download and verify the asset.

## Project structure

```text
image-collector/
├── manifest.json       # Manifest V3 configuration, permissions, and entry points
├── popup.html          # Side panel page structure (kept with the popup filename)
├── ui-tokens.css       # Shared primitive, semantic, and component design tokens
├── popup.css           # Side panel layout, styling, and interaction states
├── popup-workbench.js  # Five-view presentation integration
├── popup-library-safety.js # Offline backups and recycle-bin interactions
├── popup-collection-workflow.js # Link collection, source refresh and output controls
├── collection-workflow.js # Asset identities, completed downloads and link parsing
├── image-transform.js  # Local static-image conversion and proportional resizing
├── library-backup.js   # Versioned backups and media byte verification
├── package.json        # Verification commands and development dependencies
├── package-lock.json   # Locked database test dependency
├── workbench-core.js   # Pure selection and task helpers
├── workbench.js        # Shared gallery controls and SVG icons
├── docs/               # Guides, screenshots, releases and QA records
├── popup.js            # Scanning, filtering, categorization, selection, and messages
├── library-analysis.js # Snapshot-cached duplicate and similarity groups
├── library.js          # IndexedDB data layer for metadata, favorites, tags, and history
├── download-lifecycle.js # Browser download lifecycle and recovery
├── AGENTS.md           # Project development and UI conventions
├── youtube-core.js     # Public YouTube player metadata validation and track pairing
├── media-core.js       # Shared media candidate, format, and type rules for scanning, preview, and downloads
├── dash-core.js        # Static DASH manifest, timeline, and track parsing
├── mp4-mux.js          # Lossless fMP4 track muxing and track ID remapping
├── service-worker.js   # Background downloads and ZIP generation
├── video-core.js       # Pure logic for platform detection and HLS/DASH parsing
├── video-sniffer.js    # Network request sniffing and stream segment downloads
├── x-media-core.js     # X response media parsing and CDN URL validation
├── x-media-observer.js # Observe copies of X API responses in the page world
├── x-media-bridge.js   # Validated media descriptors for the extension scanner
├── icons/
│   ├── icon.svg        # Vector icon used by the UI
│   ├── icon-16.png     # Small toolbar icon
│   ├── icon-32.png     # Toolbar icon
│   ├── icon-48.png     # Extensions management icon
│   └── icon-128.png    # Extension detail and installation icon
├── .gitignore          # Ignore build output, signing files, and OS files
├── LICENSE             # MIT open-source license
├── QA.md               # Pre-release Chrome acceptance checklist
├── SECURITY.md         # Permission and local-data boundary notes
├── TODO.md             # 3.8.0 checklist and future roadmap
├── README.md           # Chinese overview
├── README.en.md        # English overview
├── scripts/
│   ├── package-extension.sh          # Validate, package the ZIP, and sync the unpacked directory
│   └── verify.sh                     # Shared local and CI verification entry point
├── tests/
│   ├── extension-regression.test.js  # Release metadata, entry-point, and UI contract checks
│   ├── smart-collections.test.js     # Smart-collection rule checks
│   └── fixtures/                     # Stress page and image fixtures
└── .github/
    └── workflows/ci.yml              # CI: regression tests, packaging validation, README sync
```
