# Phasor v3.0.0 — 极简瓷白工作台 3.0、全链路内存性能优化与 Grok / WorkBuddy 深度协同

> **[中文发布说明](#中文发布说明)** | **[English Release Notes](#english-release-notes)**

---

## 中文发布说明

### ✨ 新增（Added）
- **极简瓷白视觉体系 3.0 与按需右侧检视区**：
  - 全面重构全局外框为内嵌圆角画布，收敛顶栏、底栏、看板卡片与设置中心导航的色彩噪点与视觉层级；精修聊天页二级 Header、空状态首页与悬浮一体化输入框。
  - 右侧「文件 / Git / 过程树 / 浏览器 / 终端」面板改为**默认收起、按需呼出**，仅在触发内置浏览器任务或点击会话内文件链接时自动展开，让多 Agent 对话与编排视图更专注清爽。
- **Grok 原生 ACP 智能体与官方额度重置卡**：
  - 完整接入 xAI **Grok** 原生 ACP 引擎，支持动态模型与推理深度映射、官方登录与服务商分发、原生斜杠命令及跨引擎委派协作。
  - 新增官方额度重置卡兑换与状态展示能力。
- **首次启动引导与左下角快捷菜单**：新增首启工作台引导流程与左下角快捷入口菜单，优化新用户上手体验。
- **应用内更新弹窗排版升级**：重构 `AppUpdateModal` 更新说明解析与展示样式，支持更清晰的中英双语分组呈现。
- **GNU GPL-3.0 开源协议**：正式添加 `LICENSE`（GNU GPL-3.0）。

### 🐛 修复（Fixed）
- **修复 Grok 内联委派与子主题过程不显示**：支持解包 Grok ACP 的 `use_tool` 包装格式（`tool_name` + `tool_input`），在执行过程中准确渲染「委派智能体」与「委派 Agent 建子主题」步骤，并过滤重复的原生子代理卡片。
- **修复重启后 WorkBuddy 会话与账号被改写为 CodeBuddy**：移除 `PhasorStore` 启动初始化中的遗留迁移逻辑并补齐独立 `profile-workbuddy-main` 配置，确保重启后 WorkBuddy 任务、`sessionIds`、账号与服务商分发目标完整保留。
- **补齐 WorkBuddy 与 Grok 全仓生态注册**：补齐 MCP 工具枚举、跨引擎委派白名单与别名归一化、原生 `/compact`、本地 Skills/MCP 自动发现与一键同步、Bot 意图路由及轮次导航配色。
- **修复跨引擎委派与原生子代理边界混淆**：严格隔离 Phasor 跨引擎编排与原生内部子代理追踪，并支持 OMP 批量任务全量展开。

### ⚡ 改动与优化（Changed）
- **全链路内存占用与性能大幅优化**：
  - **前端渲染与状态层**：文件树与非画布态卡片改为按需懒加载；引入非活跃任务载荷 LRU 自动回收（保护当前任务树、运行中任务与画布可见项）；为文件预览与 Shiki 语法高亮 AST 缓存增加条目与字符总量上限；拆出富媒体组件与 `katex.css` 懒加载；为历史对话轮次启用 `content-visibility: auto` 视口裁剪。
  - **守护进程与核心存储层**：移除 `state.json` 保存时的全量 `structuredClone` 深拷贝，引入密文缓存与 60ms 防抖合并落盘；为 JSONL 事件树增加内存 LRU 缓存；新增轻量 `git status --porcelain` 变更检测替代高频全量 `git diff`，并为工作区文件列表与 Worktree 列表加入缓存与路径去重；减少资源监控采样中的无效进程对象分配。
  - **桌面端渲染进程回收**：窗口最小化隐藏到系统托盘闲置 60 秒且无活跃内置浏览器 `<webview>` 时自动销毁隐藏窗口释放渲染进程与 GPU 内存，点击托盘或通知唤醒时秒级防重入恢复。

---

### 📦 多平台安装包下载
| 平台 | 架构 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-3.0.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac |
| **macOS** | `Intel (x64)` | `Phasor-3.0.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac |
| **Windows** | `x64` | `Phasor-3.0.0-win-x64-setup.exe` | 标准 NSIS 安装程序（内置独立后台 Daemon 与原生辅助工具） |
| **Linux** | `x64` | `Phasor-3.0.0-linux-x64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |

> **安装提示**：
> - **macOS**：当前版本暂未进行 Apple 公证，首次打开如提示「无法验证开发者 / 已损坏」，请在终端执行 `xattr -cr /Applications/Phasor.app` 后正常打开。
> - **Linux AppImage**：执行 `chmod +x Phasor-*.AppImage` 后双击或命令行运行。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、交流多 Agent 编排实践！

---

## English Release Notes

### ✨ Added
- **Minimal Porcelain Workbench 3.0 & On-Demand Inspector**:
  - Redesigned global chrome with an inset rounded canvas, lower visual noise across top/bottom bars, Kanban cards, and Settings navigation, plus refined Chat headers, empty home state, and floating unified composer.
  - Changed the right-side Inspector (`Files / Git / Process Tree / Browser / Terminal`) to stay **closed by default** and open on demand when a built-in browser task runs or when clicking a file link in chat.
- **Native Grok ACP Agent & Official Quota Reset Cards**:
  - Integrated xAI **Grok** as a first-class native ACP agent with dynamic model & reasoning effort mapping, provider distribution, native slash commands, and cross-engine delegation.
  - Added official quota reset card redemption and telemetry support.
- **First-Launch Onboarding & Quick Menu**: Added a guided first-launch onboarding flow and bottom-left quick menu.
- **Streamlined In-App Release Notes**: Improved `AppUpdateModal` release notes parsing and bilingual formatting.
- **GNU GPL-3.0 License**: Added the official GNU GPL-3.0 `LICENSE`.

### 🐛 Fixed
- **Fixed Grok Inline Delegation & Sub-Topic Trace Display**: Unwrapped Grok ACP's `use_tool` wrapper (`tool_name` + `tool_input`) in `ExecutionTraceView` and `subagent-tracker` so inline delegations and spawned sub-topics render cleanly inside the execution trace without duplicate native subagent decks.
- **Fixed WorkBuddy Sessions Rewriting to CodeBuddy on Restart**: Removed the legacy `workbuddy → codebuddy` startup migration in `PhasorStore` and added an independent `profile-workbuddy-main` default profile so WorkBuddy tasks, `sessionIds`, profiles, and provider targets persist intact across restarts.
- **Completed Grok & WorkBuddy Ecosystem Parity**: Added missing MCP schema enums, `@mention` aliases, native `/compact` routing, local Skills/MCP discovery & one-click sync, Bot intent routing, and turn navigator colors.
- **Separated Cross-Engine Delegation from Native Subagents**: Strictly isolated Phasor orchestration calls from native internal subagent tracking and expanded OMP batched task traces.

### ⚡ Changed
- **Full-Stack Memory & Performance Overhaul**:
  - **Web Frontend**: Lazy-loaded task files and non-canvas items; added LRU eviction for inactive task payloads; bounded file viewer and Shiki syntax-highlight AST caches by count and total characters; code-split rich media & `katex.css`; enabled `content-visibility: auto` culling for completed conversation turns.
  - **Daemon & Core Storage**: Eliminated full-state `structuredClone` on save with targeted shallow cloning, ciphertext memoization, and 60ms debounced writes; added bounded LRU caching for JSONL event trees; replaced heavy full `git diff` scans with lightweight `git status --porcelain` plus TTL/path caching; reduced unnecessary process object allocations in the resource monitor.
  - **Desktop Shell**: Automatically reclaims hidden `BrowserWindow` renderer/GPU memory after 60s idle in the system tray (when no live `<webview>` is attached) and restores cleanly with single-flight locking on wake.

### 📦 Multi-Platform Downloads
| Platform | Architecture | Package | Notes |
| :--- | :--- | :--- | :--- |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-3.0.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs |
| **macOS** | `Intel (x64)` | `Phasor-3.0.0-mac-x64.dmg` / `.zip` | For Intel Macs |
| **Windows** | `x64` | `Phasor-3.0.0-win-x64-setup.exe` | NSIS Installer (bundled standalone daemon & native helpers) |
| **Linux** | `x64` | `Phasor-3.0.0-linux-x64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
