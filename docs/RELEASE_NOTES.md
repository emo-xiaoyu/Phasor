# Phasor v0.2.2 — 光学实验室、应用内热更新与多 Agent 协同增强

> **[中文发布说明](#中文发布说明)** | **[English Release Notes](#english-release-notes)**

---

## 中文发布说明

### ✨ 新增（Added）
- **Phasor 光学实验室（独立「实验性功能」设置页，默认关闭）**：
  - **多鼠标协同舞台 2.0**：支持在中间执行过程、内置浏览器预览页与对话内嵌预览卡片上渲染由真实运行事件驱动的多彩色 Agent 光标、点击波纹、光学协同连线与瞬时便签、真实思考气泡以及预览页像素红线标尺，内置设置页实时双栏演示台。
  - **内置预览页深度互动**：新增「圈画批注召唤鼠标群」（在预览页直接框选批注并驱动光标聚焦）、操作轨迹热力图与一键 `2x` 回放、以及「平行宇宙对比拉帘」（发光可拖拽分屏实时对比两个标签页）。
  - **代码与拓扑全景增强**：新增文件树余温热力雷达（感知读写热度）、代码 Diff 光学激光扫描线，以及执行树（Process Tree）光学神经拓扑粒子流。
- **应用内一键更新体验**：顶栏新增「新版」检测徽标与更新弹窗（`AppUpdateModal`），支持流式下载对应平台安装包、实时进度展示及一键安装重启。
- **数字员工内核、动态 Bot 头像与 WorkBuddy 集成**：新增个人助手（Bot）数字员工内核、生动状态头像，集成 WorkBuddy 引擎并支持实时积分/额度刷新。
- **空间画布父子主题关系可视化**：新增主会话与子主题的层级连线、关系徽标与家族聚焦高亮。

### 🐛 修复（Fixed）
- **修复自定义 ACP / 新增内置 Agent 委派渲染异常**：将 `@agent` 委派前缀解析改为动态匹配所有已注册的内置与自定义 ACP Agent，修复委派 `@workbuddy` 等 Agent 时误渲染为普通用户消息气泡的问题。
- **修复账号与服务商删除后自动回流**：在 Pi / OpenCode 自动发现中过滤用户已手动移除的账号与 Provider，并在删除后立即刷新状态。
- **修复空间画布内缩放手势**：支持指针位于会话卡片内部时使用 `Ctrl / Cmd + 滚轮` 平滑缩放画布。

### ⚡ 改动与优化（Changed）
- **空间画布平移与缩放性能优化**：消除拖拽平移与滚轮缩放过程中的冗余重渲染，并对视口持久化进行防抖优化。
- **协议与设置扩展**：在 `@phasor/protocol` 中新增 `multiCursorStage` 与 `experimentalLab` 配置模型，向后兼容现有本地配置。

---

### 📦 多平台安装包下载
| 平台 | 架构 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-0.2.2-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac |
| **macOS** | `Intel (x64)` | `Phasor-0.2.2-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac |
| **Windows** | `x64` | `Phasor-0.2.2-win-x64-setup.exe` | 标准 NSIS 安装程序（内置独立后台 Daemon 与原生辅助工具） |
| **Linux** | `x64` | `Phasor-0.2.2-linux-x64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |

> **安装提示**：
> - **macOS**：当前版本暂未进行 Apple 公证，首次打开如提示「无法验证开发者 / 已损坏」，请在终端执行 `xattr -cr /Applications/Phasor.app` 后正常打开。
> - **Linux AppImage**：执行 `chmod +x Phasor-*.AppImage` 后双击或命令行运行。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、交流多 Agent 编排实践！

---

## English Release Notes

### ✨ Added
- **Phasor Optical Lab (Dedicated "Experimental Lab" Settings Tab, Off by Default)**:
  - **Multi-Cursor Collaboration Stage 2.0**: Live event-driven colored agent cursors, click ripples, optical bezier collaboration links & ephemeral sticky notes, real thought micro-bubbles, and preview pixel redlines across execution traces, built-in browser previews, and streaming inline preview cards — complete with a live dual-pane preview stage in Settings.
  - **Preview Page Deep Interactions**: Direct canvas circle/box markup to summon agent cursors, browser action heatmap trail with one-click `2x` replay, and a glowing draggable Parallel Universe Split-Curtain to compare two preview tabs side by side.
  - **Code & Topology Panorama**: File tree residual heat radar, optical laser scanline for code diffs, and animated neural synapse particle flow in Process Tree.
- **In-App Update Badge & Streaming Installer**: Added top-bar update detection badge and `AppUpdateModal` with streaming installer download progress and one-click install/restart.
- **Digital Employee Bot Kernel, Living Avatars & WorkBuddy Integration**: Introduced the digital employee bot kernel, animated bot avatars, WorkBuddy engine support, and live credit/quota refresh.
- **Spatial Canvas Hierarchy Visualization**: Added parent-subtopic hierarchy edges, badges, and family focus mode on the Spatial Canvas.

### 🐛 Fixed
- **Fixed Custom ACP & New Built-in Agent Delegation Rendering**: Replaced the hardcoded `@agent` mention regex with dynamic matching across all detected built-in and custom ACP agents, fixing cases where delegating to agents like `@workbuddy` rendered as a user prompt bubble.
- **Fixed Dismissed Accounts & Providers Reappearing**: Filtered dismissed accounts/providers from Pi and OpenCode auto-discovery with immediate refresh on deletion.
- **Fixed Canvas Ctrl/Cmd+Wheel Zoom**: Enabled smooth zoom when the pointer is hovering inside session cards.

### ⚡ Changed
- **Spatial Canvas Pan & Zoom Performance**: Eliminated redundant re-renders during pan/zoom and debounced viewport persistence.
- **Protocol & Settings Schema**: Added backwards-compatible `multiCursorStage` and `experimentalLab` configuration schemas in `@phasor/protocol`.

### 📦 Multi-Platform Downloads
| Platform | Architecture | Package | Notes |
| :--- | :--- | :--- | :--- |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-0.2.2-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs |
| **macOS** | `Intel (x64)` | `Phasor-0.2.2-mac-x64.dmg` / `.zip` | For Intel Macs |
| **Windows** | `x64` | `Phasor-0.2.2-win-x64-setup.exe` | NSIS Installer (bundled standalone daemon & native helpers) |
| **Linux** | `x64` | `Phasor-0.2.2-linux-x64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
