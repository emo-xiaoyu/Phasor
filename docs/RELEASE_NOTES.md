# Phasor v5.2.0 — 多 Agent 编排底座全栈升级：角色级 MCP 裁剪、只读三层硬防线、结构化交接信封、DAG 断点续跑与并发写三路归并

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Role-Scoped Dynamic MCP Tool Pruning & Zero-RTT Topology Contract (`apps/daemon`)**:
  - **60%–88% MCP Schema Token Savings (`getScopedMcpTools`)**: Dynamically prunes the 48-tool `phasor-workbench` MCP `tools/list` response per run role (`coordinator` / `worker` / `readOnly` / `group_primary` / `group_banter`), forwarding `PHASOR_RUN_ID` (`X-Phasor-Run-Id`) across the stdio MCP bridge while preventing recursive delegation loops and group banter side-effects at the tool-exposure layer.
  - **Zero-RTT Orchestration Dispatch Contract (`buildDelegationRoutingHint` & `phasor-orchestration` v5)**: Upgraded runtime routing hints and built-in orchestration guidance with a concise topology decision matrix (`parallel` / `pipeline` / `dag` / `loop` / `worker` / `supervisor`) so coordinators dispatch directly in a single turn without extra file-read round-trips.
- **Cached `< 15ms` Shared Workspace Brief (`@phasor/core`, `apps/daemon`)**:
  - Added `buildSharedWorkspaceBrief` with a 20s TTL cache (`getCachedWorkspaceBrief`) that captures project manifests, Git branch/dirty summary, and top-level directory layout once per fan-out wave and injects it into every delegated agent, eliminating duplicate startup repo-discovery tool calls across N parallel workers.
- **Structured Handover Envelopes & Multi-Segment Report Rescue (`@phasor/protocol`, `@phasor/core`, `apps/daemon`)**:
  - Added `StructuredHandoverEnvelopeSchema` (`summary`, `conclusions`, `touchedFiles`, `risks`, `verification`, `verdict`), the `phasor_submit_report` MCP tool, and `<phasor-handover>{...}</phasor-handover>` inline extraction (`extractInlineHandoverEnvelope` / `formatStructuredHandoverEnvelope`) with automatic Loop Critic `VERDICT: PASS/REVISE` compatibility.
  - Upgraded `collectDelegationRunReport` to rescue rich pre-verification Markdown audit tables and bulleted findings even when followed by longer post-tool closing confirmations.
- **3-Layer Hard `capability: "readOnly"` Enforcement (`@phasor/core`, `apps/daemon`)**:
  - **Layer 1 (Native CLI Read-Only Sandbox)**: Automatically locks `executionMode = 'plan'` on all `readOnly` delegated runs.
  - **Layer 2 (Approval Gate Auto-Deny)**: Rejects mutating file, Git, and destructive shell approval requests via `isMutatingReadOnlyApprovalRequest` (`readonly_guard_denied` audit node).
  - **Layer 3 (Byte-Accurate Workspace Snapshot & Rollback)**: Captures pre-run workspace snapshots (`captureReadOnlyWorkspaceSnapshot`) and immediately reverts unauthorized file modifications, creations, or deletions (`restoreReadOnlyWorkspaceViolations` + `readonly_guard_rollback` audit node).
- **Persistent Inline Delegation DAG State & Stage Resume (`@phasor/protocol`, `@phasor/core`, `apps/daemon`, `apps/web`)**:
  - Persists multi-stage inline delegation batches (`PersistedDelegationBatch` in `state.json`) across daemon restarts (`rehydrateDelegationBatches`), preserving completed Stage 0..k-1 outputs and converged handover contexts.
  - Added `GET /api/tasks/:id/delegation-batches`, `POST /api/delegation-batches/:batchId/resume`, `POST /api/tasks/:id/delegation-batches/resume`, and a one-click **`Resume Stage`** pill on interrupted `DelegationGroupCard` headers so paused or crash-interrupted pipelines, DAGs, and loops resume from the exact unfinished stage without re-running completed upstream agents.
- **Automatic 3-Way Ephemeral Worktree Isolation for Parallel Writes (`@phasor/core`, `apps/daemon`, `apps/web`)**:
  - Automatically provisions detached temporary Git worktrees (`provisionEphemeralWriteWorktree` with exact dirty-baseline overlay) whenever `>= 2` concurrent `capability: "write"` steps launch in the same stage inside a Git repository, displaying a **`3-Way Isolated`** badge on delegation cards.
  - Converges each writer's committed and uncommitted changes back into the primary workspace via 3-way Git apply (`convergeEphemeralWriteWorktree`), cleanly merging both disjoint files and non-overlapping same-file edits without adding unsolicited commits, while atomically rolling back true line-level conflicts (zero `<<<<<<<` or unmerged index residue) and saving full `.patch` files for coordinator reconciliation.

### 🐛 Fixed

- **Parallel Simulator Deliverable Timestamp Uniqueness (`@phasor/adapters`)**:
  - Appended a collision-resistant suffix to `.phasor-deliverables/deliverable-*.md` filenames in `simulatorAdapter` so concurrent simulator runs started within the same millisecond never overwrite each other's artifact file.
- **Ephemeral Worktree File-Link & Artifact Path Normalization (`@phasor/core`, `apps/daemon`)**:
  - Normalized emitted tool locations and artifact paths inside temporary ephemeral worktrees back to the parent workspace (`normalizeEphemeralPathReference`) so `#L` file line-jumps and modified-file lists remain clickable after temporary worktree cleanup.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-5.2.0-win-x64-setup.exe` | NSIS Installer (`winget install Phasor.Phasor`, SignPath signed, bundled standalone daemon & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-5.2.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs (`brew install --cask emo-xiaoyu/tap/phasor`) |
| **macOS** | `Intel (x64)` | `Phasor-5.2.0-mac-x64.dmg` / `.zip` | For Intel Macs (`brew install --cask emo-xiaoyu/tap/phasor`) |
| **Linux** | `x64` | `Phasor-5.2.0-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-5.2.0-android.apk` / `.aab` | Officially signed M3 Expressive app (Build 14, supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-5.2.0-ios-unsigned.ipa` | Native SwiftUI companion app (Build 14, AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **按角色动态裁剪 MCP 工具表与零额外 RTT 拓扑路由契约（`apps/daemon`）**：
  - **节省 60%–88% MCP 工具 Schema 开销（`getScopedMcpTools`）**：按每次运行角色（`主控 Coordinator` / `子主题 Worker` / `只读审查 readOnly` / `群聊主回复` / `群聊气氛接话`）动态裁剪 `phasor-workbench` 的 `tools/list` 工具表，从源头杜绝被委派成员递归套娃委派及群聊闲聊误触浏览器/桌面工具。
  - **零额外 RTT 拓扑调度契约（`buildDelegationRoutingHint` & `phasor-orchestration` v5）**：将 `parallel` / `pipeline` / `dag` / `loop` / `worker` / `supervisor` 六种编排拓扑决策卡直接内联到调度提示中，主控单轮即可精准发起协同而无需先额外读取文件。
- **`< 15ms` 共享工作区快照缓存（`@phasor/core` + `apps/daemon`）**：
  - 新增 `buildSharedWorkspaceBrief` 与 20 秒 TTL 缓存（`getCachedWorkspaceBrief`），在多路扇出前一次性提取项目栈清单、Git 分支与脏文件概况及顶层目录骨架并共享注入给各被委派成员，消除 N 个并发 Agent 重复扫盘的启动延迟与 Token 浪费。
- **高信噪比结构化交接信封与多段报告无损抢救（`@phasor/protocol` + `@phasor/core` + `apps/daemon`）**：
  - 新增 `StructuredHandoverEnvelopeSchema`（`summary` / `conclusions` / `touchedFiles` / `risks` / `verification` / `verdict`）、`phasor_submit_report` MCP 工具与 `<phasor-handover>` 内联标签自动解析格式化，原生兼容迭代闭环 Critic 的 `VERDICT: PASS/REVISE` 判定。
  - 升级 `collectDelegationRunReport` 多段文本抢救算法，当成员在末尾校验工具前已输出详尽审查报告、而在工具后附加了较长收尾确认说明时，自动完整保留前置核心清单。
- **`capability: "readOnly"` 三层物理硬防线（`@phasor/core` + `apps/daemon`）**：
  - **第 1 层 · 原生 CLI 只读沙箱**：所有 `readOnly` 委派运行强制锁定 `executionMode = 'plan'`。
  - **第 2 层 · 审批网关硬拦截**：在 `requestApproval` 阶段通过 `isMutatingReadOnlyApprovalRequest` 自动拒绝文件改写、写类 Git 与破坏性命令并记录 `readonly_guard_denied` 审计事件。
  - **第 3 层 · 字节级快照与毫秒级自动回滚**：运行前捕获工作区快照（`captureReadOnlyWorkspaceSnapshot`），一旦检测到越权新增、修改或误删文件立即按字节精准回滚并记录 `readonly_guard_rollback` 事件。
- **内联委派 DAG 状态落盘持久化与一键断点续跑（`@phasor/protocol` + `@phasor/core` + `apps/daemon` + `apps/web`）**：
  - 将内联多阶段委派批次（`PersistedDelegationBatch`）实时持久化至 `state.json`，Daemon 意外中断或重启后自动恢复已完成阶段（Stage 0..k-1）的产出与汇聚上下文。
  - 新增 `GET /api/tasks/:id/delegation-batches`、`POST /api/delegation-batches/:batchId/resume`、`POST /api/tasks/:id/delegation-batches/resume` 接口，并在前端委派组头部提供**「断点续跑」**一键恢复按钮，直接从中断阶段继续推进并自动唤醒总控最终汇总，无需重跑已完成的上游智能体。
- **内联并发写自动临时隔离 Worktree 与三路署名归并（`@phasor/core` + `apps/daemon` + `apps/web`）**：
  - 当同一阶段并发启动 `>= 2` 个 `capability: "write"` 步骤且位于 Git 仓库时，自动为各成员分配无分支污染的临时隔离工作树（`provisionEphemeralWriteWorktree`，完整继承主工作区未提交脏文件基线），并在卡片与抽屉展示**「隔离归并」**徽标。
  - 成员执行完毕后通过 `convergeEphemeralWriteWorktree`（`git apply --3way`）自动三路归并回主工作区，无缝合并不同文件及同一文件不重叠区域的并发修改；若遇同行冲突则原子回滚保持主工作区零 `<<<<<<<` 冲突残留，并将完整 `.patch` 补丁与按 Agent 署名的变更摘要交由主控裁决。

### 🐛 问题修复（Fixed）

- **修复并发 Simulator 交付物毫秒级时间戳重名（`@phasor/adapters`）**：
  - 为 `simulatorAdapter` 生成的 `.phasor-deliverables/deliverable-*.md` 增加防碰撞随机后缀，避免同毫秒启动的多个并发模拟运行覆盖同一产物文件。
- **临时隔离工作树文件引用与行号跳转路径重映射（`@phasor/core` + `apps/daemon`）**：
  - 新增 `normalizeEphemeralPathReference`，自动将临时工作树内部绝对路径重映射回主工作区对应文件，确保临时目录清理后聊天流 `#L` 行号跳转与修改文件列表始终可正常点击查看。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-5.2.0-win-x64-setup.exe` | 标准 NSIS 安装程序（支持 `winget install Phasor.Phasor`，SignPath 正式代码签名，内置独立后台 Daemon 与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-5.2.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac（支持 `brew install --cask emo-xiaoyu/tap/phasor`） |
| **macOS** | `Intel (x64)` | `Phasor-5.2.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac（支持 `brew install --cask emo-xiaoyu/tap/phasor`） |
| **Linux** | `x64` | `Phasor-5.2.0-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-5.2.0-android.apk` / `.aab` | 永久签名正式版（Build 14，支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-5.2.0-ios-unsigned.ipa` | 原生 SwiftUI App（Build 14，支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：支持在应用内通过顶部更新徽章一键升级至 **v5.2.0**；也可直接通过 `winget install Phasor.Phasor`（Windows）或 `brew install --cask emo-xiaoyu/tap/phasor`（macOS）安装升级。
> - **Android**：已安装 v4.0.0+ 正式签名版的用户可直接通过应用内更新横幅一键覆盖升级（Build 14），保留全部已配对主机。
> - **iOS**：已添加官方 AltStore / SideStore 源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 的用户可直接一键同步升级至 v5.2.0（Build 14）。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、分享自制插件与多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
