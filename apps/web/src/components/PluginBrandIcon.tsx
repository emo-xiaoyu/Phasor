import type { PluginCategory } from '@phasor/protocol';
import { Blocks, Bot, KanbanSquare, LayoutGrid, Palette, Sparkles, Workflow } from 'lucide-react';

interface PluginBrandIconProps {
  pluginId: string;
  categories?: PluginCategory[];
  iconSvg?: string | null;
  size?: number;
  className?: string;
}

interface BuiltinVisual {
  tileClass: string;
  renderSvg: (iconPx: number) => React.ReactNode;
}

const BUILTIN_PLUGIN_VISUALS: Record<string, BuiltinVisual> = {
  'com.phasor.github-issues': {
    tileClass: 'border-slate-200/90 bg-gradient-to-br from-slate-50 to-indigo-50/75',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          fill="#24292F"
          fillRule="evenodd"
          clipRule="evenodd"
          d="M12 1.2C6.04 1.2 1.2 6.08 1.2 12.1c0 4.82 3.1 8.9 7.41 10.34.54.1.74-.23.74-.52 0-.26-.01-1.12-.01-2.04-3.01.66-3.65-1.29-3.65-1.29-.49-1.26-1.2-1.6-1.2-1.6-.98-.68.08-.66.08-.66 1.09.08 1.66 1.13 1.66 1.13.97 1.67 2.54 1.19 3.16.91.1-.71.38-1.19.69-1.46-2.4-.28-4.93-1.21-4.93-5.39 0-1.19.42-2.16 1.12-2.92-.11-.28-.49-1.39.11-2.89 0 0 .91-.29 2.99 1.12a10.2 10.2 0 0 1 2.72-.37c.92 0 1.85.13 2.72.37 2.08-1.41 2.99-1.12 2.99-1.12.6 1.5.22 2.61.11 2.89.7.76 1.12 1.73 1.12 2.92 0 4.19-2.53 5.11-4.95 5.38.39.34.74 1 .74 2.02 0 1.46-.01 2.64-.01 3 0 .29.19.63.75.52 4.3-1.44 7.4-5.52 7.4-10.34C22.8 6.08 17.96 1.2 12 1.2Z"
        />
      </svg>
    )
  },
  'com.phasor.linear-sync': {
    tileClass: 'border-indigo-200/80 bg-gradient-to-br from-indigo-50/95 to-violet-50/75',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M2.62 13.73a9.54 9.54 0 0 0 7.65 7.65l-7.65-7.65Zm-.42-2.67 10.74 10.74c.59-.04 1.16-.14 1.71-.29L2.49 9.35c-.15.55-.25 1.12-.29 1.71Zm.98-3.28 13.04 13.04c.44-.2.86-.44 1.25-.71L3.89 6.53c-.27.39-.51.81-.71 1.25Zm1.74-2.5 13.8 13.8a9.57 9.57 0 0 0-13.8-13.8Z"
          fill="#5E6AD2"
        />
      </svg>
    )
  },
  'com.phasor.jira-jql': {
    tileClass: 'border-blue-200/80 bg-gradient-to-br from-blue-50/95 to-sky-50/80',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient
            id="phasor-jira-a"
            x1="12"
            y1="7"
            x2="6.8"
            y2="12.2"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0.18" stopColor="#0052CC" />
            <stop offset="1" stopColor="#2684FF" />
          </linearGradient>
          <linearGradient
            id="phasor-jira-b"
            x1="12.2"
            y1="12.4"
            x2="17.4"
            y2="7.2"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0.18" stopColor="#0052CC" />
            <stop offset="1" stopColor="#2684FF" />
          </linearGradient>
        </defs>
        <path
          d="M20.9 11.2 12.8 3.1 12 2.3 5.9 8.4l-2.8 2.8a1.1 1.1 0 0 0 0 1.6l5.6 5.6L12 21.7l6.1-6.1.1-.1 2.7-2.7a1.1 1.1 0 0 0 0-1.6ZM12 14.9 9.1 12 12 9.1l2.9 2.9-2.9 2.9Z"
          fill="#2684FF"
        />
        <path d="M12 9.1a4.8 4.8 0 0 1 0-6.8L5.9 8.4l3.2 3.6L12 9.1Z" fill="url(#phasor-jira-a)" />
        <path
          d="m14.9 12-2.9 2.9a4.8 4.8 0 0 1 0 6.8l6.1-6.1-3.2-3.6Z"
          fill="url(#phasor-jira-b)"
        />
      </svg>
    )
  },
  'com.phasor.gitlab-issues': {
    tileClass: 'border-orange-200/80 bg-gradient-to-br from-orange-50/95 to-amber-50/75',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="m12 21.4 3.68-11.33H8.32L12 21.4Z" fill="#E24329" />
        <path d="m12 21.4-3.68-11.33H3.16L12 21.4Z" fill="#FC6D26" />
        <path d="M3.16 10.07 2.04 13.5a.77.77 0 0 0 .28.86L12 21.4l-8.84-11.33Z" fill="#FCA326" />
        <path d="M3.16 10.07h5.16L6.1 3.24a.38.38 0 0 0-.73 0l-2.21 6.83Z" fill="#E24329" />
        <path d="m12 21.4 3.68-11.33h5.16L12 21.4Z" fill="#FC6D26" />
        <path d="m20.84 10.07 1.12 3.43a.77.77 0 0 1-.28.86L12 21.4l8.84-11.33Z" fill="#FCA326" />
        <path d="M20.84 10.07h-5.16l2.22-6.83a.38.38 0 0 1 .73 0l2.21 6.83Z" fill="#E24329" />
      </svg>
    )
  },
  'com.phasor.feishu-meego': {
    tileClass: 'border-cyan-200/80 bg-gradient-to-br from-teal-50/95 to-sky-50/85',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient
            id="phasor-feishu-a"
            x1="4"
            y1="5"
            x2="18"
            y2="15"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#00D6B9" />
            <stop offset="1" stopColor="#17B2FF" />
          </linearGradient>
          <linearGradient
            id="phasor-feishu-b"
            x1="8"
            y1="11"
            x2="20"
            y2="20"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#3370FF" />
            <stop offset="1" stopColor="#1456F0" />
          </linearGradient>
        </defs>
        <path
          d="M4.2 5.2c-.4-.3-.1-1 .4-.9 4.5.7 8.4 2.4 11.4 5.4l-4.2 3.4c-2.5-2.6-4.9-5.3-7.6-7.9Z"
          fill="url(#phasor-feishu-a)"
        />
        <path
          d="M4.2 5.2c1.7 4.7 3.7 9 7.8 12.2 2.4 1.9 5.5 2.4 8.2 1.2.5-.2.5-.9 0-1.2-3.2-1.8-5.9-3.9-8.4-6.4L4.2 5.2Z"
          fill="#00D6B9"
          fillOpacity="0.88"
        />
        <path
          d="M11.6 13.1c2.2 1.9 4.7 3.4 8.4 4.3.6.1.7.9.1 1.2-3.1 1.7-6.8 1.5-9.8-.8a9.8 9.8 0 0 1-2.5-2.7l3.8-2Z"
          fill="url(#phasor-feishu-b)"
        />
      </svg>
    )
  },
  'com.phasor.zentao-sync': {
    tileClass: 'border-sky-200/85 bg-gradient-to-br from-sky-50 to-blue-50/85',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient
            id="phasor-zentao-g"
            x1="4"
            y1="3"
            x2="20"
            y2="21"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#38BDF8" />
            <stop offset="1" stopColor="#0C64EB" />
          </linearGradient>
        </defs>
        <path d="M12 2.4 20 7v10l-8 4.6L4 17V7l8-4.6Z" fill="url(#phasor-zentao-g)" />
        <path
          d="M8.4 8.6h7.2l-6.6 6.8h6.6"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  },
  'com.phasor.tapd-sync': {
    tileClass: 'border-blue-200/80 bg-gradient-to-br from-sky-50/90 to-blue-100/60',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient
            id="phasor-tapd-g"
            x1="3"
            y1="4"
            x2="21"
            y2="20"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#0EA5E9" />
            <stop offset="1" stopColor="#0052D9" />
          </linearGradient>
        </defs>
        <rect x="3" y="3.5" width="18" height="17" rx="5" fill="url(#phasor-tapd-g)" />
        <path d="M7.5 9h9M12 9v7.2" stroke="#FFFFFF" strokeWidth="2.3" strokeLinecap="round" />
        <circle cx="16.4" cy="15.4" r="1.5" fill="#7DD3FC" />
      </svg>
    )
  },
  'com.phasor.architecture-radar': {
    tileClass: 'border-sky-200/85 bg-gradient-to-br from-sky-50 via-cyan-50/75 to-indigo-50/85',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9.2" stroke="#0EA5E9" strokeWidth="1.5" strokeOpacity="0.4" />
        <circle cx="12" cy="12" r="5.6" stroke="#38BDF8" strokeWidth="1.4" strokeOpacity="0.6" />
        <path d="M12 12 18.6 6.2A9.2 9.2 0 0 1 21.2 12H12Z" fill="#0EA5E9" fillOpacity="0.22" />
        <path d="M12 12 18.4 6.4" stroke="#0284C7" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="12" cy="12" r="2.1" fill="#0284C7" />
        <circle cx="16.2" cy="9.4" r="1.5" fill="#6366F1" />
        <circle cx="8.2" cy="15.2" r="1.3" fill="#0EA5E9" />
      </svg>
    )
  },
  'com.phasor.dep-audit': {
    tileClass: 'border-emerald-200/85 bg-gradient-to-br from-emerald-50/95 to-teal-50/80',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient
            id="phasor-dep-g"
            x1="4"
            y1="3"
            x2="20"
            y2="21"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#10B981" />
            <stop offset="1" stopColor="#0D9488" />
          </linearGradient>
        </defs>
        <path
          d="M12 2.4 19.6 5.6v5.9c0 4.9-3.2 8.7-7.6 10.2-4.4-1.5-7.6-5.3-7.6-10.2V5.6L12 2.4Z"
          fill="url(#phasor-dep-g)"
        />
        <path
          d="m8.7 12.1 2.2 2.2 4.6-4.7"
          stroke="#FFFFFF"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  },
  'com.phasor.pr-guard': {
    tileClass: 'border-violet-200/85 bg-gradient-to-br from-violet-50/95 to-fuchsia-50/75',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="7" cy="6.2" r="2.4" stroke="#7C3AED" strokeWidth="1.9" />
        <circle cx="7" cy="17.8" r="2.4" stroke="#7C3AED" strokeWidth="1.9" />
        <path d="M7 8.8v6.4" stroke="#7C3AED" strokeWidth="1.9" strokeLinecap="round" />
        <path
          d="M14.2 6.2h2.2a2 2 0 0 1 2 2v3.2"
          stroke="#A855F7"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <path
          d="m15.6 4.4-2 1.8 2 1.8"
          stroke="#A855F7"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M17.2 13.6 21 15.2v2.4c0 2.1-1.4 3.8-3.8 4.6-2.4-.8-3.8-2.5-3.8-4.6v-2.4l3.8-1.6Z"
          fill="#7C3AED"
        />
        <path
          d="m15.8 17.6 1.1 1.1 2.1-2.2"
          stroke="#FFFFFF"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  },
  'com.phasor.api-studio': {
    tileClass: 'border-cyan-200/85 bg-gradient-to-br from-cyan-50/95 to-sky-50/85',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient
            id="phasor-api-g"
            x1="3"
            y1="4"
            x2="21"
            y2="20"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#06B6D4" />
            <stop offset="1" stopColor="#0284C7" />
          </linearGradient>
        </defs>
        <rect x="2.8" y="3.8" width="18.4" height="16.4" rx="4.5" fill="url(#phasor-api-g)" />
        <path
          d="M8.6 9.3 6.1 12l2.5 2.7M15.4 9.3l2.5 2.7-2.5 2.7M13.1 8.4l-2.2 7.2"
          stroke="#FFFFFF"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  },
  'com.phasor.porcelain-themes': {
    tileClass: 'border-violet-200/80 bg-gradient-to-br from-sky-50 via-amber-50/50 to-violet-50/85',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle
          cx="12"
          cy="12"
          r="9.2"
          fill="#FFFFFF"
          stroke="#0284C7"
          strokeWidth="1.5"
          strokeOpacity="0.65"
        />
        <circle cx="8.8" cy="9.4" r="2.3" fill="#0284C7" />
        <circle cx="15.2" cy="9.4" r="2.2" fill="#D97706" />
        <circle cx="9.4" cy="15.2" r="2.1" fill="#059669" />
        <circle cx="15.1" cy="15.1" r="2" fill="#7C3AED" />
      </svg>
    )
  },
  'com.phasor.studio-porcelain': {
    tileClass: 'border-sky-200/85 bg-gradient-to-br from-slate-50 via-sky-50/70 to-indigo-50/80',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <rect
          x="3"
          y="3"
          width="18"
          height="18"
          rx="5"
          fill="#F5F6F8"
          stroke="#0EA5E9"
          strokeWidth="1.6"
        />
        <circle cx="8.5" cy="8.5" r="2.4" fill="#0EA5E9" />
        <circle cx="15.5" cy="8.5" r="2.4" fill="#4F46E5" />
        <circle cx="8.5" cy="15.5" r="2.4" fill="#0D9488" />
        <circle cx="15.5" cy="15.5" r="2.4" fill="#2563EB" />
      </svg>
    )
  },
  'com.phasor.dev-digest': {
    tileClass: 'border-amber-200/85 bg-gradient-to-br from-amber-50/95 to-orange-50/75',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <defs>
          <linearGradient
            id="phasor-digest-g"
            x1="3"
            y1="3"
            x2="21"
            y2="21"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#F59E0B" />
            <stop offset="1" stopColor="#EA580C" />
          </linearGradient>
        </defs>
        <rect x="3.5" y="3" width="17" height="18" rx="4" fill="url(#phasor-digest-g)" />
        <path
          d="M7.8 8.6h8.4M7.8 12.2h8.4M7.8 15.8h5.2"
          stroke="#FFFFFF"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
      </svg>
    )
  },
  'com.phasor.db-lens': {
    tileClass: 'border-sky-200/85 bg-gradient-to-br from-sky-50/95 to-cyan-50/80',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <ellipse
          cx="12"
          cy="6.2"
          rx="7.4"
          ry="3"
          fill="#BAE6FD"
          stroke="#0284C7"
          strokeWidth="1.7"
        />
        <path
          d="M4.6 6.2v5.6c0 1.66 3.31 3 7.4 3s7.4-1.34 7.4-3V6.2"
          stroke="#0284C7"
          strokeWidth="1.7"
        />
        <path
          d="M4.6 11.8v5.8c0 1.66 3.31 3 7.4 3s7.4-1.34 7.4-3v-5.8"
          stroke="#0284C7"
          strokeWidth="1.7"
        />
        <circle cx="16.1" cy="11.8" r="1.15" fill="#0EA5E9" />
        <circle cx="16.1" cy="17.4" r="1.15" fill="#10B981" />
      </svg>
    )
  },
  'com.phasor.env-guard': {
    tileClass: 'border-emerald-200/85 bg-gradient-to-br from-emerald-50/95 to-teal-50/75',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M12 2.5 19.4 5.7v5.8c0 4.8-3.1 8.6-7.4 10.1-4.3-1.5-7.4-5.3-7.4-10.1V5.7L12 2.5Z"
          fill="#ECFDF5"
          stroke="#059669"
          strokeWidth="1.7"
        />
        <rect x="8.6" y="11" width="6.8" height="5.4" rx="1.5" fill="#059669" />
        <path
          d="M9.9 11V9.3a2.1 2.1 0 1 1 4.2 0V11"
          stroke="#059669"
          strokeWidth="1.65"
          strokeLinecap="round"
        />
      </svg>
    )
  },
  'com.phasor.git-storyteller': {
    tileClass: 'border-indigo-200/85 bg-gradient-to-br from-indigo-50/95 to-violet-50/75',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M7 5.5v13" stroke="#4F46E5" strokeWidth="1.9" strokeLinecap="round" />
        <path
          d="M7 10.5c3.5 0 4.5-3 8.5-3"
          stroke="#7C3AED"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path
          d="M7 15.5c3.5 0 4.5 2 8.5 2"
          stroke="#0EA5E9"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="7" cy="5.5" r="2.1" fill="#4F46E5" />
        <circle cx="7" cy="18.5" r="2.1" fill="#4F46E5" />
        <circle cx="16.2" cy="7.5" r="2.1" fill="#7C3AED" />
        <circle cx="16.2" cy="17.5" r="2.1" fill="#0EA5E9" />
      </svg>
    )
  },
  'com.phasor.agent-arena': {
    tileClass: 'border-amber-200/85 bg-gradient-to-br from-amber-50/95 to-yellow-50/75',
    renderSvg: (iconPx) => (
      <svg width={iconPx} height={iconPx} viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M7.5 4h9v4.4a4.5 4.5 0 0 1-9 0V4Z"
          fill="#FEF3C7"
          stroke="#D97706"
          strokeWidth="1.75"
        />
        <path
          d="M7.5 5.6H5.3a1.8 1.8 0 0 0 0 3.6h2.2M16.5 5.6h2.2a1.8 1.8 0 1 1 0 3.6h-2.2M12 12.9v4.1M8.8 19.5h6.4"
          stroke="#D97706"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    )
  }
};

function resolveCategoryFallback(categories?: PluginCategory[]): {
  tileClass: string;
  Icon: typeof KanbanSquare;
  iconClass: string;
} {
  const first = categories?.[0];
  switch (first) {
    case 'task-source':
      return {
        tileClass: 'border-sky-200/80 bg-sky-50/85',
        Icon: KanbanSquare,
        iconClass: 'text-sky-600'
      };
    case 'mcp-tools':
      return {
        tileClass: 'border-indigo-200/80 bg-indigo-50/85',
        Icon: Blocks,
        iconClass: 'text-indigo-600'
      };
    case 'skills':
      return {
        tileClass: 'border-amber-200/80 bg-amber-50/85',
        Icon: Sparkles,
        iconClass: 'text-amber-600'
      };
    case 'ui-panel':
      return {
        tileClass: 'border-cyan-200/80 bg-cyan-50/85',
        Icon: LayoutGrid,
        iconClass: 'text-cyan-600'
      };
    case 'agent-pack':
      return {
        tileClass: 'border-emerald-200/80 bg-emerald-50/85',
        Icon: Bot,
        iconClass: 'text-emerald-600'
      };
    case 'automation':
      return {
        tileClass: 'border-rose-200/80 bg-rose-50/85',
        Icon: Workflow,
        iconClass: 'text-rose-600'
      };
    case 'theme':
      return {
        tileClass: 'border-violet-200/80 bg-violet-50/85',
        Icon: Palette,
        iconClass: 'text-violet-600'
      };
    default:
      return {
        tileClass: 'border-sky-200/75 bg-sky-50/75',
        Icon: Blocks,
        iconClass: 'text-sky-600'
      };
  }
}

export function PluginBrandIcon({
  pluginId,
  categories,
  iconSvg,
  size = 40,
  className = ''
}: PluginBrandIconProps) {
  const iconPx = Math.max(16, Math.round(size * 0.56));
  const builtin = BUILTIN_PLUGIN_VISUALS[pluginId];

  if (builtin) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex shrink-0 items-center justify-center rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${builtin.tileClass} ${className}`}
      >
        {builtin.renderSvg(iconPx)}
      </div>
    );
  }

  const trimmedSvg = iconSvg?.trim();
  if (trimmedSvg?.startsWith('<svg')) {
    const dataUri = `data:image/svg+xml;utf8,${encodeURIComponent(trimmedSvg)}`;
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex shrink-0 items-center justify-center rounded-xl border border-slate-200/85 bg-gradient-to-br from-white to-slate-50 shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${className}`}
      >
        <img
          src={dataUri}
          alt={pluginId}
          width={iconPx}
          height={iconPx}
          className="object-contain"
        />
      </div>
    );
  }

  const fallback = resolveCategoryFallback(categories);
  const FallbackIcon = fallback.Icon;
  return (
    <div
      style={{ width: size, height: size }}
      className={`flex shrink-0 items-center justify-center rounded-xl border shadow-[0_1px_2px_rgba(15,23,42,0.04)] ${fallback.tileClass} ${className}`}
    >
      <FallbackIcon style={{ width: iconPx, height: iconPx }} className={fallback.iconClass} />
    </div>
  );
}
