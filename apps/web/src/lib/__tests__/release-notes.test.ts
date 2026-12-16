import { describe, expect, it } from 'vitest';
import { parseReleaseNotes } from '../releaseNotes';

const SAMPLE_BILINGUAL_NOTES = `# Phasor v0.2.2 — 光学实验室、应用内热更新与多 Agent 协同增强

> **[中文发布说明](#中文发布说明)** | **[English Release Notes](#english-release-notes)**

---

## 中文发布说明

### ✨ 新增（Added）
- **Phasor 光学实验室**：
  - **多鼠标协同舞台 2.0**：支持多彩色 Agent 光标与光学连线。
  - **内置预览页深度互动**：新增圈画批注与热力图。
- **应用内一键更新体验**：顶栏新增「新版」检测徽标与 \`AppUpdateModal\`。

### 🐛 修复（Fixed）
- **修复委派渲染异常**：动态匹配所有已注册的 Agent。

### 📦 多平台安装包下载
| 平台 | 架构 | 文件 |
| :--- | :--- | :--- |
| **Windows** | \`x64\` | \`Phasor-0.2.2-win-x64-setup.exe\` |

### 💬 社区交流群
欢迎加入 QQ 群！

---

## English Release Notes

### ✨ Added
- **Phasor Optical Lab**:
  - **Multi-Cursor Stage 2.0**: Live colored cursors.
- **In-App Update Badge**: Added streaming installer modal.

### 🐛 Fixed
- **Fixed Delegation Rendering**: Dynamic agent matching.

### 📦 Multi-Platform Downloads
| Platform | Package |
| :--- | :--- |
| **Windows** | \`Phasor-0.2.2-win-x64-setup.exe\` |
`;

describe('parseReleaseNotes', () => {
  it('extracts only Chinese changelog sections and strips tables/community/anchors for zh locale', () => {
    const parsed = parseReleaseNotes(SAMPLE_BILINGUAL_NOTES, 'zh');
    expect(parsed.headline).toBe('光学实验室、应用内热更新与多 Agent 协同增强');
    expect(parsed.sections.map((s) => s.kind)).toEqual(['added', 'fixed']);
    expect(parsed.sections[0]?.title).toBe('新增功能');
    expect(parsed.sections[0]?.items[0]?.title).toBe('Phasor 光学实验室');
    expect(parsed.sections[0]?.items[0]?.children.map((c) => c.title)).toEqual([
      '多鼠标协同舞台 2.0',
      '内置预览页深度互动'
    ]);
    expect(parsed.sections[0]?.items[1]?.title).toBe('应用内一键更新体验');
    expect(parsed.sections[1]?.items[0]?.title).toBe('修复委派渲染异常');
    expect(parsed.fallbackLines).toEqual([]);
  });

  it('extracts only English changelog sections for en locale', () => {
    const parsed = parseReleaseNotes(SAMPLE_BILINGUAL_NOTES, 'en');
    expect(parsed.sections.map((s) => s.kind)).toEqual(['added', 'fixed']);
    expect(parsed.sections[0]?.title).toBe('Added');
    expect(parsed.sections[0]?.items.map((i) => i.title)).toEqual([
      'Phasor Optical Lab',
      'In-App Update Badge'
    ]);
    expect(parsed.sections[1]?.items[0]?.title).toBe('Fixed Delegation Rendering');
  });
});
