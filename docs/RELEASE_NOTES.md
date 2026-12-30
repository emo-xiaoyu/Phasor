# Phasor v5.0.0 — 原生多 Agent 自主群聊、瓷釉 3D 动效表情、潜空间媒体解码预览、子智能体分段任务舱与遥测仪表 HUD

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Native Multi-Agent Group Chat & Autonomous Multi-Turn Floor Engine (`@phasor/protocol`, `@phasor/core`, `apps/daemon`, `apps/web`)**:
  - **Dedicated Group Lobby & Eligibility-Gated Creation**: Launch multi-agent rooms directly from the Agent Group Lobby or quick icon-grid creation modal, with live authentication and remaining quota checks so only ready agents enter the conversation and join/leave events appear in the timeline.
  - **Autonomous Multi-Turn Discussion & Depth Controls**: Combines concurrent opening bursts with an autonomous `<phasor-floor/>` speaker-handoff engine (`decideNextGroupFloorSpeaker`) and selectable depth modes (**Concise / Natural / Deep**), enabling agents to read peers' replies, debate naturally across turns, and converge cleanly without manual prompting.
  - **Runtime Capability-Aware Exclusive Auto-Claim & Resource Locks**: Automatically awards exclusive task ownership to the first capable agent with silent peer preemption and post-claim bystander reactions, backed by per-round exclusive resource locks on `phasor_browser_*` and `phasor_computer_*` MCP tools and automatic Browser Inspector expansion on origin approval requests.
  - **Streamlined Group Chat UX**: Introduces composite multi-agent group avatars, flat chronological peer message streams, frameless inline `@agent` brand icons, smart automatic title generation (preserving manual edits), a minimal single-row group composer, and a dedicated sidebar context menu.
- **Porcelain 3D Animated Group Reaction Emojis (`GroupReactionEmoji.tsx`, `index.css`)**:
  - Crafted a GPU-composited 60fps 3D porcelain animated SVG reaction set (with full `prefers-reduced-motion` support) usable by both users and collaborating agents inside group discussions.
- **Refactored Bot Group Chat with Shared Memory & Isolated Worktree Dispatch (`BotFleetService`, `BotFleetWorkspace`)**:
  - Unified Bot Groups onto the roundtable + ambient banter engine with `/remember-group` shared `GROUP_MEMORY.md`, pinned team decisions, and one-click isolated Git Worktree task spawning with automated completion reports.
- **Diffusion Latent Matrix Decode Loader & Unified Rich Media Previews (`LatentMatrixLoader.tsx`, `RichMediaBlocks.tsx`, `MarkdownView.tsx`, `WorkspaceFilesPane.tsx`)**:
  - Added a diffusion latent matrix decoding animation with diagonal shutter reveal transitions across inline HTML pages, SVG graphics, Excel/CSV tables, JSX widgets, and generated images.
  - Added direct inline HTML document rendering (`InlineHtmlUrlPreview`) and cross-agent generated media extraction (`media-helper.ts`) across Codex, Claude Code, WorkBuddy, Pi, and ACP transports.
- **Segmented Internal Subagent Mission Console (`LiveSubagentDeck.tsx`, `ExecutionTraceView.tsx`, `subagent-tracker.ts`)**:
  - Redesigned internal subagent observability into a compact segmented mission console displaying live step counters, active role indicators, and expandable per-subagent execution traces.
- **Tactile Porcelain Telemetry Instrument HUD (`DanmakuOverlay.tsx`, `index.css`)**:
  - Replaced the floating top status pill with a warm porcelain telemetry instrument featuring a 3×3 optical LED matrix, monospace `RUN`/`GATE` status badge, accurate active agent count, and live elapsed timer.

### 🐛 Fixed

- **Eliminated Duplicate Browser OAuth Login Popups (`@phasor/adapters`)**:
  - Prevented `probeGemini` from opening browser OAuth tabs during background CLI detection and deduplicated OAuth popup launches across `pi`, `omp`, `opencode`, and `antigravity` login flows.
- **ACP Pooled-Session Stall Recovery & Output Sanitization (`@phasor/adapters`, `apps/daemon`, `apps/web`)**:
  - Added a staged stall watchdog (45s / 120s / 180s) with automatic stale-session retry for pooled ACP transports so stuck sessions recover cleanly without hanging turns.
  - Stripped Codex PUA citation tokens and internal `::browser-complete{...}` directives, hid raw `<phasor-floor/>` control tags and silently preempted cancellation cards in group threads, and expanded `workspace-fs` local media/HTML allowlists.

### ⚡ Changed & Improved

- **Group Execution Hygiene & Focus**:
  - Enforced non-blocking full-auto collaboration defaults inside Agent Group Chat, disabled nested `phasor_delegate_agents` / `phasor_spawn_worker` calls and redundant sub-topic/handover chrome inside group rooms to keep multi-agent discussions clean and responsive.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-5.0.0-win-x64-setup.exe` | NSIS Installer (SignPath signed, bundled standalone daemon, verified marketplace plugins & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-5.0.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs (includes Universal arm64 + x64 native helpers) |
| **macOS** | `Intel (x64)` | `Phasor-5.0.0-mac-x64.dmg` / `.zip` | For Intel Macs (includes Universal arm64 + x64 native helpers) |
| **Linux** | `x64` | `Phasor-5.0.0-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-5.0.0-android.apk` / `.aab` | Officially signed M3 Expressive app (Build 12, supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-5.0.0-ios-unsigned.ipa` | Native SwiftUI companion app (Build 12, AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **原生多 Agent 群聊与自主多轮发言权引擎（`@phasor/protocol` + `@phasor/core` + `apps/daemon` + `apps/web`）**：
  - **专属群聊大厅与入群额度准入**：支持点选图标网格一键建群，入群前实时校验登录状态与剩余额度，确保每个进群的 Agent 均可正常对话，并在会话时间线记录成员加入与退出事件。
  - **自主多轮接话与讨论深度档位**：融合开场并发响应与 `<phasor-floor/>` 自主发言权流转引擎，支持「精炼 / 自然 / 深度」三档讨论节奏，Agent 可实时阅读彼此观点展开多轮交锋并自然收敛。
  - **能力感知独占自动认领与同轮资源锁**：开放任务由首个具备能力的 Agent 自动独占认领并静默取消同轮竞态、触发围观同伴自然接话；为 `phasor_browser_*` / `phasor_computer_*` MCP 工具增加同轮独占资源锁，外域授权请求自动展开右侧浏览器面板。
  - **全新群聊视觉与交互体系**：新增多成员复合群头像、平级时序消息流、无白底内联 `@Agent` 品牌图标、首条消息智能自动命名（支持手动修改不被覆盖）、精简单行群聊输入框以及群聊专属侧边栏右键菜单。
- **瓷釉 3D 动效群聊表情体系（`GroupReactionEmoji.tsx` + `index.css`）**：
  - 全新设计 60fps GPU 合成的瓷釉质感 3D 动效 SVG 表情组（完整支持系统减弱动态偏好），用户与群内 Agent 均可为消息贴附灵动表态。
- **Bot 群聊架构重构（`BotFleetService` + `BotFleetWorkspace`）**：
  - 全面升级为圆桌并发 + 自然插话机制，支持 `/remember-group` 共享群记忆文件（`GROUP_MEMORY.md`）、置顶团队决策以及一键派发隔离 Git Worktree 任务并自动回传完工报告。
- **扩散潜空间矩阵解码加载特效与统一富媒体预览（`LatentMatrixLoader.tsx` + `RichMediaBlocks.tsx` + `MarkdownView.tsx` + `WorkspaceFilesPane.tsx`）**：
  - 为 HTML 交互页、SVG 矢量图、Excel/CSV 表格、JSX 组件与生成图片统一接入扩散潜空间矩阵解码加载动效及斜向快门显现过渡。
  - 新增本地 HTML 文档内联直出渲染，并通过统一 `media-helper.ts` 打通 Codex、Claude Code、WorkBuddy、Pi 与 ACP 通道的生图资产自动提取与展示。
- **内部子智能体分段任务舱（`LiveSubagentDeck.tsx` + `ExecutionTraceView.tsx` + `subagent-tracker.ts`）**：
  - 重构内部子智能体实时观测界面为高密度分段任务舱，清晰呈现各子代理角色、步数进展与可展开的执行轨迹。
- **瓷釉遥测仪表悬浮 HUD（`DanmakuOverlay.tsx` + `index.css`）**：
  - 将顶部悬浮运行状态胶囊升级为温润瓷釉质感遥测仪表，集成 3×3 光学 LED 矩阵、等宽 `RUN`/`GATE` 状态铭牌、真实并行 Agent 计数与实时运行计时器。

### 🐛 问题修复（Fixed）

- **彻底修复多重浏览器 OAuth 登录弹窗问题（`@phasor/adapters`）**：
  - 修复 `probeGemini` 后台探测误触发浏览器 OAuth 弹窗的问题，并对 `pi`、`omp`、`opencode`、`antigravity` 登录流程增加弹窗去重保护。
- **ACP 连接池卡死自愈与输出清洗（`@phasor/adapters` + `apps/daemon` + `apps/web`）**：
  - 为 ACP 复用会话新增分级静默看门狗（45s / 120s / 180s）与陈旧会话自动重建重试，避免长对话偶发卡住无响应。
  - 自动清洗 Codex PUA 引用符号与内部 `::browser-complete{...}` 指令，隐藏群聊内部 `<phasor-floor/>` 控制标记及静默抢占产生的取消错误卡片，并补全 `workspace-fs` 本地媒体与 HTML 文件直出白名单。

### ⚡ 改动与优化（Changed）

- **群聊执行策略与界面降噪**：
  - Agent 群聊默认采用无审批全自动协作模式，自动屏蔽群内嵌套 `phasor_delegate_agents` / `phasor_spawn_worker` 调用及冗余子主题/交棒控件，让多 Agent 群聊协作更纯粹流畅。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-5.0.0-win-x64-setup.exe` | 标准 NSIS 安装程序（SignPath 正式代码签名，内置独立后台 Daemon、官方验证插件与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-5.0.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac（内置 arm64 + x64 Universal 原生助手） |
| **macOS** | `Intel (x64)` | `Phasor-5.0.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac（内置 arm64 + x64 Universal 原生助手） |
| **Linux** | `x64` | `Phasor-5.0.0-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-5.0.0-android.apk` / `.aab` | 永久签名正式版（Build 12，支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-5.0.0-ios-unsigned.ipa` | 原生 SwiftUI App（Build 12，支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：支持在应用内通过顶部更新徽章一键升级至 **v5.0.0**；macOS 首次打开如遇未公证提示，请执行 `xattr -cr /Applications/Phasor.app`。
> - **Android**：已安装 v4.0.0+ 正式签名版的用户可直接通过应用内更新横幅一键覆盖升级（Build 12），保留全部已配对主机。
> - **iOS**：已添加官方 AltStore / SideStore 源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 的用户可直接一键同步升级至 v5.0.0（Build 12）。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、分享自制插件与多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
