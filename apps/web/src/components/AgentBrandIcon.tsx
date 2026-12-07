import antigravityIcon from '@lobehub/icons-static-svg/icons/antigravity-color.svg';
import claudeIcon from '@lobehub/icons-static-svg/icons/claude-color.svg';
import deepseekIcon from '@lobehub/icons-static-svg/icons/deepseek-color.svg';
import geminiIcon from '@lobehub/icons-static-svg/icons/gemini-color.svg';
import grokIcon from '@lobehub/icons-static-svg/icons/grok.svg';
import kimiIcon from '@lobehub/icons-static-svg/icons/kimi-color.svg';
import minimaxIcon from '@lobehub/icons-static-svg/icons/minimax-color.svg';
import openaiIcon from '@lobehub/icons-static-svg/icons/openai.svg';
import opencodeIcon from '@lobehub/icons-static-svg/icons/opencode.svg';
import qwenIcon from '@lobehub/icons-static-svg/icons/qwen-color.svg';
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
  dsh: deepseekIcon,
  opencode: opencodeIcon,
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

  if (agentId === 'pi') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        className={`shrink-0 ${className}`}
        aria-hidden="true"
      >
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" fill="#7C3AED" fillOpacity="0.12" stroke="#7C3AED" strokeWidth="1.6" />
        <path
          d="M7.2 8.8h9.6M10 8.8v6.8c0 .8-.5 1.4-1.2 1.4M14.2 8.8v5.5c0 1.4.7 2.2 1.8 2.2"
          stroke="#7C3AED"
          strokeWidth="1.9"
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
