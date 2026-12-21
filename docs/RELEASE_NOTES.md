# Phasor v4.2.0 — 插件市场与零 PR 本地插件工坊、原生 Android/iOS 瓷白 UI 升级与核心架构模块化

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Open Plugin Marketplace, `@phasor/plugin-sdk` & Zero-PR Local Plugin Studio**:
  - **PR-Audited Official & Community Marketplace (`marketplace/registry.json`)**: Added a curated, SHA-256 & 40-char commit-pinned plugin registry audited in CI (`scripts/verify-plugin-registry.mjs`), bundled offline inside desktop installers and remotely browsable across Desktop, Web, Native Android, and Native iOS.
  - **Zero-PR Local Plugin Studio**: Developers can scaffold, edit, hot-reload, and use custom plugins locally in `~/.phasor/plugins/<id>` or workspace `.phasor/plugins/<id>` across 5 starter templates (`mcp-tools`, `task-source`, `skill-pack`, `ui-inspector`, `full-featured`) with zero compilation step and without submitting a PR.
  - **Isolated `worker_threads` Plugin Host & Sandboxed Inspector UI Slot**: Executable plugin hooks (`pullTasks`, `invokeTool`) run inside isolated Node `worker_threads` with declarative permission gates (`tasks:*`, `network:<domain>`, `secrets:plugin`, `filesystem:worktree-read`, `ui:panel`) and OS-encrypted secret storage; UI plugins render inside CSP-sandboxed `InspectorPanel` tabs.

- **Native Android & Native iOS Porcelain UI Upgrades, Markdown/Diff Views & Mobile Marketplace**:
  - **Native Android (Jetpack Compose · Material 3)**: Upgraded light porcelain visual hierarchy (`#F5F6F8` canvas, crisp border hairlines, unified brand icon badges), added structured Markdown code-block & colored Unified Git Diff rendering (`PhasorMarkdownAndDiff`), and added `MobilePluginMarketplaceSheet` to browse, toggle, sync, and install desktop plugins remotely from Android.
  - **Native iOS (SwiftUI · iOS 17+)**: Refined porcelain card contrast and typography, added native Markdown & colored Unified Diff view (`PhasorMarkdownAndDiffView`), and added `MobilePluginMarketplaceView` for remote plugin management from iPhone and iPad.

- **Daemon-Owned Canvas Pipeline Orchestrator (`CanvasPipelineRunner`)**:
  - Moved directed Canvas task pipelines (`sourceTaskId -> targetTaskId`) from browser `localStorage` into the background Daemon (`settings.canvasPipelines`) with persistent `EventTreeStore` conclusion extraction, automatic legacy pipeline migration, multi-client deduplication, and a 6-hop cycle circuit breaker.

### 🔧 Changed & Improved
- **Core Monorepo Modularization & Decoupling**:
  - Split `@phasor/protocol` into zero-cycle domain modules (`primitives`, `canvas`, `slash-commands`, `bot`, `analytics`, `plugins`, `defaults`).
  - Unified a single declarative `AgentEcosystemRegistry` in `@phasor/adapters` centralizing Skills directories, MCP config discovery/sync targets, and per-agent API key environment mappings.
  - Decomposed `PhasorRuntime` into 6 focused domain services (`workspace-fs`, `git-workbench`, `settings-service`, `slash-command-runner`, `mcp-bridge-script`, `canvas-pipeline-runner`).
- **Streaming Render Performance**: Adopted `useShallow` and task-scoped Zustand selectors across 9 always-mounted Web components (`ComposerBox`, `Sidebar`, `ChatView`, `InspectorPanel`, `WorkspaceFilesPane`, `ApprovalDock`, `TerminalDrawer`, `MultiCursorOverlay`, `StatusBarQuotaPopover`), eliminating redundant re-renders during high-frequency `node.delta` token streaming.

### 🐛 Fixed
- **Packaged Desktop Updater Version Detection & Stale Daemon Refresh**: Fixed an issue where packaged desktop installations could fall back to `v0.2.1` and repeatedly prompt to re-download the already-installed release. Version detection is now baked at bundle time (`PHASOR_BUNDLED_VERSION`), injected via Electron `app.getVersion()` (`PHASOR_APP_VERSION`), verified via `/api/health` to automatically replace older background daemons on upgrade, and forwarded directly from the desktop renderer; Windows in-app update installation now also exits the system-tray shell cleanly before running NSIS.
- **Security, Pairing & Mobile Lifecycle Hardening**: Tightened loopback origin validation, pairing PIN lockout & constant-time token checks, `.git` / Windows `GIT~1` short-name write guards, Bot IM secret masking on WebSocket broadcasts, iOS Local Network ATS configuration, and Android/iOS WebSocket & TTS lifecycle cleanup.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.2.0-win-x64-setup.exe` | NSIS Installer (bundled standalone daemon, offline marketplace & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.2.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs |
| **macOS** | `Intel (x64)` | `Phasor-4.2.0-mac-x64.dmg` / `.zip` | For Intel Macs |
| **Linux** | `x64` | `Phasor-4.2.0-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-4.2.0-android.apk` / `.aab` | Officially signed M3 Expressive app (supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-4.2.0-ios-unsigned.ipa` | Native SwiftUI companion app (AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **开放插件市场、`@phasor/plugin-sdk` 与免 PR 本地插件工坊**：
  - **PR 审核官方与社区插件市场（`marketplace/registry.json`）**：新增支持 GitHub PR 自动校验（40 位 Commit SHA + SHA-256 完整性校验 + 权限与双语元数据审计）的插件市场目录，随桌面安装包离线内置，并支持在桌面端、Web 端、原生 Android 与原生 iOS 四端同步浏览、一键安装与启停管理。
  - **零门槛免 PR 本地插件工坊**：开发者无需合入主分支、无需繁琐编译，即可在「设置 → 插件市场 → 本地开发工坊」一键脚手架生成 5 类模板插件（动态 MCP 工具、外部任务源同步、Skills 技能包、右侧 Inspector 自定义面板、全功能模板），放入 `~/.phasor/plugins/` 或项目 `.phasor/plugins/` 即改即热重载生效。
  - **`worker_threads` 隔离插件宿主与沙箱 UI 槽位**：插件脚本在独立 `worker_threads` 中隔离运行，配备细粒度权限声明校验、系统级加密密钥存储及右侧 `InspectorPanel` CSP 沙箱面板扩展槽。

- **原生 Android 与原生 iOS 瓷白 UI 升级、结构化 Markdown/Diff 视图与手机端插件市场**：
  - **原生 Android（Jetpack Compose · Material 3）**：精细打磨浅色瓷白卡片层级、细边框与多引擎官方品牌图标，新增结构化 Markdown 代码块与红绿高亮 Unified Git Diff 渲染组件（`PhasorMarkdownAndDiff`），并上线手机端「插件市场」抽屉，支持远程管理桌面主机插件与一键同步任务源。
  - **原生 iOS（SwiftUI · iOS 17+）**：优化瓷白视觉对比度与导航层级，新增原生结构化 Markdown 与彩色 Unified Diff 审查组件（`PhasorMarkdownAndDiffView`），并同步上线 iOS 端远程插件市场管理页。

- **守护进程级画布自动流水线（`CanvasPipelineRunner`）**：
  - 将空间画布（Canvas）任务连线自动流转从浏览器端迁入后台 Daemon 持久化执行（`settings.canvasPipelines`），直接从 `EventTreeStore` 提取完整上游结论（不受前端缓存淘汰影响、关闭窗口不中断、多端同时打开不重复触发，并内置 6 跳环路熔断保护）。

### 🔧 改动与优化（Changed）
- **全仓核心架构模块化与解耦升级**：
  - 将 `@phasor/protocol` 拆解为零循环依赖的 7 个领域契约模块（`primitives`、`canvas`、`slash-commands`、`bot`、`analytics`、`plugins`、`defaults`）。
  - 在 `@phasor/adapters` 收敛单源声明式 `AgentEcosystemRegistry`，统一维护所有内置与自定义 Agent 的 Skills 目录、MCP 配置路径及 API Key 环境变量映射。
  - 将守护进程 `PhasorRuntime` 拆解为 6 个高内聚领域服务（工作区文件系统、Git 工作台、设置脱敏与服务商探测、斜杠命令执行器、MCP 桥接脚本、画布流水线编排器）。
- **高频流式输出零冗余重绘**：为 `ComposerBox`、`Sidebar`、`ChatView`、`InspectorPanel` 等 9 个常驻高频组件接入 `useShallow` 与按任务细粒度选择器，大幅降低流式输出时的 CPU 与渲染开销。

### 🐛 问题修复（Fixed）
- **修复桌面安装版升级后版本号误判（`v0.2.1 → vX.Y.Z` 重复提示更新）**：通过 `esbuild` 构建期固化 `PHASOR_BUNDLED_VERSION`、Electron 主进程注入 `PHASOR_APP_VERSION`、`/api/health` 版本校验自动替换旧版后台 Daemon、`app.asar/package.json` 路径解析以及前端自动携带桌面端真实版本号 4 层机制彻底解决；同时支持 Windows 应用内点击安装更新时自动退出系统托盘进程以顺畅完成覆盖升级。
- **后台安全边界与双端原生稳定性加固**：强化本地回环跨域校验、配对码防爆破锁定与常量时间比对、`.git` 及 Windows `GIT~1` 短路径写入拦截、Bot 密钥广播脱敏、iOS 局域网 ATS 配置及双端 WebSocket / 语音朗读生命周期回收。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.2.0-win-x64-setup.exe` | 标准 NSIS 安装程序（内置独立后台 Daemon、离线插件市场目录与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.2.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac |
| **macOS** | `Intel (x64)` | `Phasor-4.2.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac |
| **Linux** | `x64` | `Phasor-4.2.0-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-4.2.0-android.apk` / `.aab` | 永久签名正式版（支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-4.2.0-ios-unsigned.ipa` | 原生 SwiftUI App（支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：已安装旧版的用户升级至 **v4.2.0** 后将自动接管并刷新后台 Daemon 版本，不再重复弹出旧版更新提示；macOS 首次打开如遇未公证提示，请执行 `xattr -cr /Applications/Phasor.app`。
> - **Android**：已安装 v4.0.0 / v4.1.0 正式签名版的用户可直接通过应用内更新横幅一键下载覆盖升级，保留全部配对主机。
> - **iOS**：已添加官方 AltStore / SideStore 源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 的用户可直接一键同步升级至 v4.2.0（Build 6）。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、分享自制插件与多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
