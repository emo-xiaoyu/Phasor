<div align="center">

<img src="./apps/desktop/assets/icon.png" alt="Phasor Logo" width="92" height="92" />

# Phasor

**本地优先的跨平台多 Agent 编排与交付工作台**  
*Local-First Multi-Agent Orchestration & Delivery Workbench*

<p>
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-0EA5E9?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Hono-Daemon-F97316?style=flat-square" alt="Hono Daemon" />
  <img src="https://img.shields.io/badge/Electron-34-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 34" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Unified_ACP-v1.0-10B981?style=flat-square" alt="Unified ACP v1.0" />
  <img src="https://img.shields.io/badge/Built--in_MCP-47_Tools-6366F1?style=flat-square" alt="Built-in MCP 47 Tools" />
</p>

<p>
  <a href="#-核心特色与动态展示">核心特色</a> ·
  <a href="#-已接入的-agent-引擎矩阵">支持引擎</a> ·
  <a href="#-内置-mcp-与-skills-能力底座">MCP &amp; Skills</a> ·
  <a href="#-系统架构与目录结构">系统架构</a> ·
  <a href="#-快速开始quick-start">快速开始</a> ·
  <a href="#-加入-phasor-交流群">交流群</a>
</p>

<br />

<img src="./docs/assets/hero-showcase.svg" alt="Phasor Multi-Agent Orchestration Hero Showcase" width="100%" />

</div>

---

## 为什么选择 Phasor？

开发者每天在 **Antigravity、Claude Code、Codex CLI、CodeBuddy、Kimi CLI、Gemini CLI、OpenCode、Pi CLI、DeepSeek Harness** 之间来回切换：每个工具都有独立的窗口、独立的额度、互不相通的上下文，并行改代码还经常把工作区改乱。

**Phasor** 以独立的本地后台 Node.js Daemon 为控制中枢，通过 **Unified ACP v1.0 + 混合多协议传输层** 将全部主流 AI 编程智能体统一接入同一瓷白光学工作台，彻底解决五大工程痛点：

1. **多引擎同台编排协作**：既支持一句 `@claude @codex @codebuddy` 在会话内并行/串行光球委派并由主控 Agent 自动汇总，也支持一键开启独立 Git Worktree 协作子主题（`phasor/sub-*`），多模型协同零踩踏。
2. **全引擎统一的现代交互体验**：无论底层是哪个 Agent，都能统一享有**聊天内联交互预览（`html-preview` / Mermaid / SVG / 媒体）**、**人机协同提问卡片（HITL）**、**明文思考流**、**实时子代理步骤追踪**与**上下文占用百分比环**。
3. **统一能力底座，零重复配置**：Phasor 自动为每个 Agent 挂载唯一的 **47 工具内置 MCP（`phasor-workbench`）** 与 **4 个内置技能**，一次配置即可让所有引擎共用实时联网搜索、内置预览浏览器、桌面控制与多智能体编排。
4. **多账号额度监控 + 自动熔断交棒**：实时监测 5h / 周额度与套餐余额，支持多账号槽位隔离与第三方便携服务商内存分发（不污染本机 CLI 原生配置），触发限流自动生成含真实 Git Diff 的交接单，一键交棒不断档。
5. **关窗续跑 + 全端遥控**：执行生命周期托管于后台 Daemon，关闭窗口任务不中断；支持局域网手机 WebUI、Telegram 与飞书双向分身遥控，以及 WSL / SSH 远程工作区。

---

## ✨ 核心特色与动态展示

### 1. 多 Agent 协同编排：会话内联光球委派 + 协作子主题隔离

<div align="center">
  <img src="./docs/assets/demo-delegation-collab.svg" alt="Phasor Inline Orb Delegation and Collaborative Sub-Topics Demo" width="100%" />
</div>

- **会话内联委派（光球卡片 + 右侧详情抽屉）**：
  - 支持手动 `@agent`（并行或串行流水线）与主控 Agent 通过 `phasor_delegate_agents` 自主调度；
  - 实时呈现**主会话光球 → 脉冲激光 → 执行中流光委派卡片**，被委派引擎自动以全自动模式沿用上次模型执行；
  - 点击卡片滑出右侧详情抽屉，可随时查看完整思考与工具步骤，并**直接在抽屉内向该委派 Agent 追问微调**；全部完成后自动唤醒主会话总控汇总结果。
- **协作子主题（`+ 新建子主题` / 分屏 / 独立 Git Worktree）**：
  - 需要长周期深度开发或并行改动代码时，可开启子主题并自动签出 `phasor/sub-*` 独立隔离分支；
  - 支持多 Agent 分屏对照、子主题完成后自动汇报唤醒父主题，以及安全的一键**合并回主分支**工作流。

---

### 2. 瓷白光学多视图 + 全引擎内联交互预览 + 五合一右侧工作台

<div align="center">
  <img src="./docs/assets/demo-workbench-preview.svg" alt="Phasor Unified Workbench, Inline Preview, HITL Questions and 5-in-1 Inspector Demo" width="100%" />
</div>

- **三大同步主视图**（共享同一底层状态，无缝切换）：
  - **聊天流（Chat）**：60fps 丝滑流式输出、**全引擎原生内联交互预览**（```` ```html-preview ```` 与自包含 ```` ```html ```` 自动展开为可交互沙箱卡片，支持预览 / 源码 / 全屏放大 / 一键复制）、Mermaid / SVG / KaTeX / 本地音视频渲染；
  - **任务看板 2.0（Board）**：`待开始 / 执行中 / 待验收 / 已完成` 多列看板、待审批与异常显性置顶、拖入列自动触发执行或代码预审、按项目 / Agent 泳道治理；
  - **空间画布（Canvas）**：基于 `@xyflow/react` 的二维无限画布，支持多任务窗口并排监控、小地图导航与广播控制。
- **人机协同复杂任务提问（HITL）**：
  - 统一适配各 Agent 原生提问工具与 `phasor_ask_user`，遇到方案分歧或关键决策时自动弹出单选 / 多选 / 推荐标记 / 自定义输入卡片，干净挂起等待确认后无缝继续执行。
- **右下角五合一联动工作台（`文件` · `Git` · `过程树` · `浏览器` · `终端`）**：
  - **文件（Files）**：工作区目录树、**Markdown 预览与源码/Diff 实时翡翠绿搜索高亮与定位**、对话 `#L` 行号直达、行内红绿 Diff、一键在 VS Code / Cursor / 记事本 / 资源管理器中打开；
  - **Git 工作台**：分支概览、`Commit / Fetch / Pull / Push`、历史检索与彩色 Diff；
  - **激光过程树 2.0**：基于 JSONL 事件树（`id → parentId`）同屏展示推理脉络与子代理轨迹，支持时间轴与 2D 拓扑双视图及节点分叉（Fork）；
  - **内置预览浏览器**：桌面端原生 `<webview>` 实时预览本地开发服务，支持页面元素拾取直传对话与 Agent 自动化操作；
  - **内置多标签终端**：`node-pty` + `xterm.js` 自动定位至当前任务 Worktree。

---

### 3. 统一能力底座：内置 47 工具 MCP + 4 大内置技能 + 额度与成本治理

<div align="center">
  <img src="./docs/assets/demo-unified-ecosystem.svg" alt="Phasor Unified Built-in MCP, 4 Skills, Web Search and Multi-Account Quota Pool Demo" width="100%" />
</div>

- **统一实时联网搜索（`phasor_web_search` / `phasor_web_fetch`）**：
  - 在「设置 → 实时联网搜索」统一配置 Tavily / Brave / Exa / Serper / Bocha / SearXNG / DuckDuckGo 等多家搜索源，所有 Agent 无需各自折腾即可实时联网检索与抓取网页正文。
- **统一服务商分发 & 多账号额度池**：
  - 一次配置第三方 API 服务商（同时支持 `OpenAI` / `Anthropic` / `OpenAI Responses` 三协议），内存级注入不改写本机 CLI 原生配置文件；
  - 实时追踪双周期（5h / 周）额度与 Token 套餐余量，支持多账号独立凭证槽位（`~/.phasor/accounts/`）及限流自动切换备用账号。
- **用量统计、过程图标预设与个性化外观**：
  - 设置页内置**统计与使用情况仪表盘**（按引擎 / 模型 / 时间周期统计 Token 消耗与 USD / CNY 估算费用）；
  - 提供 **4 套执行过程图标预设**（瓷白极简 / 柔光语义 / 棱镜徽章 / 经典素简），支持展开预览全部 23 项过程状态图标；
  - 侧边栏与输入区实时展示**上下文占用百分比环**（绿 / 黄 / 红预警），支持会话右键置顶、重命名、归档与删除。

---

### 4. Phasor Bot 个人助手、DAG 工作流与全端遥控

- **Phasor Bot（个人调度官 & Bot 编队）**：集成 **调度对话 / 巡检告警 / 进度简报 / 自动化剧本 / 偏好记忆** 五大频道，支持定时巡检、异常自动诊断与 `Autopilot` 自动交棒救援。
- **DAG 工作流与 Heartbeat 定时任务**：可视化编排多步骤多 Agent 流水线，内置 `maxRuns` 预算熔断器防止失控循环。
- **手机端与 IM 双向分身**：桌面端与手机浏览器共享同一 WebUI，内置 Telegram Long Polling（免公网 IP）与飞书双向消息同步，以及弹幕提醒与语音播报。

---

## 🤖 已接入的 Agent 引擎矩阵

| 智能体引擎 | 协议架构 | 通信通道 | 核心能力支持 |
| :--- | :--- | :--- | :--- |
| **Antigravity (`agy`)** | Tier A · Native ACP | ACP（推荐） / Native | 双向审批、明文思考、5h/周额度探针、原生斜杠命令、多模态 |
| **Claude Code** | Tier B · Hybrid Bridge | Native（推荐） / ACP 桥接 | 明文思考、子代理轨迹追踪、自定义命令扫描、服务商分发、多账号槽位 |
| **Codex CLI** | Tier B · Hybrid Bridge | Native JSON-RPC / ACP 桥接 | `app-server` 双向会话、5h/周额度探针、服务商分发、审批拦截 |
| **CodeBuddy** | Tier A · Native ACP | ACP | 原生 ACP 全流式、额度/点数追踪、内置 MCP 与内联预览 |
| **Kimi CLI** | Tier A · Native ACP | ACP | 原生 ACP 接入、Skills 自动同步、原生 MCP 同步 |
| **Gemini CLI** | Tier A · Native ACP | ACP | 标准 ACP、动态模型与斜杠命令发现 |
| **OpenCode** | Tier A · Native ACP | ACP | 标准 ACP、子会话步骤追踪、多厂商服务商分发（64k 输出 + 视觉） |
| **Pi CLI** | Tier B · Hybrid Bridge | Native Stream | 实时思考流、自定义扩展子代理、多厂商服务商分发（64k 输出） |
| **DeepSeek Harness (`dsh`)** | Tier A · Managed ACP | ACP / Native | Phasor 托管运行时（v0.8.0）、20 轮工具循环 + 强制总结、多模态看图、内置联网 |
| **自定义 ACP Agent** | Tier A · Custom ACP | Standard ACP | 设置页一键添加任意支持 ACP 协议的第三方或自研 Agent，实时握手探测 |
| **Phasor Simulator** | Tier C · Built-in | Built-in | 零消耗离线演示、审批演练与回归验证引擎 |

---

## 🧩 内置 MCP 与 Skills 能力底座

### 1 个统一内置 MCP Server：`phasor-workbench`（共 47 个工具）
Phasor 启动任何 Agent 时都会在运行期**自动挂载**（零侵入，不改原配置）；同时在 **设置 → MCP 服务管理** 支持一键或按需写入 Claude / Antigravity / Gemini / Codex / OpenCode / CodeBuddy / Kimi 原生配置，方便在独立终端 CLI 中直接调用：

- **任务与看板 CRUD（10 个）**：`phasor_get_task_context`、`phasor_update_checklist`、`phasor_spawn_subtopic`、`phasor_advance_status`、`phasor_list_tasks`、`phasor_get_task`、`phasor_create_task`、`phasor_update_task_status`、`phasor_start_run`、`phasor_handover_task`
- **多智能体委派与协作子主题（4 个）**：`phasor_get_orchestration_guide`、`phasor_delegate_agents`、`phasor_spawn_worker`、`phasor_list_workers`
- **人机协同交互提问（1 个）**：`phasor_ask_user`
- **统一实时联网搜索与抓取（2 个）**：`phasor_web_search`、`phasor_web_fetch`
- **内置浏览器自动化（14 个）**：导航、DOM/ARIA 快照、点击、输入、下拉、拖拽、悬浮、按键、等待、审查、滚动、Eval、Console 日志、截屏
- **计算机桌面控制（12 个）**：Windows 原生 UI Automation 窗口列举、聚焦、控件树、截屏、键鼠与剪贴板控制（带安全白/黑名单护栏与紧急制动）
- **技能指南、交付物与引擎发现（4 个）**：`phasor_get_skill_guide`、`phasor_list_artifacts`、`phasor_read_artifact`、`phasor_list_agents`

### 4 个内置技能（支持一键同步与按需单 Agent 分发）

| 内置 Skill | 定位与作用 | 设置页入口 |
| :--- | :--- | :--- |
| **`phasor-workbench`** | 工作台上下文控制 + **全引擎聊天内联交互预览（`html-preview` / Mermaid / SVG / 本地媒体）**规范 | 设置 → 技能管理（启动自动同步 + 支持一键/单 Agent 重同步） |
| **`phasor-orchestration`** | 多智能体编排指南（会话内联光球委派 vs 协作子主题 Worktree 隔离与自动汇总） | 设置 → 多 Agent 编排 |
| **`phasor-browser`** | 操控 Phasor 右下角内置预览浏览器，闭环完成前端联调、截屏与查错 | 设置 → 浏览器与计算机控制 |
| **`phasor-computer`** | 操控本机桌面窗口与原生控件（高权限按需勾选开启，配审计日志与急停热键） | 设置 → 浏览器与计算机控制 |

---

## 🏛 系统架构与目录结构

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│            客户端层：Electron 桌面端 / 浏览器 WebUI / 手机端 / IM Bot         │
│    (React 19 · Bot / 会话 / 任务 · 聊天 / 看板 / 画布 · 五合一工作台 · 双语)   │
└────────────────────────────────────▲─────────────────────────────────────────┘
                                     │ HTTP + WebSocket (/ws & /ws/terminal)
┌────────────────────────────────────▼─────────────────────────────────────────┐
│                控制面层：@phasor/daemon (Hono + EventBus)                     │
│  任务编排 · 光球委派 · 协作子主题 · 47 工具内置 MCP · Bot · Worktree · 终端    │
└────────────────────────────────────▲─────────────────────────────────────────┘
                                     │ 统一 AdapterStreamEvent / AdapterDelta
┌────────────────────────────────────▼─────────────────────────────────────────┐
│              统一 ACP 优先多协议适配层：@phasor/adapters                       │
│  [Tier A · Native/Custom ACP]  Antigravity / CodeBuddy / Kimi / Gemini /     │
│                                OpenCode / DSH / 任意自定义 ACP Agent          │
│  [Tier B · Hybrid ACP Bridge]  Claude Code / Codex CLI / Pi CLI              │
│  [Tier C · Built-in]           Phasor Simulator                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

| 目录 | 职责说明 |
| :--- | :--- |
| [`packages/protocol/`](./packages/protocol/) | 唯一领域契约源（Zod Schema 校验 `Task`、`Run`、`EventNode`、`Artifact`、`QuotaProfile`、`CustomAcpAgentConfig` 及 REST/WS 事件） |
| [`packages/core/`](./packages/core/) | 本地原子持久化（`storage.ts`）、JSONL 过程树（`event-tree.ts`）、Git Worktree 隔离与合并（`worktree.ts`）、交棒摘要（`handover.ts`） |
| [`packages/adapters/`](./packages/adapters/) | 统一 ACP 传输层、CLI 生命周期与多账号隔离、额度探针、服务商内存分发及 10+ 引擎适配 |
| [`packages/client-sdk/`](./packages/client-sdk/) | 跨端共享 HTTP / WebSocket 客户端 SDK |
| [`apps/daemon/`](./apps/daemon/) | 独立 Node.js 控制面（Hono REST + `ws` 广播、内置 MCP Server、编排/浏览器/桌面控制/联网搜索服务、Bot 控制器、终端托管） |
| [`apps/web/`](./apps/web/) | React 19 + Vite + Tailwind CSS v4 + Zustand 统一工作台前端（默认简体中文，支持一键切换 English） |
| [`apps/desktop/`](./apps/desktop/) | 轻量 Electron 34 桌面外壳，通过 `ELECTRON_RUN_AS_NODE=1` 拉起/接管独立后台 Daemon |
| [`docs/ACP_STANDARD.md`](./docs/ACP_STANDARD.md) | Phasor 统一 ACP 标准规范（v1.0） |
| [`docs/PROJECT_PLAN.md`](./docs/PROJECT_PLAN.md) | 产品路线图与里程碑定义 |

---

## 🚀 快速开始（Quick Start）

### 环境要求
- **Node.js** `>= 22.0.0`
- **pnpm** `>= 9.0.0`
- **Git**（用于 Worktree 隔离、分支合并与 Diff 审查）

### 1. 克隆并构建项目

```bash
git clone https://github.com/emo-xiaoyu/Phasor.git
cd Phasor
pnpm install
pnpm build
pnpm typecheck
```

> Windows 国内网络环境安装或打包 Electron 时可按需配置镜像：
> ```powershell
> $env:ELECTRON_MIRROR = "https://npmmirror.com/mirrors/electron/"
> ```

### 2. 启动 Electron 桌面端（自动拉起独立后台 Daemon）

```bash
pnpm dev:desktop
```

### 3. 启动无头 Daemon + 浏览器 WebUI（支持局域网 / 手机访问）

```powershell
# Windows PowerShell
$env:PHASOR_HOST = "0.0.0.0"
$env:PHASOR_PORT = "4318"
pnpm start:daemon
```

启动后访问 `http://127.0.0.1:4318`（或手机浏览器访问 `http://<your-lan-ip>:4318`）。

### 4. 运行测试与打包桌面端安装程序

```bash
# 运行全量单元测试与集成测试
pnpm test

# 打包 Windows 安装程序与免安装目录（输出至 release/）
pnpm dist:win

# 按当前操作系统打包（Windows .exe / macOS .dmg / Linux .AppImage）
pnpm dist:desktop
```

---

## 🔒 安全与隐私边界

- **本地优先零遥测**：所有任务状态、过程树、偏好记忆与凭证均保存在本地 `~/.phasor` 目录，不采集也不向第三方上传任何代码、API Key 或账号数据。
- **凭证内存级按需注入**：多账号 `QuotaProfile.envOverrides`、第三方服务商 API Key 与 Bot IM Token 仅在拉起目标子进程或连接 IM 时注入内存，绝不写入日志、过程树或 WebSocket 广播，也不篡改本机 CLI 原生配置文件。
- **路径越权与高危操作护栏**：文件读写与交付物预览严格校验工作区边界；计算机桌面控制默认关闭并内置敏感进程黑名单与紧急制动热键。

---

## 💬 加入 Phasor 交流群

欢迎扫码加入 **Phasor 官方 QQ 交流群**，一起交流多 Agent 编排工作流、反馈 Bug / 功能建议、获取最新桌面端测试包与实践经验：

<div align="center">

<img src="./docs/assets/qq-group-qr.jpg" alt="Phasor QQ 交流群二维码" width="260" />

**phasor交流群 · QQ 群号：`1077815165`**  
*手机 QQ 扫一扫二维码，或直接搜索群号加入*

</div>
