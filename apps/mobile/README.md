# Phasor Native Mobile Apps (Android & iOS)

Phasor 的移动端采用**双端纯原生架构**（Android Kotlin + Jetpack Compose，iOS Swift 5.9 + SwiftUI），手机端作为轻量实时控制终端，所有 Agent CLI、Git Worktree、代码读写与终端执行均在你的**桌面端 Phasor Daemon** 中运行。

## 核心能力

- **多桌面主机管理**：可在手机上同时保存多台桌面主机（公司电脑 / 家里台式机 / 服务器），一键切换。
- **原生相机扫码配对**：直接扫描桌面端「设置 → 手机与远程访问」中的配对二维码（兼容局域网 HTTP、Tailscale Serve HTTPS、Cloudflare 临时/固定域名 HTTPS 与 `phasor://` 深链）。
- **实时多端同步**：通过短效单次 WebSocket 票据（`POST /api/auth/ws-ticket`）建立实时长连接，息屏恢复前台自动重连。
- **核心工作台视图**：
  - 任务列表与状态筛选 + 手机端新建桌面任务
  - 实时流式对话（思考过程折叠、工具调用卡片、发送指令与一键停止）
  - 彩色 Unified Git Diff 审查视图
  - 权限审批卡片（允许一次 / 始终允许 / 拒绝）与 HITL 交互问答
  - Phasor Bot 个人助手实时对话
  - 硬件级凭据加密（Android EncryptedSharedPreferences / iOS Keychain）与生物识别应用锁（指纹 / Face ID）

---

## 一、构建与安装 Android 原生 App（Kotlin + Jetpack Compose）

目录：`apps/mobile/android`

### 方式 A：通过 GitHub Actions 直接获取 APK（推荐，免配本地 Android SDK）

1. 将代码推送到 GitHub 后，打开仓库的 **Actions → Mobile Native Builds (Android & iOS)**。
2. 等待 `android` 任务完成后，在底部 **Artifacts** 下载 `Phasor-Android-debug-apk` 并解压安装到安卓手机即可。

### 方式 B：本地 Android Studio / Gradle 构建

1. 安装 **Android Studio**（需 JDK 17 与 Android SDK Platform 35）。
2. 直接用 Android Studio 打开目录 `apps/mobile/android`，等待 Gradle 同步完成。
3. 连接安卓手机（开启 USB 调试）点击 **Run**，或命令行执行：

   ```bash
   cd apps/mobile/android
   gradle testDebugUnitTest assembleDebug
   ```

   产物路径：`apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`

---

## 二、构建与安装 iOS 原生 App（SwiftUI，iOS 17+）

目录：`apps/mobile/ios`

> iOS 真机编译需在 macOS + Xcode 16+ 环境中完成；CI（`macos-15`）会自动执行 XcodeGen 生成与 Simulator 编译/单元测试校验。

### 本地 macOS + Xcode 构建装机

1. 安装 [XcodeGen](https://github.com/yonaskolb/XcodeGen)：

   ```bash
   brew install xcodegen
   ```
2. 生成 Xcode 工程并打开：

   ```bash
   cd apps/mobile/ios
   xcodegen generate
   open PhasorMobile.xcodeproj
   ```
3. 在 Xcode 中选择你的 Apple 个人/开发者签名 Team，连接 iPhone 点击 **Run** 即可安装到真机。

---

## 三、推荐配对方式（免每次重扫）

1. **固定域名外网直连（推荐）**：在桌面端 **设置 → 手机与远程访问 → Cloudflare HTTPS 隧道 → 固定域名（免重扫）** 填入你的固定域名与 Tunnel Token 并勾选「桌面端启动时自动连接」。手机原生 App 扫码配对一次后，桌面重启无需重新扫码。
2. **Tailscale Serve HTTPS**：桌面与手机均登录同一 Tailscale 账号，桌面一键开启 Tailscale Serve HTTPS 后扫码即可永久复用固定域名。
3. **局域网直连（同 Wi-Fi）**：桌面开启「局域网直连」后直接扫码；原生 App 已配置允许本地局域网 HTTP 通信（Android `usesCleartextTraffic` / iOS `NSAllowsLocalNetworking`）。
