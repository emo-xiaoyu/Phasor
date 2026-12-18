<div align="center">

<img src="./apps/desktop/assets/icon.png" alt="Phasor Logo" width="92" height="92" />

# Phasor

**本地优先的跨平台多 Agent 编排与交付工作台**  
*Local-First Multi-Agent Orchestration & Delivery Workbench*

<p>
  <a href="./README.md"><strong>English</strong></a> · <strong>简体中文</strong>
</p>

<p>
  <a href="https://github.com/emo-xiaoyu/Phasor/releases"><img src="https://img.shields.io/github/v/release/emo-xiaoyu/Phasor?include_prereleases&style=flat-square&color=10B981&label=Release" alt="GitHub Release" /></a>
  <a href="https://appimage.github.io/Phasor/"><img src="https://img.shields.io/badge/AppImageHub-已收录-2C974B?style=flat-square&logo=linux&logoColor=white" alt="AppImageHub 已收录" /></a>
  <a href="https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json"><img src="https://img.shields.io/badge/iOS-AltStore_源-007AFF?style=flat-square&logo=apple&logoColor=white" alt="iOS AltStore Source" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License: GPL-3.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Win%20%7C%20macOS%20%7C%20Linux%20%7C%20Android%20%7C%20iOS-0EA5E9?style=flat-square" alt="Platforms" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-0EA5E9?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Electron-34-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 34" />
  <img src="https://img.shields.io/badge/Unified_ACP-v1.0-10B981?style=flat-square" alt="Unified ACP v1.0" />
  <img src="https://img.shields.io/badge/Built--in_MCP-55_Tools-6366F1?style=flat-square" alt="Built-in MCP 55 Tools" />
</p>

<p>
  <a href="#-多平台安装包下载">全端下载与手机 App</a> ·
  <a href="#-实机操作演示">实机演示</a> ·
  <a href="#-核心特色与实机截图">核心截图与远程控制</a> ·
  <a href="#-已接入的-agent-引擎矩阵">支持引擎</a> ·
  <a href="#-内置-mcp-与-skills-能力底座">MCP &amp; Skills</a> ·
  <a href="#-快速开始quick-start">源码构建</a> ·
  <a href="#-加入-phasor-交流群">QQ 交流群</a>
</p>

<br />

<img src="./docs/assets/phasor-hero-desktop-mobile.png" alt="Phasor — 桌面端与手机端协同多 Agent 编排工作台" width="100%" />

</div>

---

## 📦 多平台安装包下载

前往 [**GitHub Releases**](https://github.com/emo-xiaoyu/Phasor/releases) 一键下载各平台桌面客户端（内置独立后台 Daemon，开箱即用）以及原生 **Android / iOS** 伴侣 App：

| 平台 | 架构 / 客户端形态 | 安装包格式 | 下载与商店入口 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `.exe`（NSIS 安装程序） | [下载 Windows 版](https://github.com/emo-xiaoyu/Phasor/releases/latest) |
| **macOS** | `Apple Silicon (arm64)` / `Intel (x64)` | `.dmg` / `.zip` | [下载 macOS 版](https://github.com/emo-xiaoyu/Phasor/releases/latest) |
| **Linux** | `x64` | `.AppImage` / `.deb` | [下载 Linux 版](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**AppImageHub 官方目录**](https://appimage.github.io/Phasor/) |
| **Android** | 原生 Kotlin + Jetpack Compose（M3） | 通用 `.apk` | [下载 Android APK](https://github.com/emo-xiaoyu/Phasor/releases/latest) |
| **iOS** | 原生 SwiftUI（iOS 17+ · 液态玻璃） | 未签名 `.ipa` | [下载 iOS IPA](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**AltStore / SideStore 订阅源**](https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json) |
| **手机网页 / PWA** | 任意手机 / 平板浏览器 | 局域网 · Cloudflare · Tailscale HTTPS | 打开桌面端 **设置 → 手机与远程访问**，扫码 6 位配对码直连 |

> **安装提示**：
> - **macOS**：首次启动若提示「无法验证开发者」，可在终端执行 `xattr -cr /Applications/Phasor.app` 后正常打开。
> - **Linux**：已正式收录于 [**AppImageHub 官方目录**](https://appimage.github.io/Phasor/)（[PR #13770](https://github.com/AppImage/appimage.github.io/pull/13770)）；下载 `.AppImage` 后执行 `chmod +x Phasor-*.AppImage` 即可运行。
> - **Android / iOS**：安卓可直接安装 `Phasor-*-android.apk`；iOS 可在 **AltStore / SideStore** 添加订阅源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json`（或通过 Sideloadly / Xcode 安装 `.ipa`），也支持直接用 Safari / Chrome 打开桌面端远程链接并「添加到主屏幕」作为免安装 PWA 使用。

---

## 🎬 实机操作演示

### 1. 会话内联委派实录（Antigravity 主控 · 阶段汇聚 DAG）

> 真实多引擎全链路实录（纯净聊天视角）：由 **Antigravity (`agy`)** 作为主会话智能体自主发起 **先并后串阶段汇聚（菱形 DAG）** 内联委派 → 阶段 1 并行派发 **OMP** 与 **CodeBuddy** → 光学汇聚光轨实时流向阶段 2 **Claude Code** 提炼核心亮点 → 全部完成后自动唤醒 **Antigravity (`agy`)** 流式汇总结论，并支持点击卡片随时展开详情抽屉核查与追问。

<div align="center">

<img src="./docs/assets/phasor-walkthrough.gif" alt="Phasor Antigravity 主会话实时内联委派实录动图" width="100%" />

<p>
  <a href="./docs/assets/phasor-walkthrough.mp4"><strong>▶ 点击查看 1280p 高清内联委派实录视频（MP4）</strong></a>
</p>

</div>

### 2. 协作子主题委派实录（Antigravity 主控 · 三栏分屏协同与自动唤醒）

> 真实协作子主题全链路实录：由 **Antigravity (`agy`)** 主控调用 `phasor_spawn_worker` 派生 **后端调度核查（OMP）** 与 **前端交互核查（CodeBuddy）** 两个并行协作子主题 → 一键切入 **`分屏协作 (3)`** 同屏实时观察主控与双子主题并发执行 → 子主题完成后自动汇报并唤醒 **Antigravity (`agy`)** 输出最终总结。

<div align="center">

<img src="./docs/assets/phasor-subtopic-walkthrough.gif" alt="Phasor Antigravity 主会话协作子主题三栏分屏实录动图" width="100%" />

<p>
  <a href="./docs/assets/phasor-subtopic-walkthrough.mp4"><strong>▶ 点击查看 1280p 高清协作子主题实录视频（MP4）</strong></a>
</p>

</div>

---

## ✨ 核心特色与实机截图

### 1. 多 Agent 编排 2.0：并行 · 串行 · 阶段汇聚 DAG · 迭代对抗闭环

- **四种编排原语全面贯通**：支持 **并行（`parallel`）**、**串行流水线（`sequential`）**、**先并后串阶段汇聚菱形 DAG（`dag`）** 以及 **有限轮次迭代审查 / 交叉辩论闭环（`loop`）**；支持手动 `@claude @codex @omp` 与主控智能体调用 `phasor_delegate_agents` 自主调度。
- **显式优先与调度可解释**：用户明确指定的调度拓扑永远优先，卡片顶部自动呈现 `按指令调度` / `自主调度` 理由徽标；左侧主会话节点以光学光纤与汇聚曲线精准连接每一阶段卡片，全部完成后自动唤醒总控智能体汇总。
- **协作子主题隔离（`+ 新建子主题`）**：可为并行改代码任务一键派生共享父目录或独立 Git Worktree（`phasor/sub-*` 分支），零冲突并发交付并安全合并回主分支。

<div align="center">
  <img src="./docs/assets/screenshot-delegation-drawer.png" alt="Antigravity 主控先并后串阶段汇聚 DAG 内联委派实景" width="100%" />
</div>

---

### 2. 远程控制、免配置外网 HTTPS 隧道 & 原生 Android / iOS 移动端 App

- **手机与桌面端实时协同**：外出或离开工位时，随时在手机上查看桌面端全部任务的流式进展、一键审批工具权限、回复交互式澄清提问（HITL）、追问内联委派专家、合并协作子主题、审阅彩色 Git Diff 并下发新任务——所有 Agent、Git Worktree 与本地代码工具均在你的桌面主机安全执行。
- **一键远程穿透与 6 位一次性扫码配对**：支持免重启热切换 **局域网直连**、**Cloudflare 临时 / 固定域名 HTTPS 隧道**（零配置自动安装 `cloudflared`）以及 **Tailscale Serve HTTPS**；全程采用 5 分钟一次性 6 位扫码配对码、多设备独立吊销、HttpOnly Cookie 鉴权与一次性 WebSocket 票据（`/api/auth/ws-ticket`）。
- **原生双端伴侣 App + 免安装 PWA**：全新打造原生 **Android**（Kotlin + Jetpack Compose · Material 3 Expressive）与 **iOS**（SwiftUI · 液态玻璃）伴侣客户端（[`apps/mobile/`](./apps/mobile/README.md)），内置硬件级密钥库加密（Keystore / Keychain）、Face ID / 指纹应用锁、原生扫码器与桌面小组件，同时支持任意手机浏览器免安装 PWA 直连。

<div align="center">
  <img src="./docs/assets/screenshot-remote-mobile.png" alt="Phasor 桌面端远程访问配对二维码、HTTPS 隧道与手机端实机界面" width="100%" />
</div>

---

### 3. 全引擎聊天内联交互预览、办公文档渲染 & 无损回退

- **对话流原生渲染富交互内容**：无论底层使用 **Antigravity、Claude Code、Codex CLI、CodeBuddy、OMP、OpenCode、Pi、DeepSeek Harness** 还是自定义 ACP Agent，均可在聊天流中**直接运行可交互的 `html-preview` / `html` / `jsx` / `mermaid` / `svg` / Three.js 3D 卡片**，以及 **Excel / Word / PowerPoint / PDF** 文档卡片与本地音视频。
- **长对话高效操控**：内置左侧悬浮**对话楼层导航**（支持上/下轮快速定位）、**一键撤回至输入框无损回退**（完整保留原文字与图片附件，并截断该轮之后的历史与过程树）、以及自定义用户消息气泡风格。

<div align="center">
  <img src="./docs/assets/screenshot-workbench-preview.png" alt="全引擎聊天内联交互预览与对话楼层导航" width="100%" />
</div>

---

### 4. 空间画布：多引擎并行窗口全景同屏协作

基于 `@xyflow/react` 的二维无限画布，可将 **Antigravity、Claude Code、Codex CLI、OMP、OpenCode、Pi CLI** 等多个并发任务窗口自由并排展开、同屏观察实时流式输出与内联预览卡片，并配备小地图导航、预设排版、框选编组与一键广播控制。

<div align="center">
  <img src="./docs/assets/screenshot-canvas-view.png" alt="空间画布多引擎并排同屏协作" width="100%" />
</div>

---

### 5. 任务看板 2.0 & 安全归档恢复闭环

- **任务看板 2.0**：`待开始 / 执行中 / 待验收 / 已完成` 四列全息视图，支持拖入列自动开跑或自动代码预审、异常与待审批显性置顶、按项目/Agent 泳道切换、心跳巡检与 DAG 工作流编排。
- **安全删除归档与恢复**：删除任务时弹出清晰二选一确认框，支持「归档（保留记录随时恢复）」与「永久删除」，左侧边栏底部提供独立**已归档**视图与一键恢复入口；底层同步保留完整 JSONL 过程树（`id → parentId`）用于溯源与任意节点 Fork。

<div align="center">
  <img src="./docs/assets/screenshot-board-view.png" alt="任务看板 2.0 四列全息视图" width="100%" />
</div>

---

### 6. 8 款「活态巡航」主会话派发图标 & 个性化外观定制

内置 **8 款 Phasor 专属主会话派发图标**（幻彩相位结 / 光学液态结 / 全息星盘徽章 / 棱镜折光晶 / 量子陀螺仪 / 极光莲瓣核 / 神经星图阵 / 双星相位结），全系搭载「活态巡航」四态实时动效（执行中 / 已完成 / 执行失败 / 中断限流），配合 4 套用户消息气泡预设与统一毛玻璃设置中心，细节拉满。

<div align="center">
  <img src="./docs/assets/screenshot-settings-hub-icons.png" alt="8 款活态巡航主会话派发图标与消息气泡样式设置" width="100%" />
</div>

---

### 7. 12+ 引擎统一管控、多账号隔离池 & 用量费用统计仪表盘

- **外部智能体与引擎中心**：一键检测/安装/升级全部主流 CLI，支持官方 OAuth / API Key / 第三方服务商（OpenAI / Anthropic / Responses 三协议内存分发，不改原生配置），实时监测 5h / 周双周期额度并在限流时自动交棒。
- **统计与使用情况仪表盘**：本地统计各智能体与模型的调用次数、成功率、Token 消耗、近 12 周活跃热力图以及 **CNY / USD 估算费用**，支持 CSV / JSON 导出。

<div align="center">
  <img src="./docs/assets/screenshot-settings-engines.png" alt="11+ 外部智能体与引擎统一管理中心" width="100%" />
  <br /><br />
  <img src="./docs/assets/screenshot-settings-usage.png" alt="用量、热力图与费用统计仪表盘" width="100%" />
</div>

---

## 🤖 已接入的 Agent 引擎矩阵

| 智能体引擎 | 协议架构 | 通信通道 | 核心能力支持 |
| :--- | :--- | :--- | :--- |
| **Antigravity (`agy`)** | Tier A · Native ACP | ACP（推荐） / Native | 双向审批、明文思考、5h/周额度探针、原生斜杠命令、多模态、安全单通道凭据防冲突 |
| **Claude Code** | Tier B · Hybrid Bridge | Native（推荐） / ACP 桥接 | 明文思考、子代理轨迹追踪、自定义命令扫描、服务商分发、多账号槽位 |
| **Codex CLI** | Tier B · Hybrid Bridge | Native JSON-RPC / ACP 桥接 | `app-server` 双向会话、5h/周额度探针、服务商分发、审批拦截 |
| **OMP (`omp`)** | Tier A · Native ACP | ACP | 原生 ACP 全流式、内置 MCP 与多模态、高速低延迟编排节点 |
| **CodeBuddy** | Tier A · Native ACP | ACP | 原生 ACP 全流式、额度/点数追踪、内置 MCP 与内联预览 |
| **Kimi CLI** | Tier A · Native ACP | ACP | 原生 ACP 接入、Skills 自动同步、原生 MCP 同步 |
| **Gemini CLI** | Tier A · Native ACP | ACP | 标准 ACP、动态模型与斜杠命令发现 |
| **OpenCode** | Tier A · Native ACP | ACP | 标准 ACP、子会话步骤追踪、多厂商服务商分发（64k 输出 + 视觉） |
| **Pi CLI** | Tier B · Hybrid Bridge | Native Stream | 实时思考流、自定义扩展子代理、多厂商服务商分发（64k 输出） |
| **DeepSeek Harness (`dsh`)** | Tier A · Managed ACP | ACP / Native | Phasor 托管运行时、20 轮工具循环 + 强制总结、多模态看图、内置联网 |
| **自定义 ACP Agent** | Tier A · Custom ACP | Standard ACP | 设置页一键添加任意支持 ACP 协议的第三方或自研 Agent，实时握手探测 |
| **Phasor Simulator** | Tier C · Built-in | Built-in | 零消耗离线演示、审批演练与回归验证引擎 |

---

## 🧩 内置 MCP 与 Skills 能力底座

### 1 个统一内置 MCP Server：`phasor-workbench`（共 55 个工具）
Phasor 启动任何 Agent 时都会在运行期**自动挂载**（零侵入，不改原配置）；同时在 **设置 → MCP 服务管理** 支持一键或按需写入 Claude / Antigravity / Gemini / Codex / OMP / OpenCode / CodeBuddy / Kimi 原生配置，方便在独立终端 CLI 中直接调用：

- **任务与看板 CRUD（10 个）**：`phasor_get_task_context`、`phasor_update_checklist`、`phasor_spawn_subtopic`、`phasor_advance_status`、`phasor_list_tasks`、`phasor_get_task`、`phasor_create_task`、`phasor_update_task_status`、`phasor_start_run`、`phasor_handover_task`
- **多智能体委派与协作子主题（4 个）**：`phasor_get_orchestration_guide`、`phasor_delegate_agents`、`phasor_spawn_worker`、`phasor_list_workers`
- **人机协同交互提问 HITL（1 个）**：`phasor_ask_user`（单选/多选/推荐项/自定义输入卡片）
- **统一实时联网搜索与抓取（2 个）**：`phasor_web_search`、`phasor_web_fetch`（支持 Tavily / Brave / Exa / Serper / Bocha / SearXNG / DuckDuckGo）
- **内置浏览器自动化（22 个）**：原生 CDP 紧凑无障碍快照（视口/全页/子树，穿透 iframe 与 OOPIF）、Task 隔离后台标签页（`phasor_browser_tabs`）、单帧批处理（`phasor_browser_batch`）、受控 VM 脚本沙箱（`phasor_browser_run`）、人机接力控制权锁（`phasor_browser_handoff`）、文件上传/弹窗处理/页内 `fetch`、可复用 QA Recipe（`phasor_browser_recipes`）及点击、输入、下拉、拖拽、悬浮、按键、等待、审查、滚动、Eval、Console 日志、截屏
- **计算机桌面控制（12 个）**：Windows UI Automation / macOS Accessibility / Linux AT-SPI 窗口列举、聚焦、控件树、截屏、键鼠与剪贴板控制（带安全白/黑名单护栏与 `Ctrl+Shift+X` 紧急制动）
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
│  任务编排 · 光球委派 · 协作子主题 · 55 工具内置 MCP · Bot · Worktree · 终端    │
└────────────────────────────────────▲─────────────────────────────────────────┘
                                     │ 统一 AdapterStreamEvent / AdapterDelta
┌────────────────────────────────────▼─────────────────────────────────────────┐
│              统一 ACP 优先多协议适配层：@phasor/adapters                       │
│  [Tier A · Native/Custom ACP]  Antigravity / OMP / CodeBuddy / Kimi /        │
│                                Gemini / OpenCode / DSH / 任意自定义 ACP Agent │
│  [Tier B · Hybrid ACP Bridge]  Claude Code / Codex CLI / Pi CLI              │
│  [Tier C · Built-in]           Phasor Simulator                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

| 目录 | 职责说明 |
| :--- | :--- |
| [`packages/protocol/`](./packages/protocol/) | 唯一领域契约源（Zod Schema 校验 `Task`、`Run`、`EventNode`、`Artifact`、`QuotaProfile`、`CustomAcpAgentConfig` 及 REST/WS 事件） |
| [`packages/core/`](./packages/core/) | 本地原子持久化（`storage.ts`）、JSONL 过程树（`event-tree.ts`）、Git Worktree 隔离与合并（`worktree.ts`）、交棒摘要（`handover.ts`） |
| [`packages/adapters/`](./packages/adapters/) | 统一 ACP 传输层、CLI 生命周期与多账号隔离、额度探针、服务商内存分发及 11+ 引擎适配 |
| [`packages/client-sdk/`](./packages/client-sdk/) | 跨端共享 HTTP / WebSocket 客户端 SDK |
| [`apps/daemon/`](./apps/daemon/) | 独立 Node.js 控制面（Hono REST + `ws` 广播、内置 MCP Server、编排/浏览器/桌面控制/联网搜索服务、Bot 控制器、终端托管） |
| [`apps/web/`](./apps/web/) | React 19 + Vite + Tailwind CSS v4 + Zustand 统一工作台前端（默认简体中文，支持一键切换 English） |
| [`apps/desktop/`](./apps/desktop/) | 轻量 Electron 34 桌面外壳，托管独立后台 Daemon、原生 CDP 浏览器引擎与托盘生命周期 |
| [`apps/mobile/`](./apps/mobile/README.md) | 原生 Android（Kotlin + Jetpack Compose M3）与 iOS（SwiftUI 液态玻璃）伴侣客户端 |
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

### 4. 运行测试与打包各平台安装程序

```bash
# 运行全量单元测试与集成测试
pnpm test

# 打包当前平台桌面安装程序（输出至 release/）
pnpm dist:desktop

# 或按平台打包（Win .exe / macOS .dmg+.zip / Linux .AppImage+.deb）
pnpm dist:win
```

---

## 🔒 安全与隐私边界

- **本地优先零遥测**：所有任务状态、过程树、偏好记忆与凭证均保存在本地 `~/.phasor` 目录，不采集也不向第三方上传任何代码、API Key 或账号数据。
- **凭证内存级按需注入**：多账号 `QuotaProfile.envOverrides`、第三方服务商 API Key 与 Bot IM Token 仅在拉起目标子进程或连接 IM 时注入内存，绝不写入日志、过程树或 WebSocket 广播，也不篡改本机 CLI 原生配置文件。
- **路径越权与高危操作护栏**：文件读写与交付物预览严格校验工作区边界；计算机桌面控制默认关闭并内置敏感进程黑名单与紧急制动热键。

---

## Code signing policy（代码签名策略）

Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org).

免费 Windows 开源代码签名由 [SignPath.io](https://signpath.io) 提供，证书由 [SignPath Foundation](https://signpath.org) 颁发。完整角色分工、构建溯源与隐私政策详见 [Code signing policy](./docs/CODE_SIGNING_POLICY.md)。

---

## 💬 加入 Phasor 交流群

欢迎扫码加入 **Phasor 官方 QQ 交流群**，一起交流多 Agent 编排工作流、反馈 Bug / 功能建议、获取最新多平台测试包与实践经验：

<div align="center">

<img src="./docs/assets/qq-group-qr.jpg" alt="Phasor QQ 交流群二维码" width="260" />

**phasor交流群 · QQ 群号：`1077815165`**  
*手机 QQ 扫一扫二维码，或直接搜索群号加入*

</div>

---

## 📄 开源协议（License）

本项目基于 **GNU General Public License v3.0 (GPL-3.0)** 开源发布，详见 [LICENSE](./LICENSE) 文件。
