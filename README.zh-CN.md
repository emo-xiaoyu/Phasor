<div align="center">

<img src="./apps/desktop/assets/icon.png" alt="Phasor Logo" width="92" height="92" />

# Phasor

**本地优先的多 Agent 自主群聊、跨平台编排工作台 & 桌面浮窗 Agent Hub**  
*Local-First Multi-Agent Group Chat, Orchestration Workbench & Desktop Floating Agent Hub*

<p>
  <a href="https://phasor.asia"><strong>🌐 官方网站 (phasor.asia)</strong></a> ·
  <a href="https://phasor.asia/docs/"><strong>📖 在线文档中心</strong></a> ·
  <a href="./README.md"><strong>English</strong></a> · <strong>简体中文</strong>
</p>

<p>
  <a href="https://phasor.asia"><img src="https://img.shields.io/badge/Website-phasor.asia-9A5B25?style=flat-square" alt="Phasor Website" /></a>
  <a href="https://phasor.asia/docs/"><img src="https://img.shields.io/badge/Docs-%E6%96%87%E6%A1%A3%E4%B8%AD%E5%BF%83-0284C7?style=flat-square" alt="Phasor Docs" /></a>
  <a href="https://github.com/emo-xiaoyu/Phasor/releases"><img src="https://img.shields.io/github/v/release/emo-xiaoyu/Phasor?include_prereleases&style=flat-square&color=10B981&label=Release" alt="GitHub Release" /></a>
  <a href="#-原生多-agent-自主群聊"><img src="https://img.shields.io/badge/Agent_%E7%BE%A4%E8%81%8A-%E8%87%AA%E4%B8%BB%E5%A4%9A%E8%BD%AE_%C2%B7_%E7%8B%AC%E5%8D%A0%E8%AE%A4%E9%A2%86-D97706?style=flat-square" alt="原生多 Agent 自主群聊" /></a>
  <a href="#-桌面浮窗-agent-hub灵动-mini-hud"><img src="https://img.shields.io/badge/%E6%A1%8C%E9%9D%A2%E6%B5%AE%E7%AA%97_Agent_Hub-8_%E5%BD%A2%E6%80%81_%C2%B7_13_%E5%BD%A2%E8%B1%A1-F59E0B?style=flat-square" alt="桌面浮窗 Agent Hub" /></a>
  <a href="https://github.com/emo-xiaoyu/homebrew-tap"><img src="https://img.shields.io/badge/macOS-Homebrew_Tap-FBB040?style=flat-square&logo=homebrew&logoColor=white" alt="macOS Homebrew Tap" /></a>
  <a href="https://github.com/microsoft/winget-pkgs/pull/521618"><img src="https://img.shields.io/badge/Windows-WinGet-0078D4?style=flat-square&logo=windows&logoColor=white" alt="Windows WinGet" /></a>
  <a href="https://appimage.github.io/Phasor/"><img src="https://img.shields.io/badge/AppImageHub-已收录-2C974B?style=flat-square&logo=linux&logoColor=white" alt="AppImageHub 已收录" /></a>
  <a href="https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json"><img src="https://img.shields.io/badge/iOS-AltStore_源-007AFF?style=flat-square&logo=apple&logoColor=white" alt="iOS AltStore Source" /></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License: GPL-3.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Win%20%7C%20macOS%20%7C%20Linux%20%7C%20Android%20%7C%20iOS-0EA5E9?style=flat-square" alt="Platforms" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/React-19-0EA5E9?style=flat-square&logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/Electron-34-47848F?style=flat-square&logo=electron&logoColor=white" alt="Electron 34" />
  <img src="https://img.shields.io/badge/Unified_ACP-v1.0-10B981?style=flat-square" alt="Unified ACP v1.0" />
  <img src="https://img.shields.io/badge/Built--in_MCP-66_Tools-6366F1?style=flat-square" alt="Built-in MCP 66 Tools" />
</p>

<p>
  <a href="https://phasor.asia"><strong>🌐 官方网站</strong></a> ·
  <a href="https://phasor.asia/docs/"><strong>📖 文档中心</strong></a> ·
  <a href="#-原生多-agent-自主群聊"><strong>💬 Agent 群聊</strong></a> ·
  <a href="#-桌面浮窗-agent-hub灵动-mini-hud"><strong>🫧 桌面浮窗 Agent Hub</strong></a> ·
  <a href="#-实机操作演示">实机演示</a> ·
  <a href="#-多平台安装包下载">全端下载与手机 App</a> ·
  <a href="#-核心特色与实机截图">核心截图与远程控制</a> ·
  <a href="#-已接入的-agent-引擎矩阵">支持引擎</a> ·
  <a href="#-内置-mcp-与-skills-能力底座">MCP &amp; Skills</a> ·
  <a href="#-快速开始quick-start">源码构建</a> ·
  <a href="#-加入-phasor-交流群">QQ 交流群</a>
</p>

<br />

<img src="./docs/assets/phasor-hero-desktop-mobile.png" alt="Phasor v5.0 — 原生多 Agent 自主群聊、跨平台编排工作台与手机端协同" width="100%" />

</div>

> [!TIP]
> **✨ v5.0 重磅旗舰 · 原生多 Agent 自主群聊（`Agent 群聊`）** — 把 **Antigravity、Claude Code、Codex CLI、WorkBuddy、Qwen Code、Gemini、OMP** 等多位引擎拉进同一个群组！发一条消息全员并发开场并展开**自主多轮 `<phasor-floor/>` 交锋**，开放任务由首个具备能力的引擎**自动独占认领 + 浏览器/桌面同轮资源锁防冲突**，支持 **12 款瓷釉 3D 动效表情**与群内直出 HTML / SVG / 图片预览！**[立即查看 Agent 群聊 ↓](#-原生多-agent-自主群聊)**

---

## 💬 原生多 Agent 自主群聊

> 让多位不同底层模型的 AI 引擎在同一个群聊里像真实研发团队一样读懂彼此发言、展开多轮方案辩论、智能独占认领任务并在群内直接渲染可交互交付物（顶部导航 → **Agent 群聊** 一键开启）。

<div align="center">
  <img src="./docs/assets/screenshot-agent-group-chat-showcase-zh.png" alt="Phasor 原生多 Agent 自主群聊 — 多轮发言权引擎、一键点选建群、3D 瓷釉表情与同轮资源锁" width="100%" />
</div>

- **🗣️ 同时并发开场 + 自主多轮发言权引擎（`<phasor-floor/>`）**：不 `@` 任何人时全员并发响应，随后按「**精炼 / 自然 / 深度**」三档讨论深度自主流转接话、互相补刀并自然收敛；`@` 指定成员时由主讲人先答，其余成员自动自然闲聊插话。
- **🎯 能力感知独占自动认领 & MCP 同轮资源锁**：派发开放任务或浏览器/桌面操作时，由首个匹配能力的 Agent 自动独占认领并静默取消同轮竞态、触发围观同伴接话；为 `phasor_browser_*` / `phasor_computer_*` 工具加装同轮独占资源锁，外域授权自动展开右侧浏览器预览面板。
- **⚡ 点选图标建群（实时额度准入）& 瓷釉 3D 动效表情**：建群弹窗实时校验登录状态与剩余额度，确保不可用或额度耗尽引擎不入群；配备 **12 款 60fps GPU 合成瓷釉 3D 动效表情**、多成员复合群头像、无白底内联 `@Agent` 品牌图标、首条消息自动智能命名、精简单行群聊输入框以及全面重构的 **Bot 群聊**（共享 `GROUP_MEMORY.md` 与隔离 Worktree 派发）。

<details>
<summary><strong>展开查看 Phasor v5.0 原生 Agent 群聊工作台实机截图（含内联交互预览与遥测仪表 HUD）</strong></summary>
<br />
<div align="center">
  <img src="./docs/assets/screenshot-agent-group-chat.png" alt="Phasor v5.0 原生 Agent 群聊工作台实机界面" width="100%" />
</div>
</details>

---

## 🫧 桌面浮窗 Agent Hub（灵动 Mini HUD）

> 主窗口最小化或常驻桌面置顶时，以 **任务栏桌宠** 与 **边缘胶囊** 形态陪伴你专注编码，零切窗掌控全部多 Agent 任务（在桌面端 **设置 → 桌面浮窗与灵动 Bot** 一键开启与切换）。

<div align="center">
  <img src="./docs/assets/screenshot-agent-hub-showcase-zh.png" alt="Phasor 桌面浮窗 Agent Hub — 任务栏桌宠与边缘胶囊专属展示" width="100%" />
</div>

- **🐾 任务栏桌宠（底部停靠）**：无外框透明底座，**Claude、Codex、Antigravity、DeepSeek 蓝发鲸鱼娘、Gemini、Qwen** 等 13 位**瓷感灵宠**矢量伙伴直接停驻在桌面任务栏上方；配备 8 态实时微表情（待命 / 执行 / 深思 / 求审 / 完成 / 异常 / 休眠 / 彩蛋）、全局光标眼球跟随、悬浮 `+N -M` 实时代码 Diff 胶囊与桌面轻提示，并支持直接拖拽文本/文件投喂派单。
- **💊 边缘胶囊（侧边贴靠）**：极窄侧边/横排胶囊条紧贴屏幕边缘，集成了定制 **瓷感灵宠**、**5h / 周周期环形额度** 与 **宣瓷光丝流** 委派弧线；单击即可在侧边原地展开控制卡，直接审阅 Diff、点击允许/拒绝权限审批、回复 HITL 提问或快捷追问，全程不打断当前 IDE 焦点。
- **✨ 13 位智能体 · 4 种画风 · 8 种形态**：默认启用经典 **瓷感灵宠** 矢量形象，也可随时切换 **灵动徽章 / 精致像素 / 官方 Logo**；按住 `Shift` 多选 Agent 一键开启并行委派或 **AI 方案擂台**，并内置 **顶部灵动岛、磁吸半圆星盘、协作引力星群、液态水银珠、探头折扇扑克、微缩翻页桌牌** 6 种进阶形态及闲置 4px 磁吸呼吸边线。

<details>
<summary><strong>展开查看全部 8 种贴边形态与宣瓷光丝流协作剧场</strong></summary>
<br />
<div align="center">
  <img src="./docs/assets/screenshot-agent-hub.png" alt="Phasor 桌面浮窗 Agent Hub 宣瓷光丝流协作舞台与全部 8 种精选桌面形态" width="100%" />
</div>
</details>

---

## 🎬 实机操作演示

### 1. 原生多 Agent 自主群聊实录（点选建群 · 多轮交锋 · 独占认领与内联预览）

> 最新 v5.0 宣瓷界面全链路实录：在「拉哪些 Agent 进群？」图标网格中点选 4 位有剩余额度的引擎（**Antigravity、Codex CLI、Claude Code、WorkBuddy**）一键建群 → 在精简单行群聊框发出需求 → 全员并行开场并用无白底 `@Agent` 图标互相接话、贴附 **瓷釉 3D 动效表情**、顶栏实时跳动 **瓷釉遥测仪表 HUD** → **Antigravity** 自动独占认领画图任务并内联渲染交互式架构图，**WorkBuddy** 自然接话补刀。

<div align="center">

<img src="./docs/assets/phasor-group-chat-walkthrough.gif" alt="Phasor v5.0 原生多 Agent 自主群聊全链路实录动图" width="100%" />

<p>
  <a href="./docs/assets/phasor-group-chat-walkthrough.mp4"><strong>▶ 点击查看 1280p 高清 Agent 群聊实录视频（MP4）</strong></a>
</p>

</div>

### 2. 会话内联委派实录（Antigravity 主控 · 阶段汇聚 DAG）

> 真实多引擎全链路实录（宣瓷暖雾界面）：由 **Antigravity (`agy`)** 作为主会话智能体自主发起 **先并后串阶段汇聚（菱形 DAG）** 内联委派 → 阶段 1 并行派发 **OMP** 与 **CodeBuddy** → 光学汇聚光轨实时流向阶段 2 **Claude Code** 提炼核心亮点 → 全部完成后自动唤醒 **Antigravity (`agy`)** 流式汇总结论，并支持点击卡片随时展开详情抽屉核查与追问。

<div align="center">

<img src="./docs/assets/phasor-walkthrough.gif" alt="Phasor Antigravity 主会话实时内联委派实录动图" width="100%" />

<p>
  <a href="./docs/assets/phasor-walkthrough.mp4"><strong>▶ 点击查看 1280p 高清内联委派实录视频（MP4）</strong></a>
</p>

</div>

### 3. 协作子主题委派实录（Antigravity 主控 · 三栏分屏协同与自动唤醒）

> 真实协作子主题全链路实录（宣瓷暖雾界面）：由 **Antigravity (`agy`)** 主控调用 `phasor_spawn_worker` 派生 **后端调度核查（OMP）** 与 **前端宣瓷核查（CodeBuddy）** 两个并行协作子主题 → 一键切入 **`分屏 (3)`** 同屏实时观察主控与双子主题并发执行 → 子主题完成后自动汇报并唤醒 **Antigravity (`agy`)** 输出最终总结。

<div align="center">

<img src="./docs/assets/phasor-subtopic-walkthrough.gif" alt="Phasor Antigravity 主会话协作子主题三栏分屏实录动图" width="100%" />

<p>
  <a href="./docs/assets/phasor-subtopic-walkthrough.mp4"><strong>▶ 点击查看 1280p 高清协作子主题实录视频（MP4）</strong></a>
</p>

</div>

---

## 📦 多平台安装包下载

### ⚡ 命令行一行快速安装

```bash
# macOS（Apple Silicon & Intel · 官方 Homebrew Tap，开箱即用）
brew install --cask --no-quarantine emo-xiaoyu/tap/phasor
```

```powershell
# Windows 10 / 11（WinGet · 官方清单 PR #521618 审核合并后直接生效）
winget install Phasor.Phasor
```

前往 [**GitHub Releases**](https://github.com/emo-xiaoyu/Phasor/releases) 一键下载各平台桌面客户端（内置独立后台 Daemon 与桌面浮窗 Agent Hub，开箱即用）以及原生 **Android / iOS** 伴侣 App：

| 平台 | 架构 / 客户端形态 | 安装包格式 | 下载与商店入口 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `.exe`（NSIS 安装程序） / `winget` | [下载 Windows 版](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**WinGet (`Phasor.Phasor`)**](https://github.com/microsoft/winget-pkgs/pull/521618) |
| **macOS** | `Apple Silicon (arm64)` / `Intel (x64)` | `.dmg` / `.zip` / Homebrew Cask | [下载 macOS 版](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**Homebrew Tap**](https://github.com/emo-xiaoyu/homebrew-tap) |
| **Linux** | `x64` | `.AppImage` / `.deb` | [下载 Linux 版](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**AppImageHub 官方目录**](https://appimage.github.io/Phasor/) |
| **Android** | 原生 Kotlin + Jetpack Compose（M3） | 通用 `.apk` | [下载 Android APK](https://github.com/emo-xiaoyu/Phasor/releases/latest) |
| **iOS** | 原生 SwiftUI（iOS 17+ · 液态玻璃） | 未签名 `.ipa` | [下载 iOS IPA](https://github.com/emo-xiaoyu/Phasor/releases/latest) · [**AltStore / SideStore 订阅源**](https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json) |
| **手机网页 / PWA** | 任意手机 / 平板浏览器 | 局域网 · Cloudflare · Tailscale HTTPS | 打开桌面端 **设置 → 手机与远程访问**，扫码 6 位配对码直连 |

> **安装提示**：
> - **macOS**：首次启动若提示「无法验证开发者」，可在终端执行 `xattr -cr /Applications/Phasor.app` 后正常打开。
> - **Linux**：已正式收录于 [**AppImageHub 官方目录**](https://appimage.github.io/Phasor/)（[PR #13770](https://github.com/AppImage/appimage.github.io/pull/13770)）；下载 `.AppImage` 后执行 `chmod +x Phasor-*.AppImage` 即可运行。
> - **Android / iOS**：安卓可直接安装 `Phasor-*-android.apk`；iOS 可在 **AltStore / SideStore** 添加订阅源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json`（或通过 Sideloadly / Xcode 安装 `.ipa`），也支持直接用 Safari / Chrome 打开桌面端远程链接并「添加到主屏幕」作为免安装 PWA 使用。

---

## ✨ 核心特色与实机截图

### 1. 多 Agent 编排 2.0、子智能体分段任务舱 & AI 方案擂台（Agent Arena）

- **四种编排原语 & 子智能体分段任务舱**：支持 **并行（`parallel`）**、**串行流水线（`pipeline`）**、**先并后串阶段汇聚菱形 DAG（`dag`）** 以及 **有限轮次迭代审查 / 交叉辩论闭环（`loop`）**；支持手动 `@claude @codex @omp` 与主控智能体调用 `phasor_delegate_agents` 自主调度，并配备全新**分段式子智能体任务舱**实时观测内部执行步数。
- **AI 方案擂台（Agent Arena）**：将同一需求一键并行派发给 2～3 个不同引擎在各自隔离 Git Worktree 中独立实现并自动跑单测，在专属对比面板中并排审阅 Diff、单测通过徽标、耗时与 Token 成本，一键「采纳胜出方案」合并进主分支并自动清理其余 Worktree。
- **协作子主题隔离 & 一键 PR + CI 失败自动修复**：支持派生隔离 Git Worktree（`phasor/sub-*` 分支），工作台内一键起草创建 GitHub / GitLab PR、实时追踪 CI Checks 状态，并在 CI 失败时自动拉取报错日志交由当前 Agent 修复并重新推送。

<div align="center">
  <img src="./docs/assets/screenshot-delegation-drawer.png" alt="Antigravity 主控先并后串阶段汇聚 DAG 内联委派实景" width="100%" />
</div>

---

### 2. 远程控制、免配置外网 HTTPS 隧道 & 原生 Android / iOS 移动端 App

- **手机与桌面端实时协同**：外出或离开工位时，随时在手机上查看桌面端全部任务的流式进展、一键审批工具权限与浏览器站点放行（Browser Origin Guard）或远程急停、回复交互式澄清提问（HITL）、追问内联委派专家、合并协作子主题、审阅彩色 Git Diff 并下发新任务——所有 Agent、Git Worktree 与本地代码工具均在你的桌面主机安全执行。
- **一键远程穿透与 6 位一次性扫码配对**：支持免重启热切换 **局域网直连**、**Cloudflare 临时 / 固定域名 HTTPS 隧道**（零配置自动安装 `cloudflared`）以及 **Tailscale Serve HTTPS**；全程采用 5 分钟一次性 6 位扫码配对码、多设备独立吊销、HttpOnly Cookie 鉴权与一次性 WebSocket 票据（`/api/auth/ws-ticket`）。
- **原生双端伴侣 App + 免安装 PWA**：原生 **Android**（Kotlin + Jetpack Compose · Material 3 Expressive）与 **iOS**（SwiftUI · 液态玻璃）伴侣客户端（[`apps/mobile/`](./apps/mobile/README.md)），内置硬件级密钥库加密（Keystore / Keychain）、Face ID / 指纹应用锁、原生扫码器与桌面小组件，同时支持任意手机浏览器免安装 PWA 直连。

<div align="center">
  <img src="./docs/assets/screenshot-remote-mobile.png" alt="Phasor 桌面端远程访问配对二维码、HTTPS 隧道与手机端实机界面" width="100%" />
</div>

---

### 3. 全引擎聊天内联预览、扩散潜空间解码动效 & 浏览器实时操控 HUD

- **对话流原生渲染富交互内容**：无论底层使用 **Antigravity、Claude Code、Codex CLI、Qwen Code、Grok、WorkBuddy、CodeBuddy、OMP、OpenCode、Pi、DeepSeek Harness** 还是自定义 ACP Agent，均可在聊天流中**直接运行可交互的 `html-preview` / `html` / `jsx` / `mermaid` / `svg` / Three.js 3D 卡片**，以及 **Excel / Word / PowerPoint / PDF** 文档卡片与生成图片，并统一接入**扩散潜空间矩阵解码加载动效**与斜向快门显现过渡。
- **内置浏览器子代理、实时 HUD 与时间轴录制回放**：配备原生 CDP 浏览器操控 HUD、Set-of-Mark（SoM）编号截图、Origin Guard 跨站护栏与步骤时间轴抽屉，并支持把跑通的操作时间轴一键保存为可复用回归 Recipe（`phasor_browser_recipes`）。
- **长对话高效操控**：全局 **`Ctrl+K` 命令面板与跨会话全文搜索**、左侧悬浮**对话楼层导航**、**一键撤回至输入框无损回退**，以及零文本重排推拉的右侧五合一工作台（`文件 / Git / 过程树 / 浏览器 / 终端`，搭载 120fps `rAF` 跟手分割线）。

<div align="center">
  <img src="./docs/assets/screenshot-workbench-preview.png" alt="全引擎聊天内联交互预览与对话楼层导航" width="100%" />
</div>

---

### 4. 空间画布：多引擎并行窗口全景同屏协作

基于 `@xyflow/react` 的二维无限画布，可将 **Antigravity、Claude Code、Codex CLI、Qwen Code、Grok、OMP、OpenCode、Pi CLI** 等多个并发任务窗口自由并排展开、同屏观察实时流式输出与内联预览卡片，并配备小地图导航、预设排版、框选编组与 Daemon 级画布流水线编排。

<div align="center">
  <img src="./docs/assets/screenshot-canvas-view.png" alt="空间画布多引擎并排同屏协作" width="100%" />
</div>

---

### 5. 任务看板 2.0 & 安全归档恢复闭环

- **任务看板 2.0**：`待开始 / 执行中 / 待验收 / 已完成` 四列全息视图，搭载丝滑 FLIP 跨列归位动画，支持拖入列自动开跑或自动代码预审、异常与待审批显性置顶、按项目/Agent 泳道切换、心跳巡检与带硬预算熔断的 DAG 可视化工作流。
- **安全删除归档与恢复**：删除任务时弹出清晰二选一确认框，支持「归档（保留记录随时恢复）」与「永久删除」，左侧边栏底部提供独立**已归档**视图与一键恢复入口；底层同步保留完整 JSONL 过程树（`id → parentId`）用于溯源与任意节点 Fork。

<div align="center">
  <img src="./docs/assets/screenshot-board-view.png" alt="任务看板 2.0 四列全息视图" width="100%" />
</div>

---

### 6. 宣瓷暖雾视觉、瓷釉遥测仪表 HUD、官方主题包 & 本地插件工坊

- **宣瓷暖雾（Warm Alabaster）、宣瓷丝滑交互体系 & 遥测仪表 HUD**：全站统一 `#F6F4EF` 宣瓷暖雾质感底色，搭配 `150ms～260ms` 高阻尼零晃动物理弹簧、顶栏温润**瓷釉遥测仪表悬浮 HUD**（3×3 光学 LED 矩阵、`RUN`/`GATE` 铭牌与实时运行计时）、零重排空间滑轨与全站弹窗/抽屉/右键菜单完整进退场生命线。
- **零代码精品主题包 & 本地插件市场**：内置 `宣瓷暖雾`、`精密工坊（Studio Porcelain）`、`极简曜瓷`、`液态玻璃` 等零代码主题包与 8 款活态巡航派发图标；支持在隔离 Worker 插件宿主中零 PR 本地创建或安装插件（内置 `arch-radar`、`dep-audit`、`pr-guard`、`api-studio` 四大工程插件）。

<div align="center">
  <img src="./docs/assets/screenshot-settings-hub-icons.png" alt="8 款活态巡航主会话派发图标与宣瓷主题外观设置" width="100%" />
</div>

---

### 7. 14+ 引擎统一管控、多账号隔离池 & 用量费用统计仪表盘

- **外部智能体与引擎中心**：一键检测/安装/升级全部主流 CLI，支持官方 OAuth / API Key / 第三方服务商（OpenAI / Anthropic / Responses 三协议内存分发，不改原生配置），实时监测 5h / 周双周期额度并在限流时自动交棒。
- **统计与使用情况仪表盘**：本地统计各智能体与模型的调用次数、成功率、Token 消耗、近 12 周活跃热力图以及 **CNY / USD 估算费用**，支持 CSV / JSON 导出。

<div align="center">
  <img src="./docs/assets/screenshot-settings-engines.png" alt="13+ 外部智能体与引擎统一管理中心" width="100%" />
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
| **Qwen Code (`qwen`)** | Tier A · Native ACP | ACP | 标准 ACP 全流式、Agent Hub 专属灵动徽章/灵宠、Skills 与 MCP 自动同步 |
| **Grok (`grok`)** | Tier A · Native ACP | ACP | 原生 ACP 流式、动态模型与推理强度、官方额度重置卡片、服务商内存分发 |
| **OMP (`omp`)** | Tier A · Native ACP | ACP | 原生 ACP 全流式、内置 MCP 与多模态、高速低延迟编排节点 |
| **CodeBuddy** | Tier A · Native ACP | ACP | 原生 ACP 全流式、额度/点数追踪、内置 MCP 与内联预览 |
| **WorkBuddy** | Tier B · Native Stream | Native Stream | 桌面引擎原生流集成、实时点数刷新、Skills 与 MCP 同步 |
| **Kimi CLI** | Tier A · Native ACP | ACP | 原生 ACP 接入、Skills 自动同步、原生 MCP 同步 |
| **Gemini CLI** | Tier A · Native ACP | ACP | 标准 ACP、动态模型与斜杠命令发现 |
| **OpenCode** | Tier A · Native ACP | ACP | 标准 ACP、子会话步骤追踪、多厂商服务商分发（64k 输出 + 视觉） |
| **Pi CLI** | Tier B · Hybrid Bridge | Native Stream | 交互式浏览器 OAuth 登录、实时思考流、托管扩展（委派 / 浏览器 / 桌面控制） |
| **DeepSeek Harness (`dsh`)** | Tier A · Managed ACP | ACP / Native | Phasor 托管运行时、20 轮工具循环 + 强制总结、多模态看图、内置联网 |
| **自定义 ACP Agent** | Tier A · Custom ACP | Standard ACP | 内置 Goose / Augment / Cline 等精选预设或自定义 ACP 二进制，实时握手探测 |
| **Phasor Simulator** | Tier C · Built-in | Built-in | 零消耗离线演示、审批演练、方案擂台与回归验证引擎 |

---

## 🧩 内置 MCP 与 Skills 能力底座

### 1 个统一内置 MCP Server：`phasor-workbench`（共 66 个工具）
Phasor 启动任何 Agent 时都会在运行期**自动挂载**（零侵入，不改原配置）；同时在 **设置 → MCP 服务管理** 支持一键或按需写入 Claude / Antigravity / Gemini / Codex / OMP / OpenCode / CodeBuddy / Kimi / Qwen 原生配置，方便在独立终端 CLI 中直接调用：

- **任务与看板 CRUD（10 个）**：`phasor_get_task_context`、`phasor_update_checklist`、`phasor_spawn_subtopic`、`phasor_advance_status`、`phasor_list_tasks`、`phasor_get_task`、`phasor_create_task`、`phasor_update_task_status`、`phasor_start_run`、`phasor_handover_task`
- **多智能体委派与协作子主题（4 个）**：`phasor_get_orchestration_guide`、`phasor_delegate_agents`、`phasor_spawn_worker`、`phasor_list_workers`
- **人机协同交互提问 HITL（1 个）**：`phasor_ask_user`（单选/多选/推荐项/自定义输入卡片）
- **统一实时联网搜索与抓取（2 个）**：`phasor_web_search`、`phasor_web_fetch`（支持 Tavily / Brave / Exa / Serper / Bocha / SearXNG / Keenable / DuckDuckGo）
- **内置浏览器自动化与子代理（33 个）**：独立浏览器子代理（`phasor_browser_subagent`）、原生 CDP 紧凑无障碍快照（穿透 iframe 与 OOPIF）、Set-of-Mark 截图与 PDF 导出（`phasor_browser_pdf`）、Task 隔离后台标签页（`phasor_browser_tabs`）、单帧批处理（`phasor_browser_batch`）、受控 VM 脚本沙箱（`phasor_browser_run`）、人机接力锁（`phasor_browser_handoff`）、网络/控制台日志、设备模拟、存储/下载/剪贴板/历史/查找/缩放、文件上传/弹窗处理/页内 `fetch` 及时间轴录制可复用 QA Recipe（`phasor_browser_recipes`）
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
│      客户端层：Electron 桌面端（含 Agent Hub 浮窗）/ WebUI / 手机端 / Bot    │
│    (React 19 · 宣瓷丝滑交互 · 聊天 / 看板 / 画布 / 擂台 · 五合一工作台)       │
└────────────────────────────────────▲─────────────────────────────────────────┘
                                     │ HTTP + WebSocket (/ws & /ws/terminal)
┌────────────────────────────────────▼─────────────────────────────────────────┐
│                控制面层：@phasor/daemon (Hono + EventBus)                     │
│  任务编排 · 方案擂台 · PR/CI 闭环 · 66 工具 MCP · 隔离插件宿主 · Worktree    │
└────────────────────────────────────▲─────────────────────────────────────────┘
                                     │ 统一 AdapterStreamEvent / AdapterDelta
┌────────────────────────────────────▼─────────────────────────────────────────┐
│              统一 ACP 优先多协议适配层：@phasor/adapters                       │
│  [Tier A · Native/Custom ACP]  Antigravity / Qwen / Grok / OMP / CodeBuddy / │
│                                Kimi / Gemini / OpenCode / DSH / 自定义 ACP   │
│  [Tier B · Hybrid ACP Bridge]  Claude Code / Codex CLI / Pi CLI / WorkBuddy  │
│  [Tier C · Built-in]           Phasor Simulator                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

| 目录 | 职责说明 |
| :--- | :--- |
| [`packages/protocol/`](./packages/protocol/) | 唯一领域契约源（Zod Schema 校验 `Task`、`Run`、`MiniHudSettings`、`ArenaSession`、`PluginManifest` 及 REST/WS 事件） |
| [`packages/core/`](./packages/core/) | 本地原子持久化（`storage.ts`）、JSONL 过程树（`event-tree.ts`）、Git Worktree 隔离与合并（`worktree.ts`）、交棒摘要（`handover.ts`） |
| [`packages/adapters/`](./packages/adapters/) | 统一 ACP 传输层、CLI 生命周期与多账号隔离、额度探针、服务商内存分发及 13+ 引擎适配 |
| [`packages/plugin-sdk/`](./packages/plugin-sdk/) | 零 PR 本地插件、MCP 扩展、Inspector 视图与声明式宣瓷主题包类型化 SDK |
| [`packages/client-sdk/`](./packages/client-sdk/) | 跨端共享 HTTP / WebSocket 客户端 SDK |
| [`apps/daemon/`](./apps/daemon/) | 独立 Node.js 控制面（Hono REST + `ws` 广播、66 工具内置 MCP、方案擂台、PR/CI 自动修复、隔离插件宿主、Bot 控制器） |
| [`apps/web/`](./apps/web/) | React 19 + Vite + Tailwind CSS v4 + Zustand 统一工作台与 Agent Hub 前端（默认简体中文，支持一键切换 English） |
| [`apps/desktop/`](./apps/desktop/) | 轻量 Electron 34 桌面外壳，托管独立后台 Daemon、桌面浮窗 Agent Hub 窗口、原生 CDP 浏览器引擎与托盘生命周期 |
| [`apps/mobile/`](./apps/mobile/README.md) | 原生 Android（Kotlin + Jetpack Compose M3）与 iOS（SwiftUI 液态玻璃）伴侣客户端 |
| [`docs/ACP_STANDARD.md`](./docs/ACP_STANDARD.md) | Phasor 统一 ACP 标准规范（v1.0） |
| [`docs/PROJECT_PLAN.md`](./docs/PROJECT_PLAN.md) | 产品路线图与里程碑定义 |

---

## 🚀 快速开始（Quick Start）

### 环境要求
- **Node.js** `>= 22.0.0`
- **pnpm** `>= 9.0.0`
- **Git**（用于 Worktree 隔离、AI 方案擂台、分支合并与 Diff 审查）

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

### 2. 启动 Electron 桌面端（自动拉起独立后台 Daemon 与 Agent Hub 浮窗）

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
- **工作区、浏览器与桌面护栏**：文件读写与本地插件严格校验工作区沙箱边界；内置浏览器配备桌面与手机端同步的 Origin Guard 跨站放行审批；计算机桌面控制默认关闭并内置敏感进程黑名单与 `Ctrl+Shift+X` 紧急制动热键。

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
