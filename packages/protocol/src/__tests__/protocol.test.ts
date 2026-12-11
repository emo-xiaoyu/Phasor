import { describe, expect, it } from 'vitest';
import {
  CreateTaskInputSchema,
  createDefaultSettings,
  DEFAULT_SETTINGS,
  DelegationHubPresetSchema,
  PhasorSettingsSchema
} from '../index.js';

describe('@phasor/protocol', () => {
  it('provides valid default settings without machine-specific hardcoded paths', () => {
    const parsed = PhasorSettingsSchema.safeParse(DEFAULT_SETTINGS);
    expect(parsed.success).toBe(true);
    expect(DEFAULT_SETTINGS.projects).toEqual([]);
    expect(DEFAULT_SETTINGS.channels.allowLanAccess).toBe(false);
    expect(DEFAULT_SETTINGS.channels.requireAccessToken).toBe(false);
    expect(DEFAULT_SETTINGS.accounts.autoSwitchOnExhausted).toBe(false);
    expect(DEFAULT_SETTINGS.accounts.autoSwitchPolicyVersion).toBe(2);
    expect(DEFAULT_SETTINGS.permissions.defaultExecutionMode).toBe('full-auto');
    expect(DEFAULT_SETTINGS.permissions.defaultExecutionModeVersion).toBe(2);
    expect(DEFAULT_SETTINGS.general.delegationHubPreset).toBe('mobius-ribbon');
    expect(DelegationHubPresetSchema.options).toEqual([
      'mobius-ribbon',
      'optical-ribbon',
      'holo-crest',
      'portal-gate'
    ]);
  });

  it('returns an isolated clone from createDefaultSettings()', () => {
    const a = createDefaultSettings();
    const b = createDefaultSettings();
    a.proxy.mode = 'direct';
    a.projects.push({
      id: 'p1',
      name: 'Demo',
      repoPath: '/tmp/demo',
      defaultPreviewUrl: '',
      defaultAgentId: null
    });
    expect(b.proxy.mode).toBe('system');
    expect(b.projects).toEqual([]);
  });

  it('validates CreateTaskInputSchema with sensible defaults', () => {
    const parsed = CreateTaskInputSchema.parse({
      title: 'Implement auth middleware',
      repoPath: '/tmp/repo'
    });
    expect(parsed.title).toBe('Implement auth middleware');
    expect(parsed.useWorktree).toBe(true);
    expect(parsed.executionMode).toBe('full-auto');
    expect(parsed.kind ?? 'task').toBe('task');
  });
});
