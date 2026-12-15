# Image Collector user guide

[Home](../README.en.md) · [简体中文](guide.md) · [Installation and updates](../README.en.md#install-and-update)

On a page with images, click the toolbar icon. Select one item and check that the download button shows one before trying a batch. The page context menu also lets you scan, download or favorite an image, save to an existing collection or download a recognized video.

## Browse photos

Current and Library use masonry by default. Use the grid icon to switch to square tiles and back. Both views share layout, thumbnail size and file information preferences on this device.

- The More button beside the site opens scan statistics, capture scope, pasted links, site rules and video detection.
- Select the magnifier beside the result count to search. Select it again to clear and close search. The sliders button offers thumbnail size, file information, sorting, selection and export tools.
- Hover over a photo or focus it with Tab to select at top left, star at top right or download at bottom right. Touch devices show the controls directly. Use the edit icon on a library photo for tags and collections, or the sliders above the gallery for filters, organization and data management.

## Choose what to collect

| Entry | Action | When to use it |
| --- | --- | --- |
| Current page | Open the side panel and rescan as needed | A gallery you are viewing |
| Capture scope | Pick specific tabs or the entire current window and start collecting | Merge open pages while retaining sources |
| Collect pasted links | Paste up to 500 HTTP(S) page or media URLs, one per line | A list you may need to pause |

Click the scope in the header to change your tabs. Protected pages and inaccessible frames can be skipped. Check the reason for a partial scan before granting site access or continuing. Local pages also require file URL access in Chrome’s extension details.

### Long and dynamic pages

The scanner checks image links, `picture`, `srcset`, lazy attributes, CSS backgrounds, video posters and embedded objects. For images created on scroll, enable auto-scroll and adjust the scan limit. Three rounds without new items stop the scan early and restore the page position. Continue when prompted after a limit.

Incremental scans on the same page retain selections and reuse unchanged metadata where available. Loading more displays additional results already found. Continuing a scan looks for new items.

### Pause, resume and retry

1. Start collection after pasting links. Duplicates and invalid inputs are counted separately. Page links preserve fragment routes. Direct media links ignore fragments.
2. Pause finishes the current URL. Closing the panel interrupts collection. Each finished result is saved locally.
3. Open Tasks → Collection history and view a batch. Continue processes pending links, including interrupted work that was never saved. Successful links are skipped.
4. Filter all, successful, failed or pending links. Retry one or all failures or copy their URLs. Downloading the batch combines duplicate assets from successful results.
5. Deleting a record removes that batch’s progress and keeps library assets. URLs may contain temporary signatures. Do not share them publicly.

## Filter, select and preview

- **Choose in preview**　Select, deselect or star photos in the preview footer. Use the arrow keys to cycle through the results. Press Esc to return to the last photo viewed. Click the zoom percentage to reset and More to open media details.
- **Filters**　Choose an orientation in Filters. Expand More filters for presets, dimensions, size, format and source.
- **Quick filters**　Find originals, large images (long edge at least 1920 pixels), animations, videos or unsaved items. Original candidates may fall back when unavailable. Format filters include JPEG, PNG, WebP, AVIF and other types.
- **Detailed filters**　Adjust both ends of width and height ranges and combine file size, aspect ratio, source and original filters. Sources include IMG, CSS, posters and custom rules. Unknown dimensions cannot match a specific aspect ratio. A minimum file size excludes unknown sizes. Clear filters if no items match.
- **Search and sort**　Search by filename, domain, URL or format. Sort by page order, width, height, area or name. Library search also covers descriptions and tags, with size and update-time sorting.
- **Selection**　Click the card information or checkbox to select, and the thumbnail to preview. Select all includes all matching results. The library can select just the loaded subset. Invert affects current results. Filtering retains hidden selections. Review their count and keep only current results or clear the selection.
- **Three kinds of presets**　Filter presets store criteria and sorting, selection presets retain chosen items and download profiles store output options. You can copy current page filters to the library.

Use the arrow keys to browse current results in preview and zoom from 25% to 400%. Expand details for candidate URLs, page, element, frame, MIME type, size, cache and collections. Switch candidates, copy addresses, open sources, edit tags, change collections or download. GIFs animate automatically. Videos support pause, seeking and sound.

## Downloads and naming

Use the lower-right card action for a single item. The footer downloads all matches when nothing is selected, otherwise all selected items, even hidden ones. Copying URLs uses the same scope, one per line. The summary shows counts, estimated skips, output format and known source sizes. Conversion can change the final size.

### Profiles and formats

1. Open More beside Download to choose Files or ZIP and review estimated skips and known source sizes. Expand Profiles and advanced options for formats and naming. Chrome’s downloads folder is used by default. You can request a save dialog and choose automatic renaming, overwriting or prompting for conflicts.
2. Keep original stills or convert to PNG, JPEG or WebP and scale down proportionally by long edge. JPEG fills transparency with white. Recognized GIF, APNG and animated WebP or AVIF remain in their original format.
3. Configure naming and date folders in advanced settings. ZIP layouts group by site, format, page, date or supported combinations. Duplicate page names receive a sequence number.
4. Save a new profile with a unique name. Select and apply it next time, rename it or delete it. Deletion keeps current settings.

### File naming

Smart naming keeps descriptive names. For generic names and random IDs it combines the site, description, resolution and a short ID, for example `X_Sunset_1320x1544_a8c2.mp4`. The date replaces missing descriptions. Unknown dimensions are omitted. Select Original name to turn this off. Existing custom templates remain active.

Custom templates support the following fields.

| Variable | Meaning |
| --- | --- |
| `{name}` | Original name without extension |
| `{site}` / `{title}` | Source site and description |
| `{resolution}` / `{id}` | Output dimensions and four-character media ID |
| `{filename}` | Filename including extension |
| `{domain}` / `{format}` | Media domain and format |
| `{width}` / `{height}` | Width and height |
| `{date}` | Current date in `YYYY.MM.DD` format |

For example, `{domain}_{date}_{name}` can produce `example.com_2026.12.15_photo.jpg`. Date folders prefix the path with the date. Review the first three estimated paths after editing. Chrome resolves final name conflicts.

The default archive name is `image_YYYY.MM.DD.zip`. A ZIP is limited to 1,000 entries, 256 MiB and five minutes of processing. Split larger batches or download individual files.

## Video and sites

Manage video detection in settings. Browser requests and page resource entries help locate videos. Use the video filter or inspect the detection panel by platform and type. A missing poster does not prevent preview attempts. Playback depends on browser codecs.

Inspect available quality, codecs, audio and size in preview. Some direct videos have alternate sources. Choose another quality if the requested one is unavailable. Sizes may be estimated or unknown. Save only authorized media.

- **Weibo and X**　Weibo video pages can include recommended images. X detail pages match the post ID and can include quoted videos. Generic scanning remains available when identity is unknown.
- **Instagram and Facebook**　Accessible carousels, albums and complete video candidates are supported. Refresh expired URLs. Download affected Facebook HD files again to apply the audio fix.
- **YouTube**　Public videos and Shorts prefer available AVC up to 1080p with default AAC. Public metadata requests do not forward account cookies. Unavailable variants, SABR-only, private, paid or protected content may fail. Video reads are limited to 512 MiB, with smaller ZIP and cache budgets.
- **Streaming**　On-demand HLS (TS or fMP4) and single-period static DASH with SegmentTemplate, SegmentTimeline or SegmentList are supported. Separate tracks require fMP4 for merging. HLS supports AES-128 key rotation and byte ranges. Missing segments fail the job. Live streams, DRM, dynamic or multi-period DASH, SegmentBase and changing initialization data are unsupported.

## Library, exports and backups

Star cards and switch between favorites, all items, collections or unfiled items in Library. Bulk favorite, tag, file or delete items. Adding tags or collections preserves prior memberships. Smart collections support AND / OR rules for dimensions, format, site, source, size, aspect ratio and date. Preview matches, disable, edit or reapply them.

Scanning combines duplicates by normalized URLs or available pixel fingerprints. In Library, use file hashes for exact duplicates or adjust the perceptual hash threshold for similar groups. Compare dimensions, sizes and original candidates before cleanup. Review similar images individually as their content may differ.

| What to keep | Action |
| --- | --- |
| Filtered results or a browsable gallery | Export JSON, CSV, Markdown, HTML or a contact sheet. Contact sheets prefer cached images and show placeholders for missing items. |
| Favorites, tags and memberships | Export favorites as JSON and merge them through data import. |
| Records and readable media files | Export an offline backup under collection and data management. Check missing items and export again after fetching them. |
| Rules and preferences | Export scan settings as JSON and import them on another device. This excludes media files and history. |

Offline backups allow 120 MiB of media and a 192 MiB backup file. Restore verifies SHA-256 before merging. History, trash and settings are excluded. Ordinary deletions and cleanup can be restored from trash. Back up before permanent deletion or clearing trash or the library. Clearing the library also clears trash.

## History and recovery

- **History**　Recently viewed shows up to 12 available items from this panel session. Closing the panel or clearing history resets this list. Review pages, changes and download results. Restore filters, open sources, rescan or download. Rescanning may reopen missing tabs. Clearing history resets download deduplication and keeps library records.
- **Tasks**　Downloads are queued. Submission acknowledges a request. Completion requires Chrome to confirm the save. Pause, resume, cancel or retry failed items. Reopen the panel to review progress. Skip previously saved items applies to confirmed downloads with matching output settings.
- **Troubleshooting**　Open Tasks → Failed to filter by cause, retry failures or export the report. Check permissions and sign-in, then refresh expired sources in preview, on selected assets or in failed tasks. Candidates update only for a unique match. Wait after rate limiting or reconnect before retrying network errors. Redact failed URLs and error reports before sharing.
- **Cache**　Preview and ZIP reads can cache local copies for fallback. Individual images are capped at 20 MiB and total cache at 120 MiB. Old entries are evicted. Keep separate backups. Retry preview or open the original page. Size and type probes cover up to 1,000 items per page. Missing information is shown as unknown.

## Site rules and shortcuts

Preview site rules for the current page. Enter one inclusion or exclusion selector per line in settings, for example include `.gallery img` and exclude `.avatar`. Toggle backgrounds, posters and frames. For a pattern such as `*.example.com`, set a selector, extra attributes like `data-original,data-full` and an optional collection for automatic filing. Check matches before saving and relax restrictive filters if needed.

Switch languages under Settings → Appearance & controls. Choose a light, dark or system theme and optional compact mode. Chrome settings sync shares selected rules and preferences only when enabled. Assets and history stay local. See [data handling](../SECURITY.md) (Chinese).

| Action | Default key |
| --- | --- |
| Select all current results, invert | `Ctrl+A` (Mac `⌘A`), `I` |
| Search, rescan | `/`, `R` |
| Navigate preview, close top dialog | `←` / `→`, `Esc` |
| Toggle panel, scan current tab, scan selected tabs | `Ctrl+Shift+J`, `Ctrl+Shift+Y`, `Ctrl+Shift+U` |

Panel shortcuts require focus inside the extension. Check actual browser bindings in appearance and shortcut settings, especially if another command conflicts. You can also assign a key to open the panel directly on the current page.
