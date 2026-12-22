# Phasor Plugin Starter Template

5 分钟构建并发布你的第一个 **Phasor 插件**！本模板已内置：
- `phasor-plugin.json`（完整声明式清单、权限与多槽位示例）
- `index.mjs`（隔离 Worker 线程，演示只读 `ctx.workspace` 扫描与 `mcpTools`）
- `ui/index.html`（白瓷浅色风格的右下角 Inspector 面板，演示 `phasor-plugin:rpc` 实时调用）
- `skills/starter/SKILL.md`（Agent 技能与 `@starter-helper` 专家）
- `.github/workflows/release-plugin.yml`（推送 `v*` 标签自动打包 `.zip`、输出 `SHA-256` 并发布 GitHub Release）

## 快速试用
1. 将本目录复制到 `~/.phasor/plugins/com.community.phasor-starter`（或在 Phasor 设置 → 插件市场 → 创造插件 中直接导入本文件夹）。
2. 修改 `index.mjs` 或 `ui/index.html` 保存即可实时热加载。
3. 准备好分享给社区时，可在 Phasor 已安装列表中点击 **「打包 & 发 PR」** 一键完成体检、生成 `.zip`、计算 SHA-256 并复制 `registry.json` 片段，或直接推送 `git tag v1.0.0 && git push --tags` 触发自动发版工作流！
