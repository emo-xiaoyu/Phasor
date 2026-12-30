# Phasor v5.1.0 — 主控自主监督调度闭环、群聊跨轮上下文与共享状态板、九项群聊自然度精修及 Homebrew/WinGet 一键安装

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Autonomous Supervisor Loop (`@phasor/protocol`, `@phasor/core`, `apps/daemon`, `apps/web`)**:
  - **Persistent Task DAG & Safety Circuit-Breakers**: Added `SupervisorState` on root tasks/sessions with dependency-aware subtasks (`dependsOn`), per-item lifecycle statuses (`pending` / `dispatched` / `reviewing` / `revising` / `merged` / `completed` / `failed` / `skipped`), revision caps (`maxRevisions`), cycle budget caps (`maxCycles`), wake cadence (`batch` vs `each_worker`), and restart-resilient worker tracking (`trackedWorkerIds` / `pendingReportWorkerIds`).
  - **Full Inspection → Rework → Merge MCP Toolchain (`phasor_supervisor_plan`, `phasor_get_worker_diff`, `phasor_revise_worker`, `phasor_merge_worker`)**:
    - `phasor_get_worker_diff` captures both committed isolated-branch commits (relative to parent branch) and uncommitted working-tree edits so the coordinator verifies real code before accepting work.
    - `phasor_revise_worker` sends review feedback back into the same worker sub-topic and automatically re-hooks completion reporting & parent coordinator wake-up.
    - `phasor_merge_worker` merges verified isolated Git worktree branches into the parent branch, archives completed workers, marks DAG items `merged`, and unlocks downstream `READY` subtasks.
  - **Incremental Multi-Wave Wake-Up & Porcelain Supervisor Strip**: Upgraded `tryWakeParentAfterWorkers` to deliver only newly settled workers per wave with live Task Board progress and added a header **`Supervisor`** toggle, live porcelain progress strip (pause / resume / reset-cycle / wake-mode switch), and expandable Task DAG drawer in `ChatView`.
- **Group Chat Shared State Board, Active MCP Recall & Enriched Reply Quotes (`@phasor/core`, `apps/daemon`, `apps/web`)**:
  - Added `[群聊共享状态板]` (pinned decisions via `<phasor-decision>`, active task claims, recent artifacts, worker deliverables), smart code/HTML/base64 context compression, recency-weighted water-filling token budgeting, and tool/artifact/attachment metadata trails across turns.
  - Added `phasor_group_search_history`, `phasor_pin_group_decision`, and `phasor_get_group_state` MCP tools alongside a porcelain **State Board** popover and one-click message **Pin** action.
  - Upgraded reply-quote handling (`resolveEnrichedGroupReplyQuote`) to resolve truncated excerpts back to full historical messages, parent questions, and tool/artifact trails.
- **9-Point Group Chat Naturalness & Collaboration Overhaul (`@phasor/core`, `apps/daemon`, `apps/web`)**:
  - **Scene Presets & Persona Quick-Edit**: Added 4 curated bilingual room presets (`Casual Team`, `Tech Review`, `Brainstorm`, `Game & PK`) with automatic complementary persona tension and an inline per-member role editor popover.
  - **IM Short-Message Rhythm & Natural Closing Beat**: Enforced crisp IM-style short turns during debates/chat (preserving full length for code/docs/previews/deliverables), plus graceful closing beats, primary-hosted activity expansion, and live dispute relay detection.
  - **New Topic (`新话题`) Boundary Divider**: One-click topic reset that keeps all members while clearing sessions, read cursors, pinned decisions, artifacts, and worker reports across topic boundaries.
  - **Soft Interjection, Mute/Listening Mode & Staggered `+1` Continuation**: Mid-round messages softly interject without red `Run Cancelled` error cards; muted members stay silent until explicitly `@mentioned`; `+1` continuation renders a clean divider with staggered 1–2 starter turns.
  - **Single-Member Retry, Live Next-Up Presence & Parallel Worktree Dispatch**: Added independent per-member retry (`POST /api/tasks/:id/group/members/:memberId/retry`) on error cards, hover bars, and header pills; surfaced live `Next up` (`listeningMembers`) queues and `Relay X/Y` badges; decoupled explicit multi-member parallel isolated Git Worktree claims (`spawnWorktree: true`) from strictly exclusive physical host locks (`browser` / `computer`).
- **Automated Package Manager Publishing & Refreshed v5 Showcase (`README.md`, `README.zh-CN.md`, `.github/workflows/release-multiplatform.yml`)**:
  - Added automated Homebrew Tap (`brew install --cask emo-xiaoyu/tap/phasor`) and WinGet (`winget install Phasor.Phasor`) release jobs on tagged releases and refreshed README screenshots and walkthrough videos to the v5 porcelain UI.

### 🐛 Fixed

- **Eliminated Concurrent-Wave Group Context Amnesia & Cold-Start Blindness (`@phasor/core`, `apps/daemon`)**:
  - Fixed read-cursor advancement across concurrent sibling replies (`resolveNextGroupReadCursor`) so teammates in parallel opening bursts always receive each other's unread replies on the next round, and added structured cold-start hydration (`buildGroupContextWindow`) for newly joined or reset members across both Agent and Bot Group Chats.
- **Worktree Merge Untracked-File Hygiene (`@phasor/core`)**:
  - Scoped `mergeWorktreeIntoBranch`'s target dirty check to tracked modifications (`--untracked-files=no`) so unrelated untracked files in the parent repository no longer block clean `--no-ff` worker branch merges while preserving full protection against tracked edits and path collisions.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-5.1.0-win-x64-setup.exe` | NSIS Installer (`winget install Phasor.Phasor`, SignPath signed, bundled standalone daemon & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-5.1.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs (`brew install --cask emo-xiaoyu/tap/phasor`) |
| **macOS** | `Intel (x64)` | `Phasor-5.1.0-mac-x64.dmg` / `.zip` | For Intel Macs (`brew install --cask emo-xiaoyu/tap/phasor`) |
| **Linux** | `x64` | `Phasor-5.1.0-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-5.1.0-android.apk` / `.aab` | Officially signed M3 Expressive app (Build 13, supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-5.1.0-ios-unsigned.ipa` | Native SwiftUI companion app (Build 13, AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **主控自主监督调度闭环（Autonomous Supervisor，`@phasor/protocol` + `@phasor/core` + `apps/daemon` + `apps/web`）**：
  - **持久化任务 DAG 与防死循环熔断**：在根任务/会话持久化 `SupervisorState`，支持子任务依赖（`dependsOn`）、细粒度状态流转（`待派发 / 执行中 / 待验收 / 返工中 / 已合并 / 已完成 / 失败 / 已跳过`）、单任务返工上限（`maxRevisions`）、总调度轮次熔断（`maxCycles`）、唤醒节奏切换（`批次唤醒` / `单件即验`）以及跨 Daemon 重启不丢链的追踪队列。
  - **完整「派发 → 验 Diff → 打回返工 / 合并分支」MCP 工具链（`phasor_supervisor_plan`、`phasor_get_worker_diff`、`phasor_revise_worker`、`phasor_merge_worker`）**：
    - `phasor_get_worker_diff` 同时捕获独立分支已提交改动（相对父分支）与工作区未提交编辑，确保主控看真实代码验收。
    - `phasor_revise_worker` 将具体评审意见打回原 Worker 子主题返工，并自动重新挂钩完工汇报与父主控唤醒。
    - `phasor_merge_worker` 验收通过后自动合并独立 Worktree 分支回主分支、清理工作树、归档子主题并解锁下游依赖子任务。
  - **增量波次唤醒与瓷白监督进度条**：改造 `tryWakeParentAfterWorkers` 为按增量批次唤醒主控继续调度，并在 `ChatView` 顶部新增 **`自主监督`** 开关、实时进度条（一键暂停/继续/重置轮次/切换唤醒模式）及可展开的 **任务 DAG 面板**。
- **群聊共享状态板、MCP 历史回查与增强引用回复（`@phasor/core` + `apps/daemon` + `apps/web`）**：
  - 新增 `[群聊共享状态板]`（`<phasor-decision>` 共识沉淀、认领分工、近期产物与子任务交付记录）、代码/HTML/Base64 智能压缩、时间衰减注水预算分配与工具/产物/附件元数据轨迹。
  - 新增 `phasor_group_search_history`、`phasor_pin_group_decision`、`phasor_get_group_state` MCP 工具，前端配套瓷白 **`状态板`** 浮层与消息一键 **固定（Pin）** 按钮。
  - 升级历史引用解析（`resolveEnrichedGroupReplyQuote`），自动补全被截断的完整原话、对应提问及工具/产物轨迹。
- **Agent 群聊九项自然度与协作深度精修（`@phasor/core` + `apps/daemon` + `apps/web`）**：
  - **场景预设与成员人设快捷编辑**：建群大厅新增 4 套中英双语场景预设（`自由同事群` / `技术评审局` / `创意脑暴局` / `游戏 / PK 局`），自动分配互补角色张力；群内顶部成员药丸支持随时点击编辑定位。
  - **IM 短消息节奏与优雅收口棒**：讨论/闲聊/PK 严格保持真实群聊短句节奏（代码/文档/可视化预览/交付任务不限篇幅），新增自然收口棒、主控发题全群展开与争执揪错续棒。
  - **一键「新话题」边界分割线**：保留全部群成员并清空旧会话、游标、置顶共识、旧产物与子任务汇报，彻底杜绝跨话题串台。
  - **软插话、旁听静音模式与阶梯式 `+1` 续聊**：运行中发消息平滑转向不弹红色 `Run Cancelled` 报错；成员可一键切入旁听静音（`@` 点名即唤醒）；`+1` 续聊改用居中分隔线与 1–2 人阶梯接力。
  - **单成员独立重试、「待接招」实时态与并行 Worktree 解耦**：报错卡片、悬浮操作栏与顶部药丸均支持单成员独立重试且不惊动队友；底部状态栏与药丸联动显示 `接力 X/Y` 与 `待接招` 队列；显式多人分工支持各自拉起独立 Git Worktree 并行开发，同时保持 `browser` / `computer` 物理资源严格单主独占。
- **自动化 Homebrew Tap / WinGet 发布流水线与新版文档（`README.md` + `README.zh-CN.md` + `.github/workflows/release-multiplatform.yml`）**：
  - 发版 CI 自动同步 macOS Homebrew Cask（`brew install --cask emo-xiaoyu/tap/phasor`）与 Windows WinGet 清单（`winget install Phasor.Phasor`），并将 README 截图与演示视频全面更新为 v5 瓷白界面。

### 🐛 问题修复（Fixed）

- **彻底修复并发首波上下文遗忘与冷启动失明（`@phasor/core` + `apps/daemon`）**：
  - 修正并发发言轮次的读游标推进逻辑（`resolveNextGroupReadCursor`），确保同波次并行回复的队友在下一轮都能完整看见彼此的发言；为中途入群或重置会话的成员补齐冷启动上下文补水（`buildGroupContextWindow`），同时覆盖 Agent 群聊与 Bot 群聊。
- **优化 Worktree 分支合并的脏工作区校验（`@phasor/core`）**：
  - 将 `mergeWorktreeIntoBranch` 对目标仓库的未提交改动检查收窄为已追踪文件（`--untracked-files=no`），避免父仓库内无关未追踪临时文件误拦截正常的 `--no-ff` 合并，同时保留对已追踪修改与路径冲突的完整保护。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-5.1.0-win-x64-setup.exe` | 标准 NSIS 安装程序（支持 `winget install Phasor.Phasor`，SignPath 正式代码签名，内置独立后台 Daemon 与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-5.1.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac（支持 `brew install --cask emo-xiaoyu/tap/phasor`） |
| **macOS** | `Intel (x64)` | `Phasor-5.1.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac（支持 `brew install --cask emo-xiaoyu/tap/phasor`） |
| **Linux** | `x64` | `Phasor-5.1.0-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-5.1.0-android.apk` / `.aab` | 永久签名正式版（Build 13，支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-5.1.0-ios-unsigned.ipa` | 原生 SwiftUI App（Build 13，支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：支持在应用内通过顶部更新徽章一键升级至 **v5.1.0**；也可直接通过 `winget install Phasor.Phasor`（Windows）或 `brew install --cask emo-xiaoyu/tap/phasor`（macOS）安装升级。
> - **Android**：已安装 v4.0.0+ 正式签名版的用户可直接通过应用内更新横幅一键覆盖升级（Build 13），保留全部已配对主机。
> - **iOS**：已添加官方 AltStore / SideStore 源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 的用户可直接一键同步升级至 v5.1.0（Build 13）。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、分享自制插件与多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
