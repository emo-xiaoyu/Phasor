import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearBalanceProbeCache,
  detectBalanceProviderKind,
  extractPiEnvProviders,
  getAgentLifecycleMeta,
  parsePiListModelsOutput,
  probeApiBalance
} from '../index.js';

function mockFetchJson(
  responder: (url: string, init?: RequestInit) => { status: number; body: unknown }
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const { status, body } = responder(url, init);
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body
    } as Response;
  }) as typeof fetch;
}

describe('live balance and token-plan prober', () => {
  beforeEach(() => {
    clearBalanceProbeCache();
  });

  it('detects provider kinds accurately', () => {
    expect(detectBalanceProviderKind('https://api.deepseek.com/anthropic', 'dsh')).toBe('deepseek');
    expect(detectBalanceProviderKind('https://api.z.ai/api/anthropic', 'zai-glm')).toBe('zai');
    expect(detectBalanceProviderKind('https://open.bigmodel.cn/api/anthropic', 'zhipu-glm')).toBe('zhipu');
    expect(detectBalanceProviderKind('https://api.minimaxi.com/anthropic', 'minimax-cn')).toBe('minimax-cn');
    expect(detectBalanceProviderKind('https://openrouter.ai/api/v1', 'openrouter')).toBe('openrouter');
  });

  it('parses DeepSeek pay-as-you-go balance response', async () => {
    const res = await probeApiBalance({
      apiKey: 'sk-ds-test-1',
      baseUrl: 'https://api.deepseek.com',
      providerHint: 'deepseek',
      forceRefresh: true,
      fetchImpl: mockFetchJson((url) => {
        expect(url).toBe('https://api.deepseek.com/user/balance');
        return {
          status: 200,
          body: {
            is_available: true,
            balance_infos: [
              {
                currency: 'CNY',
                total_balance: '24.50',
                granted_balance: '4.50',
                topped_up_balance: '20.00'
              }
            ]
          }
        };
      })
    });
    expect(res).not.toBeNull();
    expect(res?.currency).toBe('CNY');
    expect(res?.totalBalance).toBe(24.5);
    expect(res?.toppedUpBalance).toBe(20);
    expect(res?.grantedBalance).toBe(4.5);
    expect(res?.summaryText).toBe('¥24.50');
  });

  it('parses Z.ai GLM Coding Plan 5h and weekly quota windows', async () => {
    const resetMs = Date.now() + 3 * 3600 * 1000;
    const res = await probeApiBalance({
      apiKey: 'zai-key-1',
      baseUrl: 'https://api.z.ai/api/anthropic',
      providerHint: 'zai-glm',
      forceRefresh: true,
      fetchImpl: mockFetchJson((url) => {
        expect(url).toBe('https://api.z.ai/api/monitor/usage/quota/limit');
        return {
          status: 200,
          body: {
            code: 200,
            data: {
              level: 'Pro',
              limits: [
                { type: 'TOKENS_LIMIT', unit: 3, number: 5, percentage: 18, nextResetTime: resetMs },
                { type: 'TIME_LIMIT', unit: 5, number: 7, percentage: 9, nextResetTime: resetMs + 86400_000 }
              ]
            }
          }
        };
      })
    });
    expect(res).not.toBeNull();
    expect(res?.kind).toBe('token_plan');
    expect(res?.quotaWindowPrimary?.usedPercent).toBe(18);
    expect(res?.quotaWindowPrimary?.windowMins).toBe(300);
    expect(res?.quotaWindowSecondary?.usedPercent).toBe(9);
    expect(res?.summaryText).toContain('5h 剩 82%');
    expect(res?.summaryText).toContain('91%');
  });

  it('parses MiniMax Coding Plan remains endpoint', async () => {
    const res = await probeApiBalance({
      apiKey: 'mm-key-1',
      baseUrl: 'https://api.minimaxi.com/anthropic',
      providerHint: 'minimax-cn',
      forceRefresh: true,
      fetchImpl: mockFetchJson((url) => {
        expect(url).toBe('https://www.minimaxi.com/v1/api/openplatform/coding_plan/remains');
        return {
          status: 200,
          body: {
            model_remains: [
              {
                current_interval_total_count: 100,
                current_interval_usage_count: 75,
                remains_time: 7200_000
              }
            ]
          }
        };
      })
    });
    expect(res).not.toBeNull();
    expect(res?.quotaWindowPrimary?.usedPercent).toBe(25);
    expect(res?.summaryText).toBe('5h 剩 75% (75/100)');
  });

  it('parses OpenRouter credits accurately', async () => {
    const res = await probeApiBalance({
      apiKey: 'or-key-1',
      providerHint: 'openrouter',
      forceRefresh: true,
      fetchImpl: mockFetchJson(() => ({
        status: 200,
        body: { data: { total_credits: 50, total_usage: 12.25 } }
      }))
    });
    expect(res?.totalBalance).toBe(37.75);
    expect(res?.summaryText).toBe('$37.75');
  });
});

describe('official auth capabilities & Pi provider unlocking', () => {
  it('separates OAuth-only, API-key-only (dsh), and hybrid (pi) agents', () => {
    for (const id of ['antigravity', 'claude', 'codex', 'gemini', 'opencode'] as const) {
      const meta = getAgentLifecycleMeta(id);
      expect(meta.supportsOAuthLogin).toBe(true);
      expect(meta.supportsApiKeyInAccounts).toBe(false);
    }

    const dsh = getAgentLifecycleMeta('dsh');
    expect(dsh.supportsOAuthLogin).toBe(false);
    expect(dsh.supportsApiKeyInAccounts).toBe(true);

    const pi = getAgentLifecycleMeta('pi');
    expect(pi.supportsOAuthLogin).toBe(true);
    expect(pi.supportsApiKeyInAccounts).toBe(true);
    expect(pi.oauthProviders.length).toBeGreaterThan(0);

    const opencode = getAgentLifecycleMeta('opencode');
    expect(opencode.oauthProviders.some((p) => p.id === 'openai')).toBe(true);
    expect(opencode.oauthProviders.some((p) => p.id === 'anthropic')).toBe(true);
  });

  it('extracts Pi vendor providers from env overrides and parses pi --list-models output', () => {
    const provs = extractPiEnvProviders({
      PHASOR_PI_PROVIDER: 'minimax-cn',
      MINIMAX_API_KEY: 'sk-mm-secret'
    });
    expect(provs.map((p) => p.providerId)).toEqual(['minimax-cn']);

    const parsed = parsePiListModelsOutput(`
Warning: Extension package something
provider    model                    context  max-out  thinking  images
minimax-cn  MiniMax-M3               1M       524.3K   yes       yes
minimax-cn  MiniMax-M2.7             204.8K   131.1K   yes       no
deepseek    deepseek-v4-pro          1M       384K     yes       no
`);
    expect(parsed).toEqual([
      { provider: 'minimax-cn', model: 'MiniMax-M3' },
      { provider: 'minimax-cn', model: 'MiniMax-M2.7' },
      { provider: 'deepseek', model: 'deepseek-v4-pro' }
    ]);
  });
});
