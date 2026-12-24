# Phasor v4.3.0 — Browser v7 实时监控与配方录制、Agent Arena 并行擂台、一键提 PR 与 CI 自动修复、命令面板及移动端 HUD 同步

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Browser v7 Engine, Live Activity HUD & Timeline Recipe Capture/Replay (PR #7)**:
  - **Upgraded Desktop CDP Engine**: Added multi-button clicks, clipboard read/write, live network request logs, device/viewport emulation, Set-of-Marks (SoM) annotated screenshots, and PDF export.
  - **Live Browser Activity HUD, Subagent Delegation & Origin Guardrails**: Added a real-time Browser Activity HUD with instant stop & origin approval controls, a step-by-step Browser Timeline drawer, dedicated browser subagent delegation settings, and v7 MCP browser tools.
  - **Timeline Recipe Capture & Replay**: Capture browser timeline runs into reusable local recipes and replay deterministic web workflows with a single click.

- **Agent Arena — Parallel Multi-Agent Worktree Comparison (PR #9)**:
  - Dispatch the same task simultaneously across multiple coding agents in isolated Git worktrees, compare diffs, execution metrics, and test outcomes side-by-side inside `ArenaModal`, and adopt the winning branch into your workspace with one click.

- **One-Click PR Creation & Live CI Auto-Fix Loop (PR #10)**:
  - Added `PrCiStatusStrip` and daemon `pr-ci-service` for one-click GitHub Pull Request creation directly from your task worktree, real-time GitHub Actions CI status tracking, and an automated CI failure diagnosis & repair loop, backed by worktree fallback guards.

- **Studio Porcelain Theme Pack, `Ctrl+K` Command Palette & Cross-Session Search (PR #8)**:
  - Added a global `Ctrl+K` / `Cmd+K` Command Palette (`CommandPaletteModal`) for instant action launching and cross-session search across tasks and history, alongside the new **Studio Porcelain** theme pack in the built-in plugin catalog.

- **Mobile Companion Browser HUD Sync on Android & iOS (PR #11)**:
  - Synced live Browser Activity HUD status, remote emergency stop controls, and origin approval prompts across both native **Android (Kotlin / Compose)** and **iOS (SwiftUI)** companion apps so you can supervise and approve browser actions from your phone.

### 🐛 Fixed
- **v4.3.0 Runtime Stability & Live Merge Races (PR #7)**:
  - Hardened WebSocket reconnection/replay, store live-merge consistency (`store-live-merge.test.ts`), SQLite/JSON storage durability, and worktree creation edge cases with expanded unit and integration tests across `core`, `client-sdk`, `daemon`, `web`, `android`, and `ios`.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.3.0-win-x64-setup.exe` | NSIS Installer (bundled standalone daemon, offline marketplace & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.3.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs |
| **macOS** | `Intel (x64)` | `Phasor-4.3.0-mac-x64.dmg` / `.zip` | For Intel Macs |
| **Linux** | `x64` | `Phasor-4.3.0-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-4.3.0-android.apk` / `.aab` | Officially signed M3 Expressive app (supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-4.3.0-ios-unsigned.ipa` | Native SwiftUI companion app (AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **内置浏览器 v7、实时活动 HUD 与时间轴配方录制回放（PR #7）**：
  - **桌面端 CDP 引擎全面升级**：新增多键点击、剪贴板读写、实时网络请求日志、设备视口模拟、Set-of-Marks (SoM) 标注截图与 PDF 导出。
  - **Browser Activity HUD、子代理派发与域名护栏**：新增实时浏览器活动浮窗（支持一键紧急急停与跨域授权审批）、可追溯时间轴抽屉、独立浏览器子代理配置及全套 v7 MCP 浏览器工具。
  - **时间轴配方（Recipe）录制与回放**：支持将浏览器操作时间轴一键沉淀为可复用配方，随时确定性回放。

- **Agent Arena — 多智能体并行 Worktree 方案擂台（PR #9）**：
  - 支持将同一任务同时派发给多个不同 Agent 在隔离 Git Worktree 中并行实现，在 `ArenaModal` 中同屏对比各方案的代码 Diff、测试结果与耗时，并一键采纳合并胜出分支。

- **一键提 PR 与实时 CI 自动修复闭环（PR #10）**：
  - 在工作台 Git 面板集成 `PrCiStatusStrip` 与后台 `pr-ci-service`，支持从当前任务分支一键创建 GitHub PR、实时追踪 CI 流水线状态，并在构建失败时自动拉取报错日志驱动 Agent 闭环修复，同时增强 Worktree 异常兜底保护。

- **Studio Porcelain 主题包、`Ctrl+K` 全局命令面板与跨会话搜索（PR #8）**：
  - 新增 `Ctrl+K` / `Cmd+K` 全局命令面板（`CommandPaletteModal`），支持毫秒级指令直达与跨会话内容检索；同步内置全新 **Studio Porcelain** 主题配色包。

- **Android 与 iOS 移动端同步 Browser HUD 状态、远程急停与域名审批（PR #11）**：
  - 原生 Android（Kotlin / Compose）与 iOS（SwiftUI）双端同步接入实时浏览器活动 HUD、一键远程急停以及跨域访问审批卡片，手机端也能实时监管与放行桌面端浏览器操作。

### 🐛 问题修复（Fixed）
- **v4.3.0 稳定性与竞态修复（PR #7）**：修复 WebSocket 断线重连、前端状态实时合并竞态（`store-live-merge.test.ts`）、本地存储持久化及 Worktree 边界异常，并补齐 `core`、`client-sdk`、`daemon`、`web`、`android` 与 `ios` 回归单测。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.3.0-win-x64-setup.exe` | 标准 NSIS 安装程序（内置独立后台 Daemon、离线插件市场目录与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.3.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac |
| **macOS** | `Intel (x64)` | `Phasor-4.3.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac |
| **Linux** | `x64` | `Phasor-4.3.0-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-4.3.0-android.apk` / `.aab` | 永久签名正式版（支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-4.3.0-ios-unsigned.ipa` | 原生 SwiftUI App（支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：支持在应用内通过顶部更新徽章一键升级至 **v4.3.0**；macOS 首次打开如遇未公证提示，请执行 `xattr -cr /Applications/Phasor.app`。
> - **Android**：已安装 v4.0.0+ 正式签名版的用户可直接通过应用内更新横幅一键覆盖升级（Build 8），保留全部已配对主机。
> - **iOS**：已添加官方 AltStore / SideStore 源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 的用户可直接一键同步升级至 v4.3.0（Build 8）。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、分享自制插件与多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
