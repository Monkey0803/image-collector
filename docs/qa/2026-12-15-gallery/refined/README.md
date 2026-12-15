# 图片浏览交互验收

使用隔离的 Chrome for Testing、中文、默认字号和同一组本地摄影样张。正式扫描器采集 27 项，独立原型另有模拟媒体。首屏为 400 × 900，已关闭首次引导。

| 首屏 | 图片预览 | 第 10 张返回 |
| --- | --- | --- |
| ![首屏](home.png) | ![预览](preview.png) | ![返回列表](back.png) |

| 筛选 | 下载设置 | 搜索和多选 |
| --- | --- | --- |
| ![比例](filter.png) | ![输出](options.png) | ![隐藏一项](selection.png) |

| 素材库 | 历史 | 任务 | 设置 |
| --- | --- | --- | --- |
| ![空收藏](library.png) | ![历史](history.png) | ![任务](task.png) | ![设置](settings.png) |

[深色](dark.png) · [320 × 480](small.png) · [展开更多筛选](advanced.png) · [预览第 10 张](next.png)

运行 `bash scripts/verify.sh` 和 `node scripts/verify-workbench-browser.cjs`。浏览器套件验证 200 组五视图布局、180 组压力布局、跟随系统主题、缩放复位、首尾循环、跨批次定位、隐藏选择、下载方式、弹窗、文件内容、任务恢复与大库操作。截图由同一隔离加载方式配合摄影样张另行采集。未覆盖所有真实网站、登录环境或物理触控设备。
