<p align="center">
  <img src="icons/icon-128.png" width="80" alt="Image Collector">
</p>
<h1 align="center">Image Collector</h1>
<p align="center"><a href="README.md">简体中文</a> · English</p>
<p align="center"><strong>Collect images and videos from the current webpage or multiple tabs in Chrome.</strong></p>
<p align="center">
  <a href="https://github.com/Monkey0803/image-collector/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/Monkey0803/image-collector?color=B94729"></a>
  <a href="https://github.com/Monkey0803/image-collector/releases"><img alt="Total downloads" src="https://img.shields.io/github/downloads/Monkey0803/image-collector/total"></a>
  <a href="https://github.com/Monkey0803/image-collector/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Monkey0803/image-collector/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-28735A"></a>
  <a href="manifest.json"><img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-526277"></a>
</p>
<p align="center">
  <strong><a href="https://github.com/Monkey0803/image-collector/releases/latest">Download latest</a></strong> ·
  <a href="docs/guide.en.md">User guide</a> ·
  <a href="https://github.com/Monkey0803/image-collector/releases">Release notes</a> ·
  <a href="https://github.com/Monkey0803/image-collector/issues">Report an issue</a>
</p>

<p align="center">
  <img src="docs/images/page-en.png" width="31%" alt="Selecting two images on the current page">
  <img src="docs/images/library-en.png" width="31%" alt="Favorites in the library">
  <img src="docs/images/tasks-en.png" width="31%" alt="Collection history and completed downloads in dark mode">
</p>

<details>
<summary>More screenshots · Media preview, batch collection and download profiles</summary>

<p align="center">
  <img src="docs/images/preview-en.png" width="31%" alt="Preview and zoom">
  <img src="docs/images/batch-en.png" width="31%" alt="Batch results">
  <img src="docs/images/profile-en.png" width="31%" alt="A saved WebP download profile">
</p>

</details>

## Install and update

1. Open the [latest release](https://github.com/Monkey0803/image-collector/releases/latest). Under **Assets**, download `image-collector-x.x.x.zip`. Skip GitHub’s generated source archives.
2. Extract it to a permanent folder containing `manifest.json`.
3. Open `chrome://extensions/` in Chrome and enable **Developer mode**.
4. Click **Load unpacked** and select that folder.
5. Pin Image Collector in Chrome’s extensions menu.
6. Visit a regular webpage and click the extension icon to open the side panel.

**Updating an existing installation**　Export an offline library backup and check for missing files. Replace the files in the original folder and reload the extension. Unpacked installations require manual updates. Version 3.8.0 upgrades the local database to v9. Avoid opening upgraded data with older builds.

## Quick start

| Goal | Steps |
| --- | --- |
| Save images | Open the current page view → filter originals or large images → select items → choose files or ZIP → download |
| Collect links | Expand the batch panel → paste one URL per line → start collecting → download successful results |
| Organize a library | Star an item → open the library → add tags → assign a collection → export a backup |

**Check the count on the download button.** With nothing selected, it downloads all filtered results. With a selection, it includes selected items hidden by filters. Keep only current results to narrow the selection.

## Features

| Feature | What you can do |
| --- | --- |
| Page scanning | Find original candidates, lazy images, backgrounds and accessible frames. Continue scanning long pages. |
| Multiple pages | Choose tabs, a whole window or up to 500 pasted URLs per batch. |
| Video | Inspect available resolutions, codecs and audio tracks for supported on-demand videos. |
| Filters | Filter by dimensions, format, size, source or download status and save presets. |
| Batch downloads | Customize names, preview three paths, group a ZIP by site or page and reuse profiles. |
| Image tools | Convert or resize still images and find identical or similar files. |
| Library | Organize favorites, tags and smart collections. Use offline backups and the recycle bin. |
| Recovery | Resume collection, refresh expired sources, retry failures by cause and skip saved files. |

## Sites and media

| Site | Images | Video | Examples |
| --- | :---: | :---: | --- |
| General websites | ✓ | ✓ | Galleries, backgrounds, dynamic content and accessible media links |
| Weibo | ✓ | ✓ | Original candidates and navigation between videos |
| X / Twitter | ✓ | ✓ | Multi-photo posts, originals and quoted videos |
| Instagram | ✓ | ✓ | Carousels and Reels |
| Facebook | ✓ | ✓ | Albums and HD videos with audio |
| YouTube | — | ✓ | Standard videos, Shorts and available quality choices |

✓ indicates a supported use case. Results depend on page structure, sign-in state, permissions and available sources. Only download content you have permission to save. Live streams, DRM-protected content and multi-period DASH are unsupported.

See the [site test results](docs/qa/2026-12-14-3.8.0/README.md) and [audio and video checks](docs/qa/2026-12-15-media.md) for tested cases and known limitations (Chinese).

## Privacy and local data

No extension account is required. The library, cache and task history stay in the current browser. The extension contacts source sites to read media and observes media requests when video detection is enabled. URLs may include temporary signatures. Review reports and backups before sharing them.

Only selected rules and preferences sync when you opt into Chrome sync. See [permissions and data handling](SECURITY.md) (Chinese).

## FAQ

<details>
<summary>Why is the scan empty?</summary>

Clear filters and check site access. Scroll or enable auto-scroll and rescan. Protected pages such as Chrome settings and the Web Store cannot be scanned.

</details>

<details>
<summary>Why can’t I download a video?</summary>

Check playback on the source page and inspect available variants. Missing audio, expired URLs or site restrictions can prevent downloads.

</details>

<details>
<summary>How do I get the original?</summary>

Filter for originals and switch available URLs in preview details. An original badge indicates a candidate. Check the saved file for actual dimensions.

</details>

<details>
<summary>How do I resume collection?</summary>

Closing the panel interrupts collection. Go to Tasks → Collection history, open the batch and continue manually. Successful links are skipped. Retry failures separately.

</details>

<details>
<summary>How do I keep my library during updates?</summary>

Export an offline backup and follow the [update steps](#install-and-update). Uninstalling or switching folders can make existing data inaccessible.

</details>

<details>
<summary>How do I retry failed downloads?</summary>

Filter failed tasks by cause. Sign in on the original site or refresh expired sources as needed, then retry the failed items.

</details>

## Documentation and contributions

[User guide](docs/guide.en.md) · [Developer guide](docs/development.en.md) · [Changelog](https://github.com/Monkey0803/image-collector/releases) · [Issues](https://github.com/Monkey0803/image-collector/issues) · [MIT License](LICENSE)

Issues and patches are welcome. Include reproducible steps and your Chrome version. Remove account details and signed media URLs. Read [how to contribute](docs/development.en.md#contributing-and-verification) before submitting changes.
