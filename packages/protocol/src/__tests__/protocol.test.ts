import { describe, expect, it } from 'vitest';
import {
  computeTaskContextSummaryFromRuns,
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
      'ribbon-halo',
      'prism-crystal',
      'quantum-gyro',
      'aurora-lotus',
      'neural-constellation'
    ]);
    const legacyParsed = PhasorSettingsSchema.parse({
      ...DEFAULT_SETTINGS,
      general: { ...DEFAULT_SETTINGS.general, delegationHubPreset: 'portal-gate' }
    });
    expect(legacyParsed.general.delegationHubPreset).toBe('mobius-ribbon');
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

  it('computes lightweight task context summaries from runs and respects /clear boundaries', () => {
    expect(computeTaskContextSummaryFromRuns([])).toBeNull();

    const summary = computeTaskContextSummaryFromRuns([
      {
        id: 'run-1',
        contextUsedTokens: 12_000,
        contextWindowSize: 200_000,
        inputTokens: 10_000,
        outputTokens: 2_000,
        model: 'claude-sonnet-4-6'
      },
      {
        id: 'run-2',
        contextUsedTokens: null,
        contextWindowSize: null,
        inputTokens: 0,
        outputTokens: 0,
        model: 'claude-sonnet-4-6'
      }
    ]);
    expect(summary).toEqual({
      usedTokens: 12_000,
      windowTokens: 200_000,
      model: 'claude-sonnet-4-6'
    });

    const cleared = computeTaskContextSummaryFromRuns([
      {
        id: 'run-1',
        contextUsedTokens: 50_000,
        contextWindowSize: 200_000,
        inputTokens: 45_000,
        outputTokens: 5_000,
        model: 'claude-sonnet-4-6'
      },
      {
        id: 'slash-clear-1',
        contextUsedTokens: 0,
        contextWindowSize: null,
        inputTokens: 0,
        outputTokens: 0,
        model: null
      }
    ]);
    expect(cleared).toBeNull();
  });
});
