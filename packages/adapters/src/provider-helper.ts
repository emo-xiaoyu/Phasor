import type { ProviderModelSpec, ReasoningEffort } from '@phasor/protocol';

export function toProviderSlug(id: string): string {
  const cleaned = id
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `phasor_${cleaned || 'custom'}`;
}

export function normalizeAnthropicSdkBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  return trimmed.replace(/\/v1$/i, '');
}

export function normalizeAiSdkAnthropicBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (/\/v\d+$/i.test(cleanPath)) {
      return trimmed;
    }
    return `${trimmed}/v1`;
  } catch {
    return /\/v\d+$/i.test(trimmed) ? trimmed : `${trimmed}/v1`;
  }
}

export function normalizeOpenAiBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    if (/\/v\d+$/i.test(cleanPath)) {
      return trimmed;
    }
    return `${trimmed}/v1`;
  } catch {
    return /\/v\d+$/i.test(trimmed) ? trimmed : `${trimmed}/v1`;
  }
}

export function parseTokenSpecCount(spec: string | undefined, fallback: number): number {
  if (!spec) return fallback;
  const trimmed = spec.trim().toLowerCase();
  const match = trimmed.match(/^(\d+(?:\.\d+)?)\s*([km])?$/);
  if (!match) return fallback;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  const unit = match[2];
  if (unit === 'm') return Math.round(num * 1_000_000);
  if (unit === 'k') return Math.round(num * 1_000);
  return Math.round(num);
}

export function stripProviderPrefix(modelId: string, providerSlug: string): string {
  const trimmed = modelId.trim();
  const prefix = `${providerSlug}/`;
  if (trimmed.startsWith(prefix)) {
    return trimmed.slice(prefix.length);
  }
  return trimmed;
}

const KNOWN_REASONING_MODEL_REGEX =
  /^(glm-(4\.[6-9]|5)|deepseek-(reasoner|r1)|kimi|qwen3|doubao-seed|ark-code|minimax-m2|claude|gpt-[56]|o[134]|gemini)/i;
const KNOWN_VISION_MODEL_REGEX =
  /^(glm-(4v|5\.[34])|doubao-seed|kimi|claude|gpt-[456]|gemini)/i;

function normalizeModelLookupId(modelId?: string | null): string {
  const raw = (modelId ?? '').trim().toLowerCase();
  if (!raw) return '';
  const slash = raw.lastIndexOf('/');
  return slash >= 0 ? raw.slice(slash + 1) : raw;
}

export function inferModelContextWindowTokens(modelId?: string | null): number {
  const id = normalizeModelLookupId(modelId);
  if (!id) return 200_000;
  if (/gemini|glm-5\.[2-9]|glm-[6-9]|gpt-4\.1|hy4|deepseek-v4|kimi-k3|kimi-k2\.8/.test(id)) return 1_000_000;
  if (/minimax-m3/.test(id)) return 512_000;
  if (/doubao|kimi|qwen3|ark-code/.test(id)) return 256_000;
  if (/claude|sonnet|opus|haiku|glm-5|glm-4\.7|minimax|gpt-5|gpt-6|codex|hy3|o[134]/.test(id)) return 200_000;
  return 128_000;
}

export function formatContextWindowSpec(tokens: number): string {
  if (tokens >= 1_000_000) {
    const val = tokens / 1_000_000;
    return `${val % 1 === 0 ? val.toFixed(0) : val.toFixed(1)}M`;
  }
  return `${Math.round(tokens / 1_000)}k`;
}

export function inferProviderModelSpec(model: ProviderModelSpec): ProviderModelSpec {
  const id = model.id.trim();
  const bareId = normalizeModelLookupId(id);
  const reasoningEfforts: ReasoningEffort[] =
    model.reasoningEfforts && model.reasoningEfforts.length > 0
      ? (model.reasoningEfforts as ReasoningEffort[])
      : KNOWN_REASONING_MODEL_REGEX.test(bareId)
        ? ['low', 'medium', 'high']
        : [];
  const supportsVision = model.supportsVision || KNOWN_VISION_MODEL_REGEX.test(bareId);
  const inferredWindowTokens = inferModelContextWindowTokens(id);
  const existingWindowTokens = parseTokenSpecCount(model.contextWindow, 0);
  let contextWindow = model.contextWindow;
  if (
    !contextWindow ||
    existingWindowTokens <= 0 ||
    (existingWindowTokens === 128_000 && inferredWindowTokens > 128_000)
  ) {
    contextWindow = formatContextWindowSpec(inferredWindowTokens);
  }
  const maxOutput =
    !model.maxOutput || model.maxOutput === '8k' || model.maxOutput === '16k'
      ? /^(glm-5|gemini|claude|gpt-[56]|kimi|deepseek-(reasoner|r1)|qwen3)/i.test(bareId)
        ? '64k'
        : model.maxOutput || '16k'
      : model.maxOutput;
  return {
    ...model,
    id,
    contextWindow,
    maxOutput,
    reasoningEfforts,
    supportsVision
  };
}
