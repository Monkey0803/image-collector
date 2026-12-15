# Image Collector TODO

## 3.8.0 正式版（2026-12-15）

- [x] 回收站连续操作、批次保存和手动继续、失败筛选与重试、下载方案和路径预览。
- [x] 社交媒体候选归属、视频规格与完整性检查、动态扫描与当前站点规则预览。
- [x] Facebook 默认高清样本音轨修复，微博和 X 登录态下载解码通过，见[复验记录](docs/qa/2026-12-15-media.md)。
- [ ] 补齐其他真站相册、站内切换、自然过期与限流场景，见[验收记录](docs/qa/2026-12-14-3.8.0/README.md)。
- [x] [验证分支 CI](https://github.com/Monkey0803/image-collector/actions/runs/49445718384) 复验通过，见 [3.8.0 发布说明](docs/releases/3.8.0.md)。

## P1–P2 采集与数据安全（2026-12-03，随 3.8.0 发布）

- [x] 离线备份与原子恢复，实际媒体字节及完整性校验、缺失项提示、恢复合并保留现有媒体，离线文件/ZIP 下载。
- [x] 删除与清理进入回收站，逐项/全部恢复、分页加载和明确确认后永久删除；存储统计包含回收站。
- [x] 跨任务跳过浏览器确认已保存项及强制重新下载，区分内容哈希冲突与输出规格，显示已下载徽标。
- [x] 素材预览、批量选中与失败任务来源刷新，复用扫描器，唯一身份匹配及重试上下文更新。
- [x] HTTP(S) 批量页面/媒体链接采集、hash 路由保留、重复/非法项反馈、部分失败重试及停止；HLS/DASH 复用分片链路。
- [x] 静态图格式转换与等比缩小、动图保留；视频可用规格/大小查看与清晰度选择，不可用规格明确失败。

实现与验证边界见 [P1–P2 记录](docs/qa/2026-12-03-p1-p2/README.md)，当前功能尚未发布。

## YouTube 普通公开视频与 Shorts（2026-12-03，样本验收完成）

- [x] 复用当前页媒体卡片与视频筛选；按视频 ID 解析匿名公共元数据，校验来源与完整 AVC/AAC 配对。
- [x] 普通文件、ZIP 与预览复用完整读取和现有 fMP4 合并器；下载/重试重新解析来源，保存身份上下文。
- [x] 修复扩展 Origin 导致的真实 403、长签名来源规则、完整轨道超时和视频预览缓存预算。
- [x] 修复 Shorts 预览等待阶段残留上一条视频画面，增加加载状态与竞态回归。
- [x] 普通视频与 NASA Shorts 的真实文件均含 H.264 + AAC，全文件解码通过；最终 Shorts 可见预览与站内跳转通过。
- [x] 两类视频断网失败后的 UI 重试均完成；实际落盘文件与首次文件哈希一致，均含音视频且完整解码无错误。

详见 [YouTube 真站验收](docs/qa/2026-12-03-youtube.md)。

## 四个平台登录态验收与修复（2026-12-03，样本验收完成）

- [x] 确认四站实际登录态；实测采集、预览和下载，记录文件字节与音视频轨。
- [x] 修复跨站嗅探残留、导航竞态、Meta 音轨/分片误识别、完整变体采集，以及微博图片防盗链下载。
- [x] 最终版样本复验：Instagram 完整音视频、微博原图片失败任务重试，以及四站视频断网失败后的重试均通过；四个重试 MP4 含 H.264 + AAC，全文件解码通过且哈希与首次成功文件一致。

详见 [真站验收报告](docs/qa/2026-12-02-logged-in-sites.md)；结论限于报告中的公开样本，未覆盖签名过期和限流。


本文档记录当前 `3.8.0` 及后续版本的功能计划。已完成的任务使用 `[x]` 标记；未勾选项表示待开发或待验证内容。

最后更新：2026-12-15

## P1 / P2 可靠性与性能改进（2026-12-02，未发布）

已按以下顺序实现。189 项回归、真实扩展浏览器自动验收和原生侧边栏操作通过；证据及登录网站验收边界见 QA.md。

- [x] **P1-1 下载状态准确性**：区分队列、准备、浏览器下载中、完成、失败与取消；监听实际下载状态并持久化浏览器下载 ID；后台重启后通过浏览器状态恢复；普通文件、ZIP 和流媒体统一跟踪。验收：下载提交后不得提前成功，完成/中断/取消可追溯，部分失败保留重试项。
- [x] **P1-2 重试上下文完整性**：保存原始媒体描述、全部候选地址、来源页、类型及任务下载选项；失败重试与后台恢复复用统一描述，兼容旧记录。验收：需要 Referer 的图片/视频及流媒体重试仍走正确请求/合并链路，ZIP 分组和文件名策略保持一致。
- [x] **P2-1 零相似阈值**：允许合法阈值 0，只有无效值使用默认值；界面与数据层共用规范化。验收：0 仅匹配相同感知哈希，0/8/上限/无效值均有回归。
- [x] **P2-2 大素材库性能**：一次刷新复用同一份素材快照；重复/相似分析仅在对应模式需要时运行，复用可失效缓存；避免单选和加载更多重建已渲染卡片。验收：实际 IndexedDB 大库的搜索、刷新、选择与加载更多有可复现测量；正常浏览不执行相似分析，数据修改后结果及时更新。
- [x] **P2-3 任务完整可追溯**：增加任务分页、范围/总数提示；先按状态筛选再分页；全部失败重试与报告覆盖完整匹配记录。验收：超过 50 条时旧失败任务仍可访问，翻页无遗漏，新增任务和筛选切换不混页。
- [x] **P2-4 浏览器回归与验收**：将隔离配置的真实扩展测试纳入 CI，验证实际文件与 ZIP 内容及中断状态；保留可复现测试命令和产物；补验原生侧边栏，登录网站能力以实际可用环境为界，不把合成夹具结果视为真站验收。

## 图库工作台 UI 优化（2026-12-02，未发布）

- [x] 五个视图始终可见；统一 SVG 图标、字号、间距和键盘导航，当前页与素材库共享三档缩略图网格。
- [x] 统一文件/ZIP 下载入口；默认当前结果，有选择时下载全部选中项；明确显示隐藏选中项，提供仅保留当前结果与清除选择。
- [x] 筛选与扫描配置分组；素材库收纳高级筛选、重复分析、集合/数据管理及批量整理。
- [x] 预览详情折叠、收藏与下载常驻、焦点循环与关闭恢复；素材库刷新保留详情展开、标签草稿和焦点。
- [x] 任务状态分类、历史日期分组、设置按频率分组；修复设置翻译依赖位置及自动深色模式的问题。
- [x] 添加纯逻辑回归与独立配置的真实 Chromium 扩展验收脚本。
- [x] Chrome for Testing 159 原生侧边栏容器内完成选择、预览方向键、Escape 焦点恢复、单文件下载及任务完成状态的人工操作验收。
- [x] 四站登录态公开样本的图片/视频采集、预览、落盘及视频失败重试复验，详见 QA.md；不将样本通过等同于全站命中率。

## 当前状态

- [x] `2.7.0` 稳定性与任务可靠性已完成并发布。
- [x] `2.8.0` 智能集合与可视化筛选增强已完成并发布。
- [x] `2.9.0` 主视图聚焦与操作界面优化已完成并发布。
- [x] `3.0.0` 多页面采集工作流实现并发布；真实 Chrome 交互回归仍作为持续验收项。
- [x] `3.2.0` 发布质量与真机验收已完成；验收发现的两处缺陷在 `3.2.1` 修复。
- [x] `3.2.1` 元数据覆盖与索引清理已发布。
- [x] `3.2.2` 侧边栏快捷键可靠性修复已发布。
- [x] `3.3.0` 静默截断清理、CI 与 README 中英同步已完成。
- [x] `3.3.1` 界面语言完整性已完成。
- [x] `3.4.0` 首屏布局重构已完成。
- [x] `3.4.1` 自动采集作用域、预览防盗链与启动可见性已完成。
- [x] `3.5.0` 元数据探测完整性已完成。
- [x] `3.6.0` 图片来源保真度已完成。
- [x] `3.6.1` 多页面采集入口位置已完成。
- [x] `3.6.2` Referer 规则行为覆盖正在进行。
- [x] `3.7.0` 体验优化已完成：字号阶梯、卡片命中区、初始化反馈、快捷键作用域、筛选控件、工具收纳、选择反馈、保存默认与差异化空状态。

## 已知缺陷（2026-09-11 真机验收发现）

- [x] `library.js` 的 `listImages({ favoriteOnly: true })` 曾使用 `IDBKeyRange.only(true)`，但 `favorite` 以布尔值存储，而布尔值不是合法的 IndexedDB 键，因此调用会抛 `DataError`，导出的 `countFavorites()` 完全不可用。已改为使用既有的内存过滤，不再查询 `byFavorite` 索引，并补充回归断言；界面原本未调用该 API，故无用户可见影响。
- [x] `service-worker.js` 的 `handleContextSaveCollection` 曾在读取本地集合失败时静默返回。已在 `3.3.0` 修复：读取与写入失败都会写入 `contextMenuDiagnostic`，并通知已打开的侧边栏提示用户。

## Known defects (found by the 2026-09-11 real-browser acceptance)

- [x] `listImages({ favoriteOnly: true })` in `library.js` used to call `IDBKeyRange.only(true)`, but `favorite` is stored as a boolean and booleans are not valid IndexedDB keys, so the call threw `DataError` and the exported `countFavorites()` was unusable. It now uses the existing in-memory filter and no longer queries the `byFavorite` index, with a regression assertion added. The UI never called this API, so there was no user-visible impact.
- [x] `handleContextSaveCollection` in `service-worker.js` used to return silently when reading local collections failed. Fixed in `3.3.0`: both read and write failures are recorded to `contextMenuDiagnostic` and reported to an open side panel.

## 1.0.1

### 第一优先级：核心体验

- [x] 原图优先识别：解析 `data-original`、`srcset`、`picture` 和图片外链，优先使用更高质量的图片地址。
- [x] 搜索和排序：支持按文件名、域名和 URL 搜索，并按页面顺序、宽度、高度、面积和文件名排序。
- [x] 重复图片过滤：优先使用图片像素指纹识别重复内容，跨域无法读取像素时回退到规范化 URL。
- [x] 下载进度：显示普通下载和 ZIP 读取、压缩任务的处理进度。
- [x] 失败重试：保留失败图片，可以直接重试失败项，并继续使用原来的下载模式。

## 1.0.2

### 图片发现能力

- [x] 扫描 `iframe` 中的图片。
- [x] 在扫描期间监听页面 DOM 变化，并通过短时二次扫描发现懒加载图片。
- [x] 支持 `video poster`、`object` 和更多图片懒加载属性。
- [x] 提供“仅显示原图候选”筛选开关。

### 下载能力

- [x] 支持按域名、格式或域名/格式创建 ZIP 子目录。
- [x] 异步显示文件大小和 MIME 类型。
- [x] 支持取消进行中的图片读取、ZIP 压缩和下载任务。
- [x] 支持导出当前筛选结果为 JSON 或 CSV 清单。

## 1.1.0

### 下载能力

- [x] 支持文件名模板和日期目录。
- [x] 增加真正的下载任务队列和更详细的错误原因。

## 1.2.0

### 管理能力

- [x] 收藏图片和添加本地标签。
- [x] 保存最近扫描记录和下载记录。
- [x] 使用 IndexedDB 管理大量图片元数据。
- [x] 增加右键菜单：扫描当前页面、下载当前图片、收藏当前图片。

## 1.3.0

### 体验和管理能力

- [x] 增加大图预览、缩放和复制原图地址。
- [x] 支持保存常用筛选条件和批量选择预设。
- [x] 增加独立下载任务中心，支持暂停、继续和批量重试。
- [x] 支持自定义图片集合和本地文件夹视图。
- [x] 增加中英文界面切换。
- [x] 支持导入和导出收藏、标签数据。

## 1.4.0

### 批量工作流与可控采集

- [x] 素材库支持多选、批量收藏、批量标签、批量归档和删除。
- [x] 素材库支持按尺寸、文件大小、格式和更新时间筛选排序。
- [x] 扫描支持最大图片数量和自动滚动加载懒加载图片。
- [x] 增加本地存储统计、清理素材和重置设置入口。
- [x] 增加键盘快捷键，支持全选、反选、聚焦搜索和开始扫描。

## 1.5.0

### 素材库工作流增强

- [x] 支持在素材库当前筛选结果中批量下载图片或生成 ZIP。
- [x] 支持按最小/最大宽高和文件大小范围筛选素材库。
- [x] 支持将当前素材库筛选结果导出为 JSON 或 CSV。

## 1.6.0

### 国际化与性能优化

- [x] 完善弹窗、卡片、历史、任务中心、错误提示和右键菜单的中英文翻译。
- [x] 根据浏览器语言自动选择初始界面语言，并保留手动切换和本地偏好。
- [x] 优化页面图片扫描：限制 CSS 候选和像素指纹计算数量，并分批探测原图尺寸。
- [x] 优化素材库筛选和渲染：合并高频筛选刷新并使用 `DocumentFragment` 批量渲染。
- [x] 优化 IndexedDB 批量读写和图片元数据探测，减少重复事务和 HEAD 请求。
- [x] 增加必要的性能回归检查，确保扫描、筛选和下载行为保持可用。

## 1.7.0

### 智能筛选与下载可靠性

- [x] 增加横向、纵向和正方形宽高比筛选，并支持保存到筛选预设。
- [x] 普通下载和 ZIP 下载支持备用图片地址，网络失败时自动重试一次。
- [x] 侧边栏动态扫描发现新图片时给出提示，方便处理懒加载页面。
- [x] 更新扩展版本号和中英文使用文档。

### 后续版本候选

- [x] 图片永久缓存，原地址失效后仍可在素材库预览。
- [x] 预览失败时提供手动重试、缓存回退和网页地址打开操作。
- [x] 扫描过程区分页面读取、图片发现和尺寸探测状态，并为尺寸探测设置超时保护。
- [x] 智能集合，根据尺寸、格式、域名和日期自动归档（已在 1.9.0 完成）。
- [x] 增加文件大小和宽高比的可视化范围筛选（已在 1.9.0 完成）。

## 1.8.0

### 本地缓存与预览可靠性

- [x] 使用 IndexedDB 保存成功预览或 ZIP 读取的图片数据，单张最多 20 MB，总缓存最多 120 MB。
- [x] 网页图片地址失效时，预览自动回退到本地缓存，并在设置页显示缓存数量和占用空间。
- [x] 缓存按最近使用时间自动清理，清空素材库时同步清除缓存。
- [x] 预览失败时支持重新加载和使用网页地址打开，并修复错误状态下的多语言文案覆盖问题。
- [x] 将扫描阶段明确显示为读取页面、发现图片和探测尺寸，尺寸探测超时不会让界面永久 loading。

## English

This document tracks the current `3.8.0` release and future versions. Completed items use `[x]`; unchecked items are planned or still need verification.

Last updated: 2026-12-15

## Current status

- [x] `2.7.0` stability and task-reliability work is complete and released.
- [x] `2.8.0` smart-collection and visual-filter enhancements are complete and released.
- [x] `2.9.0` primary-workspace focus and UI refinement are complete and released.
- [x] `3.0.0` multi-page collection workflows are implemented and released; real Chrome interaction regression remains a continuous validation item.
- [x] `3.2.0` release quality and real-browser acceptance are complete; the two defects it found are fixed in `3.2.1`.
- [x] `3.2.1` metadata coverage and index cleanup are released.
- [x] `3.2.2` side panel shortcut reliability is released.
- [x] `3.3.0` silent truncation cleanup, CI, and README Chinese/English sync are complete.
- [x] `3.3.1` interface language completeness is complete.
- [x] `3.4.0` primary view layout restructure is complete.
- [x] `3.4.1` auto-collect scope, preview referrer, and startup visibility are complete.
- [x] `3.5.0` metadata probing completeness is complete.
- [x] `3.6.0` image metadata source fidelity is complete.
- [x] `3.6.1` multi-page entry placement is complete.
- [x] `3.6.2` referrer rule coverage is in progress.
- [x] `3.7.0` usability refinement is complete: font-size ladder, card hit targets, initialization feedback, shortcut scoping, unified filters, tool grouping, selection feedback, save default, and contextual empty states.

### 1.0.1 core experience

- [x] Prefer original image sources from `data-original`, `srcset`, `picture`, and linked image URLs.
- [x] Search by filename, hostname, or URL and sort by page order, width, height, area, or filename.
- [x] Filter duplicate images using pixel fingerprints when possible and normalized URLs as a fallback.
- [x] Show progress for regular downloads and ZIP reading/compression tasks.
- [x] Keep failed images available for retry with the original download mode.

### 1.0.2 image discovery and downloads

- [x] Scan images inside `iframe` elements.
- [x] Observe mutations during scanning and perform short delayed rescans for lazy-loaded images.
- [x] Support `video poster`, `object`, and more lazy-loading attributes.
- [x] Add an original-image-only filter.
- [x] Add ZIP subfolders by hostname, format, or hostname/format.
- [x] Display file size and MIME type when the server exposes metadata.
- [x] Cancel active image reading, ZIP compression, and download tasks.
- [x] Export the current filtered results as JSON or CSV.

### 1.1.0 download improvements

- [x] Add filename templates and date-based folders.
- [x] Add a full download queue and more detailed error reporting.

### 1.2.0 local library

- [x] Add local favorites and tags.
- [x] Store recent scans and download history.
- [x] Use IndexedDB for larger metadata collections.
- [x] Add context-menu actions for scanning pages, downloading images, and favoriting images.

### 1.3.0 experience and management

- [x] Add large-image preview, zoom, and original-URL copying.
- [x] Save reusable filters and batch-selection presets.
- [x] Add a dedicated download task center with pause, resume, and batch retry.
- [x] Support custom image collections and local folder views.
- [x] Add Chinese/English interface switching.
- [x] Import and export favorites and tag data.

### 1.4.0 batch workflows and controlled scanning

- [x] Add multi-select, bulk favorite, bulk tagging, bulk collection assignment, and deletion in the library.
- [x] Filter and sort the library by dimensions, file size, format, and update time.
- [x] Add a maximum image count and automatic scrolling option for lazy-loaded pages.
- [x] Add local storage statistics, library cleanup, and settings reset controls.
- [x] Add keyboard shortcuts for select all, invert selection, search focus, and rescanning.

### 1.5.0 library workflow improvements

- [x] Download selected images or create a ZIP from the current library results.
- [x] Filter library images by minimum/maximum dimensions and file-size range.
- [x] Export the current library results as JSON or CSV.

### 1.6.0 internationalization and performance

- [x] Complete Chinese and English translations for the popup, cards, history, task center, errors, and context menus.
- [x] Select the initial language from the browser locale while preserving manual switching and the local preference.
- [x] Optimize page scanning by limiting CSS candidates and pixel fingerprints and probing original dimensions in batches.
- [x] Optimize library filtering and rendering with coalesced refreshes and batched `DocumentFragment` rendering.
- [x] Optimize IndexedDB bulk reads/writes and image metadata inspection to reduce transactions and duplicate HEAD requests.
- [x] Add the necessary performance regression checks while preserving scan, filter, and download behavior.

## 1.7.0

### Smart filtering and reliable downloads

- [x] Add landscape, portrait, and square aspect-ratio filters and save them in filter presets.
- [x] Try fallback image URLs and retry once automatically for regular and ZIP downloads.
- [x] Notify users when dynamic side-panel scans discover new images on lazy-loaded pages.
- [x] Update the extension version and Chinese/English usage documentation.

### Future candidates

- [x] Permanently cache image data so library previews survive expired source URLs.
- [x] Add manual preview retry, cached fallback, and page-URL opening actions.
- [x] Expose page-reading, image-discovery, and dimension-checking scan states with a timeout guard.
- [x] Add smart collections that automatically group images by dimensions, format, hostname, or date.
- [x] Add visual range controls for file size and aspect ratio.

## 1.9.0

### 智能集合、可视化筛选与大页面性能

- [x] 素材库根据尺寸、格式、网站和更新时间动态生成智能集合。
- [x] 当前页面和素材库支持文件大小、宽高比范围滑块，并保留精确数值输入。
- [x] 图片网格采用分批渲染和“加载更多”，降低大页面的首次渲染压力。

## 1.9.0 smart collections, visual filters, and large-page performance

- [x] Generate smart collections from dimensions, formats, hostnames, and update dates.
- [x] Add visual file-size and aspect-ratio range sliders while keeping precise numeric inputs.
- [x] Render image grids in batches with a Load more action to keep large pages responsive.

## 2.0.0 configurable scanning and site adapters

### 中文

- [x] 支持包含/排除 CSS 选择器，允许用户按页面结构定制扫描范围。
- [x] 支持单独开关 CSS 背景图、视频封面和 iframe 扫描。
- [x] 支持按域名保存站点适配规则、自定义图片选择器和额外图片属性。
- [x] 支持站点规则匹配后自动归档到素材集合。
- [x] 支持可选的 Chrome 设置同步，明确不上传图片、缓存和历史记录。
- [x] 保留默认扫描器并兼容格式错误的选择器，避免自定义规则阻塞正常扫描。

### English

- [x] Add include/exclude CSS selectors for site-specific scan scopes.
- [x] Add independent switches for CSS backgrounds, video posters, and iframe scanning.
- [x] Save host-based site adapters with custom image selectors and extra image attributes.
- [x] Automatically archive matching scan results into a local collection.
- [x] Add optional Chrome settings sync without syncing images, cache, or history.
- [x] Preserve the default scanner and ignore malformed selectors without blocking a scan.

## 1.8.0 local cache and preview reliability

- [x] Store successfully previewed or ZIP-read image data in IndexedDB, with 20 MB per item and 120 MB total limits.
- [x] Fall back to local cached data when a page image URL expires, and show cache count and usage in Settings.
- [x] Evict the least recently used cached entries automatically and clear cached data with the library.
- [x] Add reload and page-URL actions to the preview failure state, including localized labels.
- [x] Show explicit page-reading, image-discovery, and dimension-checking states; dimension timeouts no longer leave the UI loading forever.

## 2.1.0 source filters and configuration portability

### 中文

- [x] 按 `IMG`、`CSS`、`VIDEO`、自定义规则和其它来源筛选当前页面图片，并显示来源数量。
- [x] 来源筛选与尺寸、格式、宽高比、原图候选和搜索条件组合使用，清除筛选和重新扫描时恢复默认状态。
- [x] 导出扫描规则、站点适配器和下载偏好为 JSON 配置文件。
- [x] 从 JSON 配置文件导入扫描规则、站点适配器和下载偏好，导入后自动重新扫描当前页面。
- [x] 配置迁移不包含图片、缓存、素材集合和历史记录。

### English

- [x] Filter current-page images by `IMG`, `CSS`, `VIDEO`, custom rules, and other discovery sources with per-source counts.
- [x] Combine source filters with dimensions, format, aspect ratio, original candidates, and search; reset source selection when filters are cleared or a scan restarts.
- [x] Export scan rules, site adapters, and download preferences as a JSON configuration file.
- [x] Import scan rules, site adapters, and download preferences from JSON and rescan the current page after import.
- [x] Keep images, cache, collections, and history out of configuration migration files.

## 2.2.0 preview navigation and batch URL copying

### 中文

- [x] 支持在大图预览中浏览当前筛选结果的上一张和下一张图片。
- [x] 支持使用键盘左右方向键切换预览图片，并显示当前位置和总数量。
- [x] 支持复制当前筛选结果或已选图片的图片 URL，每行一个地址。
- [x] 素材库预览使用当前素材库结果作为导航范围，避免与当前页面结果混用。

### English

- [x] Browse previous and next images from the current filtered results in the large preview.
- [x] Navigate previews with the left and right arrow keys and show the current position and total count.
- [x] Copy image URLs for the current filtered results or selected images, one URL per line.
- [x] Use the current library results as the navigation scope for library previews instead of mixing them with page results.

## 2.3.0 current-page batch management

### 中文

- [x] 支持在当前页面批量收藏已选图片。
- [x] 支持为当前页面已选图片批量添加标签，并保留原有标签。
- [x] 支持将当前页面已选图片批量归档到本地集合，并保留原有集合关系。
- [x] 当前页面批量操作与素材库共享 IndexedDB 数据，操作后立即同步到素材库视图。

### English

- [x] Favorite selected images from the current-page result grid in one operation.
- [x] Add a tag to selected current-page images without removing existing tags.
- [x] Archive selected current-page images into a local collection without removing existing memberships.
- [x] Share the same IndexedDB records with the Library view so batch changes appear immediately.

## 2.4.0 current-page batch action dialog

### 中文

- [x] 使用扩展内对话框替代当前页面批量标签和集合归档的原生 prompt。
- [x] 显示已选图片数量，校验空输入，并支持确认、取消、遮罩点击和 Esc 关闭。
- [x] 批量归档前重新读取本地集合，避免集合加载时序导致选择列表过期。

### English

- [x] Replace native prompts with an in-extension dialog for current-page bulk tagging and collection archiving.
- [x] Show the selected image count, validate empty input, and support confirm, cancel, backdrop click, and Escape dismissal.
- [x] Reload local collections before bulk archiving so the chooser does not use stale initialization data.

## 2.5.0 library selection and batch safety

### 中文

- [x] 增加素材库当前筛选结果反选和清除全部选择操作。
- [x] 批量标签自动清理空白、限制长度并去重。
- [x] 批量归档追加集合关系，不删除图片已有集合；批量操作期间锁定控件并在结束后恢复。

### English

- [x] Add invert-selection and clear-selection actions for the current filtered library results.
- [x] Normalize, limit, and deduplicate tags during library bulk tagging.
- [x] Add collection memberships without removing existing ones, and lock library batch controls until the operation finishes.

## 2.6.0 download diagnostics and recovery

### 中文

- [x] 增加文件冲突处理策略：自动重命名、覆盖已有文件或每次询问，并保存到配置迁移和同步设置。
- [x] 下载任务保存逐项失败信息和错误分类，任务中心展示失败详情。
- [x] 失败任务只重试失败项，不再重复下载已经成功的图片。
- [x] 支持复制失败图片 URL，并导出 JSON 错误报告。
- [x] 预览失败时显示尝试地址数量和常见失败原因提示。

### English

- [x] Add file-conflict strategies: automatic rename, overwrite, or ask every time; include the setting in configuration migration and sync.
- [x] Store per-item failure details and error categories, then show them in the task center.
- [x] Retry only failed items instead of downloading already successful images again.
- [x] Copy failed image URLs and export a JSON error report.
- [x] Show the number of attempted preview URLs and common failure causes when a preview fails.

## 2.7.0 stability and task reliability

### 中文

- [x] 统一扫描状态机，明确区分读取页面、发现图片、探测尺寸、完成、取消和失败状态。
- [x] 为页面读取、图片发现、尺寸探测和预览请求增加超时、取消和最终状态保护，避免界面永久显示 loading。
- [x] 在侧边栏或 Service Worker 重启后恢复任务状态，并保留已完成、失败和取消的任务记录。
- [x] 优化预览失败状态：显示尝试过的地址、可读失败原因、HTTP 状态（如果可获得），并提供重试和打开原网页操作。
- [x] 限制普通下载和 ZIP 读取的并发数量，避免大批量下载时占用过多内存或触发网站限制。
- [x] 下载前显示图片数量、可估算的总大小和 ZIP 风险提示；下载过程中显示速度和预计剩余时间。
- [x] 大页面使用虚拟列表或更细粒度的分批渲染，并显示发现、去重、跳过和失败数量统计。
- [x] 增加刷新、语言切换、空结果、预览失败、下载失败和 Service Worker 重启场景的回归检查。

### English

- [x] Unify the scan state machine and distinguish page reading, image discovery, dimension probing, completed, cancelled, and failed states.
- [x] Add timeout, cancellation, and terminal-state guards for page reading, image discovery, dimension probing, and preview requests so the UI cannot remain in loading forever.
- [x] Restore task state after the side panel or Service Worker restarts, while keeping completed, failed, and cancelled task records.
- [x] Improve preview failure states with attempted URLs, readable failure reasons, HTTP status when available, retry, and open-source-page actions.
- [x] Limit concurrency for regular downloads and ZIP reads to reduce memory pressure and avoid triggering site limits.
- [x] Show the image count, estimated total size, and ZIP risk warnings before downloading; show speed and estimated time remaining during downloads.
- [x] Use virtualized or finer-grained batched rendering for large pages and show discovered, deduplicated, skipped, and failed counts.
- [x] Add regression checks for refresh, language switching, empty results, preview failures, download failures, and Service Worker restarts.

## 2.8.0 smart collections and visual filters

### 中文

- [x] 已具备按尺寸、格式、域名和更新时间生成基础智能集合的能力（`1.9.0` 完成）。
- [x] 当前页面和素材库已具备文件大小、宽高比范围滑块，并保留精确数值输入（`1.9.0` 完成）。
- [x] 将来源、文件大小和宽高比条件纳入智能集合规则，并支持与现有尺寸、格式、域名和日期条件组合。
- [x] 支持智能集合的 AND / OR 条件组合、启用/禁用、规则编辑和删除。
- [x] 提供智能集合命中预览，并支持手动重新应用规则。
- [x] 支持将智能集合规则保存到配置迁移文件，并在导入后校验规则版本。
- [x] 在范围滑块上显示图片数量分布，并提供小于 100 KB、100 KB～1 MB、横图、竖图和正方形等快捷预设。
- [x] 页面、素材库和智能集合共用尺寸、文件大小和宽高比匹配逻辑，并提供将当前页面筛选同步到素材库的入口。

### English

- [x] Provide baseline smart collections by dimensions, formats, hostnames, and update dates (`1.9.0`).
- [x] Provide file-size and aspect-ratio range sliders in the current-page and Library views while keeping precise numeric inputs (`1.9.0`).
- [x] Extend smart-collection rules with discovery sources, file sizes, and aspect ratios, and combine them with the existing dimension, format, hostname, and date conditions.
- [x] Support AND / OR condition groups, enabling, disabling, editing, and deleting smart-collection rules.
- [x] Provide a rule-match preview and allow users to reapply smart-collection rules manually.
- [x] Include smart-collection rules in configuration migration and validate their rule version after import.
- [x] Show image-count distribution on range controls and provide presets such as under 100 KB, 100 KB–1 MB, landscape, portrait, and square.
- [x] Share dimension, file-size, and aspect-ratio matching logic between the current page, Library, and smart collections, and provide an action to apply current-page filters to the Library.

## 2.9.0 focused primary workspace

### 中文

- [x] 重构侧边栏首屏层级：优先展示当前页面、扫描状态、图片结果和下载操作。
- [x] 将尺寸、格式、来源等精细筛选收纳为可展开面板，并在收起时显示当前筛选状态。
- [x] 将选择预设、ZIP 分组、文件命名、批量归档和导出等次级操作收纳到渐进式展开区域。
- [x] 强化图片网格、卡片选中状态、结果统计和下载按钮的对比度与可点击性。
- [x] 建立原始值、语义值和组件值三级 CSS 令牌，统一颜色、间距、圆角、阴影和焦点颜色。
- [x] 补齐中英文文案并检查 480 px 与窄侧栏的布局，保留键盘与无障碍语义。
- [x] 侧边栏文字跟随当前标签页的浏览器缩放比例和浏览器默认字号，不缩放整个侧边栏布局。

### English

- [x] Rework the side-panel hierarchy to prioritize the current page, scan state, image results, and download actions.
- [x] Place detailed size, format, and source filtering inside an expandable panel that preserves visible filter status when collapsed.
- [x] Place selection presets, ZIP layout, filename settings, batch actions, and export under progressive disclosure.
- [x] Improve contrast and hit areas for the image grid, selected cards, result statistics, and download actions.
- [x] Establish primitive, semantic, and component CSS tokens for color, spacing, radius, shadows, and focus treatment.
- [x] Complete Chinese and English labels, check 480 px and narrow side-panel layouts, and retain keyboard and accessible semantics.
- [x] Make side-panel text follow the active tab's browser zoom and default font size without scaling the whole panel layout.

## 3.0.0 multi-page collection workflows

### 中文

- [x] 支持采集当前标签页、选中的多个标签页或整个窗口中的图片。
- [x] 支持将多个页面的结果合并到同一下载任务，并按域名、页面或日期创建 ZIP 子目录。
- [x] 增加站点级采集历史和增量扫描，只处理上次扫描后新增或变化的图片。
- [x] 支持从扫描历史恢复筛选条件、重新打开来源页面和重新执行下载任务。
- [x] 支持导出为 Markdown 图库、HTML 图库和图片联系表。
- [x] 增加可配置快捷键和右键菜单中的“保存到指定集合”操作。
- [x] 完善深色模式、紧凑模式、焦点状态和键盘操作，提升无障碍体验。

### English

- [x] Collect images from the current tab, selected tabs, or the entire window.
- [x] Merge results from multiple pages into one download task and create ZIP subfolders by hostname, page, or date.
- [x] Add site-level scan history and incremental scanning that processes only new or changed images.
- [x] Restore filters from scan history, reopen source pages, and rerun download tasks.
- [x] Export image galleries as Markdown, HTML, or contact sheets.
- [x] Add configurable keyboard shortcuts and a context-menu action to save an image to a selected collection.
- [x] Improve dark mode, compact mode, focus states, and keyboard interaction for accessibility.

## 3.1.0 asset management and deduplication

### 中文

- [x] 增加基于文件内容哈希的精确去重，并在无法读取文件内容时回退到 URL 去重。
- [x] 增加基于感知哈希的相似图片分组，支持调整相似度阈值。
- [x] 显示重复图片组，并支持自动保留尺寸最大、文件最大或原图候选优先的版本。
- [x] 增加图片详情面板，展示完整 URL、候选地址、来源元素、iframe、MIME、文件大小、缓存状态和所属集合。
- [x] 支持从详情面板复制地址、打开来源页面、下载图片、编辑标签和调整集合关系。
- [x] 增加“仅清理失效图片”“仅清理未收藏图片”和“仅清理重复图片”等安全清理策略。
- [x] 明确区分“全选当前筛选结果”和“仅选择当前已加载结果”，并支持批量移动、移除标签和导出。

### English

- [x] Add exact deduplication based on file-content hashes, falling back to URL deduplication when file content cannot be read.
- [x] Group visually similar images with perceptual hashes and allow users to adjust the similarity threshold.
- [x] Show duplicate groups and allow automatic retention of the largest-dimension, largest-file, or original-candidate version.
- [x] Add an image details panel with full URLs, candidate URLs, source element, iframe, MIME type, file size, cache state, and collections.
- [x] Allow copying addresses, opening the source page, downloading, editing tags, and changing collection memberships from the details panel.
- [x] Add safe cleanup modes for invalid images, non-favorited images, and duplicate images.
- [x] Clearly distinguish “select all filtered results” from “select currently loaded results” and support bulk moving, tag removal, and export.

## 3.2.0 release quality and validation

### 中文

- [x] 增加可重复的扩展打包脚本，并在打包前校验 manifest、入口文件、图标和 JavaScript 语法。
- [x] 在开发文档中说明本地打包和发布前检查方式。
- [x] 建立真实 Chrome 核心流程回归清单，并记录当前页、多页面、历史和打包流程的实测结果。
- [x] 补齐 ZIP 和素材库流程的真机回归记录。
- [x] 在真实 Chrome 中手动验证三个快捷键的物理按键触发。
- [x] 评估扩展网站访问权限，补充跨域、防盗链、失效图片和异常响应的验收用例；结论为保留 `<all_urls>`。
- [x] 验证大页面、1000 张图片、缓存上限和大型 ZIP 的性能与稳定性。

### English

- [x] Add a reproducible extension packaging script that validates the manifest, entry points, icons, and JavaScript syntax before packaging.
- [x] Document local packaging and pre-release checks.
- [x] Establish a real Chrome regression checklist and record results for the current-page, multi-page, history, and packaging flows.
- [x] Complete real-device regression records for the ZIP and Library flows.
- [x] Manually verify the three physical keyboard shortcuts in real Chrome.
- [x] Review website access permissions and add acceptance cases for cross-origin, hotlink-protected, expired, and malformed image responses; the conclusion is to keep `<all_urls>`.
- [x] Verify performance and stability with large pages, 1,000 images, cache limits, and large ZIP jobs.

## 3.2.1 metadata coverage and index cleanup

### 中文

- [x] 修复大页面元数据被静默截断的问题：文件大小与 MIME 探测上限由 300 张提升到 1000 张，与扫描上限和 ZIP 上限一致，popup 与 Service Worker 使用同一上限值。
- [x] 探测仍被截断时在扫描统计中显示未探测数量，不再静默丢弃。
- [x] 移除 `byFavorite` 死索引：`favorite` 是布尔值，而布尔值不是合法的 IndexedDB 键，该索引从未可查询；数据库版本升至 5 并在升级时删除既有索引。
- [x] 补充回归断言，锁定探测上限一致性、截断提示与索引移除。

### English

- [x] Fix silent metadata truncation on large pages: raise the file-size and MIME inspection ceiling from 300 to 1,000 images, matching the scan limit and the ZIP limit, with the popup and Service Worker sharing one ceiling value.
- [x] Surface the not-inspected count in the scan statistics instead of dropping it silently.
- [x] Remove the dead `byFavorite` index: `favorite` is a boolean and booleans are not valid IndexedDB keys, so the index was never queryable; bump the database version to 5 and delete the index during upgrade.
- [x] Add regression assertions locking the shared ceiling, the truncation notice, and the index removal.

## 3.2.2 side panel shortcut reliability

### 中文

- [x] 修复快捷键无法打开侧边栏：`sidePanel.open()` 要求用户手势，而命令处理函数在调用前有两次 `await`，手势过期后 `open()` 抛错，又被空 `catch` 静默吞掉。现在在监听器内同步调用 `open()`，让面板抢在手势有效期内打开。
- [x] 同步跟踪当前活动标签页 id（`onActivated` / `onFocusChanged` / `onInstalled` / `onStartup`），Service Worker 冷启动时回退到查询路径。
- [x] 快捷键失败不再静默：记录 `{command, stage, message, at}` 到 `chrome.storage.local.shortcutDiagnostic` 并输出到控制台；`open()` 失败也不再终止后续扫描投递。
- [x] 将 `Ctrl+Shift+J` 改绑到保留命令 `_execute_action`，使侧边栏可以打开也可以关闭：`sidePanel` 没有 `close()` API，自定义命令只能打开，而 Chrome 的图标动作原生支持切换。`open-collector` 保留为默认未绑定命令。
- [x] 在真实 Chrome 中验证三个快捷键（`Ctrl+Shift+J` / `Ctrl+Shift+Y` / `Ctrl+Shift+U`）的物理按键触发。
- [x] 补充回归断言：面板必须在首个 `await` 之前打开、`_execute_action` 携带开关键、静默 `catch` 不得回归。

### English

- [x] Fix shortcuts failing to open the side panel: `sidePanel.open()` requires a user gesture, the command handler awaited twice before calling it, the gesture expired, `open()` rejected, and an empty `catch` swallowed the error. The panel is now opened synchronously inside the listener so it lands inside the gesture.
- [x] Track the active tab id synchronously (`onActivated` / `onFocusChanged` / `onInstalled` / `onStartup`), with a query fallback for a cold service worker.
- [x] Shortcut failures are no longer silent: `{command, stage, message, at}` is recorded to `chrome.storage.local.shortcutDiagnostic` and logged, and a failed `open()` no longer aborts the scan delivery.
- [x] Rebind `Ctrl+Shift+J` to the reserved `_execute_action` command so the side panel can be opened and closed: the side panel API has no `close()`, a custom command can only open, while Chrome's action toggles natively. `open-collector` stays available but unbound by default.
- [x] Verify all three shortcuts (`Ctrl+Shift+J` / `Ctrl+Shift+Y` / `Ctrl+Shift+U`) with physical key presses in real Chrome.
- [x] Add regression assertions: the panel must open before the first `await`, `_execute_action` must carry the toggle key, and the silent `catch` must not return.

## 3.3.0 silent truncation cleanup and CI

### 中文

- [x] 重复图片组列表不再静默截断：默认显示 30 组并提供“加载更多”，被隐藏的组数可见。
- [x] 智能集合在新建与导入时不再静默丢弃第 50 条之后的内容：新增数量守卫，并提示被截断的数量。
- [x] 修复右键“保存到指定集合”在读取本地集合失败时的静默返回：记录诊断，并在侧边栏打开时提示用户。
- [x] 增加回归约束：用户可见的集合上限必须使用具名常量并配有可见提示，杜绝新的静默截断。
- [x] 增加 GitHub Actions 流水线，运行零依赖回归测试、打包校验与 README 中英同步检查。
- [x] 把 README 中英结构同步纳入自动检查（章节数量、编号步骤、代码块一致性），并修复该检查发现的“开发和调试”缺失打包说明。
- [x] 收敛 README 中英文内容差异：删除中文「使用方法」里 31 条错位英文、6 个空英文占位标题和 1 个空重复分组；英文「功能」补齐到 68 条，英文「使用方法」补齐 8 个缺失分组并并入 1.9.0 内容，达到与中文一一对应的 25 个分组。结构奇偶（章节、分组、编号步骤、代码块）与跨语言泄漏已纳入回归断言。

### English

- [x] Stop silently truncating the duplicate-group list: show 30 groups by default with a Load more action so the hidden count is visible.
- [x] Stop silently dropping smart collections beyond 50 when creating or importing: add a count guard and report the truncated number.
- [x] Fix the silent return when the context-menu "save to a selected collection" action cannot read local collections: record a diagnostic and surface it while the side panel is open.
- [x] Add a regression constraint: user-visible collection caps must use a named constant and ship a matching notice, so no new silent truncation can slip in.
- [x] Add a GitHub Actions pipeline that runs the dependency-free regression tests, the packaging validation, and the README Chinese/English sync check.
- [x] Bring README Chinese/English structure sync under automated checking (section count, numbered steps, code fences) and fix the missing packaging instructions the check found in "Development and debugging".
- [x] Close the README content gap: removed 31 misplaced English entries, 6 empty English stub headings, and 1 empty duplicate group from the Chinese "How to use it" section; expanded English "Features" to 68 and added the 8 missing English groups (plus the merged 1.9.0 content) so both halves carry the same 25 groups in the same order. Structural parity (sections, groups, numbered steps, code fences) and cross-language leakage are enforced by the regression suite.

## 3.3.1 interface language completeness

### 中文

- [x] 把全部用户可见的硬编码中文移入翻译表：重复组/相似组标题与“保留”标记、清理确认框与提示、移除标签提示、图片详情字段标签、尺寸未知占位等。
- [x] 把超时与失败提示文案（读取字号、缩放比例、标签页列表、扩展设置、同步设置、任务状态恢复）移入翻译表。
- [x] 把 popup 中 `language === 'en' ? ... : ...` 形式的内联三元改为 `t()`，注入到页面执行的收集器除外（该上下文没有 `t()`）。
- [x] 数据层的 IndexedDB 失败文案按语言返回，或在 UI 边界统一包装，确保英文界面不出现中文。
- [x] 缓存写入失败不再静默：配额或写入错误写入诊断并在界面提示。
- [x] 增加门禁断言：`TRANSLATIONS` 与 `WORKER_TRANSLATIONS` 区块之外不得出现中文文案字面量，并保留显式白名单（错误匹配正则、注入脚本）。
- [x] 在真实浏览器中以英文界面遍历主要视图与对话框，确认不出现中文文案。

### English

- [x] Move every user-visible hardcoded Chinese string into the translation table: duplicate/similar group headings and the keep marker, the cleanup confirm dialog and its toast, the tag-removal prompt, details-panel field labels, and the unknown-dimensions placeholder.
- [x] Move the timeout and failure copy (font-size, zoom, tab list, extension settings, sync settings, task-state recovery) into the translation table.
- [x] Replace `language === 'en' ? ... : ...` inline ternaries in the popup with `t()` calls, except inside the injected page collector, where `t()` is unavailable.
- [x] Make the data layer's IndexedDB failure copy language-aware, or wrap it at the UI boundary, so the English interface never shows Chinese.
- [x] Stop swallowing cache write failures: report quota or write errors to the diagnostic channel and surface them in the UI.
- [x] Add a regression assertion: no Chinese copy literals may appear outside the `TRANSLATIONS` and `WORKER_TRANSLATIONS` blocks, with an explicit allowlist for error-matching regexes and the injected script.
- [x] Drive the main views and dialogs in a real browser with the English UI and confirm no Chinese copy appears.

## 3.4.0 primary view layout restructure

### 中文

- [x] 重构首屏层级：顶栏只保留品牌、当前页面、扫描与语言切换，五个视图标签压缩为图标按钮并与其同行。
- [x] 页面摘要并入顶栏：单行显示图标、标题与结果数量，点击可展开完整地址。
- [x] 把多页面采集面板移出首屏主路径，改放到结果区之后。
- [x] 结果标题与搜索排序合并为一行，筛选状态与选择工具收纳为该行的图标入口。
- [x] 让图片网格占据固定壳体内的剩余高度并自行滚动，消除整页滚动；实测 420 px 视口下结果区起点由 530 px 上移到 287 px，网格高度保持约 371 px。
- [x] 保持全部既有控件 id、键盘可达性与中英文案不变，全部回归断言通过。

### English

- [x] Rework the first screen: the top bar keeps only the brand, current page, scan action, and language switch, with the five view tabs as icon buttons on the same row.
- [x] Fold the page summary into the top bar: one line with the icon, title, and result count, expandable to reveal the full URL.
- [x] Move the multi-page collection panel out of the primary path, below the results area.
- [x] Merge the results heading with search and sort into one row, collapsing filter status and selection tools into icon entries on that row.
- [x] Let the grid take the remaining height inside a fixed shell and scroll internally, removing page scrolling; measured at 420 px the results now start at 287 px instead of 530 px while the grid height stays about 371 px.
- [x] Keep every existing control id, keyboard reachability, and bilingual copy unchanged, with all regression assertions passing.

## 3.4.1 auto-collect scope, preview referrer, and startup visibility

### 中文

- [x] 修复打开收集器后不自动采集：设置里的 `tabScope` 若残留上次多标签采集的 `selected` 或 `window`，自动采集的守卫条件 `state.tabScope === 'current'` 永不成立，首次打开与切换标签都不会扫描，只能手动点按钮。现在打开时固定为当前页面。
- [x] 修复防盗链导致的「预览不可用」：新增图片请求的会话规则，为扩展自身发起的图片与 XHR 请求补上来源页 `Referer`。规则限定 `initiatorDomains` 为扩展自身、资源类型为 `image` 与 `xmlhttprequest`、方法为 `GET` 与 `HEAD`，上限 1000 条并按 `regexFilter` 复用规则 id。
- [x] 预览失败不再把记录标记为无效，避免临时性的 403、离线或超时让图片进入「清理无效」的可破坏集合。
- [x] 缩略图失败时释放 object URL，并提供可点击的重试入口，而不是只显示不可用的长条。
- [x] 修复 3.4.0 的弹性网格把图片卡片拉成空白长条的副作用，网格改为按内容高度排布。
- [x] 修复 3.4.0 无条件隐藏扫描按钮文字的问题，恢复其仅在 390 px 以下隐藏的原有行为。
- [x] 通用本地化由仅覆盖 `aria-label` 扩展为同时覆盖 `title`，修复视图标签的中文提示在英文界面残留。
- [x] 启动失败不再静默：`init()` 之外的异常（监听器或游离 Promise 抛出）走与初始化失败相同的可见路径，面板失效时界面直接显示原因。
- [x] README 中英权限表与 SECURITY.md 补充新增的 `declarativeNetRequestWithHostAccess`，说明其只修改扩展自身请求的 `referer` 头并通过会话规则实现。

### English

- [x] Fix the collector not scanning on open: when the stored `tabScope` still held `selected` or `window` from an earlier multi-tab run, the automatic scan guard `state.tabScope === 'current'` never held, so neither opening the panel nor switching tabs scanned and the button had to be clicked. The scope is now pinned to the current page on open.
- [x] Fix "preview unavailable" caused by hotlink protection: a session rule now attaches the source page as `Referer` to the extension's own image and XHR requests. It is limited to `initiatorDomains` of the extension itself, `image` and `xmlhttprequest` resource types, `GET` and `HEAD` methods, capped at 1000 rules, and reuses rule ids per `regexFilter`.
- [x] A failed preview no longer marks the record invalid, so a temporary 403, offline state, or timeout cannot push images into the destructive "clear invalid" set.
- [x] Thumbnail failures release the object URL and expose a clickable retry instead of only showing an unavailable placeholder.
- [x] Fix the 3.4.0 flexible grid stretching cards into tall blank columns; the grid now sizes rows to their content.
- [x] Fix the 3.4.0 rule that hid the scan button label at every width; it hides only below 390 px again.
- [x] The generic localisation now covers `title` as well as `aria-label`, fixing Chinese view-tab tooltips leaking into the English interface.
- [x] Startup failures are no longer silent: faults outside `init()` (from a listener or a detached promise) take the same visible path as an init error and state the cause in the panel.
- [x] The Chinese and English README permission tables and SECURITY.md document the new `declarativeNetRequestWithHostAccess`, noting that it only sets the `referer` header on the extension's own requests via session rules.

## 3.5.0 metadata probing completeness

### 中文

- [x] 区分「预算耗尽未探测」与「已探测但失败」：`inspectImages` 返回 `{ items, skipped, failed }`，未探测的图片不再与探测失败的图片混为一谈。
- [x] 探测失败不再写入元数据缓存：临时的超时、403 或限流不应在 TTL 内屏蔽后续重试。
- [x] 界面可见：元数据不完整时在结果区显示未获取尺寸的图片数量与重试入口，而不是只留在统计行里。
- [x] 提供只重试缺失元数据图片的路径：不清空已有结果，也不重复探测已经成功的图片。
- [x] 复核 25 秒总预算与 10 秒单请求超时：大页面在慢网络上不应静默截断，必要时分批续跑或延后补齐。
- [x] 新增回归断言：预算耗尽必须与探测失败分开计数、失败不得进入元数据缓存、元数据不完整时必须出现可见提示。
- [x] 真机验证：构造慢响应与部分失败的夹具，确认慢网络下未探测数量可见且可重试。

### English

- [x] Separate "not probed because the budget ran out" from "probed and failed": `inspectImages` returns `{ items, skipped, failed }` so unprobed images stop being conflated with failed ones.
- [x] Do not cache a probe failure: a transient timeout, 403, or rate limit must not suppress a retry for the rest of the TTL.
- [x] Make it visible: when metadata is incomplete, show the number of images without a size and a retry entry point in the results area instead of only in the stats line.
- [x] Provide a retry path for only the images missing metadata, without discarding existing results or re-probing images that already succeeded.
- [x] Revisit the 25-second total budget and the 10-second per-request timeout: a large page on a slow network must not be truncated silently; continue in batches or finish later if needed.
- [x] Add regression assertions: budget exhaustion must count separately from probe failures, failures must not enter the metadata cache, and incomplete metadata must surface a visible notice.
- [x] Verify on a real browser: build slow-response and partial-failure fixtures and confirm the unprobed count is visible and retryable on a slow network.

## 3.6.0 image metadata source fidelity

### 中文

- [x] CSS 背景图改报图片本体尺寸：实测元素盒为 60x40 而图片本体为 84x63，当前记录的是元素盒尺寸，导致按尺寸筛选与详情显示对背景图不成立。只为实际采集到的背景图加载，并受预算约束。
- [x] 未加载图片不再记录元素盒尺寸：实测 `data-src` 懒加载图被记为 87x22 而非真实的 100x80。改为促使加载后取本体尺寸，取不到则留空，不写入错误的数值。
- [x] 文件大小与 MIME 不再完全依赖 HEAD：当 HEAD 被拒绝或未返回 `Content-Length` 时，回退到带 `Range: bytes=0-0` 的 GET，从 `Content-Range` 解析总大小与 `Content-Type`。
- [x] 回退请求有界：仅在 HEAD 未给出大小或类型时触发，受既有 25 秒预算与单请求超时约束，不重复探测已成功的图片。
- [x] 无 `src` 的 IntersectionObserver 懒加载图片仍依赖 `autoScroll`：这类图片在滚动前不存在可采集的地址，不得假装已解决，应在文档中如实说明其条件。
- [x] 更新 README 已知限制：移除已被消除的条目，保留仍然存在的并写清触发条件，中英两半同步。
- [x] 新增回归断言：三项改进各自的门禁，以及懒加载不得触发无限制网络请求。
- [x] 真机验证：夹具覆盖「元素盒与本体尺寸不一致」「HEAD 被拒但 GET 可用」「有 `data-*` 与无 `data-*` 两类懒加载」。

### English

- [x] Report the image's own size for CSS background images: measured, the element box is 60x40 while the image itself is 84x63, so the recorded size is the box and size filtering plus the details panel are wrong for backgrounds. Only load backgrounds that were actually collected, within a budget.
- [x] Stop recording the element box as the size of an unloaded image: measured, a `data-src` lazy image was recorded as 87x22 instead of its true 100x80. Force the load and read the natural size, or leave it empty rather than writing a wrong number.
- [x] Stop depending entirely on HEAD for file size and MIME: when HEAD is refused or returns no `Content-Length`, fall back to a GET with `Range: bytes=0-0` and read the total size and `Content-Type` from `Content-Range`.
- [x] Keep the fallback bounded: trigger it only when HEAD gave no size or type, subject to the existing 25-second budget and per-request timeout, and never re-probe an image that already succeeded.
- [x] IntersectionObserver lazy images with no `src` still depend on `autoScroll`: no collectable address exists before scrolling, so do not pretend they are solved; state the condition honestly in the docs.
- [x] Update the README known limitations: remove what no longer applies, keep what still does with its trigger condition spelled out, and keep both language halves in sync.
- [x] Add regression assertions for each of the three improvements, plus one that lazy loading must not trigger unbounded network requests.
- [x] Verify on a real browser with fixtures covering a box-versus-natural size mismatch, a refused HEAD with a working GET, and both kinds of lazy image.

## 3.6.1 multi-page entry placement

### 中文

- [x] 把多页面采集面板移回结果区之前（视图切换之后），恢复「选择扫描范围 → 筛选 → 结果 → 下载」的顺序；3.4.0 把它放到下载之后，使决定扫描范围的输入控件排在产出之后。
- [x] 实测确认这次移动不增加首屏占用：结果区起点保持 287 px 不变；移动后图片网格由 371 px 增至 424 px，因为面板原先占用的底部空间现在由网格吸收。
- [x] 面板在首屏内无需滚动即可看到并展开。移动前它位于 843 px 处，虽在 900 px 视口内，但排在下载操作之后。
- [x] 当扫描范围不是「当前标签页」时，在顶栏显示当前范围，避免用户误以为顶栏的重新扫描会覆盖已选择的多标签范围。
- [x] 更新 3.4.0 写入的断言：由「面板必须在结果区之后」改为「面板必须在结果区之前」，并在断言注释中说明这是对 3.4.0 决策的修正。
- [x] 真机验证：面板位置与新顺序、首屏可见性、以及多页面采集的端到端流程（选择范围、勾选标签页、开始采集、结果合并）。

### English

- [x] Move the multi-page collection panel back above the results area, right after the view switcher, restoring the order "choose the scan scope → filter → results → download"; 3.4.0 placed it after the download actions, which puts the input that decides the scan scope after the output.
- [x] Confirm by measurement that this move costs no first-screen space: the results still start at 287 px, and the image grid grew from 371 px to 424 px because the grid now absorbs the space the panel used to occupy at the bottom.
- [x] Keep the panel visible and expandable within the first screen without scrolling. Before the move it sat at 843 px, inside a 900 px viewport but after the download actions.
- [x] Show the active scan scope in the top bar whenever it is not "current tab", so the rescan action is not mistaken for one that covers an already-selected multi-tab scope.
- [x] Update the assertion written for 3.4.0 from "the panel must follow the results" to "the panel must precede the results", noting in the assertion that this corrects the 3.4.0 decision.
- [x] Verify on a real browser: the panel position and order, its first-screen visibility, and the end-to-end multi-page flow of choosing a scope, ticking tabs, starting the scan, and merging results.

## 3.7.0 usability and accessibility refinement

### 中文

- [x] 抬升字号阶梯：把 7/8/9px 控件字号统一提升到 10.5px 可读下限，保留 10px 基准与紧凑模式承载密度需求。
- [x] 修复卡片点击目标冲突：缩略图预览与卡片选中分区，通过 `zoom-in` 光标与角标区分，复选框命中区扩大到 24px。
- [x] 消除初始化期静默锁死：加入 `aria-busy` 与加载遮罩，被拦截的交互给出可见提示，统一就绪释放入口。
- [x] 修复快捷键跨视图错乱：`⌘/Ctrl+A`、`I`、`/`、`R` 增加当前页视图与模态框守卫，并在界面加入可见快捷键提示。
- [x] 统一两视图筛选控件：素材库精确数值输入收纳为可折叠区，默认主交互与当前页滑块对齐。
- [x] 降低功能过载：素材库平铺工具收敛为主路径与「导出 / 清理」两组折叠区，保留全部操作入口。
- [x] 统一选择反馈计数：结果标题栏改为「已选 N / 共 M」占比，按钮内保留待下载数。
- [x] 默认关闭保存对话框：`saveAs` 默认改为关闭，尊重老用户已保存的偏好。
- [x] 差异化空状态：按「页面无图 / 被筛选过滤 / 扫描失败」给出针对性文案，筛选态增加「清除筛选条件」按钮。
- [x] 运行全量回归测试（85/85 通过）、JS 语法检查与 HTML 标签配对校验，确认无控件 id 回归。
- [x] 下载/预览强制走原图：扫描阶段保留全部原图候选 `originalCandidates`，下载与大图预览的回退顺序把原图排在缩略图之前，素材库记录同步保留该字段。
- [x] 平台原图 URL 升级：X/Twitter 的 `pbs.twimg.*` 尺寸变体（`name=small/medium/large/thumb`）在扫描时升级为 `name=orig` 原图候选，图片尺寸详情不再显示缩略图变体地址。
- [x] 采集动态图：扫描器识别视频后缀与微博 Live Photo 的 `livephoto=` 中转地址，纳入 `<video>`/`source` 与 `videoSrc` 等元素的动态源；下载侧放行 `video/*` 与 `application/octet-stream`，并按真实 MIME 保存为 `.mov`/`.mp4`。
- [x] 独立的「动态图」格式标签：`formatCategory` 将 GIF 与视频格式归入 `animated`，当前页格式栏、素材库下拉、智能集合与本地化同步新增该分类，可从「其它」中分离筛选动态图。
- [x] 动图预览播放：预览区新增 `<video>`，视频格式的动态图静音循环播放并支持暂停/开启声音，GIF 仍由 `<img>` 原生播放；缩略图加播放角标，视频走缓存回退、缩放与关闭清理。
- [x] Instagram 图片下载：扫描器按 `*.cdninstagram.com` / `scontent-*.fbcdn.net` 识别带签名的图片与 Reels 地址，srcset 高分辨率变体作为原图候选；下载侧对这些 CDN 强制使用 `https://www.instagram.com/` Referer，无来源页的素材库记录同样可下载。
- [x] 预览弹窗间距优化：标题/图片区固定、详情区独立滚动、底部操作栏常驻；统一 16px 边距与工具栏分组，长地址限制行数并保留悬停全文，420 / 550px 视口实测无横向溢出且操作按钮完整可见。
- [x] 素材库筛选区布局优化：筛选控件改为两列等宽网格，下拉箭头按列对齐；「相似阈值」跨整行且标签不换行，滑块占满宽度。
- [x] 全项目间距排查：统一全部下拉框箭头为内嵌 8px、右侧留白 22px 的自定义 chevron（含深色模式），补齐冲突处理下拉样式，并适度增加筛选区间距。

### English

- [x] Raise the font-size ladder: lift all 7/8/9px controls to a 10.5px readable floor, keeping the 10px baseline and compact mode for density.
- [x] Fix competing card click targets: separate thumbnail preview from card selection with a `zoom-in` cursor and badge, and enlarge checkbox hit areas to 24px.
- [x] Remove silent lockout during initialization: add `aria-busy` and a loading gate, show visible feedback for intercepted interactions, and unify the readiness-release path.
- [x] Fix cross-view shortcut chaos: guard `⌘/Ctrl+A`, `I`, `/`, and `R` by the current-page view and modal state, and add a visible in-app shortcut hint.
- [x] Unify filter controls across views: collapse exact numeric inputs in the library and align its primary interaction with the current-page sliders.
- [x] Reduce feature overload: group the library's flat tools into the main path plus collapsible "export / cleanup" sections while keeping every action reachable.
- [x] Unify selection feedback counts: show "N of M selected" in the results heading and keep the pending-download count on the button.
- [x] Turn off the save dialog by default: default `saveAs` to off while respecting preferences saved by returning users.
- [x] Differentiate empty states: give targeted copy for "no images / filtered out / scan failed" and add a "clear filters" action to the filtered state.
- [x] Run the full regression suite (85/85 passing), JS syntax checks, and HTML tag-pair validation, confirming no control-id regressions.
- [x] Force originals for downloads and previews: retain every original candidate as `originalCandidates` during scanning, try originals before the thumbnail on download/preview fallback, and persist the field on library records.
- [x] Platform original-URL upgrade: during scanning, X/Twitter `pbs.twimg.*` size variants (`name=small/medium/large/thumb`) are upgraded to `name=orig` as original candidates, so the image-details URL no longer shows a thumbnail variant.
- [x] Collect animated images: the scanner recognizes video suffixes and Weibo Live Photo `livephoto=` relay URLs, includes `<video>`/`source` and `videoSrc` elements as animated sources, and the downloader accepts `video/*` and `application/octet-stream`, saving them with their real `.mov`/`.mp4` extensions.
- [x] Dedicated "Animated" format tab: `formatCategory` routes GIF and video formats to `animated`, added across the page format tabs, library dropdown, smart collections, and localization so animated images can be filtered separately from "Other".
- [x] Animated preview playback: add a `<video>` to the preview stage so video-format animated images play muted in a loop with pause/unmute controls while GIFs keep native `<img>` playback; mark animated thumbnails with a play badge and route video through cache fallback, zoom, and close cleanup.
- [x] Instagram image downloads: the scanner recognises signed URLs on `*.cdninstagram.com` / `scontent-*.fbcdn.net` (including extension-less paths) and treats high-resolution srcset variants as original candidates; the downloader forces a `https://www.instagram.com/` Referer for those CDN hosts, so library records without a source page still download.
- [x] Preview dialog spacing: keep the header and image fixed, give metadata its own scroll area, and pin the action bar to the bottom; unify horizontal padding to 16px, group the toolbar, clamp long URLs while keeping full text on hover, and verify no horizontal overflow at 420 / 550px viewports.
- [x] Library filter layout: switch controls to an equal-width two-column grid so select arrows align by column; span the similarity threshold across the full row with a single-line label and a full-width slider.
- [x] Project-wide spacing audit: inset every dropdown chevron 8px with 22px right padding (including dark mode), style the previously bare conflict-action select consistently, and loosen filter-row spacing.

## Test coverage: image referrer rules

### 中文

- [x] 为 3.4.1 引入的图片请求 Referer 规则补行为测试：现有断言只检查源码文本是否存在，规则的实际行为从未被执行过。
- [x] 覆盖规则构造：Referer 取来源页源、`initiatorDomains` 限定为扩展自身、资源类型与方法限定，以及缺少来源页时返回空。
- [x] 覆盖候选地址过滤：非 http(s)、带凭据、以及 https 页面到 http 图片的降级地址都必须被排除，候选数量上限为 16。
- [x] 覆盖长度保护：`regexFilter` 超过 2000 字符时不得安装规则。
- [x] 覆盖安装与复用：相同地址与相同 Referer 不重复下发规则；同一地址而 Referer 变化时替换原规则并复用其 id。
- [x] 覆盖上限与会话规则接管：达到 1000 条上限时淘汰最早的一条；启动时只接管 id 落在受管区间内的既有会话规则。
- [x] 覆盖降级路径：缺少 `declarativeNetRequest` 能力时返回失败而不是抛错。
- [x] 如测试发现真实缺陷则一并修复；若全部通过且不含产品代码改动，则本版本只提交测试，不发布新的产物。

### English

- [x] Add behavioural tests for the image-request Referer rules introduced in 3.4.1: the existing assertions only check that source text exists, and the rule behaviour has never been executed.
- [x] Cover rule construction: the Referer is the source page origin, `initiatorDomains` is limited to the extension itself, resource types and methods are constrained, and a missing source page yields nothing.
- [x] Cover candidate filtering: non-http(s), credential-bearing, and https-page-to-http-image downgrades must all be excluded, with candidates capped at 16.
- [x] Cover the length guard: a `regexFilter` longer than 2000 characters must not install a rule.
- [x] Cover install and reuse: the same address with the same Referer must not re-issue a rule, while a changed Referer for the same address replaces the rule and reuses its id.
- [x] Cover the cap and session-rule adoption: reaching the 1000-rule cap evicts the oldest rule, and startup adopts only existing session rules whose ids fall inside the managed range.
- [x] Cover the degraded path: a missing `declarativeNetRequest` capability must report failure instead of throwing.
- [x] Fix any real defect the tests uncover; if they all pass with no product-code change, this version commits tests only and publishes no new artifact.

## 视频嗅探与下载

- [x] 新增 `video-core.js` 纯逻辑模块：平台识别（微博、Instagram、X/Twitter、Facebook）、视频请求分类、HLS 主/媒体清单与 DASH MPD 解析、文件名安全处理。
- [x] 修复 Meta 系 CDN 归属冲突：以 `scontent-` 与 `video-*.fbcdn.net` 强信号区隔 Instagram 与 Facebook，避免误标。
- [x] L1：页面注入扫描保留 `<video>`、`videoSrc`、`data-livephoto` 等视频来源，动态图仍按真实 MIME 保存。
- [x] L2：在 Service Worker 中以 `webRequest` 被动监听请求，按标签页缓存并持久化嗅探结果，不拦截或修改网络流量。
- [x] L3：实现 m3u8/mpd 清单解析、master 变体择优、分片下载合并、AES-128 解密；DRM/SAMPLE-AES 明确拒绝。
- [x] 增加视频右键菜单下载入口，直链与流媒体分流处理。
- [x] 侧边栏增加视频嗅探面板与设置开关，中英文案完整覆盖新增界面。
- [x] 更新打包脚本、CI 与 README，新增 `video-core.test.js` 与 `video-feature.test.js` 行为测试。
- [x] 修复视频不可见：嗅探面板设为不收缩的 flex 项避免被挤出可视区；嗅探改为默认开启；签名 CDN 无后缀视频与 `application/octet-stream` 按平台信号识别为视频候选。
- [x] 嗅探到的视频作为一级资源汇入结果网格，新增「视频」格式分类可单独筛选/勾选/下载；流媒体下载分流到分片合并链路，直链按真实视频后缀保存。
- [x] 根本修复「仍只有图片」：MSE 播放的 `<video src=blob:>` 无法从 DOM 取到真实地址，改为在页面扫描中读取 Performance Resource Timing，按四平台 CDN 与媒体后缀抓出已加载的 .mp4/.m3u8/.mpd 地址汇入结果区；按 host+路径合并分片去重。
- [x] 新增 `performance-media-scan.test.js`，在 VM 中模拟 blob 播放页面真实执行扫描函数，验证视频可被抓出、四平台识别、无关请求排除与分片去重。
- [x] 修复「视频抓到了但看不到筛选」：在结果标题栏加入始终可见的「▶视频 N」快捷筛选按钮（原格式 tab 藏在折叠筛选面板里）；修复 applyLanguage 重建 innerHTML 时销毁 video 标签节点导致显示字面量 video 的问题；视频缩略图降级显示专用标识而非「预览不可用」。
- [x] 视频不再进入静态图尺寸探测，避免误报「N 张图片未取到尺寸，点击重试」；视频卡片直接使用下载侧提供的体积信息。
- [x] 视频卡片改用 `<video>` 加载首帧作为静态封面（`preload=metadata` + `#t=0.1` 定位），并让 DNR Referer 规则覆盖 `media` 资源类型；清单与防盗链拦截时回退为「▶ 视频」占位。
- [x] 修复「视频能打开但只有黑屏」：微博等 DASH 片源把音轨与视频轨放在同一路径、仅以 `label=dash_audio` / `template=0x0.null` 区分，去重后可能只留下音轨。现按音轨特征直接排除，同一片源取最高分辨率；缩略图与预览遇到 `videoWidth === 0` 的音轨时自动换下一个候选。
- [x] 修复视频下载保存成 `.html` 并报「无法从网站上提取文件」：`chrome.downloads.download({url})` 不带 Referer，视频 CDN 防盗链返回 HTML 错误页；改为对视频用 fetch（DNR 注入 Referer）读取字节后以 data URL 保存，普通图片保持原路径。
- [x] 四个平台登录态公开样本的采集、Referer 下载与视频重试已实测通过；全站命中率、限流与签名过期继续按独立样本扩充。

### English

- [x] Add the `video-core.js` pure-logic module: platform detection (Weibo, Instagram, X/Twitter, Facebook), video request classification, HLS master/media and DASH MPD playlist parsing, and safe filename handling.
- [x] Fix Meta CDN attribution: distinguish Instagram from Facebook with the `scontent-` and `video-*.fbcdn.net` strong signals to prevent mislabelling.
- [x] L1: keep the page-injection scan for `<video>`, `videoSrc`, and `data-livephoto` sources; animated images remain saved with their real MIME type.
- [x] L2: passively observe requests in the service worker with `webRequest`, caching sniffed results per tab and persisting them without blocking or modifying traffic.
- [x] L3: implement m3u8/mpd parsing, master variant selection, segment download and merge, and AES-128 decryption; explicitly refuse DRM/SAMPLE-AES.
- [x] Add a video context-menu download entry, routing direct files and streams through separate paths.
- [x] Add a video sniffing panel and settings toggle to the side panel with complete Chinese and English copy for the new UI.
- [x] Update the packaging script, CI, and README, and add `video-core.test.js` and `video-feature.test.js` behavioural tests.
- [x] Fix video invisibility: make the sniff panel a non-shrinking flex item so it is not squeezed out; default sniffing on; recognise signature-only CDN URLs and `application/octet-stream` as video candidates via platform signals.
- [x] Merge sniffed videos into the result grid as first-class items with a dedicated Video format filter for selecting and downloading; route stream downloads through segment merging and save direct videos with real media extensions.
- [x] Root-cause fix for "still only images": MSE playback exposes only `<video src=blob:>` in the DOM, so the page scan now reads Performance Resource Timing to recover already-loaded .mp4/.m3u8/.mpd URLs across the four platform CDNs, grouping segments by host + path to dedupe.
- [x] Add `performance-media-scan.test.js`, executing the real collector in a VM against a simulated blob-playback page to verify video recovery, platform detection, unrelated-request exclusion, and segment dedupe.
- [x] Fix "videos found but no filter visible": add an always-visible "▶ Video N" quick filter in the results heading (format tabs were buried in a collapsed panel); fix applyLanguage rebuilding innerHTML and destroying the video label node; show a video-specific thumbnail fallback instead of "preview unavailable".
- [x] Exclude videos from static-image metadata probing so the misleading "N images without dimensions, click retry" notice no longer appears for video cards.
- [x] Render video cards through a `<video>` element that loads the first frame as a static poster (`preload=metadata` plus a `#t=0.1` fragment), and extend the DNR Referer rule to the `media` resource type; manifests and hotlink-blocked sources fall back to the Video badge.
- [x] Fix "the video opens on a black screen": Weibo-style DASH sources ship the audio and video tracks on the same path, separated only by `label=dash_audio` / `template=0x0.null`, so dedupe could keep the audio track. Audio-only tracks are now excluded, the highest resolution rendition wins per clip, and both the thumbnail and the preview fall through to the next candidate when `videoWidth === 0`.
- [x] Fix videos downloading as ".html" with "could not extract file from website": `chrome.downloads.download({url})` omits Referer so video CDNs return an HTML hotlink page; video media now uses Referer-aware fetch and a data URL download while ordinary images keep the direct path.
- [x] Verify collection, Referer-aware downloads and video retries for signed-in public samples on all four platforms; broad hit rates, throttling and expired signatures remain outside this sample coverage.
