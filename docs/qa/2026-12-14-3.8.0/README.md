# Image Collector 3.8.0 本地验收

2026-12-14 在 macOS 上使用 Node 20.20.2、22.24.0，Chrome for Testing 159.0.8154.6、Playwright 1.65.2 和 FFmpeg。公开样本与受控测试分开执行。未触发 GitHub Actions。

## 3.7.0 收尾

[原失败运行](https://github.com/Monkey0803/image-collector/actions/runs/47041195704)在恢复后等待清空确认超时。恢复触发的列表刷新先于忙碌状态解除，短暂可点击的操作会被忽略。操作完成前统一禁用相关按钮，验证连续恢复、取消清空、返回可见菜单触发器及再次确认。两个 Node 版本各通过 258 项，浏览器基线通过。[回收站截图](p1-recycle-bin.png)来自 3.8.0 回归。

3.7.0 ZIP 通过完整性和版本检查，SHA-256 为 `7fc4b364be58d85d5a8e8c394110769605feca1c1d2aa0b98346eba387dee96e`。

## 3.8.0 自动化

- 两个 Node 版本各通过 270 项，跳过 0 项。静态 UI 检查、媒体解码和 ZIP 校验通过，包内 30 个文件逐一与工作区比对一致。
- v8 夹具升至 v9，核对旧收藏、标签、集合关系、缓存字节和下载 ID。模拟写入中途抛错，确认批次进度和素材都回滚，随后重试成功。
- 真实 IndexedDB 的 500 条链接包含页面和图片。第一条提交后阻塞执行、关闭工作台页面，重开显示 1/500，手动继续至 500/500。删除记录后素材仍在。另测暂停、部分失败、重试及仅选择未完成项。独立补测复用相同服务器，将阻塞点移至第 20 条，完全退出 Chromium 并用同一临时用户目录重新启动。恢复时为 20/500，手动继续后完成 500/500，失败 0 项。常规脚本保留关闭面板测试。
- [下载实测](p2-workflow-results.json)覆盖同名路径、方案、去重与强制重下、源地址刷新、离线文件与 ZIP 字节比对、静态图转换和不可用规格拒绝。HLS 与 DASH 输出均用 FFmpeg 解码音视频。
- 社交站点用合成载荷检查图集、原图与来源归属。状态分类测试覆盖 401、403、410、429、断网和超时。通用网页实测懒加载、picture、背景图、iframe、增量扫描、选择保留和规则预览。
- [布局记录](ui-contract-results.json)含 200 组常规与 180 组压力布局，另有 60 组工作台及 120 组新控件检查。组合覆盖中英文、深浅色、320 至 600 像素、100% 至 200% 文字比例。另测键盘焦点、弹窗、系统主题、紧凑模式和减少动态效果。
- [性能记录](library-performance.json)中共 5,019 项，首次刷新 50.3 ms，缓存刷新 9.6 ms，搜索 8.2 ms，单选 2.1 ms，加载更多 21.2 ms。单次本机观测，不作为跨设备保证。
- 截图包含[当前页面](ui-page-light.png)、[任务与失败筛选](ui-tasks-dark.png)和[规则预览](site-preview.png)。

## 公开站点实测

[公开样本记录](public-samples.json)合并多轮结果，移除了本地路径和签名地址。每次在独立的浏览器配置中运行。候选数包含页面其他素材，不能据此推断帖子完整率。

| 样本 | 结果 |
| --- | --- |
| Instagram 公开图片与 Reel | 预览、下载及解码通过。图片为 720×720，视频为 720×1280，含 AAC 音轨。 |
| Facebook Reel | 首次预览超时。增加备用来源后，默认源可预览和保存，1080×1920 AV1 文件的 AAC 解码报错。预览详情手动选择「视频来源 2」，360×640 H.264 与 AAC 均完整解码，文件 1,037,805 字节。 |
| YouTube 普通视频与 Shorts | 预览后主动断网，确认任务失败，恢复网络后重试。192×144 和 144×256 两个文件的 H.264 与 AAC 均可解码。仅验证选定规格。 |
| 微博与 X | 微博发生重定向，X 两个页面均返回浏览器 HTTP 响应错误，均未完成采集验收。 |

默认 Facebook 样本的音轨问题仍需排查。扩展可检查 MP4 容器和已知长度，无法保证所有音视频帧都能解码。四站完整相册、登录后切换、自然签名过期及真实限流仍待实测。

## 复现

先安装项目测试依赖、FFmpeg 和 Playwright，使用可加载扩展的 Chromium。按实际环境设置 CHROMIUM_EXECUTABLE 和 PLAYWRIGHT_MODULE。每个 Node 版本执行第一条命令。后两条会访问公开站点并下载样本，逐项检查 JSON 的错误和解码字段，进程退出码仅表示脚本结束。

```sh
REQUIRE_MEDIA_TOOLS=1 bash scripts/verify.sh
COLLECTOR_QA_OUTPUT=/tmp/collector-local node scripts/verify-workbench-browser.cjs
COLLECTOR_QA_FOCUS=public COLLECTOR_QA_OUTPUT=/tmp/collector-public node scripts/verify-workbench-browser.cjs
COLLECTOR_QA_FOCUS=facebook-alternate COLLECTOR_QA_OUTPUT=/tmp/collector-fb node scripts/verify-workbench-browser.cjs
```
