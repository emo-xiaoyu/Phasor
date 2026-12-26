import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BuiltinAgentIdSchema,
  DiscoveredMcpServerSchema,
  getSlashCommandsForAgent,
  resolveProviderEndpointForAgent,
  SkillSourceSchema
} from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import {
  buildOmpLaunchArgs,
  buildOmpProviderSpec,
  getAdapter,
  getAgentLifecycleMeta,
  hasAdapter,
  normalizeAcpToolKind,
  parseOmpModelsJson,
  parseOmpUsageJson,
  provisionIsolatedAccountSlot
} from '../index.js';
import { detectShimRuntimeFromCmd } from '../process-helper.js';

describe('OMP built-in agent onboarding', () => {
  it('registers omp across protocol schemas, adapter registry, and lifecycle metadata', () => {
    expect(BuiltinAgentIdSchema.safeParse('omp').success).toBe(true);
    expect(SkillSourceSchema.safeParse('omp').success).toBe(true);
    expect(
      DiscoveredMcpServerSchema.safeParse({
        id: 'omp:phasor',
        name: 'phasor-workbench',
        source: 'omp',
        transport: 'stdio'
      }).success
    ).toBe(true);
    expect(hasAdapter('omp')).toBe(true);

    const adapter = getAdapter('omp');
    expect(adapter.label).toBe('OMP');
    expect(adapter.transport).toBe('acp');
    expect(adapter.acpProtocolMode).toBe('native_acp');
    expect(adapter.commandName).toBe('omp');
    expect(adapter.capabilities?.supportsEffort).toBe(true);
    expect(adapter.capabilities?.supportsMode).toBe(true);
    expect(adapter.capabilities?.supportsResume).toBe(true);
    expect(adapter.capabilities?.supportsFork).toBe(true);
    expect(adapter.capabilities?.supportsApproval).toBe(true);
    expect(adapter.capabilities?.supportedTransports).toEqual(['acp']);

    const lifecycle = getAgentLifecycleMeta('omp');
    expect(lifecycle.canInstall).toBe(true);
    expect(lifecycle.npmPackage).toBe('@oh-my-pi/pi-coding-agent');
    expect(lifecycle.supportsMirrorInstall).toBe(true);
    expect(lifecycle.supportsOAuthLogin).toBe(true);
    expect(lifecycle.supportsApiKeyInAccounts).toBe(true);
    expect(lifecycle.oauthProviders.map((p) => p.id)).toEqual(
      expect.arrayContaining(['google-ai-ultra', 'openai-codex', 'anthropic'])
    );
  });

  it('detects Bun vs Node Windows .cmd shims accurately', () => {
    const ompCmdShim = [
      '@ECHO off',
      'IF EXIST "%dp0%\\bun.exe" (',
      '  SET "_prog=%dp0%\\bun.exe"',
      ') ELSE (',
      '  SET "_prog=bun"',
      ')',
      '"%_prog%" "%dp0%\\node_modules\\@oh-my-pi\\pi-coding-agent\\dist\\cli.js" %*'
    ].join('\r\n');
    expect(detectShimRuntimeFromCmd(ompCmdShim)).toBe('bun');

    const nodeCmdShim = [
      '@ECHO off',
      'IF EXIST "%dp0%\\node.exe" (',
      '  SET "_prog=%dp0%\\node.exe"',
      ') ELSE (',
      '  SET "_prog=node"',
      ')',
      '"%_prog%" "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*'
    ].join('\r\n');
    expect(detectShimRuntimeFromCmd(nodeCmdShim)).toBe('node');
  });

  it('provisions isolated PI_CODING_AGENT_DIR slots, builds multi-protocol provider specs, and maps launch flags', () => {
    const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-omp-slot-'));
    try {
      const slotEnv = provisionIsolatedAccountSlot(tmpDataDir, 'omp', 'acct-ultra-1');
      expect(slotEnv.PI_CODING_AGENT_DIR).toBe(
        path.join(tmpDataDir, 'accounts', 'omp', 'acct-ultra-1')
      );
      expect(fs.existsSync(slotEnv.PI_CODING_AGENT_DIR)).toBe(true);

      const endpointAnthropic = resolveProviderEndpointForAgent(
        {
          protocol: 'anthropic',
          baseUrl: 'https://api.example.com/anthropic',
          protocolBaseUrls: {
            anthropic: 'https://api.example.com/anthropic',
            openai: 'https://api.example.com/v1'
          }
        },
        'omp'
      );
      expect(endpointAnthropic).toEqual({
        protocol: 'anthropic',
        baseUrl: 'https://api.example.com/anthropic'
      });

      const spec = buildOmpProviderSpec(
        {
          id: 'my-relay',
          name: 'My Relay',
          protocol: 'openai',
          baseUrl: 'https://relay.example.com/v1',
          apiKey: 'sk-test-secret',
          models: [
            {
              id: 'glm-5.3',
              label: 'GLM-5.3',
              contextWindow: '200k',
              maxOutput: '16k',
              reasoningEfforts: ['high'],
              supportsVision: true
            }
          ],
          defaultModelId: 'glm-5.3'
        },
        'glm-5.3'
      );
      expect(spec.providerId).toBe('phasor_my_relay');
      expect(spec.api).toBe('openai-completions');
      expect(spec.resolvedModel).toBe('phasor_my_relay/glm-5.3');
      expect(spec.models[0]?.contextWindow).toBe(200_000);

      const args = buildOmpLaunchArgs({
        cwd: '/workspace/demo',
        executionMode: 'full-auto',
        reasoningEffort: 'xhigh',
        resolvedModel: 'google-ai-ultra/gemini-4-neon',
        isolateSkills: true,
        providerExtensionFile: '/tmp/phasor-provider.mjs'
      });
      expect(args).toEqual([
        '--mode',
        'acp',
        '--no-pty',
        '--cwd',
        '/workspace/demo',
        '--approval-mode=yolo',
        '--auto-approve',
        '--thinking=xhigh',
        '--model',
        'google-ai-ultra/gemini-4-neon',
        '--no-skills',
        '-e',
        '/tmp/phasor-provider.mjs'
      ]);
    } finally {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  it('parses omp models --json and omp usage --json outputs cleanly', () => {
    const modelsJson = JSON.stringify({
      models: [
        {
          provider: 'google-ai-ultra',
          kind: 'chat',
          id: 'gemini-4-neon',
          selector: 'google-ai-ultra/gemini-4-neon',
          name: 'Gemini 4 Neon',
          reasoning: true,
          thinking: ['low', 'medium', 'high', 'xhigh', 'auto']
        },
        {
          provider: 'deepseek',
          kind: 'embedding',
          id: 'embed-1',
          selector: 'deepseek/embed-1',
          name: 'Ignored Embedding'
        }
      ]
    });
    const parsedModels = parseOmpModelsJson(modelsJson);
    expect(parsedModels.providers).toEqual(['google-ai-ultra']);
    expect(parsedModels.models).toHaveLength(1);
    expect(parsedModels.models[0]).toEqual({
      id: 'google-ai-ultra/gemini-4-neon',
      label: 'Gemini 4 Neon (google-ai-ultra)',
      isDefault: false,
      supportedEfforts: ['low', 'medium', 'high', 'xhigh']
    });

    const usageJson = JSON.stringify({
      reports: [
        {
          provider: 'anthropic',
          email: 'dev@example.com',
          plan: 'Claude Max',
          limits: [
            {
              label: '5h Window',
              amount: { usedPercent: 25 },
              window: { resetAt: '2026-12-11T18:00:00Z' }
            },
            {
              label: 'Weekly',
              amount: { remainingPercent: 80 },
              window: { resetAt: '2026-12-18T00:00:00Z' }
            }
          ]
        }
      ]
    });
    const parsedUsage = parseOmpUsageJson(usageJson);
    expect(parsedUsage.accounts).toHaveLength(1);
    expect(parsedUsage.accounts[0]?.email).toBe('dev@example.com');
    expect(parsedUsage.quotaWindowPrimary?.usedPercent).toBe(25);
    expect(parsedUsage.quotaWindowSecondary?.usedPercent).toBe(20);
    expect(parsedUsage.liveQuotaPercent).toBe(25);
  });

  it('normalizes omp native tool kinds and exposes omp native slash commands', () => {
    expect(normalizeAcpToolKind(null, 'lsp')).toBe('search');
    expect(normalizeAcpToolKind(null, 'ast_grep')).toBe('search');
    expect(normalizeAcpToolKind(null, 'ast_edit')).toBe('edit');
    expect(normalizeAcpToolKind(null, 'eval')).toBe('execute');
    expect(normalizeAcpToolKind(null, 'web_search')).toBe('fetch');

    const cmds = getSlashCommandsForAgent('omp');
    const byName = new Map(cmds.map((c) => [c.name, c]));
    expect(byName.get('compact')?.source).toBe('native');
    expect(byName.get('review')?.execution).toBe('native');
    expect(byName.get('security')?.execution).toBe('native');
    expect(byName.get('goal')?.execution).toBe('native');
    expect(byName.get('commit')?.execution).toBe('native');
    expect(byName.get('branch')?.execution).toBe('native');
    expect(byName.get('init')).toBeDefined();
    expect(byName.get('subagent')).toBeDefined();
  });
});
