import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BuiltinAgentIdSchema,
  SkillSourceSchema,
  getSlashCommandsForAgent,
  resolveProviderEndpointForAgent
} from '@phasor/protocol';
import {
  ensureCodeBuddyProviderConfigDir,
  getAdapter,
  getAgentLifecycleMeta,
  hasAdapter,
  provisionIsolatedAccountSlot,
  readCodeBuddyLocalCreditUsage
} from '../index.js';
import { isRateLimitText } from '../process-helper.js';

describe('CodeBuddy built-in agent onboarding', () => {
  it('registers codebuddy across protocol schemas, adapter registry, and lifecycle metadata', () => {
    expect(BuiltinAgentIdSchema.safeParse('codebuddy').success).toBe(true);
    expect(SkillSourceSchema.safeParse('codebuddy').success).toBe(true);
    expect(hasAdapter('codebuddy')).toBe(true);

    const adapter = getAdapter('codebuddy');
    expect(adapter.label).toBe('CodeBuddy');
    expect(adapter.transport).toBe('acp');
    expect(adapter.acpProtocolMode).toBe('native_acp');
    expect(adapter.commandName).toBe('codebuddy');
    expect(adapter.capabilities?.supportsEffort).toBe(true);
    expect(adapter.capabilities?.supportsMode).toBe(true);
    expect(adapter.capabilities?.supportsResume).toBe(true);
    expect(adapter.capabilities?.supportsApproval).toBe(true);
    expect(adapter.models?.length).toBeGreaterThanOrEqual(5);

    const lifecycle = getAgentLifecycleMeta('codebuddy');
    expect(lifecycle.canInstall).toBe(true);
    expect(lifecycle.npmPackage).toBe('@tencent-ai/codebuddy-code');
    expect(lifecycle.supportsMirrorInstall).toBe(true);
    expect(lifecycle.supportsOAuthLogin).toBe(true);
    expect(lifecycle.supportsApiKeyInAccounts).toBe(true);
    expect(lifecycle.oauthProviders.map((p) => p.id)).toEqual(
      expect.arrayContaining(['internal', 'external', 'iOA', 'selfhosted'])
    );
  });

  it('provides isolated CODEBUDDY_CONFIG_DIR slots and isolated third-party models.json without touching ~/.codebuddy', () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-cb-slot-'));
    try {
      const slotEnv = provisionIsolatedAccountSlot(tmpDataDir, 'codebuddy', 'acct-cn-1');
      expect(slotEnv.CODEBUDDY_CONFIG_DIR).toBeDefined();
      expect(fs.existsSync(slotEnv.CODEBUDDY_CONFIG_DIR)).toBe(true);
    } finally {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }

    const endpoint = resolveProviderEndpointForAgent(
      {
        protocol: 'anthropic',
        baseUrl: 'https://api.z.ai/api/anthropic',
        protocolBaseUrls: {
          anthropic: 'https://api.z.ai/api/anthropic',
          openai: 'https://api.z.ai/api/coding/paas/v4'
        }
      },
      'codebuddy'
    );
    expect(endpoint).toEqual({
      protocol: 'openai',
      baseUrl: 'https://api.z.ai/api/coding/paas/v4'
    });

    const provisioned = ensureCodeBuddyProviderConfigDir(
      {
        id: 'test-cb-provider',
        name: 'Test GLM Plan',
        protocol: 'openai',
        baseUrl: 'https://api.z.ai/api/coding/paas/v4',
        apiKey: 'sk-test-cb-only',
        models: [
          {
            id: 'glm-5.3',
            label: 'GLM-5.3',
            contextWindow: '1M',
            maxOutput: '16k',
            supportsVision: true,
            reasoningEfforts: ['low', 'high', 'max']
          }
        ],
        defaultModelId: 'glm-5.3'
      },
      'glm-5.3'
    );

    expect(provisioned.resolvedModel).toBe('custom-local:glm-5.3');
    const modelsJsonPath = path.join(provisioned.configDir, 'models.json');
    expect(fs.existsSync(modelsJsonPath)).toBe(true);
    const parsed = JSON.parse(fs.readFileSync(modelsJsonPath, 'utf8')) as {
      models: Array<{ id: string; url: string; maxInputTokens: number; supportsToolCall: boolean }>;
      availableModels: string[];
    };
    expect(parsed.availableModels).toContain('glm-5.3');
    expect(parsed.models[0]?.id).toBe('glm-5.3');
    expect(parsed.models[0]?.url).toBe('https://api.z.ai/api/coding/paas/v4');
    expect(parsed.models[0]?.maxInputTokens).toBe(1_000_000);
    expect(parsed.models[0]?.supportsToolCall).toBe(true);

    fs.rmSync(provisioned.configDir, { recursive: true, force: true });
  });

  it('exposes CodeBuddy native slash commands including /compact, /deep-research, /init, /branch, /btw', () => {
    const cmds = getSlashCommandsForAgent('codebuddy');
    const names = cmds.map((c) => c.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'compact',
        'clear',
        'plan',
        'review',
        'security-review',
        'deep-research',
        'simplify',
        'verify',
        'goal',
        'init',
        'commit',
        'branch',
        'btw',
        'subagent',
        'teamwork',
        'doctor'
      ])
    );
    expect(cmds.find((c) => c.name === 'deep-research')?.execution).toBe('native');
    expect(cmds.find((c) => c.name === 'init')?.source).toBe('native');
  });

  it('aggregates local CodeBuddy credits by deduplicated requestId and detects credit exhaustion errors', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-cb-credits-'));
    try {
      const projDir = path.join(tmpDir, 'projects', 'demo-repo');
      fs.mkdirSync(projDir, { recursive: true });
      const now = Date.now();
      const twoDaysAgo = now - 2 * 24 * 60 * 60 * 1000;
      const lines = [
        JSON.stringify({
          type: 'credit-usage',
          timestamp: now,
          providerData: { credit: 3.25, conversationRequestId: 'req-1' }
        }),
        // Duplicate requestId should deduplicate cleanly
        JSON.stringify({
          type: 'function_call',
          timestamp: now,
          providerData: { rawUsage: { credit: 3.25 }, conversationRequestId: 'req-1' }
        }),
        JSON.stringify({
          type: 'credit-usage',
          timestamp: twoDaysAgo,
          providerData: { credit: 1.5, requestId: 'req-2' }
        })
      ];
      fs.writeFileSync(path.join(projDir, 'session-1.jsonl'), lines.join('\n'), 'utf8');

      const usage = readCodeBuddyLocalCreditUsage(tmpDir, now);
      expect(usage.todayCredits).toBe(3.25);
      expect(usage.monthCredits).toBe(4.75);
      expect(usage.requestCount).toBe(2);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    expect(isRateLimitText('Error: no available credits for this model')).toBe(true);
    expect(isRateLimitText('quota_balance_exhausted')).toBe(true);
    expect(isRateLimitText('当前账号额度已用尽，请升级套餐')).toBe(true);
    expect(isRateLimitText('积分不足，无法继续请求')).toBe(true);
  });
});
