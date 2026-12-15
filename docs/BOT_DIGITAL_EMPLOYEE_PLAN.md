# Phasor 长期数字化员工与跨端远程连接计划书

## 一、计划目标

本计划将 Phasor Bot 从“带记忆的任务调度助手”升级为可以长期运行、持续接收工作、主动推进事项、在关键节点请求用户决策并留下完整记录的数字化员工。

计划同时补齐跨端远程连接能力，使用户可以从桌面端、浏览器、手机或其他已授权设备连接到一个持续运行的 Phasor Daemon，查看状态、下发任务、审批操作并接管正在运行的 Agent。

在产品建模上，Phasor 将 Bot 定义为“岗位职责、工作目录、长期记忆、事件连接器、自动化规则、隔离 Worker 与统一待处理收件箱”的协同体，而不是单一聊天窗口。

## 二、产品定位

### 2.1 首个目标产品

第一阶段不追求万能 Bot，而是先交付一个“长期研发员工”。

它负责持续关注项目中的任务、运行失败、审批卡点、代码评审和发布风险。它能够生成日报和周报，创建隔离 Worker，运行测试，整理 Diff，并在需要用户决定时将事项放入统一的待处理列表。

### 2.2 用户获得的结果

- 用户不需要持续盯着任务看板
- 事情有变化时，Bot 主动汇报
- 需要决定时，Bot 给出选项和依据
- 需要修改代码时，Bot 使用独立 Worktree
- 用户可以从任意已授权设备继续处理
- Daemon 重启或网络短暂中断后，任务能够恢复
- 每一次触发、执行、审批和交付都可以追溯

## 三、Phasor 当前基础

当前代码已经具备长期员工所需的多个基础模块。

| 已有能力 | 当前实现位置 | 作用 |
| --- | --- | --- |
| Bot Profile 和多 Bot Fleet | `apps/daemon/src/bot.ts`、`apps/daemon/src/bot-fleet.ts` | 保存岗位、模型、Agent、工作目录和自动化配置 |
| 身份、长期记忆与 Bot Skill | `packages/core/src/bot-workspace.ts` | 管理 `IDENTITY.md`、`SOUL.md`、`MEMORY.md`、偏好目录与按 Bot 启用的技能 |
| 持久化状态与事件树日志 | `packages/core/src/storage.ts`、`packages/core/src/event-tree.ts` | 保存 `botProfiles`、`botWorkItems`、`botPlaybooks`、`botMemories` 与 JSONL 过程日志 |
| Patrol、Heartbeat 与 Workflow | `apps/daemon/src/bot-fleet.ts`、`apps/daemon/src/services/heartbeat.ts`、`apps/daemon/src/services/workflow-engine.ts` | 定时巡检、记忆整理、周期调度与预算熔断（`maxRuns`）基础能力 |
| Task、Run、Approval、HITL、Worktree | `packages/core`、`apps/daemon` | 支撑任务执行、权限审批、`phasor_ask_user` 交互提问与隔离代码工作 |
| 飞书、Telegram 与交互卡片 | `apps/daemon/src/bot.ts`、`apps/daemon/src/services/feishu-ws.ts`、`apps/daemon/src/services/im-cards.ts` | 支持外部消息接入与审批卡片交互 |
| 配对码、隧道与移动推送 | `apps/daemon/src/services/pairing.ts`、`apps/daemon/src/services/tunnel.ts`、`apps/daemon/src/services/mobile-push.ts` | 已具备 6 位一次性配对码（含 TTL 与防爆破）、Tailscale 隧道探测与移动端推送基础 |
| Remote Bridge、Relay 和 Client SDK | `apps/daemon/src/services/remote-bridge.ts`、`packages/relay-server`、`packages/client-sdk` | 支持 WSL、SSH、HMAC 房间鉴权 Relay 和 WebSocket 重连 |

当前最需要解决的是运行时统一、持久化工作流收敛与安全增强：Bot Profile、全局 Bot 设置、动作卡片、`BotWorkItem`、审批/HITL 和自动化运行尚未完全收敛成一个长期员工运行模型；现有 Relay 也仅完成房间鉴权转发，尚未具备应用层端到端加密与断点续传协议。

## 四、产品原则

### 4.1 岗位优先

每个 Bot 都要有明确的职责、工作范围、可访问项目、可用工具、汇报渠道和审批边界。

### 4.2 报告优先

Bot 默认先报告发现和计划，再执行具有外部影响的操作。只读巡检和记忆整理使用更低权限。

### 4.3 事件驱动

定时任务只是触发器的一种。消息、任务状态变化、CI 失败、PR 请求、Webhook 和人工指令都应进入统一事件总线。

### 4.4 任务可恢复

每次工作都要有持久化 Job、Run、Checkpoint 和结果。进程重启、网络断开、机器休眠后不能依赖内存状态继续运行。

### 4.5 人在关键节点介入

Bot 可以自主完成低风险、可逆和只读工作。合并、发布、发送外部消息、修改权限、删除数据和高风险写操作进入审批队列。

### 4.6 远程控制与执行位置分离

手机和远程浏览器是控制端。真正的 Agent、文件、凭据和 Worktree 留在执行端。控制端断开时，执行端继续工作。

## 五、目标产品模型

### 5.1 Bot 运行模型

```text
外部事件或人工指令
        ↓
事件标准化与权限校验
        ↓
创建 BotJob
        ↓
BotRun 队列
        ↓
只读分析或执行计划
        ↓
Worker、Task、Worktree 或外部动作
        ↓
结果、交付物和汇报
        ↓
需要决策时进入 BotInbox
        ↓
用户审批后继续执行
```

### 5.2 核心数据模型

建议在 `packages/protocol/src/index.ts` 中先定义以下共享协议，再实现存储和运行时。

#### BotJob

表示一项长期员工需要推进的工作。**`BotJob` 直接升级并替代现有 `BotWorkItem`**（启动时自动兼容迁移旧数据，避免新旧双轨模型并存）。

```text
id
botId
title
description
source
sourceRef
idempotencyKey
status
priority
policy          # 权限模式、单 Job Token/费用上限、最大重试次数
createdAt
updatedAt
```

#### BotRun

表示一次具体执行。

```text
id
jobId
botId
triggerId
status
attempt
startedAt
finishedAt
error
summary
```

#### BotInboxItem

表示用户需要处理的统一待办事项。**不另建独立审批体系，而是作为统一收件箱聚合层**，直接映射并收敛现有的 Task Approval、HITL 提问（`phasor_ask_user`）以及 Bot 自主决策项，保证桌面 Chat、Bot Home 与手机端审批状态单一事实来源。

```text
id
botId
kind            # approval | hitl_question | decision | auth | retry
title
detail
options
status
relatedJobId
relatedRunId
relatedTaskId
expiresAt
```

#### BotTrigger

表示工作从哪里开始，同时承载长期运行的防失控预算策略。

```text
id
botId
kind
config
enabled
cooldownSec              # 触发冷却时间，防止事件抖动重复拉起
maxRunsPerDay            # 每日最大触发次数
consecutiveFailures      # 连续失败计数（达阈值自动熔断暂停并写入 Inbox）
lastTriggeredAt
nextRunAt
```

#### BotCheckpoint

保存长任务的游标和恢复信息。

```text
botId
jobId
state
cursor
updatedAt
```

#### 持久化分层策略

现有 `packages/core/src/storage.ts` 采用整包 JSON 持久化，不适合直接承载高频事件与明细日志。建议采用分层持久化：

- **主状态库（`storage.ts`）**：保存 `BotProfile`、活跃 `BotJob` 摘要、`BotTrigger`、`BotInboxItem` 与配对设备元信息。
- **追加日志（Append-only JSONL）**：`event-journal`、历史 `BotRun` 明细和 `BotCheckpoint` 变更沿用 `packages/core/src/event-tree.ts` 的按日/按实体追加写入方式，避免高频整文件重写并支持按 `sequence` 游标回放。

### 5.3 Bot 状态

```text
queued
running
waiting_user
waiting_external
succeeded
failed
cancelled
paused
```

## 六、长期数字化员工功能规划

### 6.1 员工首页

Bot 首页分为四个区域。

1. **需要我处理**
   - 审批
   - 方案选择
   - 登录授权
   - 失败重试
   - 是否创建 Worker
   - 是否合并或发布

2. **正在工作**
   - 当前 Job
   - 当前 Worker
   - 当前阶段
   - 已耗时
   - 最近动作
   - 下一步计划

3. **自动化**
   - 触发条件
   - 下次运行时间
   - 最近运行结果
   - 暂停、恢复和立即运行

4. **工作历史**
   - 会话
   - 自动化运行
   - Worker
   - Diff 和交付物
   - 审批决定

### 6.2 工作触发器

第一批触发器包括：

- 人工聊天
- 定时任务
- Phasor Task 状态变化
- Run 失败或限流
- 审批等待超时
- Webhook
- 飞书消息
- Telegram 消息

第二批加入 GitHub Issue、Pull Request、CI、Review 和 Deploy 事件。

### 6.3 工作模式（运行时硬约束）

由于底层接入多引擎 CLI/ACP，以下三种模式的权限边界必须由 Daemon 运行时与 Adapter 权限层硬性执行，不能仅依赖 Prompt 约束。

#### Look Around

只读扫描项目、任务和外部事件，生成建议。运行时强制使用只读权限模式，并在 Approval Gate 拦截所有文件写入、命令执行、Worker 启动与外部消息动作。

#### Execute

根据岗位权限推进任务，可以创建 Task、Run 和 Worker。高风险动作进入统一的 Approval Gate 与 `BotInboxItem` 队列。

#### Memory Upkeep

运行时不挂载任何文件/终端工具与 MCP 服务，仅将对话与任务摘要作为纯文本输入，要求模型输出结构化记忆更新提案；由 Daemon 侧校验并生成记忆文件 Diff，用户接受后才落盘，并支持一键撤销。

### 6.4 代码 Worker

所有代码修改统一使用以下流程。

```text
Bot 分析
  → 创建 Task
  → 创建独立 Worktree
  → 启动 Worker
  → 运行测试
  → 生成 Diff 和交付物
  → 等待用户验收
```

Bot 不应直接在绑定项目主目录中进行不可逆修改。

### 6.5 岗位模板

第一批提供六个岗位模板。

| 模板 | 主要职责 | 默认权限 |
| --- | --- | --- |
| 研发值班员 | 监控失败、阻塞、审批和进度 | 只读巡检，创建 Worker 前询问 |
| CI 巡检员 | 判断失败是否真实，整理重复失败 | 只读，修复前询问 |
| PR 审查员 | 检查风险、测试缺失和变更范围 | 只读，评论前询问 |
| 项目推进员 | 生成日报、周报和阻塞清单 | 只读，可更新内部任务 |
| 发布协调员 | 汇总发布风险和检查结果 | 只读，发布前必须审批 |
| 知识整理员 | 整理决策、规范和项目文档 | 只读分析，写入前生成 Diff |

## 七、跨端远程连接方案

### 7.1 目标

远程连接要解决四个问题。

- 手机或浏览器可以连接本地或远程 Daemon
- Agent 在执行端继续运行，不依赖控制端在线
- 控制端断线后可以恢复最新状态
- 不暴露 Daemon 管理端口，不把 Agent 凭据放到手机

### 7.2 推荐架构

```text
桌面端 / 移动端 / 浏览器
          │
          │ HTTPS + WSS
          ▼
Relay Server 或反向隧道
          │
          │ 仅转发加密帧
          ▼
Phasor Daemon
          │
          ├── Task / Run / Bot / Approval
          ├── Agent CLI
          ├── Git Worktree
          └── 本地凭据和文件
```

Phasor 当前已经有 `packages/relay-server`（支持按 `deviceId` 建立房间与 `deriveRelayAuthToken` HMAC 房间鉴权）、`apps/daemon/src/services/pairing.ts`（6 位一次性配对码）和 `apps/daemon/src/services/tunnel.ts`（Tailscale 探测）。下一阶段在复用这些模块的基础上，从“能连上”升级为“端到端加密的可靠控制协议”：在配对阶段协商设备公钥/会话密钥，对经过 Relay 的业务帧做应用层加密（如 AES-GCM）并支持密钥轮换，确保 Relay 真正只转发密文帧而不接触明文业务数据。

### 7.3 三种连接方式

#### 本地连接

适用于桌面端和同机浏览器。

```text
http://127.0.0.1:<daemon-port>
ws://127.0.0.1:<daemon-port>/ws
```

#### 局域网连接

适用于手机和同一局域网中的电脑。

- Daemon 监听局域网地址或由桌面端转发
- 用户在桌面端生成一次性配对码
- 手机扫码获取设备信息和短期访问凭据
- 后续使用刷新令牌换取短期 Access Token
- 默认只允许局域网来源和已配对设备

#### Relay 远程连接

适用于公网环境、NAT 和没有公网 IP 的电脑。

- Daemon 主动连接 Relay Server
- 手机也主动连接 Relay Server
- Relay 不保存业务数据，只转发加密帧
- 每个设备使用独立 `deviceId`
- 设备连接密钥不能直接作为业务 Access Token
- Relay 只负责连接，不负责授权业务操作

### 7.4 配对和鉴权

建议采用以下流程。

```text
桌面端生成 PairingSession
  → 生成一次性二维码
  → 手机扫描
  → 手机提交设备公钥和一次性代码
  → Daemon 校验并展示设备信息
  → 用户确认
  → 双方保存设备公钥和刷新令牌
  → 以后通过短期 Access Token 连接
```

令牌分层如下。

| 凭据 | 生命周期 | 用途 |
| --- | --- | --- |
| 配对码 | 60 秒 | 首次绑定设备 |
| Refresh Token | 可撤销 | 换取短期访问令牌 |
| Access Token | 5 至 15 分钟 | REST 和 WebSocket |
| Relay 房间密钥 | 长期但可轮换 | 建立加密 Relay 通道 |

每个远程设备需要记录：

- 设备名称
- 平台和版本
- 首次配对时间
- 最近连接时间
- 最近 IP 或网络摘要
- 权限范围
- 是否已撤销

### 7.5 权限范围

远程连接不应默认拥有本地管理员权限。建议分成以下 Scope。

```text
read:tasks
read:runs
read:files
read:logs
write:tasks
control:runs
approve:actions
write:files
admin:settings
admin:devices
```

手机默认只拥有：

```text
read:tasks
read:runs
control:runs
approve:actions
```

用户可以单独为某个设备开启 `write:tasks` 或 `admin:devices`。

### 7.6 WebSocket 控制协议

现有 WebSocket 事件需要加入序列号和恢复游标。

```json
{
  "type": "event",
  "connectionId": "conn_xxx",
  "sequence": 1842,
  "event": "task.updated",
  "payload": {},
  "createdAt": "2026-12-14T03:00:00.000Z"
}
```

客户端重连时发送：

```json
{
  "type": "resume",
  "deviceId": "device_xxx",
  "lastSequence": 1810
}
```

Daemon 返回 1811 到 1842 的事件。如果事件已经超出保留范围，则返回 `resync_required`，客户端重新拉取完整状态快照。

必须支持以下消息类型。

```text
hello
auth
resume
snapshot
event
command
command_ack
command_result
approval_request
ping
pong
error
```

### 7.7 REST 和 WebSocket 的职责

REST 负责：

- 登录和配对
- 设备管理
- 状态快照
- 任务查询
- 文件查询
- 发送一次性命令
- 下载交付物

WebSocket 负责：

- 实时事件
- Agent 流式输出
- 审批请求
- Job 状态变化
- 远程急停
- 连接心跳

不要通过 WebSocket 直接暴露任意文件系统操作或任意命令执行。所有远程命令都要映射到已有的 Daemon API，并经过 Scope 和 Approval Gate 校验。

### 7.8 断线、休眠和恢复

远程控制端断开时：

- Daemon 继续运行 Agent 和 Worker
- 事件写入事件日志
- 关键状态写入数据库
- 用户审批进入 `BotInboxItem`
- 控制端恢复后先拿快照，再补事件

Daemon 重启时：

- 恢复未完成的 BotJob
- 检查进程和子进程是否仍在
- 对没有活跃进程的 Run 标记为 `recoverable_failed`
- 提供继续、重试和取消三个选项

### 7.9 远程安全边界

- Relay Server 不保存明文业务数据
- 远程连接强制 HTTPS 和 WSS
- Access Token 短期有效
- Refresh Token 可单设备撤销
- 配对码只允许使用一次
- WebSocket 连接必须校验设备和用户权限
- 所有高风险操作写入审计日志
- 远程设备支持一键全部撤销
- 敏感文件默认不允许通过移动端读取
- 远程急停可以终止整个 Agent 子进程树

## 八、研发阶段和里程碑

### Phase 0 运行内核收敛

目标是让现有 Bot 的行为稳定、可恢复和可测试。

交付内容：

- 统一 Profile 和全局配置来源
- 定义 `BotJob`、`BotRun`、`BotInboxItem`、`BotTrigger`、`BotCheckpoint`
- 建立每个 Bot 的持久化队列
- 将动作卡片执行接入 Job 和 Run
- 增加幂等键、重试和取消
- 统一错误分类和用户可见状态

验收标准：

- Daemon 重启后未完成 Job 不丢失
- 同一个外部事件不会重复创建 Job
- 每个 Run 都有开始、结束、失败或取消记录
- 多 Bot 之间不串用 Agent、模型、会话和工作目录

### Phase 1 研发数字员工 MVP

目标是交付一个完整的长期研发员工闭环。

交付内容：

- Bot Home
- `Needs You` 统一待处理列表
- 研发值班员模板
- 定时日报和只读 Look Around
- 无工具 Memory upkeep
- Task、Worker、Worktree、Diff 和交付物联动
- 失败诊断和重试

验收标准：

- 用户只给出一次岗位描述即可创建 Bot
- Bot 能持续运行至少 7 天
- 每天生成一次项目简报
- 失败任务能够生成诊断并等待用户决定
- 代码修改全部落在隔离 Worktree

### Phase 2 跨端远程控制 MVP

目标是从手机和远程浏览器安全控制本地 Daemon。

交付内容：

- 扩展现有 `apps/daemon/src/services/pairing.ts`，增加 PairingSession、设备公钥绑定与持久化设备管理
- 局域网二维码配对（复用现有 6 位配对码防爆破机制）
- Relay Server 设备房间与应用层帧加密（AES-GCM + 密钥轮换）
- Access Token 和 Refresh Token
- WebSocket 序列号、心跳和断点恢复
- 远程任务、审批、日志和急停
- 移动端 Bot Home 精简视图

验收标准：

- 手机可以扫码连接桌面 Daemon
- 断网 30 秒后自动恢复
- 恢复后状态与桌面端一致
- 手机可以审批、暂停、恢复和急停任务
- Relay 不需要访问用户文件和 Agent 凭据

### Phase 3 事件连接器

目标是让 Bot 能在用户没有打开 Phasor 时接收工作。

交付内容：

- Webhook 签名校验
- GitHub Issue、PR 和 CI 事件
- 飞书事件标准化
- Telegram 事件标准化
- 事件过滤、去重和重放
- 外部渠道回复和深链回 Phasor

验收标准：

- 一个 GitHub CI 失败事件可以创建 BotJob
- Bot 能在飞书汇报结果
- 用户可以从手机打开对应 Job 和 Run
- 事件来源、触发人和执行身份完整记录

### Phase 4 远程执行和长期运行

目标是支持持续在线的远程 Daemon。

交付内容：

- SSH、WSL 和远程 Linux 目标统一管理
- Remote Daemon 心跳
- 断线补偿
- 远程 Worktree
- 远程 Worker 日志和交付物
- 宿主机在线和资源状态
- 移动推送

验收标准：

- Daemon 可以部署到一台持续在线的服务器
- 手机不需要和服务器处于同一局域网
- 控制端关闭后 Worker 仍可以完成任务
- 服务器重启后 Job 可以恢复或明确进入可恢复失败状态

## 九、建议的代码拆分

### Protocol

在 `packages/protocol/src/index.ts` 增加：

- BotJob 类型和状态
- BotRun 类型和状态
- BotTrigger 类型
- BotInboxItem 类型
- PairingSession 类型
- RemoteDevice 类型
- RemoteScope 类型
- RemoteCommand 类型
- WebSocket Resume 消息

### Core

在 `packages/core/src` 增加（高频流水与事件日志采用 append-only JSONL，与 `event-tree.ts` 保持一致）：

- `bot-jobs.ts`（兼容并迁移现有 `BotWorkItem`）
- `bot-runs.ts`
- `bot-inbox.ts`
- `bot-checkpoints.ts`
- `remote-devices.ts`
- `event-journal.ts`（append-only JSONL + `sequence` 游标回放）

### Daemon

在 `apps/daemon/src/services` 增加或演进：

- `bot-job-queue.ts`
- `bot-event-bus.ts`
- `bot-automation-runner.ts`
- `bot-inbox-service.ts`（聚合 Task Approval、HITL 提问与 Bot 决策项）
- `remote-session-manager.ts`
- `remote-command-gateway.ts`
- 扩展现有 `pairing.ts`（升级为 PairingSession、设备公钥与 Refresh/Access Token 管理，不另建平行配对服务）
- 复用现有 `tunnel.ts` 与 `mobile-push.ts`

现有 `remote-bridge.ts` 负责本机、WSL 和 SSH 目标连接。它应继续负责执行目标发现和隧道建立，不应承担用户认证和业务命令授权。

### Client SDK

在 `packages/client-sdk/src` 增加：

- Access Token 自动刷新
- 设备配对 API
- Resume 游标管理
- Snapshot 和增量事件合并
- 远程命令请求封装
- 连接质量和延迟遥测

### Web 和 Mobile

增加以下界面：

- Bot Home
- Needs You
- Remote Devices
- Pairing QR
- Connection Status
- Remote Run Detail
- Remote Approval
- Remote Emergency Stop

## 十、风险和应对

| 风险 | 影响 | 应对 |
| --- | --- | --- |
| Bot 运行状态只在内存中 | 重启后丢任务 | Job、Run 和 Checkpoint 持久化 |
| 多 Bot 配置来源不一致 | 串用模型和工作目录 | 统一通过 BotProfile 创建运行上下文 |
| 远程 Token 长期有效 | 设备丢失后无法撤销 | 短期 Access Token 和可撤销 Refresh Token |
| Relay 成为数据泄露点 | 暴露任务和日志 | 在现有 HMAC 房间鉴权之上增加应用层 E2EE（AES-GCM 帧加密与密钥轮换），Relay 不解析明文 |
| 外部消息诱导 Bot 执行 | 供应链和提示注入风险 | 外部内容标记为不可信数据，`Look Around`/`Memory Upkeep` 由运行时硬约束权限，写操作默认审批 |
| 长期巡检或 Webhook 抖动导致 Token 失控 | 费用暴增与死循环 | Trigger 冷却时间、单日/单 Job 预算上限、连续失败自动熔断暂停并通知 Inbox |
| 高频事件与 Run 写入拖慢单 JSON 存储 | 磁盘写入放大或状态损坏 | 主状态存摘要与索引，`event-journal` 与历史 `BotRun` 采用 append-only JSONL |
| 电脑休眠或断电 | 长任务中断 | 远程常驻 Daemon、恢复状态和明确失败原因 |
| 自动化过多打扰用户 | 用户关闭 Bot | 只在需要决策时进入 Inbox，支持静默和聚合通知 |
| 过早支持太多连接器 | 维护成本上升 | 先完成 Webhook、飞书和 GitHub CI 闭环 |

## 十一、第一批开发任务

建议按照以下顺序开始。

1. 统一 BotProfile 和运行上下文
2. 定义并构建 BotJob、BotRun、BotInboxItem
3. 建立持久化队列和恢复机制
4. 把动作卡片迁移到 Job 和 Run
5. 做 Bot Home 和 Needs You
6. 增加只读 Look Around 和无工具 Memory upkeep
7. 打通 Task、Worker、Worktree 和交付物
8. 完成局域网二维码配对
9. 完成 WebSocket 序列号和断点恢复
10. 用一个 GitHub CI Webhook 和一个飞书 Bot 场景做端到端验收

## 十二、最终验收场景

### 场景一：CI 失败

GitHub CI 失败后，Webhook 进入 Daemon。Bot 创建 Job，分析失败原因，在 Bot Home 展示结论。如果判断为真实失败，Bot 请求用户批准创建 Worker。用户在手机上批准，Worker 在隔离 Worktree 中修复并运行测试，Bot 返回 Diff、测试结果和分支。

### 场景二：日常项目简报

每个工作日早上，Bot 只读扫描任务、Run、提交和审批，生成简报并发送到 Bot Home 和飞书。它不会修改代码，也不会自动发送外部消息，除非用户明确开启该岗位权限。

### 场景三：远程审批

桌面端关闭后，服务器上的 Daemon 继续运行 Worker。手机通过 Relay 恢复连接，先获取完整快照，再补齐断线期间的事件。用户在手机上完成审批，Daemon 继续执行并把结果同步到所有控制端。

## 十三、决策建议

Phasor 下一阶段应优先建设“可靠的员工运行时”和“安全的跨端控制面”，暂时减少对更多 UI 装饰和更多 Bot 群聊能力的投入。

最小可交付目标是：

> 一个有明确岗位、能持续运行、能接收事件、能创建隔离 Worker、能等待用户决策、能从手机远程控制并且所有过程可追溯的研发数字员工。

