import antigravityIcon from '@lobehub/icons-static-svg/icons/antigravity-color.svg';
import anthropicIcon from '@lobehub/icons-static-svg/icons/anthropic.svg';
import bailianIcon from '@lobehub/icons-static-svg/icons/bailian-color.svg';
import claudeIcon from '@lobehub/icons-static-svg/icons/claude-color.svg';
import codebuddyIcon from '@lobehub/icons-static-svg/icons/codebuddy-color.svg';
import deepseekIcon from '@lobehub/icons-static-svg/icons/deepseek-color.svg';
import geminiIcon from '@lobehub/icons-static-svg/icons/gemini-color.svg';
import grokIcon from '@lobehub/icons-static-svg/icons/grok.svg';
import groqIcon from '@lobehub/icons-static-svg/icons/groq.svg';
import kimiIcon from '@lobehub/icons-static-svg/icons/kimi-color.svg';
import minimaxIcon from '@lobehub/icons-static-svg/icons/minimax-color.svg';
import mistralIcon from '@lobehub/icons-static-svg/icons/mistral-color.svg';
import newapiIcon from '@lobehub/icons-static-svg/icons/newapi-color.svg';
import openaiIcon from '@lobehub/icons-static-svg/icons/openai.svg';
import opencodeIcon from '@lobehub/icons-static-svg/icons/opencode.svg';
import openrouterIcon from '@lobehub/icons-static-svg/icons/openrouter-color.svg';
import piIcon from '@lobehub/icons-static-svg/icons/pi.svg';
import qwenIcon from '@lobehub/icons-static-svg/icons/qwen-color.svg';
import siliconcloudIcon from '@lobehub/icons-static-svg/icons/siliconcloud-color.svg';
import togetherIcon from '@lobehub/icons-static-svg/icons/together-color.svg';
import volcengineIcon from '@lobehub/icons-static-svg/icons/volcengine-color.svg';
import workbuddyIcon from '@lobehub/icons-static-svg/icons/workbuddy-color.svg';
import xaiIcon from '@lobehub/icons-static-svg/icons/xai.svg';
import zaiIcon from '@lobehub/icons-static-svg/icons/zai.svg';
import zhipuIcon from '@lobehub/icons-static-svg/icons/zhipu-color.svg';
import type { AgentId } from '@phasor/protocol';

interface AgentBrandIconProps {
  agentId: AgentId | string;
  size?: number;
  className?: string;
}

const AGENT_SVG_MAP: Record<string, string> = {
  claude: claudeIcon,
  codex: openaiIcon,
  antigravity: antigravityIcon,
  gemini: geminiIcon,
  pi: piIcon,
  dsh: deepseekIcon,
  opencode: opencodeIcon,
  codebuddy: codebuddyIcon,
  workbuddy: workbuddyIcon,
  kimi: kimiIcon,
  qwen: qwenIcon
};

export function AgentBrandIcon({ agentId, size = 16, className = '' }: AgentBrandIconProps) {
  const src = AGENT_SVG_MAP[agentId];
  if (src) {
    return (
      <img
        src={src}
        alt={agentId}
        width={size}
        height={size}
        className={`shrink-0 object-contain ${className}`}
      />
    );
  }
  if (agentId === 'omp') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={`shrink-0 ${className}`}
        aria-label="OMP"
      >
        <rect x="2.2" y="2.2" width="19.6" height="19.6" rx="5.5" fill="#FDF4FF" stroke="#A21CAF" strokeWidth="1.6" />
        <path
          d="M6.8 8.4h10.4M9.4 8.4v6.6c0 1.2-.5 2-1.4 2.4M14.6 8.4v6.2c0 1.3.7 2.2 1.8 2.2.5 0 .9-.1 1.2-.4"
          stroke="#A21CAF"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9.2" fill="#0EA5E9" fillOpacity="0.12" stroke="#0EA5E9" strokeWidth="1.6" />
      <path
        d="M5.5 12h3l2-4.2 3 8.4 2-4.2h3"
        stroke="#0EA5E9"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface ProviderBrandIconProps {
  presetId?: string | null;
  name?: string | null;
  baseUrl?: string | null;
  size?: number;
  className?: string;
}

export function resolveProviderBrandSvg(
  presetId?: string | null,
  name?: string | null,
  baseUrl?: string | null
): string | null {
  const hay = `${presetId ?? ''} ${name ?? ''} ${baseUrl ?? ''}`.toLowerCase();
  if (hay.includes('volcengine') || hay.includes('volces.com') || hay.includes('火山') || hay.includes('doubao')) {
    return volcengineIcon;
  }
  if (hay.includes('z.ai') || hay.includes('zai-glm') || hay.includes('zai ')) {
    return zaiIcon;
  }
  if (hay.includes('zhipu') || hay.includes('bigmodel.cn') || hay.includes('智谱') || hay.includes('glm')) {
    return zhipuIcon;
  }
  if (hay.includes('kimi') || hay.includes('moonshot')) {
    return kimiIcon;
  }
  if (hay.includes('minimax')) {
    return minimaxIcon;
  }
  if (
    hay.includes('bailian') ||
    hay.includes('dashscope') ||
    hay.includes('百炼') ||
    hay.includes('alibaba') ||
    hay.includes('aliyun')
  ) {
    return bailianIcon;
  }
  if (hay.includes('deepseek')) {
    return deepseekIcon;
  }
  if (hay.includes('openrouter')) {
    return openrouterIcon;
  }
  if (hay.includes('silicon')) {
    return siliconcloudIcon;
  }
  if (hay.includes('cliproxy') || hay.includes('newapi') || hay.includes('oneapi') || hay.includes('127.0.0.1:8317')) {
    return newapiIcon;
  }
  if (hay.includes('anthropic') || hay.includes('claude')) {
    return anthropicIcon;
  }
  if (hay.includes('openai')) {
    return openaiIcon;
  }
  if (hay.includes('gemini') || hay.includes('googleapis')) {
    return geminiIcon;
  }
  if (hay.includes('qwen')) {
    return qwenIcon;
  }
  if (hay.includes('groq')) {
    return groqIcon;
  }
  if (hay.includes('xai') || hay.includes('x.ai') || hay.includes('grok')) {
    return xaiIcon;
  }
  if (hay.includes('mistral')) {
    return mistralIcon;
  }
  if (hay.includes('together')) {
    return togetherIcon;
  }
  return null;
}

export function ProviderBrandIcon({
  presetId,
  name,
  baseUrl,
  size = 18,
  className = ''
}: ProviderBrandIconProps) {
  const src = resolveProviderBrandSvg(presetId, name, baseUrl);
  if (src) {
    return (
      <img
        src={src}
        alt={name ?? presetId ?? 'provider'}
        width={size}
        height={size}
        className={`shrink-0 object-contain ${className}`}
      />
    );
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.4" />
      <path
        d="M12 7.5v9M7.5 12h9"
        stroke="#475569"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface ModelBrandIconProps {
  modelId?: string | null;
  fallbackAgentId?: AgentId | string;
  size?: number;
  className?: string;
}

export function ModelBrandIcon({
  modelId,
  fallbackAgentId = 'simulator',
  size = 14,
  className = ''
}: ModelBrandIconProps) {
  const id = (modelId ?? '').toLowerCase();
  let src: string | null = null;

  if (id.includes('claude') || id.includes('sonnet') || id.includes('opus') || id.includes('haiku')) {
    src = claudeIcon;
  } else if (id.includes('gpt') || id.includes('codex') || /\bo[134](?:-|$)/.test(id)) {
    src = openaiIcon;
  } else if (id.includes('gemini')) {
    src = geminiIcon;
  } else if (id.includes('deepseek')) {
    src = deepseekIcon;
  } else if (id.includes('glm') || id.includes('zcode') || id.includes('zai')) {
    src = zhipuIcon;
  } else if (id.includes('kimi') || /\bk3/.test(id)) {
    src = kimiIcon;
  } else if (id.includes('minimax')) {
    src = minimaxIcon;
  } else if (id.includes('grok')) {
    src = grokIcon;
  } else if (id.includes('qwen')) {
    src = qwenIcon;
  } else if (id.includes('doubao') || id.includes('ark')) {
    src = volcengineIcon;
  }

  if (src) {
    return (
      <img
        src={src}
        alt={modelId ?? 'model'}
        width={size}
        height={size}
        className={`shrink-0 object-contain ${className}`}
      />
    );
  }

  return <AgentBrandIcon agentId={fallbackAgentId} size={size} className={className} />;
}
