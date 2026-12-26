import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { antigravityAdapter } from '../antigravity.js';
import { discoverAgentsAsync } from '../discovery.js';
import {
  buildLocalTokenPlanBalance,
  buildOpenCodeLoginArgs,
  clearBalanceProbeCache,
  detectBalanceProviderKind,
  enrichBalanceWithConfiguredTier,
  extractPiEnvProviders,
  getAgentLifecycleMeta,
  inferModelContextWindowTokens,
  inferProviderModelSpec,
  parsePiListModelsOutput,
  probeApiBalance,
  serializeToolPayloadSafely,
  setDiscoveryCacheFile
} from '../index.js';

function mockFetchJson(
  responder: (url: string, init?: RequestInit) => { status: number; body: unknown }
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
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
    expect(detectBalanceProviderKind('https://open.bigmodel.cn/api/anthropic', 'zhipu-glm')).toBe(
      'zhipu'
    );
    expect(detectBalanceProviderKind('https://api.minimaxi.com/anthropic', 'minimax-cn')).toBe(
      'minimax-cn'
    );
    expect(detectBalanceProviderKind('https://openrouter.ai/api/v1', 'openrouter')).toBe(
      'openrouter'
    );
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
    expect(res?.summaryText).toBe('余 ¥24.50');
  });

  it('parses Z.ai GLM Coding Plan 5h and weekly quota windows with exact used & remaining', async () => {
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
                {
                  type: 'TOKENS_LIMIT',
                  unit: 3,
                  number: 5,
                  percentage: 18,
                  usage: 600,
                  currentValue: 108,
                  remaining: 492,
                  nextResetTime: resetMs
                },
                {
                  type: 'TIME_LIMIT',
                  unit: 5,
                  number: 7,
                  percentage: 9,
                  usage: 3000,
                  currentValue: 270,
                  remaining: 2730,
                  nextResetTime: resetMs + 86400_000
                }
              ]
            }
          }
        };
      })
    });
    expect(res).not.toBeNull();
    expect(res?.kind).toBe('token_plan');
    expect(res?.source).toBe('live_api');
    expect(res?.tierLabel).toBe('Pro 档位');
    expect(res?.quotaWindowPrimary?.usedPercent).toBe(18);
    expect(res?.quotaWindowPrimary?.usedValue).toBe(108);
    expect(res?.quotaWindowPrimary?.remainingValue).toBe(492);
    expect(res?.quotaWindowPrimary?.limitValue).toBe(600);
    expect(res?.quotaWindowSecondary?.usedValue).toBe(270);
    expect(res?.quotaWindowSecondary?.remainingValue).toBe(2730);
    expect(res?.summaryText).toContain('108/600');
    expect(res?.summaryText).toContain('492');
    expect(res?.quotaWindowPrimary?.unit).toBe('credits');
  });

  it('does NOT multiply Z.ai 1% usage into 100% and uses credits unit', async () => {
    const resetMs = Date.now() + 4.5 * 3600 * 1000;
    const res = await probeApiBalance({
      apiKey: 'zai-key-1pct',
      baseUrl: 'https://api.z.ai/api/anthropic',
      providerHint: 'zai-glm',
      forceRefresh: true,
      fetchImpl: mockFetchJson(() => ({
        status: 200,
        body: {
          code: 200,
          data: {
            level: 'pro',
            limits: [
              {
                type: 'TOKENS_LIMIT',
                unit: 3,
                number: 5,
                percentage: 1,
                usage: 12000,
                currentValue: 23,
                remaining: 11977,
                nextResetTime: resetMs
              },
              {
                type: 'TIME_LIMIT',
                unit: 5,
                number: 7,
                percentage: 8,
                usage: 60000,
                currentValue: 4815,
                remaining: 55185,
                nextResetTime: resetMs + 4 * 86400_000
              }
            ]
          }
        }
      }))
    });
    expect(res).not.toBeNull();
    expect(res?.tierLabel).toBe('Pro 档位');
    expect(res?.quotaWindowPrimary?.usedPercent).toBe(1);
    expect(res?.quotaWindowPrimary?.usedValue).toBe(23);
    expect(res?.quotaWindowPrimary?.remainingValue).toBe(11977);
    expect(res?.quotaWindowPrimary?.unit).toBe('credits');
    expect(res?.quotaWindowSecondary?.usedPercent).toBe(8);
    expect(res?.summaryText).toContain('积分');
  });

  it('parses MiniMax Coding Plan remains endpoint with used & remaining counts and tier', async () => {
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
    expect(res?.tierLabel).toBe('Plus 档位');
    expect(res?.quotaWindowPrimary?.usedPercent).toBe(25);
    expect(res?.quotaWindowPrimary?.usedValue).toBe(25);
    expect(res?.quotaWindowPrimary?.remainingValue).toBe(75);
    expect(res?.quotaWindowPrimary?.limitValue).toBe(100);
    expect(res?.summaryText).toBe('5h 已用 25/100 · 剩 75 (75%)');
  });

  it('parses OpenRouter credits accurately with used & remaining', async () => {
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
    expect(res?.usedAmount).toBe(12.25);
    expect(res?.summaryText).toBe('已用 $12.25 · 余 $37.75');
  });

  it('computes local rolling Token Plan usage & remaining for tiered providers without live quota API', () => {
    const bal = buildLocalTokenPlanBalance({
      presetId: 'volcengine-coding',
      planName: '火山方舟 Coding Plan',
      tierId: 'pro',
      used5h: 120,
      usedWeekly: 450,
      usedMonthly: 1800
    });
    expect(bal).not.toBeNull();
    expect(bal?.source).toBe('local_estimate');
    expect(bal?.tierLabel).toBe('Pro 档位');
    expect(bal?.quotaWindowPrimary?.usedValue).toBe(120);
    expect(bal?.quotaWindowPrimary?.limitValue).toBe(6000);
    expect(bal?.quotaWindowPrimary?.remainingValue).toBe(5880);
    expect(bal?.quotaWindowSecondary?.limitValue).toBe(45000);
    expect(bal?.quotaWindowMonthly?.limitValue).toBe(90000);
  });

  it('enriches percentage-only live Token Plan response with configured tier limits', () => {
    const enriched = enrichBalanceWithConfiguredTier(
      {
        kind: 'token_plan',
        source: 'live_api',
        tierLabel: null,
        currency: null,
        totalBalance: null,
        grantedBalance: null,
        toppedUpBalance: null,
        usedAmount: null,
        isAvailable: true,
        planName: 'Z.ai GLM Coding Plan',
        summaryText: '5h 已用 20% · 剩 80%',
        quotaWindowPrimary: { usedPercent: 20, windowMins: 300, resetsAt: null },
        quotaWindowSecondary: null,
        quotaWindowMonthly: null,
        checkedAt: new Date().toISOString(),
        error: null
      },
      { presetId: 'zai-glm', tierId: 'max' }
    );
    expect(enriched.tierLabel).toBe('Max 档位');
    expect(enriched.quotaWindowPrimary?.limitValue).toBe(2400);
    expect(enriched.quotaWindowPrimary?.usedValue).toBe(480);
    expect(enriched.quotaWindowPrimary?.remainingValue).toBe(1920);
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
    expect(pi.oauthProviders.some((p) => p.id === 'google-ai-ultra')).toBe(true);

    const opencode = getAgentLifecycleMeta('opencode');
    expect(
      opencode.oauthProviders.some((p) => p.id === 'Google AI Ultra plan' && p.method === 'google')
    ).toBe(true);
    expect(opencode.oauthProviders.some((p) => p.id === 'openai')).toBe(true);
    expect(opencode.oauthProviders.some((p) => p.id === 'anthropic')).toBe(true);
  });

  it('builds OpenCode v2 and v1 auth login CLI arguments for Google AI Ultra plan and ChatGPT OAuth', () => {
    expect(
      buildOpenCodeLoginArgs({
        oauthProvider: 'Google AI Ultra plan',
        loginMode: 'browser_oauth',
        useV2Cli: true
      })
    ).toEqual(['auth', 'login', 'Google AI Ultra plan', '--method', 'google']);

    expect(
      buildOpenCodeLoginArgs({
        oauthProvider: 'google-ai-ultra',
        loginMode: 'browser_oauth',
        useV2Cli: true
      })
    ).toEqual(['auth', 'login', 'Google AI Ultra plan', '--method', 'google']);

    expect(
      buildOpenCodeLoginArgs({
        oauthProvider: 'openai',
        loginMode: 'browser_oauth',
        useV2Cli: true
      })
    ).toEqual(['auth', 'login', 'openai', '--method', 'chatgpt-browser']);

    expect(
      buildOpenCodeLoginArgs({
        oauthProvider: 'openai',
        loginMode: 'device_auth',
        useV2Cli: true
      })
    ).toEqual(['auth', 'login', 'openai', '--method', 'chatgpt-headless']);

    expect(
      buildOpenCodeLoginArgs({
        oauthProvider: 'openai',
        loginMode: 'browser_oauth',
        useV2Cli: false
      })
    ).toEqual(['auth', 'login', '-p', 'openai', '-m', 'ChatGPT Pro/Plus (browser)']);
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

  it('infers 1M context window for GLM-5.2/5.3/5.4 and upgrades stale 128k provider specs', () => {
    expect(inferModelContextWindowTokens('glm-5.4')).toBe(1_000_000);
    expect(inferModelContextWindowTokens('zai/glm-5.4')).toBe(1_000_000);
    expect(inferModelContextWindowTokens('glm-5.2')).toBe(1_000_000);
    expect(inferModelContextWindowTokens('glm-5')).toBe(200_000);

    expect(
      inferProviderModelSpec({
        id: 'glm-5.4',
        label: 'GLM-5.4',
        contextWindow: '128k',
        maxOutput: '8k',
        reasoningEfforts: [],
        supportsVision: false
      }).contextWindow
    ).toBe('1M');

    expect(
      inferProviderModelSpec({
        id: 'zai/glm-5.3-flash',
        label: 'GLM-5.3 Flash',
        contextWindow: '128k',
        maxOutput: '8k',
        reasoningEfforts: [],
        supportsVision: false
      }).contextWindow
    ).toBe('1M');

    expect(
      inferProviderModelSpec({
        id: 'glm-4.5',
        label: 'GLM-4.5',
        contextWindow: '128k',
        maxOutput: '8k',
        reasoningEfforts: [],
        supportsVision: false
      }).contextWindow
    ).toBe('128k');
  });

  it('preserves valid JSON when serializing large multi-agent phasor_delegate_agents payloads', () => {
    const bigTasks = ['omp', 'pi', 'claude', 'codex', 'agy', 'opencode', 'codebuddy'].map(
      (agent) => ({
        agent,
        ref: `${agent}-greet`,
        capability: 'readOnly',
        prompt: `Please greet the user as ${agent}. `.repeat(40)
      })
    );
    const serialized = serializeToolPayloadSafely(
      'mcp__phasor-workbench__phasor_delegate_agents',
      {
        server: 'phasor_workbench',
        tool: 'phasor_delegate_agents',
        arguments: { mode: 'pipeline', summary: '7 agents sequential', tasks: bigTasks }
      },
      900
    );
    const reparsed = JSON.parse(serialized) as { mode: string; tasks: Array<{ agent: string }> };
    expect(reparsed.mode).toBe('pipeline');
    expect(reparsed.tasks.map((t) => t.agent)).toEqual([
      'omp',
      'pi',
      'claude',
      'codex',
      'agy',
      'opencode',
      'codebuddy'
    ]);
  });

  it('skips spawning agy CLI during background discovery refreshes and preserves cached Antigravity state', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-agy-passive-'));
    const cacheFile = path.join(tmpDir, 'agents-cache.json');
    try {
      fs.writeFileSync(
        cacheFile,
        JSON.stringify({
          updatedAt: new Date().toISOString(),
          agents: [
            {
              id: 'antigravity',
              label: 'Antigravity (agy)',
              available: true,
              commandPath: 'agy',
              mode: 'cli',
              transport: 'acp',
              tier: 'tier1',
              version: '1.99.0-cached',
              authStatus: 'ready',
              statusDetail: 'cached@example.com · 5h 已用 18%',
              configFilePath: null,
              accounts: [
                {
                  id: 'acct-agy-local',
                  agentId: 'antigravity',
                  label: 'cached@example.com',
                  email: 'cached@example.com',
                  plan: 'Google Account',
                  source: 'agy-cli',
                  isActive: true,
                  envOverrides: {}
                }
              ],
              activeAccountLabel: 'cached@example.com',
              hasQuotaData: true,
              liveQuotaPercent: 18,
              quotaWindowPrimary: { usedPercent: 18, windowMins: 300, resetsAt: null },
              quotaWindowSecondary: null,
              balanceInfo: null,
              models: antigravityAdapter.models ?? [],
              defaultModel: 'gemini-4-neon',
              capabilities: antigravityAdapter.capabilities,
              canInstall: false,
              installCommand: null,
              supportsMirrorInstall: false,
              supportsOAuthLogin: true,
              supportsDeviceAuth: false,
              supportsApiKeyInAccounts: false,
              oauthProviders: [],
              consoleKeyUrl: null,
              latestVersion: null,
              updateAvailable: false,
              updateCheckedAt: null,
              isCustomAcp: false,
              acpProtocolMode: 'native_acp',
              acpCommandArgs: ['acp'],
              description: null
            }
          ]
        }),
        'utf8'
      );

      setDiscoveryCacheFile(cacheFile);
      const t0 = Date.now();
      const [result] = await discoverAgentsAsync([antigravityAdapter], {
        forceRefresh: true,
        allowAntigravityCliProbe: false
      });
      const elapsedMs = Date.now() - t0;

      expect(result.id).toBe('antigravity');
      if (result.available) {
        expect(result.activeAccountLabel).toBe('cached@example.com');
        expect(result.liveQuotaPercent).toBe(18);
        expect(result.version).toBe('1.99.0-cached');
        // Passive discovery must never boot agy CLI (which takes ~5-9s)
        expect(elapsedMs).toBeLessThan(1500);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
