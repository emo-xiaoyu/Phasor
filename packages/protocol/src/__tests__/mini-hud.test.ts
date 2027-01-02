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
    expect(parsed.artStyleDefaultVersion).toBe(2);
    expect(parsed.skin).toBe('alabaster');
    expect(parsed.edge).toBe('right');
    expect(parsed.displayId).toBeNull();
    expect(parsed.hotkeyEnabled).toBe(false);
    expect(parsed.hotkeyAccelerator).toBe('Alt+Shift+H');
    expect(parsed.idleDisplay).toBe('sleeping-bot');
    expect(parsed.idleDisplayDefaultVersion).toBe(2);
    expect(parsed.deepseekPersona).toBe('whale-girl');
    expect(parsed.visibleAgents).toEqual(DEFAULT_MINI_HUD_AGENTS);
  });

  it('preserves explicit glyph, pixel, logo-only artStyles and porcelain/obsidian skins', () => {
    expect(MiniHudSettingsSchema.parse({ artStyle: 'glyph' }).artStyle).toBe('glyph');
    expect(MiniHudSettingsSchema.parse({ artStyle: 'pixel' }).artStyle).toBe('pixel');
    expect(MiniHudSettingsSchema.parse({ artStyle: 'logo-only' }).artStyle).toBe('logo-only');
    expect(MiniHudSettingsSchema.parse({ skin: 'porcelain' }).skin).toBe('porcelain');
    expect(MiniHudSettingsSchema.parse({ skin: 'obsidian' }).skin).toBe('obsidian');
  });

  it('accepts explicit logo and sleeping-bot idleDisplay modes', () => {
    expect(MiniHudSettingsSchema.parse({ idleDisplay: 'logo' }).idleDisplay).toBe('logo');
    expect(MiniHudSettingsSchema.parse({ idleDisplay: 'sleeping-bot' }).idleDisplay).toBe(
      'sleeping-bot'
    );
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
