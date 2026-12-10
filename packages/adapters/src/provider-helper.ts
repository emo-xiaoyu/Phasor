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

export function inferProviderModelSpec(model: ProviderModelSpec): ProviderModelSpec {
  const id = model.id.trim();
  const reasoningEfforts: ReasoningEffort[] =
    model.reasoningEfforts && model.reasoningEfforts.length > 0
      ? (model.reasoningEfforts as ReasoningEffort[])
      : KNOWN_REASONING_MODEL_REGEX.test(id)
        ? ['low', 'medium', 'high']
        : [];
  const supportsVision = model.supportsVision || KNOWN_VISION_MODEL_REGEX.test(id);
  let contextWindow = model.contextWindow;
  if (!contextWindow || contextWindow === '128k') {
    if (/^(glm-5\.[34]|gemini)/i.test(id)) contextWindow = '1M';
    else if (/^(glm-5|kimi|qwen3|doubao|minimax)/i.test(id)) contextWindow = '200k';
    else contextWindow = contextWindow || '128k';
  }
  const maxOutput =
    !model.maxOutput || model.maxOutput === '8k' || model.maxOutput === '16k'
      ? /^(glm-5|gemini|claude|gpt-[56]|kimi|deepseek-(reasoner|r1)|qwen3)/i.test(id)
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
