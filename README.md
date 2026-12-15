<p align="center">
  <img src="icons/icon-128.png" width="80" alt="Image Collector">
</p>
<h1 align="center">Image Collector</h1>
<p align="center">简体中文 · <a href="README.en.md">English</a></p>
<p align="center"><strong>在 Chrome 侧边栏采集网页图片和视频，筛选原图，批量保存。</strong></p>
<p align="center">
  <a href="https://github.com/Monkey0803/image-collector/releases/latest"><img alt="最新正式版" src="https://img.shields.io/github/v/release/Monkey0803/image-collector?color=B94729"></a>
  <a href="https://github.com/Monkey0803/image-collector/releases"><img alt="累计下载" src="https://img.shields.io/github/downloads/Monkey0803/image-collector/total"></a>
  <a href="https://github.com/Monkey0803/image-collector/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Monkey0803/image-collector/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="MIT" src="https://img.shields.io/badge/license-MIT-28735A"></a>
  <a href="manifest.json"><img alt="Manifest V3" src="https://img.shields.io/badge/Manifest-V3-526277"></a>
</p>
<p align="center">
  <strong><a href="https://github.com/Monkey0803/image-collector/releases/latest">下载最新版</a></strong> ·
  <a href="docs/guide.md">使用指南</a> ·
  <a href="https://github.com/Monkey0803/image-collector/releases">更新日志</a> ·
  <a href="https://github.com/Monkey0803/image-collector/issues">反馈问题</a>
</p>

<p align="center">
  <img src="docs/images/page-zh.png" width="31%" alt="当前页面中勾选两张图片">
  <img src="docs/images/library-zh.png" width="31%" alt="素材库中的收藏">
  <img src="docs/images/tasks-zh.png" width="31%" alt="深色模式下的采集记录与下载任务">
</p>

<details>
<summary>查看更多截图 · 媒体预览、批量链接采集、下载方案</summary>

<p align="center">
  <img src="docs/images/preview-zh.png" width="31%" alt="预览与缩放">
  <img src="docs/images/batch-zh.png" width="31%" alt="批量采集结果">
  <img src="docs/images/profile-zh.png" width="31%" alt="保存 WebP 下载方案">
</p>

</details>

## 安装与更新

1. 从 [最新正式版](https://github.com/Monkey0803/image-collector/releases/latest) 的 **Assets** 下载 `image-collector-x.x.x.zip`，跳过 GitHub 自动生成的 Source code 压缩包。
2. 解压至固定目录，确认里面有 `manifest.json`。
3. 在 Chrome 地址栏输入 `chrome://extensions/`，开启右上角的「开发者模式」。
4. 点击「加载未打包的扩展程序」，选择刚才的目录。
5. 在工具栏的扩展程序菜单中固定 Image Collector。
6. 打开普通网页，点击扩展图标即可使用侧边栏。

**更新已有安装**　先在素材库导出离线备份并检查缺失项，再把新版文件解压到原目录，在扩展程序页点击「重新加载」。解压安装不会自动更新。3.8.0 将本地数据库升级到 v9，请勿直接用旧版打开升级后的数据。

## 快速上手

| 想做什么 | 操作 |
| --- | --- |
| 保存网页图片 | 打开「当前页面」→ 筛选原图或大图 → 勾选 → 选择文件或 ZIP → 下载 |
| 批量采集链接 | 展开「批量链接采集」→ 每行粘贴一个链接 → 开始采集 → 下载成功素材 |
| 整理素材库 | 点击卡片上的星标 → 打开「素材库」→ 添加标签 → 归档到集合 → 导出备份 |

**下载前看一眼按钮上的数量。** 未勾选时会下载全部筛选结果。勾选后，筛选隐藏的已选项也会下载。若只想下载当前筛选结果中的已选项，点击「仅保留当前结果」。

## 主要功能

| 功能 | 可以做什么 |
| --- | --- |
| 网页采集 | 识别原图候选、懒加载图片、背景图和可访问的 iframe，长页面可继续扫描 |
| 多页面采集 | 选择多个标签页、整个窗口，或每批粘贴最多 500 条链接 |
| 视频下载 | 查看可用清晰度、编码和音轨，下载支持的点播视频 |
| 快速筛选 | 按尺寸、格式、大小、来源和下载状态筛选，保存常用条件 |
| 批量下载 | 自定义命名、预览前三条路径、按网站或页面分组打包，复用下载方案 |
| 图片处理 | 转换静态图格式、等比缩小，查找重复或相似图片 |
| 素材管理 | 用收藏、标签和智能集合整理素材，支持离线备份和回收站 |
| 任务恢复 | 手动继续采集、刷新失效来源、按失败原因重试，跳过已下载素材 |

## 网站与媒体支持

| 网站 | 图片 | 视频 | 常用场景 |
| --- | :---: | :---: | --- |
| 通用网页 | ✓ | ✓ | 图集、背景图、动态内容和可访问的媒体链接 |
| 微博 | ✓ | ✓ | 原图候选、视频页切换 |
| X / Twitter | ✓ | ✓ | 多图帖子、原图、引用视频 |
| Instagram | ✓ | ✓ | 轮播图片、Reels |
| Facebook | ✓ | ✓ | 相册、带音轨的高清视频 |
| YouTube | — | ✓ | 普通视频、Shorts、可用规格选择 |

✓ 表示扩展具备相应的采集能力。实际结果取决于页面结构、登录状态、访问权限和媒体来源。仅下载你有权保存的内容。直播、DRM 保护内容和多时段 DASH 暂不支持。

具体样本及已知限制见[真站验收记录](docs/qa/2026-12-14-3.8.0/README.md)和[音视频复验记录](docs/qa/2026-12-15-media.md)。

## 隐私与本地数据

无需注册扩展账号。素材库、缓存和任务记录保存在当前浏览器中。扩展会访问来源网站以读取素材，开启视频嗅探后会观察媒体请求。链接可能包含临时签名，分享日志或备份前请检查内容。

只有主动开启 Chrome 同步后，部分设置和规则才会同步。详见[权限与数据说明](SECURITY.md)。

## 常见问题

<details>
<summary>为什么没有扫描到图片？</summary>

先清除筛选并检查网站访问权限。动态页面可先滚动或开启自动滚动，再重新扫描。Chrome 内部页和扩展商店等受保护页面无法扫描。

</details>

<details>
<summary>为什么部分视频无法下载？</summary>

在来源页确认能正常播放，再查看可用规格。缺少可用音轨、临时链接失效或站点限制均可能导致失败。

</details>

<details>
<summary>如何获取原图？</summary>

点击「原图」筛选，在预览详情中切换可用地址。原图标记表示发现了候选地址，最终分辨率以实际文件为准。

</details>

<details>
<summary>关闭侧边栏后如何继续采集？</summary>

关闭侧边栏会中断采集。重新打开「任务 → 采集记录」，查看批次并手动继续。成功链接会跳过，失败链接可单独重试。

</details>

<details>
<summary>怎样更新并保留素材库？</summary>

先导出离线备份，再按[更新步骤](#安装与更新)覆盖原目录并重新加载。卸载或更换目录可能让原数据无法访问。

</details>

<details>
<summary>下载失败后如何重试？</summary>

在「任务」中按失败原因筛选。需要登录时先在原站登录，链接失效时先刷新来源，再重试失败项。

</details>

## 文档与贡献

[使用指南](docs/guide.md) · [开发指南](docs/development.md) · [更新日志](https://github.com/Monkey0803/image-collector/releases) · [问题反馈](https://github.com/Monkey0803/image-collector/issues) · [MIT License](LICENSE)

欢迎提交问题或改进。请附上可公开的复现步骤和 Chrome 版本，移除账号信息及带签名的媒体地址。提交代码前请阅读[贡献说明](docs/development.md#贡献与验证)。
