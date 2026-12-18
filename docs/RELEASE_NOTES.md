# Phasor v4.1.0 — 全三端语音输入与朗读、原生 CDP 浏览器自动化升级与移动端应用内更新

> **[English Release Notes](#english-release-notes)** | **[中文发布说明](#中文发布说明)**

---

## English Release Notes

### ✨ Added

- **Voice-to-Text (STT), Desktop Project Hotword Correction & Reply Read-Aloud (TTS) Across All 3 Mobile Clients**:
  - **Mobile Web / PWA**: Added a live porcelain voice waveform & interim transcript banner above the mobile capsule composer, wired desktop project hotword correction (`/api/voice/correct`), added an optional **"Auto-send after voice"** toggle in the Mobile Control Bottom Sheet (defaults to `off` so spoken text enters the input box for review/editing before sending), and added a lightweight **Read-Aloud (TTS)** button on assistant reply cards that strips code blocks, Markdown markers, and URLs before speaking.
  - **Native Android (Jetpack Compose · Material 3)**: Added `VoiceAssistantController` using native Android `SpeechRecognizer` real-time dictation with automatic `MediaRecorder` → Desktop Whisper (`/api/voice/transcribe`) fallback on devices without Google Speech services, desktop hotword correction (`/api/voice/correct`), runtime `RECORD_AUDIO` permission handling, live listening strip & Mic button in both Task Chat and Bot Chat, an **"Auto-send after voice"** switch in Control Sheet & Settings, and system `TextToSpeech` read-aloud on assistant messages.
  - **Native iOS (SwiftUI · Liquid Glass)**: Added `VoiceAssistantService` using native `SFSpeechRecognizer` + `AVAudioEngine` real-time dictation with automatic punctuation, desktop project hotword correction, live listening pill & Mic button in Task Chat and Bot Chat, an **"Auto-send after voice"** switch in Workbench Sheet & Host Settings, and `AVSpeechSynthesizer` read-aloud on assistant replies.

- **Native CDP Browser Automation Engine, Task-Scoped Tabs & Recipes**:
  - Added a native Chrome DevTools Protocol (CDP) compact accessibility snapshot engine (`browser-ax-compact`, `browser-cdp`), isolated task-scoped browser tabs, a sandboxed VM browser script runner (`browser-script-runner`), human handoff locks for login/2FA takeover, a background browser host (`browser-host`), and reusable browser automation recipes (`browser-recipes`) with dedicated `BrowserWorkbenchPane` and `DeviceControlTab` controls.

- **Native Android & iOS In-App Update Notifications & Permanent Release Signing**:
  - **Android**: Added `AppUpdateManager` with automatic GitHub Releases update banner, progress-tracked signed APK download, and `FileProvider` in-place upgrades preserving all paired desktop hosts. Configured permanent 4096-bit Android Release signing producing both signed Release `.apk` and Google Play `.aab` bundles.
  - **iOS**: Added `AppUpdateChecker` & `AppUpdateDetailSheet` plus an official AltStore / SideStore auto-update feed (`docs/altstore-source.json`) with one-tap source URL copy in Host Settings.
  - **Windows & Code Signing Policy**: Added SignPath Foundation cloud HSM signing integration in the multi-platform release pipeline and published `docs/CODE_SIGNING_POLICY.md`.

### 🔧 Changed & Improved
- Refreshed `README.md` / `README.zh-CN.md` with desktop + mobile remote collaboration showcase, direct Android/iOS download links, and AppImageHub badge.
- Standardized multi-platform release notes formatting and documented the v4+ 5-platform release & code-signing invariants in `AGENTS.md`.

### 🐛 Fixed
- Normalized voice transcript handoff and Markdown stripping for TTS across Web, Android, and iOS so code blocks and raw URLs are never spoken aloud.
- Ensured release notes preserve clean Markdown line breaks across automated and manual GitHub Release updates.

### 📦 Multi-Platform Downloads
| Platform | Architecture / Format | Package | Notes |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.1.0-win-x64-setup.exe` | NSIS Installer (bundled standalone daemon & native helpers) |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.1.0-mac-arm64.dmg` / `.zip` | For M1 / M2 / M3 / M4 Macs |
| **macOS** | `Intel (x64)` | `Phasor-4.1.0-mac-x64.dmg` / `.zip` | For Intel Macs |
| **Linux** | `x64` | `Phasor-4.1.0-linux-x86_64.AppImage` / `.deb` | Universal AppImage or Debian/Ubuntu package |
| **Android** | `Signed Release APK / AAB` | `Phasor-4.1.0-android.apk` / `.aab` | Officially signed M3 Expressive app (supports in-app direct upgrades) |
| **iOS** | `Unsigned IPA` | `Phasor-4.1.0-ios-unsigned.ipa` | Native SwiftUI Liquid Glass app (AltStore / SideStore / Sideloadly / Xcode) |

---

## 中文发布说明

### ✨ 新增功能（Added）

- **全三端手机语音转文字（STT）、项目热词校正与回复轻朗读（TTS）**：
  - **手机网页 / PWA**：在移动端悬浮胶囊输入框上方新增实时声波波形、实时转写与术语纠偏提示条；默认**先填入输入框供二次修改**，并在移动端控制面板提供「**语音说完自动发送**」开关；同时为 AI 回复卡片新增轻量「朗读」按钮（自动过滤代码块、Markdown 符号与网址链接）。
  - **原生 Android（Jetpack Compose · Material 3）**：新增 `VoiceAssistantController`，接入系统原生 `SpeechRecognizer` 实时语音转文字，并在无谷歌语音服务的设备上自动降级 `MediaRecorder` 上传桌面端 Whisper（`/api/voice/transcribe`）转写；自动调用桌面端 `/api/voice/correct` 校正代码热词；任务会话与 Bot 助手均支持语音输入与系统 `TextToSpeech` 回复朗读，控制面板与主机设置页均支持切换「语音说完自动发送」。
  - **原生 iOS（SwiftUI · Liquid Glass）**：新增 `VoiceAssistantService`，基于 Apple 原生 `SFSpeechRecognizer` + `AVAudioEngine` 实现中英文实时语音转文字（自动断句标点）与桌面端项目热词校正；任务会话与 Bot 助手均支持麦克风语音输入、实时浮条与 `AVSpeechSynthesizer` 回复朗读，并支持切换「语音说完自动发送」。

- **原生 CDP 浏览器自动化引擎全面升级**：
  - 新增原生 Chrome DevTools Protocol（CDP）紧凑无障碍树快照、按任务隔离的标签页管理、受限 VM 脚本执行器、人工接管锁（方便用户手动登录/验证后交回 Agent）、后台浏览器宿主与可复用浏览器自动化配方（Recipes），并在右侧浏览器工坊与设置面板提供完整控制入口。

- **原生 Android / iOS 应用内自动更新提醒与永久发布签名体系**：
  - **Android**：新增 `AppUpdateManager` 应用内新版本提醒、带进度条下载正式签名 APK 及 `FileProvider` 原地覆盖升级（保留全部已配对桌面主机与密钥）；正式启用 4096-bit 永久 Release 签名，同时产出签名 `.apk` 与 Google Play `.aab`。
  - **iOS**：新增应用内更新检测弹窗与官方 AltStore / SideStore 自动更新源（`docs/altstore-source.json`），支持在主机设置中一键复制源地址。
  - **Windows 签名流程与安全策略**：在多端发布流水线集成 SignPath Foundation 云端 HSM 代码签名，并发布开源签名安全说明文档 `docs/CODE_SIGNING_POLICY.md`。

### 🔧 改动与优化（Changed）
- 更新 `README.md` / `README.zh-CN.md`，新增桌面端 + 移动端远程协同视觉展示、Android/iOS 直接下载入口及 AppImageHub 徽章。
- 在 `AGENTS.md` 固化 v4+ 全 5 端标准化发版与签名保护约束。

### 🐛 问题修复（Fixed）
- 统一三端语音朗读文本清洗规则，朗读 AI 回复时自动跳过代码块、星号标记与长链接，提升听觉体验。
- 修复 Release Notes 在自动/手动更新流程中的 Markdown 换行格式问题。

### 📦 全平台安装包下载
| 平台 | 架构 / 格式 | 文件 | 说明 |
| :--- | :--- | :--- | :--- |
| **Windows** | `x64` | `Phasor-4.1.0-win-x64-setup.exe` | 标准 NSIS 安装程序（内置独立后台 Daemon 与原生辅助工具） |
| **macOS** | `Apple Silicon (arm64)` | `Phasor-4.1.0-mac-arm64.dmg` / `.zip` | 适用于 M1 / M2 / M3 / M4 芯片 Mac |
| **macOS** | `Intel (x64)` | `Phasor-4.1.0-mac-x64.dmg` / `.zip` | 适用于 Intel 芯片 Mac |
| **Linux** | `x64` | `Phasor-4.1.0-linux-x86_64.AppImage` / `.deb` | 通用 AppImage 或 Debian / Ubuntu 安装包 |
| **Android** | `正式签名 APK / AAB` | `Phasor-4.1.0-android.apk` / `.aab` | 永久签名正式版（支持应用内一键下载覆盖升级，保留已配对主机） |
| **iOS** | `未签名 IPA` | `Phasor-4.1.0-ios-unsigned.ipa` | 原生 SwiftUI 液态玻璃 App（支持 AltStore / SideStore / Sideloadly / Xcode 安装） |

> **安装与升级提示**：
> - **桌面端（Win / macOS / Linux）**：已安装 v4.0.0 的用户打开应用即可在顶栏看到 **「新版 v4.1.0」** 更新提示；macOS 首次打开如遇未公证提示，请执行 `xattr -cr /Applications/Phasor.app`。
> - **Android**：已安装 v4.0.0 正式签名版的用户可直接通过应用内提示一键下载升级，无需卸载重装。
> - **iOS**：添加官方 AltStore / SideStore 源地址 `https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/docs/altstore-source.json` 即可在每次发版时一键同步更新。

### 💬 社区交流群
欢迎加入 **phasor交流群（QQ 群号：`1077815165`）** 反馈建议、交流多 Agent 编排实践！

---

### 🔐 Code signing policy
Free code signing provided by [SignPath.io](https://signpath.io), certificate by [SignPath Foundation](https://signpath.org). See our [Code signing policy](https://github.com/emo-xiaoyu/Phasor/blob/main/docs/CODE_SIGNING_POLICY.md) and privacy policy for details.
