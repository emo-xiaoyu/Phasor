# Phasor v3.0.1 — 系统语言自动适配、全引擎电脑控制统一与浏览器/MCP 低延迟加速

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added
- **Automatic System Locale Detection (English Fallback)**: Automatically selects Chinese (`zh`) on `zh*` locales and falls back to **English (`en`)** on all non-Chinese locales across the web UI (`navigator.languages` / `navigator.language`) and Electron desktop tray & context menus (`LC_ALL` / `LC_MESSAGES` / `LANG` / `app.getLocale()`), while still allowing manual switching at any time.
- **Dedicated Computer Control & Browser Execution Trace Icons**: Added distinct `Monitor` (`Phasor Computer Control`) and `AppWindow` (`Phasor Browser`) icons, readable action labels, and collapsed batch summaries across all MCP / Skill / HTTP / wrapped tool invocations.
- **Full-Agent Computer Control Parity**: Added all 12 `phasor_computer_*` tools to the managed **Pi CLI** extension and **DSH** runner (`0.9.2`), achieving 100% native `phasor-computer` coverage across every built-in and custom ACP agent.
- **Batch Browser Actions & Inline Snapshots**: Added `phasor_browser_batch` (execute up to 15 sequential browser actions in a single MCP round-trip) and `includeSnapshot: true` on `phasor_browser_navigate` / `click` / `type` / `select`.

### 🐛 Fixed
- **Clean Linux AppImage `.desktop` Metadata**: Removed encoding mojibake in `@phasor/desktop` description and added clean English Linux `.desktop` entry metadata for AppImageHub compatibility.

### ⚡ Changed
- **Three-Tier Web & Desktop Automation Routing Policy**: Codified strict routing boundaries in `phasor-browser`, `phasor-computer`, and MCP tool schemas — never prefer desktop computer control for web pages; prefer `phasor-browser` for local previews and user-visible interactions; allow CLI-native browsers for background scraping, external logged-in sites, or deep DevTools debugging; and always prefer Phasor's unified `phasor-computer` over CLI-native desktop control when `PHASOR_TASK_ID` is set.
- **Browser & Computer Control Latency Optimization**:
  - Removed mandatory pre-flight `phasor_get_skill_guide` round-trips from `phasor-browser` (`v5`) and `phasor-computer` (`v4`) skill stubs.
  - Added a 2-second window-list cache in `ComputerUseManager` to avoid re-enumerating all OS windows on every click/type/screenshot.
  - Parallelized webview click IPC events, tightened `wait` polling (`180ms → 80ms`), reduced redundant navigation waits, and throttled async screenshot pruning.

### 📦 Multi-Platform Downloads
| Platform | Architecture | Package | Notes |
| :--- | :--- | :--- | :--- |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-3.0.1-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs |
| **macOS** | `Intel (x64)` | `Phasor-3.0.1-mac-x64.dmg` / `.zip` | For Intel Macs |
| **Windows** | `x64` | `Phasor-3.0.1-win-x64-setup.exe` | NSIS Installer (bundled standalone daemon & native helpers) |
| **Linux** | `x64` | `Phasor-3.0.1-linux-x64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |

---

## 中文发布说明

### ✨ 新增（Added）
- **系统语言自动适配（非中文系统默认英文）**：首次启动自动检测系统与浏览器语言（`LC_ALL` / `LC_MESSAGES` / `LANG`、`app.getLocale()`、`navigator.language`），中文系统默认显示中文，非中文系统自动回退英文（覆盖 Web 界面、托盘菜单与原生右键菜单），随时支持手动切换。
- **执行过程专属「Phasor 电脑控制」与「Phasor 浏览器」标识**：新增专属显示器/窗口图标、可读中文动作明细与分组摘要（「使用了 Phasor 电脑控制 / Phasor 浏览器」），兼容直接 MCP、包装 MCP、Skill 读取与终端 HTTP 调用。
- **全引擎电脑控制 100% 接入**：为 **Pi CLI** 托管扩展与 **DSH** 运行器（`0.9.2`）补齐全部 12 个 `phasor_computer_*` 工具，实现所有内置与自定义 ACP Agent 全覆盖。
- **浏览器批量动作与附带快照**：新增 **`phasor_browser_batch`**（单次调用顺序执行最多 15 步浏览器操作），并为 `navigate` / `click` / `type` / `select` 增加 `includeSnapshot: true` 参数，大幅减少大模型往返轮次。

### 🐛 修复（Fixed）
- **修复 Linux AppImage `.desktop` 英文元信息**：清理 `@phasor/desktop` 描述中的乱码字符并补齐标准英文 `.desktop` 配置，全面兼容 AppImageHub 收录规范。

### ⚡ 改动与优化（Changed）
- **固化三层网页与桌面自动化路由策略**：明确写入 `phasor-browser`、`phasor-computer` 与 MCP 说明——操作网页永不优先走电脑控制；本地预览/同屏协作优先 `phasor-browser`；后台抓取/外部登录态/DevTools 排障放行 CLI 自带浏览器；在 Phasor 内操作桌面应用一律优先走统一的 `phasor-computer` 以确保审批与 `Ctrl+Shift+X` 全局急停生效。
- **浏览器与电脑控制低延迟加速**：
  - 精简 `phasor-browser`（`v5`）与 `phasor-computer`（`v4`）Skill Stub，取消强制先调 `phasor_get_skill_guide` 的空转轮次。
  - 为 `ComputerUseManager` 增加 2 秒窗口列表缓存，消除连续点击/输入/截屏时的重复全系统窗口枚举。
  - 浏览器点击改为并发 IPC、`wait` 轮询缩至 `80ms`、缩短冗余导航等待，并将旧截图清理改为 10 分钟节流异步执行。

### 📦 多平台安装包下载
| 平台 | 架构 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-3.0.1-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac |
| **macOS** | `Intel (x64)` | `Phasor-3.0.1-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac |
| **Windows** | `x64` | `Phasor-3.0.1-win-x64-setup.exe` | 标准 NSIS 安装程序（内置独立后台 Daemon 与原生辅助工具） |
| **Linux** | `x64` | `Phasor-3.0.1-linux-x64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |

> **安装提示**：
> - **macOS**：当前版本暂未进行 Apple 公证，首次打开如提示「无法验证开发者 / 已损坏」，请在终端执行 `xattr -cr /Applications/Phasor.app` 后正常打开。
> - **Linux AppImage**：执行 `chmod +x Phasor-*.AppImage` 后双击或命令行运行。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、交流多 Agent 编排实践！
