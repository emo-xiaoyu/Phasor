import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

/**
 * Reliable CJK IME composition guard for Enter-to-send / Enter-to-confirm inputs.
 * Covers standard `isComposing`, legacy WebKit/Chromium `keyCode === 229`,
 * and the brief post-compositionend window on macOS/Windows pinyin IMEs.
 */
export function isImeComposing(
  e: ReactKeyboardEvent<HTMLElement> | KeyboardEvent,
  lastCompositionEndAt = 0
): boolean {
  const native = 'nativeEvent' in e ? e.nativeEvent : e;
  if (native.isComposing) return true;
  if ('keyCode' in native && native.keyCode === 229) return true;
  if (e.key === 'Process') return true;
  if (lastCompositionEndAt > 0 && Date.now() - lastCompositionEndAt < 40) {
    return true;
  }
  return false;
}
