<div align="center">

<img src="./apps/desktop/assets/icon.svg" alt="Phasor Logo" width="84" height="84" />

# Phasor

**本地优先的跨平台多 Agent 编排与交付工作台**  
*Local-First Multi-Agent Orchestration & Delivery Workbench*

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Hono](https://img.shields.io/badge/Hono-Daemon-E36002?style=flat-square)
![Electron](https://img.shields.io/badge/Electron-34-47848F?style=flat-square&logo=electron&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![pnpm](https://img.shields.io/badge/pnpm-Monorepo-F69220?style=flat-square&logo=pnpm&logoColor=white)

</div>

---

## 产品定位与解决痛点

**Phasor** 是一款面向开发者与工程团队的**本地优先（Local-First）、跨平台（Windows / macOS / Linux）开箱即用多 Agent 编排工作台**。

它以独立的后台 Node.js Daemon 为控制中枢，通过统一领域模型同时驱动多套同步视图，并以双层多协议传输层原生接入各类主流 AI 编程智能体 CLI，解决多工具割裂、并行修改冲突、额度耗尽中断、过程难溯源与离桌失联五大痛点：

1. **多工具统一调度**：告别在多个终端与客户端窗口之间反复切换，在一个瓷白光学工作台内统筹全部会话与工程任务。
2. **Git Worktree 并行零冲突**：每个工程任务自动分配独立分支与隔离 Worktree 目录，多个 Agent 同时改代码互不踩踏。
3. **额度不断档与无缝交棒**：实时监控多账号双周期（5h / 周）额度，限流自动熔断并生成「原始目标 + 真实 Git Diff + 关键节点摘要」交接单，一键交棒给备用账号或备用 Agent 续跑。
4. **关窗续跑与全端遥控**：执行生命周期托管于独立后台 Daemon，关闭桌面窗口不中断任务；同一套 WebUI 支持局域网手机浏览器访问，并内置 Telegram / 飞书双向同步。

---

## 核心特性

### 1. 三模式左侧导航中枢（`Bot` · `会话` · `任务`）
- **Bot（私人调度官）**：一键开启/休眠的常驻个人助手工作区，集成 **调度对话 / 巡检告警 / 进度简报 / 自动化剧本 / 偏好记忆** 五大频道。
- **会话（Sessions）**：免开 Worktree 的轻量对话模式，支持按工作区一键发起 `新建会话` 与上下文切换，并支持一键 **`转为任务`** 升级为完整工程任务。
- **任务（Tasks）**：完整的并行工程任务管理，支持状态筛选（`全部` / `执行中` / `待验收` / `待开始` / `异常`）、子任务清单进度、高优先级标识、待审批提醒与拖拽上画布。

### 2. 三大同步主视图（同一底层状态，三种视角）
- **聊天流（Chat）**：流式打字机渲染（`node.delta`）、可折叠思考与工具调用卡片、输入坞 `@` 专员/Agent/文件补全、`/` 快捷指令模板与一键交棒切换。
- **任务看板 2.0（Board）**：`待开始 / 执行中 / 待验收 / 已完成` 多列看板，支持异常/待批显性置顶、卡片内直启与审批、拖入列自动触发执行/预审、按项目或 Agent 泳道分组及批量治理。
- **空间画布（Canvas）**：基于 `@xyflow/react` 的二维无限画布，支持多任务窗口并排总览、小地图导航、自动预设布局与广播控制。

### 3. 右下角五合一内置工作台（`文件` · `Git` · `过程树` · `浏览器` · `终端`）
围绕当前选中的任务 Worktree 自动联动，可拖拽调宽、多面板堆叠或独享最大化：
- **文件（Files）**：工作区目录树懒加载、文件名快速检索、代码/Markdown 预览与轻量编辑，融合交付物溯源直达过程树节点。
- **Git 工作台（Git）**：分支概览、`新建分支 / Fetch / Pull / Push / Commit` 快捷操作、本地与远程分支树、提交历史检索与彩色 Diff 审查。
- **激光过程树 2.0（Process Tree）**：基于 JSONL 事件树（`id → parentId`）同屏呈现推理与工具脉络，支持紧凑时间轴与 2D 拓扑图双视图切换、中间噪点折叠、节点分叉（Fork）与双分支对照。
- **内置浏览器（Browser）**：桌面端基于 Electron 原生 `<webview>`（Web 端基于 `<iframe>`），支持记住各任务本地开发预览地址。
- **内置终端（Terminal）**：基于 `node-pty` + `xterm.js` 的多标签交互式终端，自动定位至当前任务 Worktree，支持日常构建测试与 CLI 登录。

### 4. 两层多协议智能体接入架构
- **Layer 1 — 可复用传输层（`packages/adapters/src/transports/`）**：
  - `transport-jsonrpc.ts`：双向 JSON-RPC 2.0 over stdio（常驻多轮会话、审批拦截、实时打断与 Windows 进程树清理）。
  - `transport-acp.ts`：标准 Agent Client Protocol (ACP) 客户端（支持 `session/load`、`session/cancel` 与交互式审批）。
  - `transport-http-sse.ts`：本地 HTTP + SSE 流式客户端。
  - `process-helper.ts`：NDJSON 行流封装、Windows `.cmd` 垫片直连解析与系统代理自动注入。
- **Layer 2 — 独立智能体插件（`packages/adapters/src/`）**：
  - 主力引擎：**Antigravity (`agy` 原生 + ACP 双模一键切换与自动降级)**、**Claude Code**、**Codex CLI**、**Pi CLI**、**DeepSeek Harness**。
  - 扩展与内置引擎：**Gemini CLI (ACP)**、**OpenCode (ACP)**、**Phasor Simulator**（离线演练与回归验证引擎）。

### 5. Phasor Bot 个人助手中枢
- **自然语言全局调度**：一句话拆解复合需求并自动创建隔离 Worktree 任务，按实时额度健康度智能指派 Agent 并行执行，或汇总多任务变更 Diff。
- **主动巡检与报错自愈**：监听异常/限流事件与审批卡点，提供原因诊断与一键救援交棒；在 `Autopilot` 模式下自动交棒给健康备用引擎续跑，并支持一键生成研发进展简报。
- **个人偏好记忆与剧本（Playbooks）**：支持 `记住：...` 自动学习与手动维护项目路径、编码规范和 Agent 分工策略；内置多套可复用多步工作流剧本。
- **桌面端 + Telegram / 飞书双向分身**：支持 Telegram Long Polling（免公网 IP）与飞书事件订阅/出站 Webhook 同步，桌面端与手机 IM 共享同一助手上下文。

---

## 系统架构与目录结构

```text
┌──────────────────────────────────────────────────────────────────────┐
│            客户端层：Electron 桌面端 / 浏览器 WebUI / 手机 / IM Bot     │
│        (React 19 · Bot / 会话 / 任务 · 看板 / 画布 · 中英双语)          │
└──────────────────────────────────▲───────────────────────────────────┘
                                   │ HTTP + WebSocket (/ws & /ws/terminal)
┌──────────────────────────────────▼───────────────────────────────────┐
│              控制面层：@phasor/daemon (Hono + EventBus)               │
│   任务调度 · Phasor Bot · @委派 · 交棒 · Worktree · 交付物 · 终端      │
└──────────────────────────────────▲───────────────────────────────────┘
                                   │ 统一 AdapterStreamEvent
┌──────────────────────────────────▼───────────────────────────────────┐
│             多协议适配层：@phasor/adapters (两层传输隔离)               │
│  [Native Stream-JSON]  Antigravity(agy) / Claude / Pi / DSH          │
│  [Native JSON-RPC]     Codex CLI                                     │
│  [Standard ACP]        Gemini CLI / OpenCode / Antigravity(ACP)      │
│  [HTTP-SSE / Builtin]  本地服务型 Agent / Phasor Simulator             │
└──────────────────────────────────────────────────────────────────────┘
```

| 目录 | 职责说明 |
| :--- | :--- |
| [`packages/protocol/`](./packages/protocol/) | 唯一领域契约源（Zod Schema 校验 `Task`、`Run`、`EventNode`、`Artifact`、`QuotaProfile`、`BotSettings` 及 REST/WS 事件） |
| [`packages/core/`](./packages/core/) | 本地原子持久化（`storage.ts`）、JSONL 过程树（`event-tree.ts`）、Git Worktree 隔离与 Diff（`worktree.ts`）、交棒摘要（`handover.ts`） |
| [`packages/adapters/`](./packages/adapters/) | 传输层协议实现与 8 个 Agent 插件适配、本地 CLI 与账号/额度自动探测 |
| [`apps/daemon/`](./apps/daemon/) | 独立 Node.js 控制面（Hono REST + `ws` 广播、`PhasorBotController`、终端托管、插件与 MCP 探测、静态 WebUI 托管） |
| [`apps/web/`](./apps/web/) | React 19 + Vite + Tailwind CSS v4 + Zustand 统一前端（默认简体中文，支持一键切换 English） |
| [`apps/desktop/`](./apps/desktop/) | 轻量 Electron 桌面外壳，通过 `ELECTRON_RUN_AS_NODE=1` 拉起/接管独立后台 Daemon |
| [`docs/PROJECT_PLAN.md`](./docs/PROJECT_PLAN.md) | 产品与分阶段研发路线图 |

---

## 快速开始（Quick Start）

### 环境要求
- **Node.js** `>= 22.0.0`
- **pnpm** `>= 9.0.0`
- **Git**（用于 Worktree 隔离与 Diff 审查）

### 1. 安装依赖与全量构建

```bash
pnpm install
pnpm build
pnpm typecheck
```

> Windows 国内网络环境安装 Electron 可按需配置镜像：
> ```powershell
> $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
> ```

### 2. 启动 Electron 桌面端（自动拉起独立 Daemon）

```bash
pnpm dev:desktop
```

### 3. 启动无头 Daemon + 浏览器 WebUI（支持局域网 / 手机访问）

```bash
# Windows PowerShell
$env:PHASOR_HOST = "0.0.0.0"
$env:PHASOR_PORT = "4318"
pnpm start:daemon
```

启动后在浏览器打开 `http://127.0.0.1:4318`（或手机端访问局域网地址 `http://<your-lan-ip>:4318`）。

### 4. 打包桌面端安装程序

```bash
# 打包 Windows 安装程序与绿色免安装目录（输出至 release/）
pnpm dist:win

# 按当前操作系统打包（Win .exe / macOS .dmg / Linux .AppImage）
pnpm dist:desktop
```

---

## 安全与隐私边界

- **本地优先零遥测**：所有任务状态、过程树、偏好记忆与凭证均保存在本地数据目录（`~/.phasor`），Phasor 不采集也不向第三方上传任何 API Key 或账号数据。
- **凭证内存级按需注入**：多账号 `QuotaProfile.envOverrides`、第三方服务商 API Key 与 Bot IM Token 在持久化后通过接口脱敏掩码返回，仅在启动对应子进程或连接 IM 时注入内存，不写入日志、过程树或 WebSocket 广播。
- **路径越权防护**：工作区文件读写与交付物预览接口严格校验解析路径位于任务 `worktreePath` 边界之内，防止目录穿越。
