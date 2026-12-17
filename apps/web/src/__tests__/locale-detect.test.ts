import { describe, expect, it } from 'vitest';
import { detectSystemLocale } from '../store';

describe('detectSystemLocale', () => {
  it('selects zh for Chinese system locales and falls back to en for non-Chinese locales', () => {
    expect(detectSystemLocale(['zh-CN', 'en-US'], 'zh-CN')).toBe('zh');
    expect(detectSystemLocale(['zh-TW'], 'zh-TW')).toBe('zh');
    expect(detectSystemLocale(['zh'], 'zh')).toBe('zh');
    expect(detectSystemLocale(['en-US', 'en'], 'en-US')).toBe('en');
    expect(detectSystemLocale(['de-DE'], 'de-DE')).toBe('en');
    expect(detectSystemLocale(['ja-JP'], 'ja-JP')).toBe('en');
    expect(detectSystemLocale([], '')).toBe('en');
    expect(detectSystemLocale(undefined, undefined)).toBe('en');
  });
});
