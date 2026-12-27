# Phasor v4.6.0 — 桌面浮窗瓷感灵宠与常驻休眠默认回归、Electron 34 SQLite 兜底与全链路 36 项安全可靠性加固

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Electron 34 (Node 20) SQLite Fallback for DB Lens (`apps/daemon`)**:
  - Added an automatic `sqlite3` CLI read-only fallback (`-readonly -json` with single-statement `SELECT / WITH / EXPLAIN` guard) whenever `node:sqlite` is unavailable under Electron's Node 20 runtime, ensuring zero-config **DB Lens** inspection works consistently across both standalone Node 22 daemons and packaged Electron desktop builds.
- **One-Time Mini HUD Preference Migration & Persistent Defaults (`@phasor/protocol`, `@phasor/core`)**:
  - Introduced versioned default migrations (`artStyleDefaultVersion` & `idleDisplayDefaultVersion`) so existing users seamlessly upgrade to **Porcelain Critter** mascots and **Breathing Standby** idle behavior once, while permanently preserving every explicit manual style choice afterward.
- **Dedicated Desktop Agent Hub Showcase Documentation (`README.md`, `README.zh-CN.md`)**:
  - Promoted the **Desktop Floating Agent Hub** (**Desk Pet Strip** & **Edge Capsule**) to the top of both bilingual READMEs with crisp 2x Retina showcase graphics ahead of Inline Delegation and Collaborative Sub-Topics.

### 🐛 Fixed

- **Security & Sandbox Hardening (Daemon, Desktop & Web)**:
  - **Eliminated SVG mXSS in Brand Icons (`AgentBrandIcon.tsx`)**: Replaced regex-based SVG filtering with strict `DOMParser` allowlist sanitization (stripping dangerous elements, event attributes, and `javascript:` / unsafe `href` URIs).
  - **Hardened Electron CDP & Remote Origins (`apps/desktop`, `apps/daemon`)**: Guarded desktop CDP IPC helpers strictly behind localhost/allowlist checks, enforced explicit browser origin approvals, blocked plugin registry SSRF/private-network fetches, tightened plugin sandbox permissions, and prevented shell/path-traversal escapes across MCP, Git, and Bot file operations.
  - **Hardened Mini-HUD & Canvas Persistence (`apps/web`)**: Fixed Mini-HUD window lifecycle leaks, multi-monitor drag bounds, Canvas board persistence races, and event listener cleanups.
- **Adapter Transports, Auth Isolation & Lifecycle Reliability (`@phasor/adapters`)**:
  - Isolated **Claude Code** subagent trace correlation and prevented cross-turn event leakage.
  - Fixed **Gemini** OAuth session persistence and multi-account credential slot isolation (`~/.phasor/accounts/<agentId>/<profileId>`).
  - Hardened ACP stdio pool error recovery, process-tree cleanup, and OpenAI Responses bridge tool-schema normalization.
- **Protocol, Core Storage & Git Worktree Integrity (`@phasor/protocol`, `@phasor/core`)**:
  - Preserved handover notes across restarts, safeguarded MCP subprocess environment forwarding (`NO_PROXY` localhost bypass), fixed staged Git diff filename parsing, and guaranteed Bot group & worktree cleanup without leaking orphaned branches.

### ⚡ Changed & Improved

- **Restored Porcelain Critter Vector Mascots & Breathing Standby as Default (`MiniHudSettingsSchema`, `MiniHudTab`, `MiniHudDetailCard`)**:
  - Restored **Porcelain Critter (`vector`)** as the default Agent Hub art style and placed it first in Settings and the expanded Detail Card (while keeping **Brand Glyph**, **Crisp Pixel**, and **Official Logo** selectable anytime).
  - Switched default `idleDisplay` from `'logo'` to **`'sleeping-bot'` (Breathing Standby)** so idle agents perched on your taskbar or docked in the Edge Capsule remain as living breathing mascots instead of reverting to static brand logos.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.6.0-win-x64-setup.exe` | NSIS Installer (SignPath signed, bundled standalone daemon, 17 verified marketplace plugins & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.6.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs (includes Universal arm64 + x64 native helpers) |
| **macOS** | `Intel (x64)` | `Phasor-4.6.0-mac-x64.dmg` / `.zip` | For Intel Macs (includes Universal arm64 + x64 native helpers) |
| **Linux** | `x64` | `Phasor-4.6.0-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-4.6.0-android.apk` / `.aab` | Officially signed M3 Expressive app (Build 11, supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-4.6.0-ios-unsigned.ipa` | Native SwiftUI companion app (Build 11, AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **Electron 34（Node 20）SQLite 只读兜底兼容（`DB Lens` 插件）**：
  - 当打包版桌面端运行在 Electron 34（内置 Node 20，无 `node:sqlite`）环境时，自动回退至只读 `sqlite3` CLI 引擎（严格限定单条 `SELECT / WITH / EXPLAIN` 语句），确保内置 **DB Lens** 数据库透视窗在源码开发与正式桌面安装包下同样开箱即用。
- **桌面浮窗默认配置一次性版本迁移（`@phasor/protocol` + `@phasor/core`）**：
  - 引入 `artStyleDefaultVersion` 与 `idleDisplayDefaultVersion` 版本标记，存量用户升级重启后自动恢复「**瓷感灵宠**」与「**常驻呼吸休眠态**」，且后续任何手动切换的画风与闲置偏好都会永久保留不被覆盖。
- **双语 README 首页新增「桌面浮窗 Agent Hub」专属展示**：
  - 将 **任务栏桌宠** 与 **边缘胶囊** 置顶至中英双语首页最前方，配以 2x 高清瓷感灵宠实景展示图，直观呈现零切窗拖拽派单、环形额度与原地审批体验。

### 🐛 问题修复（Fixed）

- **全链路安全与沙箱加固（Daemon / Desktop / Web）**：
  - **彻底消除品牌图标 SVG mXSS 风险（`AgentBrandIcon.tsx`）**：以严格 `DOMParser` 白名单清洗替代正则过滤，彻底拦截恶意标签、事件属性及危险协议链接。
  - **加固桌面 CDP IPC、插件沙箱与路径安全**：为 Electron 桌面端 CDP 能力增加严格权限与来源校验，补齐插件市场 SSRF / 内网拦截与沙箱限制，修复 MCP、Git 与 Bot 模块中的边界路径校验和状态竞态。
  - **修复桌面浮窗与画布持久化泄漏**：修复 Mini HUD 多屏边界与窗口生命周期泄漏、Canvas 编排画布并发落盘及事件监听器清理问题。
- **引擎适配、认证隔离与生命周期修复（`@phasor/adapters`）**：
  - 修复 **Claude Code** 子智能体链路隔离问题，防止跨轮次事件串扰；修复 **Gemini** OAuth 持久登录与多账号隔离槽位（`~/.phasor/accounts/<agentId>/<profileId>`）。
  - 加固 ACP stdio 连接池异常恢复、子进程树终止清理，以及 OpenAI Responses 桥接器的分组工具 Schema 兼容转发。
- **协议层、本地存储与 Git Worktree 稳定性修复（`@phasor/protocol` + `@phasor/core`）**：
  - 保留跨重启交接摘要（Handover Notes），修复 MCP 子进程 `NO_PROXY` 本地回环绕过，修复暂存区 Git Diff 文件名截断问题，并确保 Bot 群组与 Worktree 删除时彻底清理关联资源。

### ⚡ 改动与优化（Changed）

- **恢复「瓷感灵宠」矢量形象与「常驻呼吸休眠态」为默认体验（`MiniHudSettingsSchema` + `MiniHudTab` + `MiniHudDetailCard`）**：
  - 将桌面浮窗默认画风从圆框线稿徽章恢复为经典 **瓷感灵宠（`vector`）** 矢量伙伴，并在设置页与浮窗快捷卡片中置顶展示（仍保留 **灵动徽章 / 精致像素 / 仅官方 Logo** 随时切换）。
  - 将闲置态默认展示方式（`idleDisplay`）由静态原 Logo 调整为 **常驻呼吸休眠态（`sleeping-bot`）**，闲置停驻在任务栏或边缘胶囊的 Agent 也会持续展示专属打盹呼吸动作（蓝发鲸鱼娘抱玩偶、Claude 蟹收钳、小猫揣手等），有任务即刻苏醒，彻底告别桌面浮窗「全变回静态原 Logo」的割裂感。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.6.0-win-x64-setup.exe` | 标准 NSIS 安装程序（SignPath 正式代码签名，内置独立后台 Daemon、17 款官方验证插件与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.6.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac（内置 arm64 + x64 Universal 原生助手） |
| **macOS** | `Intel (x64)` | `Phasor-4.6.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac（内置 arm64 + x64 Universal 原生助手） |
| **Linux** | `x64` | `Phasor-4.6.0-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-4.6.0-android.apk` / `.aab` | 永久签名正式版（Build 11，支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-4.6.0-ios-unsigned.ipa` | 原生 SwiftUI App（Build 11，支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：支持在应用内通过顶部更新徽章一键升级至 **v4.6.0**；macOS 首次打开如遇未公证提示，请执行 `xattr -cr /Applications/Phasor.app`。
> - **Android**：已安装 v4.0.0+ 正式签名版的用户可直接通过应用内更新横幅一键覆盖升级（Build 11），保留全部已配对主机。
> - **iOS**：已添加官方 AltStore / SideStore 源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 的用户可直接一键同步升级至 v4.6.0（Build 11）。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、分享自制插件与多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
