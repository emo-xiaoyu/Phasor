# Phasor 插件许愿池与社区共建榜 (Plugin Wishlist)

欢迎来到 **Phasor 插件社区许愿池**！这里汇总了社区呼声最高的插件灵感——无论你是想提需求，还是想认领一个点子在 5 分钟内用 Phasor 内的 AI 写出来上架官方商店，都可以从这里开始。

- **提新点子**：提交 [插件许愿池 Issue](../../issues/new?template=plugin-wishlist.yml)（给已有心愿点 👍 加速优先孵化）
- **认领并开发**：打开 Phasor → **设置 → 插件市场 → 创造插件（AI / 零代码）**，输入想法由 AI 直接生成，或克隆 [官方 Starter 模板](./templates/plugin-starter/README.md) 开发，最后点 **「打包 & 发 PR」** 一键提交到 [`marketplace/registry.json`](./registry.json)。

---

## 热门待认领清单

| 方向 | 插件灵感 | 推荐形态 | 难度 | 核心亮点 |
| :--- | :--- | :--- | :--- | :--- |
| **多 Agent 特色** | **AI 方案擂台 (`Agent Arena`)** | `UI 面板 + MCP` | 中 | 同题并行派发 Claude / Codex / Antigravity 在各自 Worktree 实现，同屏对比 Diff、单测与耗时并一键合并胜出分支 |
| **多 Agent 特色** | **代码考古时光机 (`Git Storyteller`)** | `UI 面板 + MCP` | 低 | 将 `git blame` + `git log` 串成函数前世今生时间轴，快速读懂祖传代码 |
| **出圈趣味** | **工作台白瓷小精灵 (`Phasor Companion`)** | `UI 面板` | 低 | 随 Agent 思考/测试/完成/限流实时变表情的轻量桌宠 + 番茄钟与每日提交打卡 |
| **高频研发** | **本地数据库透视窗 (`DB Lens`)** | `UI 面板 + MCP` | 中 | 自动嗅探 `.sqlite` / `.db` 与 `.env` 数据库，只读浏览表结构并向 Agent 暴露 Schema 工具 |
| **高频研发** | **瞬时 Mock 服务台 (`Mock Studio`)** | `MCP + UI 面板` | 中 | 根据 TS 类型或 OpenAPI 生成逼真中文测试数据与本地 Mock 接口 |
| **高频研发** | **`.env` 环境变量体检器 (`Env Guard`)** | `MCP + UI 面板` | 低 | 比对 `.env` 与 `.env.example` 缺失项，一键生成脱敏模板 |
| **线上排障** | **Sentry 报错侦探 (`Sentry Triage`)** | `任务源 + MCP` | 低 | 拉取高频未解决 Stacktrace 到看板，自动映射本地源码行号并生成修复补丁 |
| **设计 & 文档** | **Figma 设计稿 Token 提取 (`Figma Bridge`)** | `MCP + @专家` | 低 | 按节点提取颜色/圆角/字体变量，配合内置浏览器像素级还原 UI |
| **零代码专员包** | **独立开发者上架工具包** | `零代码 Skill + @专家` | 极低 | SEO 审计、隐私政策模板、App Store / Product Hunt 发布文案一条龙 |
| **零代码主题包** | **更多白瓷与护眼配色主题** | `零代码 Theme` | 极低 | 纯 JSON CSS Tokens（无需一行 JS），欢迎贡献你的独家配色方案！ |

---

## 贡献者激励与展示

所有通过 PR 审核上架的插件都会获得：
1. **官方商店「已审核」蓝标与作者 GitHub 头像署名**
2. **全平台同步展示**（Phasor 桌面端、Web 远程端与移动端）
3. 优秀插件将登上商店首页 **Featured 精选推荐位** 与版本 Release Notes 鸣谢。
