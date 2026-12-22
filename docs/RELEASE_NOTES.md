# Phasor v4.2.1 — 黄金插件生态与主题包、全引擎浏览器/电脑控制对齐、父子主题自动加载与运行时安全加固

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Built-in Golden Plugin Pack, Zero-Code Theme Packs & Third-Party Registry Subscriptions**:
  - **Built-in Golden Plugins (`builtin-plugins.ts`)**: Shipped ready-to-use local plugins (`arch-radar`, `dep-audit`, `pr-guard`, `api-studio`, `dev-digest`) executable via `/api/plugins/:id/invoke` and sandboxed `InspectorPanel` RPC bridge (`phasor-plugin:rpc`), complete with crisp brand icons and workspace read permission enforcement.
  - **Zero-Code Theme Packs**: Added dynamic plugin CSS theme loading (`GET /api/plugins/themes`, `settings.general.activePluginThemeId`) so community themes apply immediately across the porcelain workbench without rebuilding.
  - **Third-Party Plugin Registries & Community Starter Kit**: Added third-party registry subscription management (`/api/plugins/registries`) with anti-spoofing checks, one-click local plugin PR packaging (`POST /api/plugins/:id/package`), GitHub submission/wishlist issue templates, and `marketplace/templates/plugin-starter`.

- **Full Built-in Browser & Computer Control Parity Across All Agents**:
  - **All-Agent Tool Parity**: Aligned **Claude Code** (`--allowedTools`), **Pi CLI** (`phasor-workbench.mjs`), and **DeepSeek Harness / DSH** (`dsh-runner.cjs v0.9.3`) with all **22 built-in browser tools** (`phasor_browser_*`) and **12 computer control tools** (`phasor_computer_*`), matching Antigravity, Codex, Gemini, OpenCode, CodeBuddy, WorkBuddy, OMP, Grok, and custom ACP agents.
  - **Complete Bilingual Device Trace Labels**: Added full Chinese & English labels and parameter formatting in `ExecutionTraceView` and Bot traces for every browser and computer action (`run`, `tabs`, `handoff`, `set_files`, `handle_dialog`, `fetch`, `recipes`, `drag` source→target, hotkey arrays, and HTTP `/api/browser/*` & `/api/computer/*` aliases).

- **Instant Sidebar Context Usage & Automatic Parent-Child Topic Tree Hydration**:
  - **Lightweight `Task.contextSummary`**: `GET /api/tasks`, `GET /api/tasks/:id`, and `task.updated` broadcasts now attach lightweight context usage metadata computed in-memory from runs (without persisting derived fields to `state.json` or hydrating full event trees), so every sidebar session displays accurate context percentage bars immediately on startup while keeping lazy loading and LRU eviction intact.
  - **Full Topic Tree Hydration**: Selecting a parent topic (or spawning new child sub-topics) now automatically hydrates all non-archived members of the parent-child topic tree in parallel.

### 🔧 Changed & Improved
- **Refined Chat Turn Navigator**: Streamlined the side turn navigator into two polished porcelain styles — **Optical Ruler** (`tick-minimap`) and **Numbered Porcelain** (`numbered-badges`) — with clamped hover previews and seamless migration from legacy style settings.

### 🐛 Fixed
- **Critical Runtime Security, ACP Pool & Data Safety Hardening (PR #6)**:
  - Hardened ACP cancellation & pooled session cleanup, tightened approval guards and WebSocket revocation checks, enforced reliable child process-tree termination across adapters, strengthened local secret storage & workspace file viewer guards, and expanded security/adapter regression tests.
- **Dispatched Sub-Topic Banner Status & Error Previews**: Fixed an issue where unhydrated or failed/rate-limited child sub-topics displayed green "Done" badges or "Waiting for output..." in `DispatchedAgentsBanner`; cards now accurately show `Working` / `Rate Limited` / `Failed` / `Cancelled` / `Pending` / `Done` badges along with concise error summaries and loading states.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.2.1-win-x64-setup.exe` | NSIS Installer (bundled standalone daemon, offline marketplace & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.2.1-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs |
| **macOS** | `Intel (x64)` | `Phasor-4.2.1-mac-x64.dmg` / `.zip` | For Intel Macs |
| **Linux** | `x64` | `Phasor-4.2.1-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-4.2.1-android.apk` / `.aab` | Officially signed M3 Expressive app (supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-4.2.1-ios-unsigned.ipa` | Native SwiftUI companion app (AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **内置黄金插件包、零代码主题包与社区插件生态套件**：
  - **开箱即用的内置黄金插件**：内置 `arch-radar`、`dep-audit`、`pr-guard`、`api-studio`、`dev-digest` 等实用插件，支持通过 `/api/plugins/:id/invoke` 与右侧 `InspectorPanel` 沙箱 RPC 桥接交互，并严格校验工作区读取权限。
  - **零代码主题包动态切换**：支持通过插件声明 CSS 变量主题（`GET /api/plugins/themes`），在界面中一键切换并即时生效，无需重新编译。
  - **第三方插件源订阅与社区发布脚手架**：新增第三方插件市场源订阅管理（带防伪校验）、本地插件一键打包发布（`POST /api/plugins/:id/package`）、GitHub 插件提交/心愿单模板及 `marketplace/templates/plugin-starter` 模板工程。

- **全引擎内置浏览器与外部电脑控制能力对齐**：
  - **全部 Agent 工具集拉齐**：为 **Claude Code**（`--allowedTools`）、**Pi CLI**（`phasor-workbench.mjs`）和 **DeepSeek Harness / DSH**（`dsh-runner.cjs v0.9.3`）补齐全部 **22 个内置浏览器工具**（`phasor_browser_*`）与 **12 个电脑控制工具**（`phasor_computer_*`），与 Antigravity、Codex、Gemini、OpenCode、CodeBuddy、WorkBuddy、OMP、Grok 及自定义 ACP Agent 保持完全一致。
  - **完整中英文设备操作轨迹**：补全 `run`、`tabs`、`handoff`、`set_files`、`handle_dialog`、`fetch`、`recipes` 及直接 HTTP 调用路径的图标、中英文动作文案和参数展示（含拖拽起止元素、组合快捷键 `Ctrl+F` 等），英文界面同步生效。

- **侧边栏免点开上下文占用展示与父子主题树自动加载**：
  - **轻量 `Task.contextSummary` 摘要**：`GET /api/tasks`、`GET /api/tasks/:id` 与 `task.updated` 广播实时附带基于内存 `runs` 计算的轻量上下文占用摘要（不污染 `state.json`、不破坏聊天树懒加载与 LRU 内存回收），启动即可在左侧所有会话直接看到准确的上下文百分比进度条。
  - **父子主题树并发预加载**：点开父主题（或动态新建子主题）时自动并发 hydrate 整棵未归档父子主题树，切换和预览不再出现子主题空载。

### 🔧 改动与优化（Changed）
- **侧边对话快捷导航精简打磨**：收敛优化为「光感刻度尺」与「序号瓷感微标」两套瓷白风格，优化悬浮预览边界贴合，旧配置项平滑自动迁移。

### 🐛 问题修复（Fixed）
- **运行时安全、ACP 连接池与数据安全深度加固（PR #6）**：加固 ACP 取消与连接池回收、审批门禁校验、WebSocket 凭证吊销、全适配器子进程树彻底终止、本地密钥存储与工作区文件读取防护，并补充安全与适配器回归测试。
- **修复顶部协作子主题卡片状态与错误摘要误显**：修复未加载或触发异常/限流的协作子主题在顶部 `DispatchedAgentsBanner` 误显示绿色「已完成」或「等待输出...」的问题，现可准确显示「工作中 / 限流 / 异常 / 已取消 / 待开始 / 已完成」状态并提炼可读错误摘要与加载中状态。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.2.1-win-x64-setup.exe` | 标准 NSIS 安装程序（内置独立后台 Daemon、离线插件市场目录与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.2.1-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac |
| **macOS** | `Intel (x64)` | `Phasor-4.2.1-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac |
| **Linux** | `x64` | `Phasor-4.2.1-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-4.2.1-android.apk` / `.aab` | 永久签名正式版（支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-4.2.1-ios-unsigned.ipa` | 原生 SwiftUI App（支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：支持在应用内通过顶部更新徽章一键升级至 **v4.2.1**；macOS 首次打开如遇未公证提示，请执行 `xattr -cr /Applications/Phasor.app`。
> - **Android**：已安装 v4.0.0+ 正式签名版的用户可直接通过应用内更新横幅一键覆盖升级（Build 7），保留全部已配对主机。
> - **iOS**：已添加官方 AltStore / SideStore 源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 的用户可直接一键同步升级至 v4.2.1（Build 7）。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、分享自制插件与多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
