# Image Collector 开发指南

[首页](../README.md) · [English](development.en.md) · [使用指南](guide.md)

## 本地运行

扩展采用 Manifest V3，无需构建。用 Git 获取源码，使用 Node.js 20 或 22 和 npm 安装测试依赖。

```bash
git clone https://github.com/Monkey0803/image-collector.git
cd image-collector
npm ci --ignore-scripts
```

在独立的 Chrome 配置中打开 `chrome://extensions/`，开启开发者模式，选择「加载未打包的扩展程序」，载入含 `manifest.json` 的仓库根目录。修改后重新加载扩展并刷新测试网页。侧边栏和 Service Worker 分别有自己的开发者工具。

## 贡献与验证

先阅读[项目约定](../AGENTS.md)和[界面规范](UI_SPEC.md)。媒体候选、格式和类型规则集中在 `media-core.js`，页面和素材库共用缩略图组件。修改共享逻辑时覆盖各调用入口，并为新行为补充回归测试。文档改动请同步中英文和相对链接。

安装 FFmpeg 和 ffprobe 后，按 CI 的方式检查界面规范、Node 测试、媒体轨道与完整解码、打包及空白字符。数据库测试使用开发依赖 `fake-indexeddb`。

```bash
REQUIRE_MEDIA_TOOLS=1 bash scripts/verify.sh
```

日常可运行 `bash scripts/verify.sh`，缺少解码工具时部分检查会跳过。运行 `node scripts/serve-media-qa.js` 可在 Chrome 中测试 HLS 和 DASH 下载，参见[媒体夹具](../tests/fixtures/video/README.md)。

### 浏览器回归

使用与 CI 相同的 Playwright 和 Chromium，在独立配置中检查页面扫描、文件和 ZIP 内容、任务恢复与取消、失败重试、分页、5,000 项素材库和多尺寸布局。

```bash
npm install --prefix /tmp/collector-browser-tools --no-save --ignore-scripts playwright@1.65.2
/tmp/collector-browser-tools/node_modules/.bin/playwright install chromium
PLAYWRIGHT_MODULE=/tmp/collector-browser-tools/node_modules/playwright node scripts/verify-workbench-browser.cjs
```

可用 `CHROMIUM_EXECUTABLE` 指定浏览器。为 `COLLECTOR_QA_OUTPUT` 指定全新的输出目录，保留截图、下载和性能记录。脚本会清理测试配置。按[验收清单](../QA.md)单独记录登录网站的实测结果，分享前检查[数据边界](../SECURITY.md)。

## 打包与发布

单独打包时运行以下命令。

```bash
bash scripts/package-extension.sh
```

脚本校验清单、资源和 JavaScript 语法，生成 `dist/image-collector-<version>.zip` 并同步解压目录 `dist/image-collector-<version>/`。在 Chrome 中加载该目录即可验证发布包。每次修改后需重新打包并重新加载。

1. 对齐清单版本、版本测试和[发布说明](releases/3.8.0.md)，核对 ZIP 内清单及运行文件。
2. 确认目标提交已合入 `main`，Node 两个版本和浏览器 CI 均通过，记录未验证场景。
3. 发布时在已验证的提交上创建带注释的 `vX.Y.Z` 标签，将 ZIP 和 SHA-256 校验信息附到 [GitHub Releases](https://github.com/Monkey0803/image-collector/releases)，重新下载核对。

## 项目结构

```text
image-collector/
├── manifest.json       # Chrome Manifest V3 配置、权限和扩展入口
├── popup.html          # 侧边栏页面结构（兼容 popup 命名）
├── ui-tokens.css       # 共享设计变量（基础、语义和组件）
├── popup.css           # 侧边栏 UI 样式、布局和交互状态
├── popup-workbench.js  # 五视图交互与共享控件集成
├── popup-library-safety.js # 离线备份恢复与回收站交互
├── popup-collection-workflow.js # 链接采集、来源刷新与输出规格交互
├── collection-workflow.js # 素材身份、下载去重和链接输入规则
├── image-transform.js  # 本地静态图片格式转换与等比缩放
├── library-backup.js   # 版本化备份及媒体字节校验
├── package.json        # 本地验证命令及开发依赖
├── package-lock.json   # 数据库测试依赖锁定
├── workbench-core.js   # 可独立测试的选择范围与任务筛选
├── workbench.js        # 共享图库控件与 SVG 图标
├── docs/               # 使用和开发指南、截图、发布与验收记录
├── popup.js            # 图片扫描、筛选、分类、选择和下载请求
├── library-analysis.js # 按快照缓存的重复及相似分组
├── library.js          # IndexedDB 素材库、收藏、标签和历史记录数据层
├── download-lifecycle.js # 浏览器下载状态跟踪与恢复
├── AGENTS.md           # 项目开发与 UI 约定
├── youtube-core.js     # YouTube 公共播放元数据校验与音视频配对
├── media-core.js       # 扫描、预览与下载共用的媒体地址、格式和类型规则
├── dash-core.js        # 静态 DASH 清单、时间线和轨道解析
├── mp4-mux.js          # fMP4 音视频轨道无损复用与轨道 ID 重映射
├── service-worker.js   # 后台下载任务和 ZIP 文件生成
├── video-core.js       # 视频平台识别、HLS/DASH 清单解析纯逻辑
├── video-sniffer.js    # 网络请求嗅探与流媒体分片下载服务
├── x-media-core.js     # X 接口媒体解析和 CDN 地址校验
├── x-media-observer.js # 页面环境观察 X 接口响应的副本
├── x-media-bridge.js   # 将验证后的媒体地址传入扩展扫描缓存
├── icons/
│   ├── icon.svg        # UI 使用的矢量图标
│   ├── icon-16.png     # 工具栏小图标
│   ├── icon-32.png     # 工具栏图标
│   ├── icon-48.png     # 扩展管理页图标
│   └── icon-128.png    # 扩展详情和安装页图标
├── .gitignore          # 忽略打包产物、签名文件和系统文件
├── LICENSE             # MIT 开源许可证
├── QA.md               # 发布前 Chrome 验收清单
├── SECURITY.md         # 权限和本地数据边界说明
├── TODO.md             # 3.8.0 已完成任务和后续路线图
├── README.md           # 中文首页
├── README.en.md        # 英文首页
├── scripts/
│   ├── package-extension.sh          # 校验、打包 ZIP 并同步解压目录
│   └── verify.sh                     # 本地与 CI 共用的完整验证入口
├── tests/
│   ├── extension-regression.test.js  # 发布元数据、入口和 UI 契约回归
│   ├── smart-collections.test.js     # 智能集合规则回归
│   └── fixtures/                     # 压力页面与图片夹具
└── .github/
    └── workflows/ci.yml              # 持续集成：回归测试、打包校验与 README 同步检查
```
