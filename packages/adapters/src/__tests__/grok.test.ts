import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getSlashCommandsForAgent, resolveProviderEndpointForAgent } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import {
  buildGrokLaunchArgs,
  detectAgents,
  getAdapter,
  getAgentLifecycleMeta,
  grokAdapter,
  parseGrokModelsOutput,
  provisionIsolatedAccountSlot
} from '../index.js';

describe('Grok ACP adapter', () => {
  it('registers grok as a first-class native ACP adapter', () => {
    expect(getAdapter('grok')).toBe(grokAdapter);
    expect(grokAdapter.acpProtocolMode).toBe('native_acp');
    expect(grokAdapter.transport).toBe('acp');
    expect(grokAdapter.capabilities?.supportsEffort).toBe(true);
    expect(grokAdapter.capabilities?.supportsMode).toBe(true);
    expect(grokAdapter.capabilities?.supportsResume).toBe(true);
    expect(grokAdapter.capabilities?.supportsApproval).toBe(true);
    expect(detectAgents().some((a) => a.id === 'grok')).toBe(true);
  });

  it('places agent flags before the stdio subcommand', () => {
    const fullAuto = buildGrokLaunchArgs({
      executionMode: 'full-auto',
      reasoningEffort: 'xhigh',
      resolvedModel: 'grok-4.6'
    });
    expect(fullAuto).toEqual([
      'agent',
      '--no-leader',
      '--always-approve',
      '--model',
      'grok-4.6',
      '--reasoning-effort',
      'xhigh',
      'stdio'
    ]);

    const planMode = buildGrokLaunchArgs({
      executionMode: 'plan',
      reasoningEffort: 'medium',
      resolvedModel: 'grok-4.5'
    });
    expect(planMode).toEqual([
      'agent',
      '--no-leader',
      '--model',
      'grok-4.5',
      '--reasoning-effort',
      'medium',
      'stdio'
    ]);
    expect(planMode).not.toContain('--always-approve');
  });

  it('parses grok models output and unauthenticated notice', () => {
    const parsed = parseGrokModelsOutput(`You are not authenticated.

Default model: grok-4.6

Available models:
  * grok-4.6 (default)
  - grok-4.5
`);
    expect(parsed.unauthenticated).toBe(true);
    expect(parsed.defaultModel).toBe('grok-4.6');
    expect(parsed.models.map((m) => m.id)).toEqual(['grok-4.6', 'grok-4.5']);
    expect(parsed.models[0]?.isDefault).toBe(true);
    expect(parsed.models[0]?.supportedEfforts).toContain('xhigh');
    expect(parsed.models[1]?.supportedEfforts).toEqual(['low', 'medium', 'high']);
  });

  it('exposes lifecycle metadata and GROK_HOME isolated slot provisioning', () => {
    const meta = getAgentLifecycleMeta('grok');
    expect(meta.canInstall).toBe(true);
    expect(meta.supportsOAuthLogin).toBe(true);
    expect(meta.supportsDeviceAuth).toBe(true);
    expect(meta.supportsApiKeyInAccounts).toBe(true);
    expect(meta.consoleKeyUrl).toBe('https://console.x.ai');

    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-grok-slot-'));
    try {
      const env = provisionIsolatedAccountSlot(tmpRoot, 'grok', 'work-1');
      expect(env.GROK_HOME).toBe(path.join(tmpRoot, 'accounts', 'grok', 'work-1'));
      expect(fs.existsSync(env.GROK_HOME)).toBe(true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it('registers native slash commands and OpenAI-compatible provider routing', () => {
    const cmds = getSlashCommandsForAgent('grok');
    const names = cmds.map((c) => c.name);
    expect(names).toContain('compact');
    expect(names).toContain('deep-research');
    expect(names).toContain('goal');
    expect(names).toContain('workflow');
    expect(names).toContain('rewind');

    const endpoint = resolveProviderEndpointForAgent(
      {
        protocol: 'anthropic',
        baseUrl: 'https://api.example.com/anthropic',
        protocolBaseUrls: {
          anthropic: 'https://api.example.com/anthropic',
          openai: 'https://api.example.com/v1'
        }
      },
      'grok'
    );
    expect(endpoint).toEqual({ protocol: 'openai', baseUrl: 'https://api.example.com/v1' });
  });
});
