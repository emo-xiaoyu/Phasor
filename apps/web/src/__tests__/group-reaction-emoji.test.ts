import { describe, expect, it } from 'vitest';
import {
  PORCELAIN_3D_REACTIONS,
  QUICK_REACTION_EMOJIS,
  resolvePorcelainReactionMeta
} from '../components/GroupReactionEmoji';

describe('Porcelain 3D Animated Group Reactions', () => {
  it('resolves all 12 canonical reactions and quick-pick emojis cleanly', () => {
    expect(PORCELAIN_3D_REACTIONS).toHaveLength(12);
    for (const item of PORCELAIN_3D_REACTIONS) {
      expect(resolvePorcelainReactionMeta(item.emoji)?.key).toBe(item.key);
    }
    for (const emoji of QUICK_REACTION_EMOJIS) {
      expect(resolvePorcelainReactionMeta(emoji)).not.toBeNull();
    }
  });

  it('maps common emoji aliases to canonical Porcelain 3D icons and returns null for unknown strings', () => {
    expect(resolvePorcelainReactionMeta('🤣')?.key).toBe('laugh');
    expect(resolvePorcelainReactionMeta('🚀')?.key).toBe('fire');
    expect(resolvePorcelainReactionMeta('💯')?.key).toBe('bullseye');
    expect(resolvePorcelainReactionMeta('⚡️')?.key).toBe('zing');
    expect(resolvePorcelainReactionMeta('❤')?.key).toBe('love');
    expect(resolvePorcelainReactionMeta('🥳')?.key).toBe('party');
    expect(resolvePorcelainReactionMeta('🦄')).toBeNull();
  });
});
