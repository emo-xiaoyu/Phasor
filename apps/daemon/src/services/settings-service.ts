import {
  inferProviderModelSpec,
  normalizeAnthropicSdkBaseUrl,
  normalizeOpenAiBaseUrl
} from '@phasor/adapters';
import type {
  PhasorSettings,
  ProviderModelSpec,
  ProviderProtocol,
  TestProviderInput,
  TestProviderResult,
  UnifiedProvider
} from '@phasor/protocol';

const MASKED_SECRET = '••••••••';

export function sanitizePhasorSettings(raw: PhasorSettings): PhasorSettings {
  const engines: PhasorSettings['engines'] = {};
  for (const [id, cfg] of Object.entries(raw.engines)) {
    engines[id] = {
      ...cfg,
      hasApiKey: Boolean(cfg.apiKey),
      apiKey: cfg.apiKey ? MASKED_SECRET : '',
      providers: cfg.providers.map((p) => ({
        ...p,
        apiKey: p.apiKey ? MASKED_SECRET : ''
      }))
    };
  }
  const channels = {
    ...raw.channels,
    accessToken: raw.channels.accessToken ? MASKED_SECRET : '',
    hasCloudflareNamedToken: Boolean(raw.channels.cloudflareNamedToken),
    cloudflareNamedToken: raw.channels.cloudflareNamedToken ? MASKED_SECRET : '',
    webhooks: raw.channels.webhooks.map((w) => ({
      ...w,
      secret: w.secret ? MASKED_SECRET : ''
    }))
  };
  const providers = (raw.providers ?? []).map((p) => ({
    ...p,
    models: (p.models ?? []).map((m) => inferProviderModelSpec(m)),
    hasApiKey: Boolean(p.apiKey),
    apiKey: p.apiKey ? MASKED_SECRET : ''
  }));
  const taskPlugins = (raw.taskPlugins ?? []).map((pl) => {
    const sanitizedCfg: Record<string, string> = {};
    let hasToken = false;
    for (const [k, v] of Object.entries(pl.config ?? {})) {
      if (/token|key|secret|password/i.test(k)) {
        if (v) hasToken = true;
        sanitizedCfg[k] = v ? MASKED_SECRET : '';
      } else {
        sanitizedCfg[k] = v;
      }
    }
    return { ...pl, hasToken, config: sanitizedCfg };
  });
  const bot = {
    ...raw.bot,
    im: {
      ...raw.bot.im,
      hasTelegramToken: Boolean(raw.bot.im.telegramBotToken),
      telegramBotToken: raw.bot.im.telegramBotToken ? MASKED_SECRET : '',
      hasFeishuSecret: Boolean(raw.bot.im.feishuAppSecret),
      feishuAppSecret: raw.bot.im.feishuAppSecret ? MASKED_SECRET : '',
      feishuVerificationToken: raw.bot.im.feishuVerificationToken ? MASKED_SECRET : ''
    }
  };
  const remote = {
    ...raw.remote,
    relay: {
      ...(raw.remote.relay ?? {
        enabled: false,
        relayUrl: '',
        deviceId: '',
        sharedSecret: '',
        e2eeEnabled: true
      }),
      hasSharedSecret: Boolean(raw.remote.relay?.sharedSecret),
      sharedSecret: raw.remote.relay?.sharedSecret ? MASKED_SECRET : ''
    }
  };
  const voice = {
    ...raw.voice,
    hasCustomSttApiKey: Boolean(raw.voice?.customSttApiKey),
    customSttApiKey: raw.voice?.customSttApiKey ? MASKED_SECRET : ''
  };
  const webSearch = {
    ...raw.webSearch,
    hasTavilyApiKey: Boolean(raw.webSearch?.tavilyApiKey),
    tavilyApiKey: raw.webSearch?.tavilyApiKey ? MASKED_SECRET : '',
    hasBochaApiKey: Boolean(raw.webSearch?.bochaApiKey),
    bochaApiKey: raw.webSearch?.bochaApiKey ? MASKED_SECRET : '',
    hasBraveApiKey: Boolean(raw.webSearch?.braveApiKey),
    braveApiKey: raw.webSearch?.braveApiKey ? MASKED_SECRET : '',
    hasKeenableApiKey: Boolean(raw.webSearch?.keenableApiKey),
    keenableApiKey: raw.webSearch?.keenableApiKey ? MASKED_SECRET : ''
  };
  const customAcpAgents = (raw.customAcpAgents ?? []).map((agent) => {
    const sanitizedEnv: Record<string, string> = {};
    for (const [k, v] of Object.entries(agent.env ?? {})) {
      sanitizedEnv[k] = /token|key|secret|password|auth/i.test(k) && v ? MASKED_SECRET : v;
    }
    return { ...agent, env: sanitizedEnv };
  });
  const pluginStates: PhasorSettings['pluginStates'] = {};
  for (const [pid, st] of Object.entries(raw.pluginStates ?? {})) {
    const maskedCfg: Record<string, string> = {};
    for (const [k, v] of Object.entries(st.config ?? {})) {
      maskedCfg[k] = /token|key|secret|password/i.test(k) && v ? MASKED_SECRET : v;
    }
    pluginStates[pid] = { ...st, config: maskedCfg };
  }
  return {
    ...raw,
    engines,
    customAcpAgents,
    channels,
    providers,
    taskPlugins,
    pluginStates,
    pluginRegistries: raw.pluginRegistries ?? [],
    canvasPipelines: raw.canvasPipelines ?? [],
    remote,
    voice,
    webSearch,
    bot
  };
}

export function mergePhasorSettingsPatch(
  cur: PhasorSettings,
  patch: Partial<PhasorSettings>
): PhasorSettings {
  const nextEngines: PhasorSettings['engines'] = { ...cur.engines };

  if (patch.engines) {
    for (const [id, incoming] of Object.entries(patch.engines)) {
      const prev = cur.engines[id];
      const resolvedApiKey =
        incoming.apiKey === MASKED_SECRET ? (prev?.apiKey ?? '') : (incoming.apiKey ?? '');
      const prevProvMap = new Map((prev?.providers ?? []).map((p) => [p.id, p]));
      const resolvedProviders = (incoming.providers ?? []).map((p) => ({
        ...p,
        apiKey:
          p.apiKey === MASKED_SECRET ? (prevProvMap.get(p.id)?.apiKey ?? '') : (p.apiKey ?? '')
      }));
      nextEngines[id] = {
        ...incoming,
        apiKey: resolvedApiKey,
        providers: resolvedProviders
      };
    }
  }

  let nextChannels = cur.channels;
  if (patch.channels) {
    const prevWhMap = new Map(cur.channels.webhooks.map((w) => [w.id, w]));
    nextChannels = {
      ...cur.channels,
      ...patch.channels,
      accessToken:
        patch.channels.accessToken === MASKED_SECRET
          ? cur.channels.accessToken
          : (patch.channels.accessToken ?? cur.channels.accessToken),
      cloudflareNamedToken:
        patch.channels.cloudflareNamedToken === MASKED_SECRET
          ? (cur.channels.cloudflareNamedToken ?? '')
          : (patch.channels.cloudflareNamedToken ?? cur.channels.cloudflareNamedToken ?? ''),
      webhooks: (patch.channels.webhooks ?? cur.channels.webhooks).map((w) => ({
        ...w,
        secret: w.secret === MASKED_SECRET ? (prevWhMap.get(w.id)?.secret ?? '') : (w.secret ?? '')
      }))
    };
  }

  let nextProviders = cur.providers ?? [];
  if (patch.providers) {
    const prevMap = new Map(nextProviders.map((p) => [p.id, p]));
    nextProviders = patch.providers.map((p) => ({
      ...p,
      models: (p.models ?? []).map((m) => inferProviderModelSpec(m)),
      apiKey: p.apiKey === MASKED_SECRET ? (prevMap.get(p.id)?.apiKey ?? '') : (p.apiKey ?? '')
    }));
  }

  let nextTaskPlugins = cur.taskPlugins ?? [];
  if (patch.taskPlugins) {
    const prevMap = new Map(nextTaskPlugins.map((pl) => [pl.id, pl]));
    nextTaskPlugins = patch.taskPlugins.map((pl) => {
      const prevCfg = prevMap.get(pl.id)?.config ?? {};
      const mergedCfg: Record<string, string> = {};
      for (const [k, v] of Object.entries(pl.config ?? {})) {
        mergedCfg[k] = v === MASKED_SECRET ? (prevCfg[k] ?? '') : v;
      }
      return { ...pl, config: mergedCfg };
    });
  }

  let nextPluginStates: PhasorSettings['pluginStates'] = cur.pluginStates ?? {};
  if (patch.pluginStates) {
    nextPluginStates = { ...(cur.pluginStates ?? {}) };
    for (const [pid, incomingSt] of Object.entries(patch.pluginStates)) {
      const prevCfg = cur.pluginStates?.[pid]?.config ?? {};
      const mergedCfg: Record<string, string> = {};
      for (const [k, v] of Object.entries(incomingSt.config ?? {})) {
        mergedCfg[k] = v === MASKED_SECRET ? (prevCfg[k] ?? '') : v;
      }
      nextPluginStates[pid] = {
        ...incomingSt,
        config: mergedCfg
      };
    }
  }

  let nextBot = cur.bot;
  if (patch.bot) {
    const incomingIm = patch.bot.im ?? cur.bot.im;
    nextBot = {
      ...cur.bot,
      ...patch.bot,
      im: {
        ...cur.bot.im,
        ...incomingIm,
        telegramBotToken:
          incomingIm.telegramBotToken === MASKED_SECRET
            ? cur.bot.im.telegramBotToken
            : (incomingIm.telegramBotToken ?? cur.bot.im.telegramBotToken),
        feishuAppSecret:
          incomingIm.feishuAppSecret === MASKED_SECRET
            ? cur.bot.im.feishuAppSecret
            : (incomingIm.feishuAppSecret ?? cur.bot.im.feishuAppSecret),
        feishuVerificationToken:
          incomingIm.feishuVerificationToken === MASKED_SECRET
            ? cur.bot.im.feishuVerificationToken
            : (incomingIm.feishuVerificationToken ?? cur.bot.im.feishuVerificationToken)
      }
    };
  }

  let nextRemote = cur.remote;
  if (patch.remote) {
    const prevRelay = cur.remote.relay ?? {
      enabled: false,
      relayUrl: '',
      deviceId: '',
      sharedSecret: '',
      e2eeEnabled: true
    };
    const incomingRelay = patch.remote.relay;
    nextRemote = {
      ...cur.remote,
      ...patch.remote,
      relay: incomingRelay
        ? {
            ...prevRelay,
            ...incomingRelay,
            sharedSecret:
              incomingRelay.sharedSecret === MASKED_SECRET
                ? prevRelay.sharedSecret
                : (incomingRelay.sharedSecret ?? prevRelay.sharedSecret)
          }
        : prevRelay
    };
  }

  let nextVoice = cur.voice;
  if (patch.voice) {
    nextVoice = {
      ...cur.voice,
      ...patch.voice,
      customSttApiKey:
        patch.voice.customSttApiKey === MASKED_SECRET
          ? cur.voice.customSttApiKey
          : (patch.voice.customSttApiKey ?? cur.voice.customSttApiKey)
    };
  }

  let nextWebSearch = cur.webSearch;
  if (patch.webSearch) {
    nextWebSearch = {
      ...cur.webSearch,
      ...patch.webSearch,
      tavilyApiKey:
        patch.webSearch.tavilyApiKey === MASKED_SECRET
          ? cur.webSearch.tavilyApiKey
          : (patch.webSearch.tavilyApiKey ?? cur.webSearch.tavilyApiKey),
      bochaApiKey:
        patch.webSearch.bochaApiKey === MASKED_SECRET
          ? cur.webSearch.bochaApiKey
          : (patch.webSearch.bochaApiKey ?? cur.webSearch.bochaApiKey),
      braveApiKey:
        patch.webSearch.braveApiKey === MASKED_SECRET
          ? cur.webSearch.braveApiKey
          : (patch.webSearch.braveApiKey ?? cur.webSearch.braveApiKey),
      keenableApiKey:
        patch.webSearch.keenableApiKey === MASKED_SECRET
          ? cur.webSearch.keenableApiKey
          : (patch.webSearch.keenableApiKey ?? cur.webSearch.keenableApiKey)
    };
  }

  const nextCustomAcpAgents = patch.customAcpAgents
    ? patch.customAcpAgents.map((agent) => {
        const prev = (cur.customAcpAgents ?? []).find((p) => p.id === agent.id);
        const mergedEnv: Record<string, string> = {};
        for (const [k, v] of Object.entries(agent.env ?? {})) {
          mergedEnv[k] = v === MASKED_SECRET && prev?.env?.[k] ? prev.env[k] : v;
        }
        return { ...agent, env: mergedEnv };
      })
    : (cur.customAcpAgents ?? []);

  return {
    engines: nextEngines,
    customAcpAgents: nextCustomAcpAgents,
    proxy: patch.proxy ? { ...cur.proxy, ...patch.proxy } : cur.proxy,
    quotaDisplay: patch.quotaDisplay
      ? { ...cur.quotaDisplay, ...patch.quotaDisplay }
      : cur.quotaDisplay,
    accounts: patch.accounts ? { ...cur.accounts, ...patch.accounts } : cur.accounts,
    providers: nextProviders,
    notifications: patch.notifications
      ? { ...cur.notifications, ...patch.notifications }
      : cur.notifications,
    taskPlugins: nextTaskPlugins,
    pluginStates: nextPluginStates,
    pluginRegistries: patch.pluginRegistries ?? cur.pluginRegistries ?? [],
    canvasPipelines: patch.canvasPipelines ?? cur.canvasPipelines ?? [],
    permissions: patch.permissions ? { ...cur.permissions, ...patch.permissions } : cur.permissions,
    git: patch.git ? { ...cur.git, ...patch.git } : cur.git,
    projects: patch.projects ?? cur.projects,
    snippets: patch.snippets ?? cur.snippets,
    skills: patch.skills ? { ...cur.skills, ...patch.skills } : cur.skills,
    mcp: patch.mcp ? { ...cur.mcp, ...patch.mcp } : cur.mcp,
    channels: nextChannels,
    remote: nextRemote,
    board: patch.board ? { ...cur.board, ...patch.board } : cur.board,
    orchestration: patch.orchestration
      ? { ...cur.orchestration, ...patch.orchestration }
      : cur.orchestration,
    browserSkill: patch.browserSkill
      ? { ...cur.browserSkill, ...patch.browserSkill }
      : cur.browserSkill,
    computerUse: patch.computerUse ? { ...cur.computerUse, ...patch.computerUse } : cur.computerUse,
    webSearch: nextWebSearch,
    resources: patch.resources ? { ...cur.resources, ...patch.resources } : cur.resources,
    voice: nextVoice,
    miniHud: patch.miniHud ? { ...cur.miniHud, ...patch.miniHud } : cur.miniHud,
    general: patch.general ? { ...cur.general, ...patch.general } : cur.general,
    bot: nextBot
  };
}

export async function testHttpEndpointConnectivity(urlStr: string): Promise<{
  ok: boolean;
  latencyMs: number;
  status: number | null;
  detail: string;
}> {
  const started = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(urlStr, { method: 'GET', signal: controller.signal });
    clearTimeout(timer);
    return {
      ok: res.status < 500,
      latencyMs: Date.now() - started,
      status: res.status,
      detail: `HTTP ${res.status} (${Date.now() - started}ms)`
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      status: null,
      detail: err instanceof Error ? err.message : String(err)
    };
  }
}

export async function fetchProviderModelsFromEndpoint(
  input: {
    providerId?: string;
    baseUrl: string;
    apiKey?: string;
    protocol?: ProviderProtocol;
  },
  savedProviders: UnifiedProvider[]
): Promise<{ ok: boolean; models: ProviderModelSpec[]; detail: string }> {
  const savedProvider = input.providerId
    ? savedProviders.find((p) => p.id === input.providerId)
    : undefined;
  let resolvedKey = input.apiKey ?? '';
  if ((!resolvedKey || resolvedKey === MASKED_SECRET) && savedProvider) {
    resolvedKey = savedProvider.apiKey ?? '';
  }
  const existingById = new Map((savedProvider?.models ?? []).map((m) => [m.id, m]));
  const cleanBase = input.baseUrl.trim().replace(/\/+$/, '');
  if (!cleanBase) {
    return { ok: false, models: [], detail: 'Base URL is required' };
  }
  const urls = cleanBase.endsWith('/v1')
    ? [`${cleanBase}/models`]
    : [`${cleanBase}/v1/models`, `${cleanBase}/models`];

  const headers: Record<string, string> = { Accept: 'application/json' };
  if (resolvedKey) {
    headers.Authorization = `Bearer ${resolvedKey}`;
    if (input.protocol === 'anthropic') {
      headers['x-api-key'] = resolvedKey;
      headers['anthropic-version'] = '2023-06-01';
    }
  }

  let lastErr = 'Unable to reach models endpoint';
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
      if (!res.ok) {
        lastErr = `HTTP ${res.status} from ${url}`;
        continue;
      }
      const json = (await res.json()) as { data?: Array<{ id?: string; display_name?: string }> };
      const items = Array.isArray(json.data) ? json.data : [];
      const models: ProviderModelSpec[] = items
        .filter((m) => typeof m.id === 'string' && m.id.trim().length > 0)
        .slice(0, 50)
        .map((m) => {
          const id = m.id!.trim();
          const existing = existingById.get(id);
          return inferProviderModelSpec({
            id,
            label: m.display_name?.trim() || existing?.label || '',
            contextWindow: existing?.contextWindow || '128k',
            maxOutput: existing?.maxOutput || '8k',
            reasoningEfforts: existing?.reasoningEfforts ?? [],
            supportsVision: existing?.supportsVision ?? false
          });
        });
      return {
        ok: true,
        models,
        detail: `Loaded ${models.length} models from ${url}`
      };
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }
  return { ok: false, models: [], detail: lastErr };
}

export async function testProviderEndpointConnection(
  input: TestProviderInput,
  savedProviders: UnifiedProvider[]
): Promise<TestProviderResult> {
  const started = Date.now();
  const saved = input.providerId
    ? savedProviders.find((p) => p.id === input.providerId)
    : undefined;
  let resolvedKey = input.apiKey ?? '';
  if ((!resolvedKey || resolvedKey === MASKED_SECRET) && saved) {
    resolvedKey = saved.apiKey ?? '';
  }
  const cleanBase = input.baseUrl.trim().replace(/\/+$/, '');
  if (!cleanBase) {
    return { ok: false, latencyMs: 0, modelUsed: null, detail: 'Base URL is required' };
  }
  const modelToTest =
    input.modelId?.trim() ||
    saved?.defaultModelId ||
    saved?.models[0]?.id ||
    (input.protocol === 'anthropic' ? 'claude-3-5-haiku-latest' : 'gpt-4o-mini');

  try {
    let url: string;
    let headers: Record<string, string>;
    let payload: Record<string, unknown>;

    if (input.protocol === 'anthropic') {
      const anthropicBase = normalizeAnthropicSdkBaseUrl(cleanBase);
      url = `${anthropicBase}/v1/messages`;
      headers = {
        'content-type': 'application/json',
        'anthropic-version': '2023-06-01',
        ...(resolvedKey
          ? {
              'x-api-key': resolvedKey,
              Authorization: `Bearer ${resolvedKey}`
            }
          : {})
      };
      payload = {
        model: modelToTest,
        max_tokens: 8,
        messages: [{ role: 'user', content: 'ping' }]
      };
    } else if (input.protocol === 'openai-responses') {
      const openAiBase = normalizeOpenAiBaseUrl(cleanBase);
      url = `${openAiBase}/responses`;
      headers = {
        'content-type': 'application/json',
        ...(resolvedKey ? { Authorization: `Bearer ${resolvedKey}` } : {})
      };
      payload = {
        model: modelToTest,
        input: 'ping',
        max_output_tokens: 16
      };
    } else {
      const openAiBase = normalizeOpenAiBaseUrl(cleanBase);
      url = `${openAiBase}/chat/completions`;
      headers = {
        'content-type': 'application/json',
        ...(resolvedKey ? { Authorization: `Bearer ${resolvedKey}` } : {})
      };
      payload = {
        model: modelToTest,
        max_tokens: 8,
        messages: [{ role: 'user', content: 'ping' }]
      };
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12_000)
    });
    const latencyMs = Date.now() - started;
    const rawText = await res.text().catch(() => '');
    if (res.ok) {
      return {
        ok: true,
        latencyMs,
        modelUsed: modelToTest,
        detail: `OK · HTTP ${res.status} (${latencyMs}ms) · ${modelToTest}`
      };
    }
    let errMsg = `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(rawText) as { error?: { message?: string }; message?: string };
      const msg = parsed.error?.message || parsed.message;
      if (msg) errMsg = `HTTP ${res.status}: ${msg}`;
    } catch {
      if (rawText.trim()) errMsg = `HTTP ${res.status}: ${rawText.trim().slice(0, 160)}`;
    }
    return {
      ok: false,
      latencyMs,
      modelUsed: modelToTest,
      detail: errMsg
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      modelUsed: modelToTest,
      detail: err instanceof Error ? err.message : String(err)
    };
  }
}
