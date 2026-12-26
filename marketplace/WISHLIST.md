# Phasor 插件许愿池与社区共建榜 (Plugin Wishlist)

欢迎来到 **Phasor 插件社区许愿池**！这里汇总了社区呼声最高的插件灵感——无论你是想提需求，还是想认领一个点子在 5 分钟内用 Phasor 内的 AI 写出来上架官方商店，都可以从这里开始。

- **提新点子**：提交 [插件许愿池 Issue](../../issues/new?template=plugin-wishlist.yml)（给已有心愿点 👍 加速优先孵化）
- **认领并开发**：打开 Phasor → **设置 → 插件市场 → 创造插件（AI / 零代码）**，输入想法由 AI 直接生成，或克隆 [官方 Starter 模板](./templates/plugin-starter/README.md) 开发，最后点 **「打包 & 发 PR」** 一键提交到 [`marketplace/registry.json`](./registry.json)。

---

## 已官方孵化落地（开箱即用）

| 方向 | 插件 / 原生能力 | 交付形态 | 状态 | 核心亮点 |
| :--- | :--- | :--- | :--- | :--- |
| **多 Agent 特色** | **AI 方案擂台 (`Agent Arena`)** | `工作台原生面板` | ✅ 已内置落地 | 同题并行派发 2～3 个引擎在各自隔离 Worktree 实现并跑单测，同屏对比 Diff、耗时与成本，一键合并胜出分支 |
| **多 Agent 特色** | **代码考古时光机 (`com.phasor.git-storyteller`)** | `UI 面板 + MCP + @专家` | ✅ 已上架商店 | 串联 `git log --follow` 与 `git blame`，提炼高频热点文件、演进时间轴与责任占比 |
| **出圈趣味** | **桌面浮窗灵动小队 (`Desktop Agent Hub / Mini HUD`)** | `桌面原生浮窗` | ✅ 已内置落地 | 13 款品牌灵动徽章/灵宠、8 种桌面贴边形态、宣瓷光丝流协作剧场与拖拽投喂 |
| **高频研发** | **本地数据库透视窗 (`com.phasor.db-lens`)** | `UI 面板 + MCP + @专家` | ✅ 已上架商店 | 自动嗅探 `.sqlite` / `.db` 与脱敏 `.env` 端点，只读浏览表结构、安全执行 `SELECT` 并暴露真实 Schema |
| **高频研发** | **`.env` 环境变量体检器 (`com.phasor.env-guard`)** | `UI 面板 + MCP + @专家` | ✅ 已上架商店 | 零明文泄露比对 `.env`、`.env.example` 与源码引用差异，核查 `.gitignore` 并一键生成脱敏模板 |
| **零代码主题包** | **官方工坊白瓷主题包 (`com.phasor.studio-porcelain`)** | `零代码 Theme` | ✅ 已上架商店 | 内置极简曜瓷 Pro、精密工坊、柔光暖瓷、液态光学玻璃 4 套声明式 CSS Token 主题 |

---

## 热门待认领清单

| 方向 | 插件灵感 | 推荐形态 | 难度 | 核心亮点 |
| :--- | :--- | :--- | :--- | :--- |
| **高频研发** | **瞬时 Mock 服务台 (`Mock Studio`)** | `MCP + UI 面板` | 中 | 根据 TS 类型或 OpenAPI 生成逼真中文测试数据与本地 Mock 接口 |
| **线上排障** | **Sentry 报错侦探 (`Sentry Triage`)** | `任务源 + MCP` | 低 | 拉取高频未解决 Stacktrace 到看板，自动映射本地源码行号并生成修复补丁 |
| **设计 & 文档** | **Figma 设计稿 Token 提取 (`Figma Bridge`)** | `MCP + @专家` | 低 | 按节点提取颜色/圆角/字体变量，配合内置浏览器像素级还原 UI |
| **质量与性能** | **Lighthouse 性能与无障碍体检 (`Perf Radar`)** | `MCP + UI 面板` | 中 | 联动内置预览浏览器一键采集 Core Web Vitals、包体积与无障碍对比度评分 |
| **零代码专员包** | **独立开发者上架工具包** | `零代码 Skill + @专家` | 极低 | SEO 审计、隐私政策模板、App Store / Product Hunt 发布文案一条龙 |
| **零代码主题包** | **更多白瓷与护眼配色主题** | `零代码 Theme` | 极低 | 纯 JSON CSS Tokens（无需一行 JS），欢迎贡献你的独家配色方案！ |

---

## 贡献者激励与展示

所有通过 PR 审核上架的插件都会获得：
1. **官方商店「已审核」蓝标与作者 GitHub 头像署名**
2. **全平台同步展示**（Phasor 桌面端、Web 远程端与移动端）
3. 优秀插件将登上商店首页 **Featured 精选推荐位** 与版本 Release Notes 鸣谢。
