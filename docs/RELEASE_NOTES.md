# Phasor v4.5.0 — 温润雅白与四层宣瓷丝滑交互体系、Agent Hub 2.0 丝线协作剧场（含 Qwen）、三大高频内置工程插件与首屏 61% 拆包瘦身

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Agent Hub 2.0 — 13 Official Brand Glyphs, Silk-Filament Collaboration Theater & Quick Dispatch (`MiniHudSurface`, `MultiAgentCollabTheater`, `LivingAgentBot`)**:
  - **13 Official Brand Glyphs (Now Including Qwen Code)**: Upgraded every floating bot avatar with high-precision official brand vector emblems, crisp porcelain pedestals, and live state halos (`running`, `delegating`, `awaiting_approval`, `completed`, `error`), with full first-class metadata and visual identity for **Qwen Code**.
  - **Silk-Filament Multi-Agent Collaboration Theater**: Redesigned multi-agent orchestration visualizations inside the floating Agent Hub with bidirectional silk-filament light arcs, traveling photon pulses, live sub-step tickers, and interactive click-to-jump satellite nodes.
  - **6 New Floating Hub UX Enhancements**: Added inline quick prompt dispatch directly from the expanded floating card, active task filter tabs (`All / Running / Attention`), one-click session pin/focus, live token & context progress telemetry, keyboard navigation shortcuts, and instant main-window deep linking.

- **Three Official Zero-Config Built-in Engineering Plugins (`DB Lens`, `Env Guard`, `Git Storyteller`)**:
  - **DB Lens (`com.phasor.db-lens`)**: Zero-dependency read-only workspace database inspector powered by Node 22 `node:sqlite` (`DatabaseSync` in read-only mode) with a strict single-statement `SELECT / WITH / EXPLAIN` guard, automatic Prisma/Drizzle schema & masked `.env` connection discovery, interactive Inspector UI tab, `db_lens_discover` / `db_lens_inspect` MCP tools, `/db-schema` command, and `@db-architect` specialist.
  - **Env Guard (`com.phasor.env-guard`)**: Zero-leakage environment configuration auditor that diffs `.env*` files against `.env.example` and source code `process.env` / `import.meta.env` references, verifies `.gitignore` protection, generates sanitized `.env.example` templates without ever exposing raw secrets, and provides an Inspector UI tab, `env_guard_audit` / `env_guard_template` MCP tools, `/env-check`, and `@env-steward`.
  - **Git Storyteller (`com.phasor.git-storyteller`)**: Code archaeology & hotspot analyzer combining `git log --follow --numstat` churn timelines with `git blame` ownership breakdowns inside an interactive Inspector UI tab, paired with `git_storyteller_hotspots` / `git_storyteller_file` MCP tools, `/git-story`, and `@code-historian`.

### ⚡ Changed & Improved

- **Warm Alabaster Porcelain UI & 4-Layer Porcelain Silk Motion System**:
  - Unified the entire workbench palette around a cohesive **Warm Alabaster Porcelain** visual hierarchy (`#F6F5F2` canvas, crisp elevated white surfaces, subtle hairlines, and sky-blue primary accents) while preserving all rich agent execution traces, inline delegation orb cards, Browser HUD steps, and computer-use indicators.
  - Implemented the **4-Layer Porcelain Silk Motion System** across 31 UI components: GPU-composited spring physics (`motion.ts`), sliding `layoutId` active pills across top view tabs, Inspector tabs, and Settings navigation, `SmoothCollapse` zero-jank accordions, tactile button press feedback, and full `prefers-reduced-motion` accessibility compliance.

- **61% Entry Bundle Slimming via On-Demand Lazy Splitting (`apps/web`)**:
  - Lazy-split the main `App` shell (so `?mode=mini-hud` floating windows never download main workbench bundles), `ChatView`, mobile views, all **24 Settings sub-tabs**, all **5 heavy Inspector sub-panes**, and isolated `@xterm/*` into `vendor-xterm`.
  - Reduced initial entry `index.js` by **61.1%** (`799.23 kB` → `311.02 kB`, gzip `99.67 kB`), `SettingsModal.js` by **97.0%** (`510.17 kB` → `15.21 kB`), and `InspectorPanel.js` by **93.4%** (`222.02 kB` → `14.62 kB`).

- **Zero-Warning Whole-Repository Lint & Documentation Refresh**:
  - Cleared all historical Biome lint warnings and diagnostics across all 395 TypeScript/React source files (`0 errors, 0 warnings, 0 infos`), and refreshed bilingual `README.md` / `README.zh-CN.md` with live Agent Hub & Arena architecture overviews.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.5.0-win-x64-setup.exe` | NSIS Installer (SignPath signed, bundled standalone daemon, 17 verified marketplace plugins & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.5.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs (includes Universal arm64 + x64 native helpers) |
| **macOS** | `Intel (x64)` | `Phasor-4.5.0-mac-x64.dmg` / `.zip` | For Intel Macs (includes Universal arm64 + x64 native helpers) |
| **Linux** | `x64` | `Phasor-4.5.0-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-4.5.0-android.apk` / `.aab` | Officially signed M3 Expressive app (Build 10, supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-4.5.0-ios-unsigned.ipa` | Native SwiftUI companion app (Build 10, AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **桌面浮窗 Agent Hub 2.0 — 13 款官方品牌灵动徽章（含 Qwen）、丝线协作剧场与快捷派单（`MiniHudSurface` + `MultiAgentCollabTheater`）**：
  - **13 款高精度品牌矢量灵动 Bot（新增 Qwen Code）**：全面升级桌面浮窗内全部引擎的品牌矢量徽章、温润白瓷底座与状态呼吸光环（运行中 / 委派中 / 待审批 / 已完成 / 异常），补齐 **Qwen Code** 一等品牌视觉与状态动效。
  - **丝线流光多 Agent 协作剧场**：重构浮窗展开卡片内的多智能体协作拓扑动画，采用双向宣瓷丝线光弧、流光脉冲粒子与实时子步骤播报，支持点击任意协作节点直达对应会话或委派详情。
  - **6 项浮窗交互效率增强**：新增浮窗内原地快捷指令派发、任务状态筛选标签（全部 / 运行中 / 待处理）、会话置顶聚焦、上下文与 Token 实时进度指示、键盘快捷操作及主窗丝滑直达联动。

- **三大官方免配置高频内置工程插件（`DB Lens`、`Env Guard`、`Git Storyteller`）**：
  - **本地数据库透视窗 · DB Lens（`com.phasor.db-lens`）**：零外部依赖基于只读连接（`node:sqlite` 只读模式 + 单条 `SELECT / WITH / EXPLAIN` 安全护栏）自动嗅探工作区 `.sqlite` / `.db` 文件、Prisma/Drizzle Schema 与脱敏 `.env` 数据库端点；支持在右侧 Inspector 面板直接浏览表结构、主键约束与样本数据，配套 `db_lens_discover` / `db_lens_inspect` MCP 工具、`/db-schema` 指令与 `@db-architect` 专家，彻底告别 Agent 盲猜列名。
  - **.env 环境变量体检器 · Env Guard（`com.phasor.env-guard`）**：零明文泄露自动比对 `.env*`、`.env.example` 与源码 `process.env` / `import.meta.env` 引用差异，检测 `.gitignore` 漏配高危风险并一键生成安全脱敏的 `.env.example` 模板；配套右侧 Inspector 面板、`env_guard_audit` / `env_guard_template` MCP 工具、`/env-check` 指令与 `@env-steward` 专家。
  - **代码考古时光机 · Git Storyteller（`com.phasor.git-storyteller`）**：自动挖掘近期高频修改热点文件，结合 `git log --follow --numstat` 演进时间轴与 `git blame` 行级责任分布还原核心文件的前世今生；配套右侧 Inspector 面板、`git_storyteller_hotspots` / `git_storyteller_file` MCP 工具、`/git-story` 指令与 `@code-historian` 专家。

### ⚡ 改动与优化（Changed）

- **温润雅白（Warm Alabaster）全局视觉统一与四层「宣瓷丝滑」交互动效体系**：
  - 统一全工作台「温润雅白」色调层次与细腻描边质感，同时 100% 完整保留思考链路图标、内置浏览器 HUD、桌面控制轨迹、内联委派球卡与协同子主题等全部专业交互样式。
  - 全量落地四层 **宣瓷丝滑交互体系（Porcelain Silk Motion）**：统一弹簧物理曲线（`motion.ts`）、顶部视图 / Inspector 标签 / 设置导航的 `layoutId` 滑动胶囊高亮、`SmoothCollapse` 零跳动折叠容器、微触感按压反馈，并完整适配系统 `prefers-reduced-motion` 无障碍偏好。

- **前端按需懒加载拆包瘦身（首屏主包直降 61.1%）**：
  - 对主工作台 `App`（使 `?mode=mini-hud` 桌面浮窗彻底免加载主界面包）、`ChatView`、移动端视图、设置中心全部 **24 个子页签**、右侧 Inspector **5 大重型工作台面板**及 `@xterm/*` 终端引擎实施按需懒加载拆包。
  - 实测首屏入口 `index.js` 从 `799.23 kB` 降至 **`311.02 kB`**（**-61.1%**，gzip 仅 `99.67 kB`），`SettingsModal.js` 从 `510.17 kB` 降至 **`15.21 kB`**（**-97.0%**），`InspectorPanel.js` 从 `222.02 kB` 降至 **`14.62 kB`**（**-93.4%**）。

- **全仓 Biome Lint 零警告清零与双语文档焕新**：
  - 清零全仓 395 个源码文件的全部 Biome Lint 历史警告与提示（`0 errors, 0 warnings, 0 infos`），并同步焕新中英双语 `README.md` / `README.zh-CN.md` 与架构实机截图。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.5.0-win-x64-setup.exe` | 标准 NSIS 安装程序（SignPath 正式代码签名，内置独立后台 Daemon、17 款官方验证插件与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.5.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac（内置 arm64 + x64 Universal 原生助手） |
| **macOS** | `Intel (x64)` | `Phasor-4.5.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac（内置 arm64 + x64 Universal 原生助手） |
| **Linux** | `x64` | `Phasor-4.5.0-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-4.5.0-android.apk` / `.aab` | 永久签名正式版（Build 10，支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-4.5.0-ios-unsigned.ipa` | 原生 SwiftUI App（Build 10，支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：支持在应用内通过顶部更新徽章一键升级至 **v4.5.0**；macOS 首次打开如遇未公证提示，请执行 `xattr -cr /Applications/Phasor.app`。
> - **Android**：已安装 v4.0.0+ 正式签名版的用户可直接通过应用内更新横幅一键覆盖升级（Build 10），保留全部已配对主机。
> - **iOS**：已添加官方 AltStore / SideStore 源 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 的用户可直接一键同步升级至 v4.5.0（Build 10）。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、分享自制插件与多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
