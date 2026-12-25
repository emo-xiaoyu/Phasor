import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MINI_HUD_AGENTS,
  DEFAULT_SETTINGS,
  MINI_HUD_FORM_FACTORS,
  MiniHudSettingsSchema,
  PhasorSettingsSchema
} from '../index.js';

describe('MiniHudSettingsSchema', () => {
  it('hydrates sensible defaults when parsed from empty object', () => {
    const parsed = MiniHudSettingsSchema.parse({});
    expect(parsed.visibility).toBe('on-minimize');
    expect(parsed.formFactor).toBe('edge-capsule');
    expect(parsed.artStyle).toBe('vector');
    expect(parsed.skin).toBe('porcelain');
    expect(parsed.edge).toBe('right');
    expect(parsed.idleDisplay).toBe('logo');
    expect(parsed.deepseekPersona).toBe('whale-girl');
    expect(parsed.visibleAgents).toEqual(DEFAULT_MINI_HUD_AGENTS);
  });

  it('accepts sleeping-bot idleDisplay mode', () => {
    const parsed = MiniHudSettingsSchema.parse({ idleDisplay: 'sleeping-bot' });
    expect(parsed.idleDisplay).toBe('sleeping-bot');
  });

  it('supports all 8 curated switchable form factors and falls back cleanly from legacy forms', () => {
    expect(MINI_HUD_FORM_FACTORS).toHaveLength(8);
    for (const formFactor of MINI_HUD_FORM_FACTORS) {
      const parsed = MiniHudSettingsSchema.parse({ formFactor });
      expect(parsed.formFactor).toBe(formFactor);
    }
    const migrated = MiniHudSettingsSchema.parse({ formFactor: 'folded-spine' });
    expect(migrated.formFactor).toBe('edge-capsule');
  });

  it('keeps backward compatibility when legacy PhasorSettings omits miniHud', () => {
    const { miniHud: _omitted, ...legacy } = DEFAULT_SETTINGS;
    const parsed = PhasorSettingsSchema.parse(legacy);
    expect(parsed.miniHud.formFactor).toBe('edge-capsule');
    expect(parsed.miniHud.deepseekPersona).toBe('whale-girl');
  });

  it('accepts custom ACP agent slugs in visibleAgents', () => {
    const parsed = MiniHudSettingsSchema.parse({
      visibleAgents: ['claude', 'codex', 'kimi', 'my-custom-acp']
    });
    expect(parsed.visibleAgents).toContain('my-custom-acp');
  });
});
