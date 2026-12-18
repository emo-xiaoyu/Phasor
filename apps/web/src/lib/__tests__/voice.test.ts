import { describe, expect, it } from 'vitest';
import { stripMarkdownForSpeech } from '../voice';

describe('stripMarkdownForSpeech', () => {
  it('removes code blocks, URLs, and markdown markers while keeping readable labels', () => {
    const raw = [
      '## 修复完成',
      '已更新 `ComposerBox.tsx` 和 [语音说明](https://example.com/voice)。',
      '```ts',
      'const secret = 42;',
      '```',
      '请检查 **全部改动**。'
    ].join('\n');

    const cleaned = stripMarkdownForSpeech(raw);
    expect(cleaned).toContain('修复完成');
    expect(cleaned).toContain('ComposerBox.tsx');
    expect(cleaned).toContain('语音说明');
    expect(cleaned).toContain('代码块已省略');
    expect(cleaned).not.toContain('```');
    expect(cleaned).not.toContain('https://');
    expect(cleaned).not.toContain('**');
  });
});
