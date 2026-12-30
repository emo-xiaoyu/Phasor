import { describe, expect, it } from 'vitest';
import {
  GROUP_QUICK_ROLE_TAGS,
  GROUP_SCENE_PRESETS,
  applyGroupSceneRoles,
  getGroupScenePreset
} from '../group-scenes.js';

describe('group scene presets & complementary role assignment', () => {
  it('exposes 4 curated bilingual presets and quick role tags', () => {
    expect(GROUP_SCENE_PRESETS.map((p) => p.id)).toEqual([
      'free_chat',
      'tech_review',
      'brainstorm',
      'game_pk'
    ]);
    expect(GROUP_QUICK_ROLE_TAGS.length).toBeGreaterThanOrEqual(6);
    expect(getGroupScenePreset('tech_review').recommendedRoundMode).toBe('rolling_roundtable');
    expect(getGroupScenePreset('free_chat').recommendedRoundMode).toBe('parallel_burst');
  });

  it('assigns complementary roles while preserving hand-written custom roles unless forced', () => {
    const draft = [
      { id: '1', roleSummary: '' },
      { id: '2', roleSummary: '我的自定义架构角色' },
      { id: '3', roleSummary: '' }
    ];

    const techZh = applyGroupSceneRoles('tech_review', draft, 'zh');
    expect(techZh[0].roleSummary).toContain('架构主攻');
    expect(techZh[1].roleSummary).toBe('我的自定义架构角色');
    expect(techZh[2].roleSummary).toContain('工程落地');

    // Switching to another preset updates auto-assigned roles while keeping custom ones
    const pkEn = applyGroupSceneRoles('game_pk', techZh, 'en');
    expect(pkEn[0].roleSummary).toContain('Sharp Critic');
    expect(pkEn[1].roleSummary).toBe('我的自定义架构角色');
    expect(pkEn[2].roleSummary).toContain('Wildcard');

    // Switching back to free_chat clears auto-assigned roles but still keeps custom roles
    const backFree = applyGroupSceneRoles('free_chat', pkEn, 'zh');
    expect(backFree[0].roleSummary).toBe('');
    expect(backFree[1].roleSummary).toBe('我的自定义架构角色');
    expect(backFree[2].roleSummary).toBe('');

    // forceOverwrite overrides custom roles too
    const forced = applyGroupSceneRoles('brainstorm', backFree, 'zh', true);
    expect(forced[1].roleSummary).toContain('体验直觉');
  });
});
