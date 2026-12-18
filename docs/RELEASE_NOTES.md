# Phasor v4.0.0 — 全端远程协同、原生 Android / iOS 客户端与多助手 Bot 编排引擎

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Major Highlights

- **Phone-to-Desktop Live Remote Collaboration & Zero-Config HTTPS Tunneling**:
  - View live desktop task streams, approve tool permissions, answer HITL clarification questions, switch Agents/models, and dispatch new desktop tasks directly from your phone — while all Agents, Git worktrees, and local tools execute securely on your desktop host.
  - Added one-click **Cloudflare Quick/Named HTTPS Tunnel** (with proxy-aware automatic `cloudflared` installation, mirror fallbacks, and proxy-assisted Quick Tunnel provisioning) alongside **Tailscale Serve HTTPS** and hot-switchable **LAN Direct Access** (`0.0.0.0:4318`) with zero daemon restart.
  - Added short-lived 6-digit QR Pairing Codes (`POST /api/auth/pair/exchange`), persistent per-device revocation, HttpOnly cookie sessions, and one-time WebSocket tickets (`/api/auth/ws-ticket`) in `@phasor/client-sdk` and `@phasor/daemon`.

- **Conversation-First Mobile Web & PWA Redesign**:
  - Introduced a dedicated porcelain App-first mobile experience (`< 768px`) with a clean 3-tab Home (`Tasks / Assistant / More`), tucking desktop Kanban Board and Spatial Canvas into `More → Desktop Views` while keeping desktop (`>= 768px`) 100% unchanged.
  - Replaced cramped multi-row mobile toolbars with a single-row centered header (displaying official multi-color Agent & LLM brand icons), conditional single-row collaborative sub-topic strip with one-tap `Merge`, collapsible thinking/tool execution traces, full-screen inline delegation follow-up drawer, single-row floating capsule composer, and a sleek **Quick Control & Workbench Bottom Sheet** (`Files / Git / Process Tree / Terminal` + Agent/Model/Account/Permission/Effort pickers).
  - Simplified mobile task creation into a 3-second Quick Create flow with collapsible advanced settings, full PWA `manifest.webmanifest`, and iOS Safari zoom-free `16px` input sizing.

- **Native Android (Jetpack Compose · Material 3 Expressive) & Native iOS (SwiftUI · Apple HIG / Liquid Glass) Companion Apps**:
  - Built native Kotlin + Jetpack Compose M3 Expressive Android app (`apps/mobile/android`) and native SwiftUI iOS app (`apps/mobile/ios`) featuring encrypted host vaults (Android Keystore / iOS Keychain), biometric Face ID / Fingerprint unlock, native QR pairing scanner, and Home Screen Widgets.
  - Embedded all 10 official multi-color Agent & LLM brand logos (Antigravity, Claude, Codex/OpenAI, Gemini, DeepSeek, Kimi, Qwen, GLM, CodeBuddy, Pi) plus platform-native process icons (M3 circular tonal icons on Android; SF Symbols hierarchical dual-tone rounded badges on iOS).
  - Full mobile parity for inline delegation detail & specialist follow-up (`POST /api/runs/:runId/follow-up`), collaborative sub-topic spawning & merging back to parent, collapsible process traces, live Diff viewer, and real-time Agent/Model/Mode switching.

- **Multi-Bot Fleet, Collaborative Group Engine & Collapsible Desktop Workbench**:
  - Overhauled the Personal Assistant into a multi-Bot fleet and collaborative Bot-Group execution engine with structured tool/thinking message traces, inbox approvals, and event-driven automation hooks.
  - Redesigned the desktop sidebar tabs, Bot workspace, and collapsible right-hand Inspector drawer for cleaner focus.

### 🐛 Fixed
- Fixed proxy-environment `cloudflared` downloads and Quick Tunnel registration timeouts on Windows and restricted networks.
- Fixed mobile viewport overlapping Dynamic Island pill (`DanmakuOverlay`), horizontal overflows, and Biome lint checks across the monorepo.
- Normalized `ApprovalOption` (`optionId`) and `EventNode.meta` decoding across native Android and iOS clients.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.0.0-win-x64-setup.exe` | NSIS Installer (bundled standalone daemon & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.0.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs |
| **macOS** | `Intel (x64)` | `Phasor-4.0.0-mac-x64.dmg` / `.zip` | For Intel Macs |
| **Linux** | `x64` | `Phasor-4.0.0-linux-x64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Universal APK` | `Phasor-4.0.0-android.apk` | Native Jetpack Compose M3 Expressive companion app |
| **iOS** | `Unsigned IPA` | `Phasor-4.0.0-ios-unsigned.ipa` | Native SwiftUI Liquid Glass app (install via AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 核心大版本特性

- **手机与桌面端实时协同 + 免配置外网 HTTPS 穿透**：
  - 在手机上随时查看桌面端所有任务会话、实时审批工具权限、回复交互式澄清提问（HITL）、切换主力 Agent/大模型并直接新建任务——所有 Agent、Git Worktree 与本地代码工具均在你的桌面主机安全执行。
  - 新增一键安装与启动 **Cloudflare 临时/固定 HTTPS 隧道**（内置代理感知自动安装、多镜像兜底与代理辅助快速建隧）、**Tailscale Serve HTTPS** 以及免重启热切换 **局域网直连**（`0.0.0.0:4318`）。
  - 在 `@phasor/daemon` 与 `@phasor/client-sdk` 实现 6 位一次性扫码配对码、多设备独立会话吊销、HttpOnly Cookie 鉴权与一次性 WebSocket 票据（`/api/auth/ws-ticket`）。

- **移动端网页 / PWA 全面重构（方案 A · 光学极简对话优先）**：
  - 为 `< 768px` 手机视口打造独立瓷白 App 首页（单行 `Phasor · 桌面在线` 顶栏、搜索与状态胶囊、带官方多色品牌图标的任务卡与协作子主题数、3 Tab 底部导航 `任务 / 助手 / 更多`），桌面看板与无限画布收进 `更多 → 桌面视图`，桌面大屏体验保持 100% 不变。
  - 彻底移除手机会话页拥挤的桌面顶栏、底部 5 Tab 栏与遮挡顶部的黑色灵动岛；升级为单行居中顶栏（官方 Agent + 大模型图标、子主题 `合并` 按钮）、条件单行协作子主题切换条、折叠思考与过程树、全屏内联委派专家追问抽屉、单行悬浮胶囊输入栏及《快捷控制与工坊》底部面板（`文件 / Git / 过程树 / 终端` + 模型/账号/权限/思考强度切换）。
  - 手机新建任务精简为 3 秒极速创建（高级设置默认折叠），补齐 PWA `manifest.webmanifest` 与防 iOS Safari 自动放大适配。

- **全新原生 Android & iOS 移动端 App**：
  - 全新构建 **Android 原生客户端**（Kotlin + Jetpack Compose · Material 3 Expressive）与 **iOS 原生客户端**（SwiftUI · Apple HIG / Liquid Glass），内置硬件级安全密钥库（Android Keystore / iOS Keychain）、Face ID / 指纹应用锁、原生相机扫码配对与桌面状态小组件。
  - 完整保留 10 款官方多色 Agent 与大模型图标（Antigravity、Claude、Codex/OpenAI、Gemini、DeepSeek、Kimi、Qwen、GLM、CodeBuddy、Pi），并为双系统定制原生过程图标（Android M3 圆形 Tonal 图标 / iOS SF Symbols 分层双色圆角徽标）。
  - 原生完整支持内联委派卡片与专家追问、协作子主题创建与一键合并回主控、折叠过程树、代码 Diff 检视与实时切换 Agent/模型/执行权限。

- **多助手 Bot 编排引擎与可折叠桌面工坊**：
  - 个人助手全面升级为多 Bot 舰队与多助手协作群组执行引擎，支持结构化过程轨迹、收件箱审批与事件驱动自动化。
  - 重构桌面端侧边栏导航、Bot 专属工作台与可折叠右侧工坊抽屉，大屏交互更专注清爽。

### 🐛 问题修复（Fixed）
- 修复 Windows 及代理网络下 `cloudflared` 一键安装失败与 Quick Tunnel 建隧超时问题。
- 修复移动端灵动岛浮窗遮挡顶栏、横向溢出及 Biome 静态检查告警。
- 统一修复 Android / iOS 原生客户端对审批选项（`optionId`）与事件元信息（`meta`）的协议反序列化兼容。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.0.0-win-x64-setup.exe` | 标准 NSIS 安装程序（内置独立后台 Daemon 与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.0.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac |
| **macOS** | `Intel (x64)` | `Phasor-4.0.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac |
| **Linux** | `x64` | `Phasor-4.0.0-linux-x64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `通用 APK` | `Phasor-4.0.0-android.apk` | 原生 Jetpack Compose M3 伴侣 App（可直接安装至安卓手机） |
| **iOS** | `未签名 IPA` | `Phasor-4.0.0-ios-unsigned.ipa` | 原生 SwiftUI 液态玻璃 App（支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装提示**：
> - **macOS**：当前版本暂未进行 Apple 公证，首次打开如提示「无法验证开发者 / 已损坏」，请在终端执行 `xattr -cr /Applications/Phasor.app` 后正常打开。
> - **Linux AppImage**：执行 `chmod +x Phasor-*.AppImage` 后双击或命令行运行。
> - **Android APK**：直接传至手机并允许安装未知来源应用即可；如需扫码配对请确保桌面端已升级至 v4.0.0。
> - **iOS IPA**：可通过 AltStore / SideStore / Sideloadly 或 macOS Xcode 签名安装；也可直接用 Safari 打开桌面端远程链接并「添加到主屏幕」作为 PWA 使用。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、交流多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
