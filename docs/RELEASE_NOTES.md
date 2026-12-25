# Phasor v4.4.0 — 桌面浮窗与灵动 Bot (Mini HUD)、Pi CLI OAuth 交互登录修复、全局认证弹窗与设置中心体验全面加固

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Desktop Floating Mini HUD & Living Bots (`MiniHudWindowApp` + `MiniHudTab`)**:
  - **12 Bespoke Living Bots & 8 Curated Form Factors**: Dock Phasor on any of the 4 screen edges with 8 switchable floating form factors (`Edge Capsule`, `Dynamic Island`, `Desk Pet Strip`, `Magnetic Dial`, `Orbit Cluster`, `Mercury Drop`, `Fanned Deck`, and `Flip Placard`), complete with live visual previews in Settings (`MiniHudTab`).
  - **Multi-Agent Collaboration Theater, Sub-Topic Merge & Agent Chatroom Chime-In**: Monitor live inline delegations, inspect & merge collaborative sub-topics back to main, reply to approval/HITL prompts in place, chime directly into Agent Chatrooms from the floating card, and glide smoothly into the main window session or chatroom with soft opacity fade-in.
  - **Live Activity Toasts**: Real-time desktop activity bubbles for running tasks, delegation handoffs, approvals, completions, and chatroom updates.

- **Porcelain Sky-Blue Action Theme Polish**:
  - Unified primary action buttons across Browser Workbench, Composer, Git Workbench, PR/CI Status Strip, and Sidebar into Phasor's cohesive porcelain sky-blue styling.

### 🐛 Fixed

- **Pi CLI Interactive OAuth Login (`packages/adapters`)**:
  - Added an interactive TTY preload shim (`phasor-tty-shim.cjs`) when launching `pi auth login` so browser OAuth and device-code sign-in succeed headlessly across Windows, macOS, and Linux instead of failing with `requires an interactive terminal` (`exit code 1`).
  - Filtered informational/terms links from OAuth URL detection so secondary pages (such as terms-of-service links) never overwrite the real OAuth sign-in URL; aligned Pi OAuth presets with Pi 1.10+ providers (`google-ai-ultra`, `openai-codex`, `anthropic`, `github-copilot`, `kimi-coding`, `openrouter`, `xai`) and surfaced real stderr details on failure.

- **Global `AgentAuthModal`, Chat Re-Login & Settings Center Interaction Fixes**:
  - Mounted `AgentAuthModal` independently at top-level in `App.tsx` so clicking **Re-authenticate** on chat auth-expired cards immediately opens login with the active profile and matched OAuth channel pre-selected, and never leaves a stale login modal popping up when opening Settings later.
  - Auto-dismiss Settings and blocking overlays when jumping to a session or Agent Chatroom from the Mini HUD floating widget, `Ctrl+K` Command Palette, or Danmaku notifications.
  - Hardened Settings Center UX: capture-phase `Esc` isolation for all nested sub-modals (`AgentAuthModal`, `CustomAcpAgentModal`, `SKILL.md` preview, Plugin Detail/Publish modals), `onMouseDown` backdrop dismissal to prevent accidental close while drag-selecting text, bilingual keyword search with clear button & empty state, `Ctrl+,` toggle, instant quota reset refresh, and live account refresh on any agent OAuth completion.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.4.0-win-x64-setup.exe` | NSIS Installer (SignPath signed, bundled standalone daemon, offline marketplace & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.4.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs (includes Universal arm64 + x64 native helpers) |
| **macOS** | `Intel (x64)` | `Phasor-4.4.0-mac-x64.dmg` / `.zip` | For Intel Macs (includes Universal arm64 + x64 native helpers) |
| **Linux** | `x64` | `Phasor-4.4.0-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-4.4.0-android.apk` / `.aab` | Officially signed M3 Expressive app (Build 9, supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-4.4.0-ios-unsigned.ipa` | Native SwiftUI companion app (Build 9, AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **桌面浮窗与灵动 Bot（Mini HUD，`MiniHudWindowApp` + `MiniHudTab`）**：
  - **12 款品牌灵动 Bot 与 8 款精选桌面形态**：支持最小化或常驻贴边停靠（上下左右四边自适应），提供 `Edge Capsule`、`Dynamic Island`、`Desk Pet Strip`、`Magnetic Dial`、`Orbit Cluster`、`Mercury Drop`、`Fanned Deck`、`Flip Placard` 共 8 款实时可切换形态，并在设置中心提供实时可视化预览卡片。
  - **多 Agent 协作剧场、子主题一键合并与聊天室插话**：在浮窗展开卡片中可直接查看内联委派与协同子主题进度、一键合并子主题回主线、原地处理审批与追问、向 Agent 聊天室直接插话，并支持丝滑淡入直达主窗对应会话或聊天室。
  - **实时桌面活动气泡**：执行中、内联委派、待审批、已完成与聊天室动态即时轻提示，点击一键定位。

- **白瓷晴蓝主按钮视觉统一**：
  - 将浏览器工作台、对话输入框、Git 工作台、PR/CI 状态条与侧边栏主操作按钮统一升级为轻盈通透的白瓷晴蓝色系。

### 🐛 问题修复（Fixed）

- **修复 Pi CLI 浏览器 OAuth 登录失败（`pi exited with code 1`）**：
  - 启动 `pi auth login` 时自动注入交互式 TTY 预加载垫片（`phasor-tty-shim.cjs`），解决非终端管道下报 `requires an interactive terminal` 导致登录直接退出的问题（跨 Windows / macOS / Linux）。
  - 过滤 OAuth URL 捕获中的服务条款/隐私/帮助等无关链接并锁定首个有效授权链接，防止 Google OAuth 登录页被条款链接覆盖；对齐 Pi 1.10+ 真实 OAuth 渠道列表并在异常退出时透传真实报错信息。

- **修复全局登录弹窗、聊天「重新登录账号」与设置中心交互缺陷**：
  - 将 `AgentAuthModal` 移至应用顶层独立挂载，在聊天流错误卡片点击「重新登录账号」即可直接弹出登录框（自动关联当前账号并预选对应 OAuth 渠道），彻底消除关闭后再次打开设置中心时自动弹出残留登录页的问题。
  - 从桌面悬浮球（Mini HUD）、`Ctrl+K` 命令面板或弹幕跳转至指定会话 / Agent 聊天室时，自动收起设置中心与全屏弹窗，直接展示目标会话。
  - 全面加固设置中心交互：为所有子弹窗补齐捕获阶段 `Esc` 隔离与防拖选误关的 `onMouseDown` 遮罩判定；增强左侧设置项中英文/别名搜索与一键清空；支持 `Ctrl+,` 开关切换设置；修复账号「重置」刷新与任意 Agent OAuth 登录完成后自动同步状态。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.4.0-win-x64-setup.exe` | 标准 NSIS 安装程序（SignPath 正式代码签名，内置独立后台 Daemon、离线插件市场目录与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.4.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac（内置 arm64 + x64 Universal 原生助手） |
| **macOS** | `Intel (x64)` | `Phasor-4.4.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac（内置 arm64 + x64 Universal 原生助手） |
| **Linux** | `x64` | `Phasor-4.4.0-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-4.4.0-android.apk` / `.aab` | 永久签名正式版（Build 9，支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-4.4.0-ios-unsigned.ipa` | 原生 SwiftUI App（Build 9，支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：支持在应用内通过顶部更新徽章一键升级至 **v4.4.0**；macOS 首次打开如遇未公证提示，请执行 `xattr -cr /Applications/Phasor.app`。
> - **Android**：已安装 v4.0.0+ 正式签名版的用户可直接通过应用内更新横幅一键覆盖升级（Build 9），保留全部已配对主机。
> - **iOS**：已添加官方 AltStore / SideStore 源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 的用户可直接一键同步升级至 v4.4.0（Build 9）。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、分享自制插件与多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
