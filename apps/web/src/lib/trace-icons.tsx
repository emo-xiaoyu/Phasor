import type { TraceIconPreset } from '@phasor/protocol';
import {
  AppWindow,
  ArrowRightLeft,
  BookOpen,
  Bot,
  Brain,
  FileEdit,
  Globe,
  HelpCircle,
  Image,
  Link2,
  ListChecks,
  Minimize2,
  Monitor,
  Plug,
  RefreshCw,
  ScrollText,
  Search,
  ShieldAlert,
  Sparkles,
  SquareTerminal,
  Terminal,
  Trash2,
  Wand2,
  Wrench
} from 'lucide-react';
import type { ReactNode } from 'react';

export type TraceIconCategory =
  | 'thought'
  | 'plan'
  | 'subagent'
  | 'subagent_wakeup'
  | 'skill_read'
  | 'skill_call'
  | 'mcp_read'
  | 'mcp_call'
  | 'file_read'
  | 'file_write'
  | 'file_delete'
  | 'file_move'
  | 'command'
  | 'web_search'
  | 'web_fetch'
  | 'browser'
  | 'computer'
  | 'media'
  | 'approval'
  | 'ask_user'
  | 'compact'
  | 'retry'
  | 'tool';

export interface TraceIconPresetMeta {
  id: TraceIconPreset;
  nameZh: string;
  nameEn: string;
  tagZh: string;
  tagEn: string;
  descZh: string;
  descEn: string;
}

export interface TraceIconCatalogItem {
  key: string;
  cat: TraceIconCategory;
  isSearch?: boolean;
  labelZh: string;
  labelEn: string;
}

export const ALL_TRACE_ICON_ITEMS: TraceIconCatalogItem[] = [
  { key: 'thought', cat: 'thought', labelZh: '思考', labelEn: 'Thinking' },
  { key: 'plan', cat: 'plan', labelZh: '规划步骤', labelEn: 'Plan' },
  { key: 'file_read', cat: 'file_read', labelZh: '读取文件', labelEn: 'Read File' },
  {
    key: 'file_search',
    cat: 'file_read',
    isSearch: true,
    labelZh: '搜索代码',
    labelEn: 'Search Code'
  },
  { key: 'file_write', cat: 'file_write', labelZh: '编辑文件', labelEn: 'Edit File' },
  { key: 'file_delete', cat: 'file_delete', labelZh: '删除文件', labelEn: 'Delete File' },
  { key: 'file_move', cat: 'file_move', labelZh: '移动 / 重命名', labelEn: 'Move File' },
  { key: 'command', cat: 'command', labelZh: '运行命令', labelEn: 'Run Command' },
  { key: 'skill_read', cat: 'skill_read', labelZh: '加载 Skill', labelEn: 'Load Skill' },
  { key: 'skill_call', cat: 'skill_call', labelZh: '调用 Skill', labelEn: 'Run Skill' },
  { key: 'mcp_read', cat: 'mcp_read', labelZh: '读取 MCP', labelEn: 'MCP Read' },
  { key: 'mcp_call', cat: 'mcp_call', labelZh: '调用 MCP', labelEn: 'MCP Call' },
  { key: 'subagent', cat: 'subagent', labelZh: '委派子代理', labelEn: 'Subagent' },
  {
    key: 'subagent_wakeup',
    cat: 'subagent_wakeup',
    labelZh: '唤醒子代理',
    labelEn: 'Wake Subagent'
  },
  { key: 'web_search', cat: 'web_search', labelZh: '实时联网搜索', labelEn: 'Web Search' },
  { key: 'web_fetch', cat: 'web_fetch', labelZh: '抓取网页', labelEn: 'Web Fetch' },
  { key: 'browser', cat: 'browser', labelZh: 'Phasor 浏览器', labelEn: 'Phasor Browser' },
  {
    key: 'computer',
    cat: 'computer',
    labelZh: 'Phasor 电脑控制',
    labelEn: 'Phasor Computer Control'
  },
  { key: 'media', cat: 'media', labelZh: '媒体 / 图像', labelEn: 'Media' },
  { key: 'approval', cat: 'approval', labelZh: '权限审批', labelEn: 'Approval' },
  { key: 'ask_user', cat: 'ask_user', labelZh: '交互提问', labelEn: 'Ask User' },
  { key: 'compact', cat: 'compact', labelZh: '上下文压缩', labelEn: 'Compact' },
  { key: 'retry', cat: 'retry', labelZh: '重试 / 恢复', labelEn: 'Retry' },
  { key: 'tool', cat: 'tool', labelZh: '通用工具', labelEn: 'Other Tool' }
];

export const TRACE_ICON_PRESETS: TraceIconPresetMeta[] = [
  {
    id: 'porcelain-mono',
    nameZh: '瓷白极简',
    nameEn: 'Porcelain Mono',
    tagZh: '默认',
    tagEn: 'Default',
    descZh: '统一素灰线条 + 圆角方框终端 + 卷轴技能图标，干净克制不抢视线',
    descEn: 'Unified slate strokes with framed SquareTerminal and ScrollText skill icons'
  },
  {
    id: 'semantic-soft',
    nameZh: '柔光语义',
    nameEn: 'Soft Semantic',
    tagZh: '分类配色',
    tagEn: 'Colored',
    descZh: '按步骤类型赋予柔和语义色（命令琥珀、编辑翡翠、读取天蓝、技能紫），扫视更快',
    descEn: 'Soft category accent colors (amber command, emerald edit, sky read, violet skill)'
  },
  {
    id: 'vivid-prism',
    nameZh: '棱镜徽章',
    nameEn: 'Prism Badge',
    tagZh: '微底托',
    tagEn: 'Badged',
    descZh: '为每类图标叠加轻透圆角微底托，视觉层次最分明、适合长轨迹复盘',
    descEn: 'Soft tinted rounded icon badges for maximum scannability on long execution traces'
  },
  {
    id: 'classic-minimal',
    nameZh: '经典素简',
    nameEn: 'Classic Minimal',
    tagZh: '经典',
    tagEn: 'Classic',
    descZh: '保留原版无框 >_ 终端图标与极简素灰书本线条风格',
    descEn: 'Original unframed >_ Terminal and classic monochrome BookOpen line style'
  }
];

function getSemanticColorClass(category: TraceIconCategory, isSearch?: boolean): string {
  switch (category) {
    case 'thought':
      return 'text-violet-500';
    case 'plan':
      return 'text-sky-600';
    case 'subagent':
    case 'subagent_wakeup':
      return 'text-indigo-500';
    case 'skill_read':
    case 'skill_call':
      return 'text-violet-600';
    case 'mcp_read':
    case 'mcp_call':
      return 'text-indigo-600';
    case 'file_read':
      return isSearch ? 'text-sky-600' : 'text-sky-500';
    case 'file_write':
      return 'text-emerald-600';
    case 'file_delete':
      return 'text-rose-500';
    case 'file_move':
      return 'text-teal-600';
    case 'command':
      return 'text-amber-600';
    case 'web_search':
    case 'web_fetch':
      return 'text-cyan-600';
    case 'browser':
      return 'text-blue-600';
    case 'computer':
      return 'text-indigo-600';
    case 'media':
      return 'text-pink-500';
    case 'approval':
    case 'ask_user':
    case 'retry':
      return 'text-amber-600';
    case 'compact':
      return 'text-slate-500';
    default:
      return 'text-slate-500';
  }
}

function getPrismBadgeBgClass(category: TraceIconCategory, isSearch?: boolean): string {
  switch (category) {
    case 'thought':
    case 'skill_read':
    case 'skill_call':
      return 'bg-violet-50 ring-violet-200/70';
    case 'plan':
    case 'file_read':
      return isSearch ? 'bg-sky-50 ring-sky-200/70' : 'bg-sky-50/85 ring-sky-200/60';
    case 'subagent':
    case 'subagent_wakeup':
    case 'mcp_read':
    case 'mcp_call':
      return 'bg-indigo-50 ring-indigo-200/70';
    case 'file_write':
      return 'bg-emerald-50 ring-emerald-200/70';
    case 'file_delete':
      return 'bg-rose-50 ring-rose-200/70';
    case 'file_move':
      return 'bg-teal-50 ring-teal-200/70';
    case 'command':
    case 'approval':
    case 'ask_user':
    case 'retry':
      return 'bg-amber-50 ring-amber-200/75';
    case 'web_search':
    case 'web_fetch':
      return 'bg-cyan-50 ring-cyan-200/70';
    case 'browser':
      return 'bg-blue-50 ring-blue-200/70';
    case 'computer':
      return 'bg-indigo-50 ring-indigo-200/75';
    case 'media':
      return 'bg-pink-50 ring-pink-200/70';
    default:
      return 'bg-slate-100 ring-slate-200/70';
  }
}

function getMonoColorClass(category: TraceIconCategory): string {
  if (category === 'file_delete') return 'text-rose-500';
  if (category === 'approval' || category === 'ask_user' || category === 'retry') {
    return 'text-amber-600';
  }
  if (category === 'tool') return 'text-slate-400';
  return 'text-slate-500';
}

export function renderTraceCategoryIcon(
  category: TraceIconCategory,
  opts: {
    preset?: TraceIconPreset;
    isSearch?: boolean;
    className?: string;
    inlineBadge?: boolean;
  } = {}
): ReactNode {
  const preset: TraceIconPreset = opts.preset ?? 'porcelain-mono';
  const sizeClass = opts.className ?? 'h-3.5 w-3.5 shrink-0';
  const isColored = preset === 'semantic-soft' || preset === 'vivid-prism';
  const colorClass = isColored
    ? getSemanticColorClass(category, opts.isSearch)
    : getMonoColorClass(category);
  const usePrismBadge = preset === 'vivid-prism' && opts.inlineBadge !== false;
  const innerSizeClass = usePrismBadge ? 'h-3 w-3 shrink-0' : sizeClass;
  const cls = `${innerSizeClass} ${colorClass}`;

  let iconEl: ReactNode;
  switch (category) {
    case 'thought':
      iconEl =
        preset === 'classic-minimal' ? <Sparkles className={cls} /> : <Brain className={cls} />;
      break;
    case 'plan':
      iconEl = <ListChecks className={cls} />;
      break;
    case 'subagent':
    case 'subagent_wakeup':
      iconEl = <Bot className={cls} />;
      break;
    case 'skill_read':
      iconEl =
        preset === 'classic-minimal' ? (
          <BookOpen className={cls} />
        ) : preset === 'porcelain-mono' ? (
          <ScrollText className={cls} />
        ) : (
          <Sparkles className={cls} />
        );
      break;
    case 'skill_call':
      iconEl = <Wand2 className={cls} />;
      break;
    case 'mcp_read':
    case 'mcp_call':
      iconEl = <Plug className={cls} />;
      break;
    case 'file_read':
      iconEl = opts.isSearch ? <Search className={cls} /> : <BookOpen className={cls} />;
      break;
    case 'file_write':
      iconEl = <FileEdit className={cls} />;
      break;
    case 'file_delete':
      iconEl = <Trash2 className={cls} />;
      break;
    case 'file_move':
      iconEl = <ArrowRightLeft className={cls} />;
      break;
    case 'command':
      iconEl =
        preset === 'classic-minimal' ? (
          <Terminal className={cls} />
        ) : (
          <SquareTerminal className={cls} />
        );
      break;
    case 'web_search':
      iconEl = <Globe className={cls} />;
      break;
    case 'web_fetch':
      iconEl = <Link2 className={cls} />;
      break;
    case 'browser':
      iconEl = <AppWindow className={cls} />;
      break;
    case 'computer':
      iconEl = <Monitor className={cls} />;
      break;
    case 'media':
      iconEl = <Image className={cls} />;
      break;
    case 'approval':
      iconEl = <ShieldAlert className={cls} />;
      break;
    case 'ask_user':
      iconEl = <HelpCircle className={cls} />;
      break;
    case 'compact':
      iconEl = <Minimize2 className={cls} />;
      break;
    case 'retry':
      iconEl = <RefreshCw className={cls} />;
      break;
    default:
      iconEl = <Wrench className={cls} />;
      break;
  }

  if (usePrismBadge) {
    return (
      <span
        className={`inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] ring-1 ${getPrismBadgeBgClass(
          category,
          opts.isSearch
        )}`}
      >
        {iconEl}
      </span>
    );
  }
  return iconEl;
}

export function getTraceThinkingSpineClasses(preset: TraceIconPreset, isActive: boolean): string {
  if (isActive) {
    return 'border-sky-400 bg-sky-50/70 text-sky-600 phasor-orb-pulse';
  }
  if (preset === 'vivid-prism') {
    return 'border-violet-200/90 bg-violet-50/80 text-violet-600';
  }
  if (preset === 'semantic-soft') {
    return 'border-violet-200/75 bg-white text-violet-500';
  }
  return 'border-slate-200/90 bg-white text-slate-400';
}
