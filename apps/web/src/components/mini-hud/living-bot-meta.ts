import type {
  AgentDetection,
  ApprovalRequest,
  BotStateSnapshot,
  EventNode,
  MiniHudBotMood,
  MiniHudCollabMode,
  MiniHudFormFactor,
  MiniHudSettings,
  MiniHudSkin,
  QuotaProfile,
  Run,
  Task,
  UserQuestionRequest
} from '@phasor/protocol';

export interface LivingBotSpec {
  id: string;
  name: string;
  accent: string;
  secondary: string;
  glyphRoleZh: string;
  glyphRoleEn: string;
  roleZh: string;
  roleEn: string;
  actionsZh: Record<MiniHudBotMood, string>;
  actionsEn: Record<MiniHudBotMood, string>;
}

export const LIVING_BOT_CATALOG: readonly LivingBotSpec[] = [
  {
    id: 'claude',
    name: 'Claude',
    accent: '#D97757',
    secondary: '#F4A287',
    glyphRoleZh: '十二芒暖陶日晷',
    glyphRoleEn: '12-Ray Terracotta Sundial',
    roleZh: 'Clawd 珊瑚钳蟹',
    roleEn: 'Clawd Coral Critter',
    actionsZh: {
      idle: 'Claude 星芒',
      working: '星芒匀速推理',
      thinking: '左倾托腮深思',
      approval: '琥珀脉冲求审',
      done: '星芒雀跃完成',
      error: '相位失衡抖动',
      sleeping: '暖陶低息休眠',
      playful: '星盘 360° 旋跃'
    },
    actionsEn: {
      idle: 'Claude Starburst',
      working: 'Sundial Reasoning',
      thinking: 'Poised Calibration',
      approval: 'Amber Pulse Alert',
      done: 'Starburst Complete',
      error: 'Phase Shake',
      sleeping: 'Terracotta Nap',
      playful: 'Sundial Pirouette'
    }
  },
  {
    id: 'codex',
    name: 'Codex',
    accent: '#10A37F',
    secondary: '#5EEAD4',
    glyphRoleZh: '六瓣翡翠几何结',
    glyphRoleEn: 'Emerald Hex-Knot',
    roleZh: '翡翠六瓣花核',
    roleEn: 'Emerald Hex-Bloom',
    actionsZh: {
      idle: 'OpenAI 六环',
      working: '六瓣涡轮推演',
      thinking: '几何花瓣呼吸',
      approval: '翡翠雷达求审',
      done: '六瓣花核绽放',
      error: '卡齿逆转告警',
      sleeping: '合拢低悬休眠',
      playful: '螺旋升空起飞'
    },
    actionsEn: {
      idle: 'OpenAI Knot',
      working: 'Turbine Spin',
      thinking: 'Petal Breath',
      approval: 'Emerald Radar Ping',
      done: 'Hex Bloom Burst',
      error: 'Stutter Jam',
      sleeping: 'Low Hover Nap',
      playful: 'Helix Lift'
    }
  },
  {
    id: 'dsh',
    name: 'DeepSeek',
    accent: '#4D6BFE',
    secondary: '#93C5FD',
    glyphRoleZh: '深海流线灵鲸徽',
    glyphRoleEn: 'Deep-Sea Whale Emblem',
    roleZh: '蓝发女仆鲸鱼娘',
    roleEn: 'DeepSeek Whale-Girl',
    actionsZh: {
      idle: 'DeepSeek 蓝鲸',
      working: '流线潜航执行',
      thinking: '深海声呐推演',
      approval: '扬鳍脉冲求审',
      done: '跃出水面欢呼',
      error: '深海乱流告警',
      sleeping: '静海巡航休眠',
      playful: '浪花翻滚嬉戏'
    },
    actionsEn: {
      idle: 'DeepSeek Whale',
      working: 'Streamline Dive',
      thinking: 'Sonar Chain-of-Thought',
      approval: 'Alert Fin Wave',
      done: 'Breach & Splash',
      error: 'Turbulence Alert',
      sleeping: 'Calm Sea Nap',
      playful: 'Wave Somersault'
    }
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    accent: '#3186FF',
    secondary: '#34A853',
    glyphRoleZh: '四色零重力悬弧',
    glyphRoleEn: 'Zero-G Prism Arch',
    roleZh: 'Google 四色失重翼',
    roleEn: 'Zero-G Rainbow Wing',
    actionsZh: {
      idle: '四色失重弧',
      working: '反重力推环悬浮',
      thinking: '失重微倾校准',
      approval: '牵引光束求审',
      done: '四色极光绽放',
      error: '失重相位告警',
      sleeping: '低能静音悬浮',
      playful: '零重力空翻'
    },
    actionsEn: {
      idle: 'Zero-G Arch',
      working: 'Pulse Levitation',
      thinking: 'Zero-G Drift',
      approval: 'Tractor Beam',
      done: 'Aurora Burst',
      error: 'Zero-G Tumble',
      sleeping: 'Standby Hover',
      playful: 'Zero-G Flip'
    }
  },
  {
    id: 'gemini',
    name: 'Gemini',
    accent: '#4285F4',
    secondary: '#9B72CB',
    glyphRoleZh: '双子四芒渐变星',
    glyphRoleEn: 'Twin-Spark Prism Star',
    roleZh: 'Google 四色双子星',
    roleEn: 'Twin-Spark Starling',
    actionsZh: {
      idle: '四色双子星',
      working: '伴星绕轨运行',
      thinking: '星芒相位校准',
      approval: '超新星脉冲求审',
      done: '双星连珠闪耀',
      error: '双星失相抖动',
      sleeping: '伴星依偎休眠',
      playful: '∞ 字双星穿花'
    },
    actionsEn: {
      idle: 'Gemini Spark',
      working: 'Twin Orbit',
      thinking: 'Star Calibrate',
      approval: 'Supernova Ping',
      done: 'Constellation Crown',
      error: 'Orbit Desync',
      sleeping: 'Snuggled Twin',
      playful: 'Figure-8 Dance'
    }
  },
  {
    id: 'qwen',
    name: 'Qwen',
    accent: '#615CED',
    secondary: '#A78BFA',
    glyphRoleZh: '紫晶六芒几何棱镜',
    glyphRoleEn: 'Violet Hex-Prism',
    roleZh: '千问紫晶灵狐',
    roleEn: 'Qwen Violet Fox',
    actionsZh: {
      idle: '千问紫晶徽',
      working: '六芒双棱同步旋',
      thinking: '棱镜折射深思',
      approval: '紫晶光环求审',
      done: '星棱共鸣绽放',
      error: '棱镜错相抖动',
      sleeping: '紫晶微光打盹',
      playful: '六芒星跃空翻'
    },
    actionsEn: {
      idle: 'Qwen Emblem',
      working: 'Hex-Prism Spin',
      thinking: 'Prism Refraction',
      approval: 'Violet Halo Ping',
      done: 'Prism Resonance',
      error: 'Phase Jitter',
      sleeping: 'Amethyst Nap',
      playful: 'Hex Star Flip'
    }
  },
  {
    id: 'codebuddy',
    name: 'CodeBuddy',
    accent: '#6C4DFF',
    secondary: '#22D3EE',
    glyphRoleZh: '几何折线极客灵猫',
    glyphRoleEn: 'Geometric Cyber-Cat',
    roleZh: '紫青赛博猫',
    roleEn: 'Cyber-Cat',
    actionsZh: {
      idle: 'CodeBuddy 猫',
      working: '灵爪高速编码',
      thinking: '歪头竖耳倾听',
      approval: '立尾脉冲求审',
      done: '眯眼轻跃完成',
      error: '炸毛电流抖动',
      sleeping: '盘尾团身小憩',
      playful: '追尾回旋跃动'
    },
    actionsEn: {
      idle: 'CodeBuddy Mark',
      working: 'Paw-Tap Coding',
      thinking: 'Curious Ear Tilt',
      approval: 'Alert Tail Ping',
      done: 'Purr Melody',
      error: 'Bristle Shock',
      sleeping: 'Cat Loaf Nap',
      playful: 'Tail Chase'
    }
  },
  {
    id: 'workbuddy',
    name: 'WorkBuddy',
    accent: '#0EC8A9',
    secondary: '#6EE7B7',
    glyphRoleZh: '翡翠折线办公灵猫',
    glyphRoleEn: 'Emerald Office Glyph',
    roleZh: '翡翠办公猫',
    roleEn: 'Emerald Office Cat',
    actionsZh: {
      idle: 'WorkBuddy 猫',
      working: '精准批阅执行',
      thinking: '审阅扫描文档',
      approval: '工位轻铃求审',
      done: '绿章签发完成',
      error: '流程阻塞抖动',
      sleeping: '工位静息午休',
      playful: '轻快击掌喝彩'
    },
    actionsEn: {
      idle: 'WorkBuddy Mark',
      working: 'Checkmark Stamp',
      thinking: 'Doc Scan',
      approval: 'Desk Bell Alert',
      done: 'Signed & Sealed',
      error: 'Desk Glitch',
      sleeping: 'Desk Nap Loaf',
      playful: 'Paw High-Five'
    }
  },
  {
    id: 'grok',
    name: 'Grok',
    accent: '#27272A',
    secondary: '#A1A1AA',
    glyphRoleZh: 'xAI 倾斜日食星环',
    glyphRoleEn: 'xAI Eclipse Ring',
    roleZh: 'xAI 蚀环黑曜球',
    roleEn: 'Eclipse Ring Orb',
    actionsZh: {
      idle: 'xAI 黑洞环',
      working: '日食斜环切旋',
      thinking: '引力透镜微摆',
      approval: '金芒星环求审',
      done: '日食钻石环闪',
      error: '视界错位告警',
      sleeping: '平环静默休眠',
      playful: '星环倾角旋舞'
    },
    actionsEn: {
      idle: 'xAI Slash',
      working: 'Kinetic Eclipse',
      thinking: 'Gravity Sway',
      approval: 'Amber Ring Alert',
      done: 'Diamond Eclipse',
      error: 'Horizon Glitch',
      sleeping: 'Flat Eclipse',
      playful: 'Orbital Tilt Spin'
    }
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    accent: '#27272A',
    secondary: '#22C55E',
    glyphRoleZh: '极简终端命令视窗',
    glyphRoleEn: 'Minimalist Prompt Frame',
    roleZh: '机械掀盖终端机',
    roleEn: 'Mechanical Terminal Bot',
    actionsZh: {
      idle: 'OpenCode 框',
      working: '命令游标疾驰',
      thinking: '终端光标呼吸',
      approval: '视窗 [Y/n] 求审',
      done: '绿标编译通过',
      error: '退出码告警抖动',
      sleeping: '视窗待机休眠',
      playful: '清脆回车跃动'
    },
    actionsEn: {
      idle: 'OpenCode Frame',
      working: 'Prompt Stream',
      thinking: 'Cursor Breath',
      approval: 'Prompt [Y/n] Alert',
      done: 'Exit 0 Smile',
      error: 'Exit Fault Shake',
      sleeping: 'Standby Frame',
      playful: 'Carriage Return'
    }
  },
  {
    id: 'pi',
    name: 'Pi',
    accent: '#18181B',
    secondary: '#9A5B25',
    glyphRoleZh: '圆周率 π 相量轨环',
    glyphRoleEn: 'Pi Phasor Orbit',
    roleZh: '双足 π 行走机',
    roleEn: 'Bipedal Pi Walker',
    actionsZh: {
      idle: 'Pi 几何徽',
      working: '相量轨环速算',
      thinking: '单支点平衡推演',
      approval: '脉冲高步求审',
      done: '圆满收敛跳跃',
      error: '相位失步抖动',
      sleeping: '收敛静默休眠',
      playful: '圆周回旋翻转'
    },
    actionsEn: {
      idle: 'Pi Emblem',
      working: 'Phasor March',
      thinking: 'Fulcrum Balance',
      approval: 'Pulse Step Alert',
      done: 'Converged Leap',
      error: 'Phase Stumble',
      sleeping: 'Tucked Standby',
      playful: 'Pi Flip'
    }
  },
  {
    id: 'omp',
    name: 'Oh My Pi',
    accent: '#9362F4',
    secondary: '#00DBE4',
    glyphRoleZh: '霓虹超频 π 相量环',
    glyphRoleEn: 'Neon Overclocked Pi',
    roleZh: '霓虹双足 π 疾速机',
    roleEn: 'Neon Turbo Pi',
    actionsZh: {
      idle: 'Oh My Pi',
      working: '霓虹超频疾驰',
      thinking: '双色相量蓄能',
      approval: '霓虹脉冲求审',
      done: '极光收敛绽放',
      error: '过载相位抖动',
      sleeping: '暗紫低频休眠',
      playful: '超频 360° 空翻'
    },
    actionsEn: {
      idle: 'Oh My Pi',
      working: 'Neon Overclock',
      thinking: 'Dual-Phase Charge',
      approval: 'Neon Pulse Alert',
      done: 'Aurora Converge',
      error: 'Overload Glitch',
      sleeping: 'Dim Violet Nap',
      playful: 'Neon Backflip'
    }
  },
  {
    id: 'kimi',
    name: 'Kimi',
    accent: '#1783FF',
    secondary: '#60A5FA',
    glyphRoleZh: '月之暗面蓝月轨环',
    glyphRoleEn: 'Lunar Blue-Dot Orbit',
    roleZh: '月之暗面蓝月豆灵',
    roleEn: 'Blue Moon Sprite',
    actionsZh: {
      idle: 'Kimi 蓝月点',
      working: '蓝月近地绕轨',
      thinking: '月相引力微摆',
      approval: '蓝月脉冲求审',
      done: '满月星芒点亮',
      error: '月轨偏航抖动',
      sleeping: '微光夜灯休眠',
      playful: '蓝月跃轨轻舞'
    },
    actionsEn: {
      idle: 'Kimi Mark',
      working: 'Lunar Dot Orbit',
      thinking: 'Tidal Calibration',
      approval: 'Lunar Pulse Ping',
      done: 'Starlight Crown',
      error: 'Off-Orbit Wobble',
      sleeping: 'Moon Nightlight',
      playful: 'Lunar Hop'
    }
  }
] as const;

export const LIVING_BOT_BY_ID = new Map<string, LivingBotSpec>(
  LIVING_BOT_CATALOG.map((item) => [item.id, item])
);

export function getLivingBotSpec(agentId: string, fallbackName?: string): LivingBotSpec {
  const found = LIVING_BOT_BY_ID.get(agentId);
  if (found) return found;
  const label = fallbackName || agentId;
  return {
    id: agentId,
    name: label,
    accent: '#9A5B25',
    secondary: '#D4A373',
    glyphRoleZh: '自定义 ACP 相量核',
    glyphRoleEn: 'Custom ACP Phasor Glyph',
    roleZh: '自定义 ACP 光核',
    roleEn: 'Custom ACP Core',
    actionsZh: {
      idle: label,
      working: '相量光核运行',
      thinking: '相位校准思考',
      approval: '光环脉冲求审',
      done: '棱镜星芒完成',
      error: '相位失锁抖动',
      sleeping: '低功耗休眠',
      playful: '相量回旋跃动'
    },
    actionsEn: {
      idle: label,
      working: 'Phasor Core Pulse',
      thinking: 'Phase Drift',
      approval: 'Halo Alert',
      done: 'Prism Burst',
      error: 'Phase Fault',
      sleeping: 'Low-Power Nap',
      playful: 'Phasor Flip'
    }
  };
}

export interface MiniHudSkinTokens {
  dark: boolean;
  alabaster: boolean;
  accentHex: string;
  cardHex: string;
  stageHex: string;
  borderHex: string;
  inkHex: string;
  shellCls: string;
  cardBgCls: string;
  subSurfaceCls: string;
  dividerCls: string;
  mutedCls: string;
  itemHoverCls: string;
  itemActiveCls: string;
  accentBtnCls: string;
  caretCls: string;
}

export function resolveMiniHudSkinTokens(
  skin: MiniHudSkin,
  prefersDark = false
): MiniHudSkinTokens {
  const dark = skin === 'obsidian' || (skin === 'system' && prefersDark);
  const alabaster = !dark && (skin === 'alabaster' || skin === 'system');

  if (dark) {
    return {
      dark: true,
      alabaster: false,
      accentHex: '#38BDF8',
      cardHex: '#151923',
      stageHex: '#0F1219',
      borderHex: 'rgba(255,255,255,0.13)',
      inkHex: '#F1F5F9',
      shellCls:
        'bg-[#131722]/95 border-white/14 text-slate-100 shadow-[0_14px_38px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.08)]',
      cardBgCls:
        'bg-[#131722]/96 border-white/14 text-slate-100 shadow-[0_18px_46px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.08)]',
      subSurfaceCls: 'bg-white/[0.045] border-white/10',
      dividerCls: 'border-white/10',
      mutedCls: 'text-slate-400',
      itemHoverCls: 'hover:bg-white/10',
      itemActiveCls: 'bg-sky-500/20 ring-1.5 ring-sky-400/50 shadow-xs',
      accentBtnCls: 'border-sky-400/35 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30',
      caretCls: 'border-white/14 bg-[#131722]'
    };
  }

  if (alabaster) {
    return {
      dark: false,
      alabaster: true,
      accentHex: '#9A5B25',
      cardHex: '#FFFDF9',
      stageHex: '#F6F4EF',
      borderHex: 'rgba(44,34,24,0.12)',
      inkHex: '#1F1D1A',
      shellCls:
        'bg-[#FFFDF9]/96 border-[#E5DEC9]/95 text-[#1F1D1A] shadow-[0_12px_32px_rgba(44,34,24,0.11),inset_0_1px_0_rgba(255,255,255,0.95)]',
      cardBgCls:
        'bg-[#FFFDF9]/97 border-[#E5DEC9]/95 text-[#1F1D1A] shadow-[0_16px_42px_rgba(44,34,24,0.13),inset_0_1px_0_rgba(255,255,255,0.96)]',
      subSurfaceCls: 'bg-[#F6F4EF]/90 border-[#E5DEC9]/85',
      dividerCls: 'border-[#E5DEC9]/80',
      mutedCls: 'text-[#6B645B]',
      itemHoverCls: 'hover:bg-[#EFECE4]/90',
      itemActiveCls: 'bg-[#F5ECE2]/95 ring-1.5 ring-[#9A5B25]/45 shadow-xs',
      accentBtnCls: 'border-[#D9C3AC] bg-[#F8EFE5] text-[#8B4F1E] hover:bg-[#F2E3D3]',
      caretCls: 'border-[#E5DEC9]/95 bg-[#FFFDF9]'
    };
  }

  return {
    dark: false,
    alabaster: false,
    accentHex: '#0EA5E9',
    cardHex: '#FFFFFF',
    stageHex: '#F5F7FA',
    borderHex: 'rgba(15,23,42,0.1)',
    inkHex: '#0F172A',
    shellCls:
      'bg-white/95 border-slate-200/95 text-slate-900 shadow-[0_12px_34px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.9)]',
    cardBgCls:
      'bg-white/97 border-slate-200/95 text-slate-900 shadow-[0_14px_40px_rgba(15,23,42,0.13),inset_0_1px_0_rgba(255,255,255,0.95)]',
    subSurfaceCls: 'bg-slate-50/85 border-slate-200/75',
    dividerCls: 'border-slate-200/75',
    mutedCls: 'text-slate-500',
    itemHoverCls: 'hover:bg-slate-100/95',
    itemActiveCls: 'bg-sky-50/95 ring-1.5 ring-sky-400/45 shadow-xs',
    accentBtnCls: 'border-sky-200/95 bg-sky-50 text-sky-700 hover:bg-sky-100',
    caretCls: 'border-slate-200/95 bg-white'
  };
}

export type MiniHudToolCategory =
  | 'read'
  | 'edit'
  | 'delete'
  | 'move'
  | 'search'
  | 'execute'
  | 'think'
  | 'fetch'
  | 'browser'
  | 'computer'
  | 'other';

export interface MiniHudToolTelemetry {
  nodeId: string;
  category: MiniHudToolCategory;
  verbZh: string;
  verbEn: string;
  target: string;
  additions: number;
  deletions: number;
}

function basenameOfPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (!normalized) return '';
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] || normalized;
}

function countPatchLines(patchText: string): { add: number; del: number } {
  let add = 0;
  let del = 0;
  for (const line of patchText.split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) add += 1;
    else if (line.startsWith('-')) del += 1;
  }
  return { add, del };
}

function extractNodeDiffCounts(node: EventNode): { add: number; del: number } {
  const meta = node.meta ?? {};
  const explicitAdd =
    typeof meta.additions === 'number'
      ? meta.additions
      : typeof meta.linesAdded === 'number'
        ? meta.linesAdded
        : null;
  const explicitDel =
    typeof meta.deletions === 'number'
      ? meta.deletions
      : typeof meta.linesRemoved === 'number'
        ? meta.linesRemoved
        : null;
  if (explicitAdd !== null || explicitDel !== null) {
    return { add: Math.max(0, explicitAdd ?? 0), del: Math.max(0, explicitDel ?? 0) };
  }

  const patchCandidate =
    typeof meta.diff === 'string'
      ? meta.diff
      : typeof meta.patch === 'string'
        ? meta.patch
        : node.content.includes('@@')
          ? node.content
          : '';
  if (patchCandidate) {
    return countPatchLines(patchCandidate);
  }

  const rawInput =
    meta.rawInput && typeof meta.rawInput === 'object'
      ? (meta.rawInput as Record<string, unknown>)
      : null;
  if (rawInput) {
    const oldStr =
      typeof rawInput.old_string === 'string'
        ? rawInput.old_string
        : typeof rawInput.oldText === 'string'
          ? rawInput.oldText
          : typeof rawInput.TargetContent === 'string'
            ? rawInput.TargetContent
            : '';
    const newStr =
      typeof rawInput.new_string === 'string'
        ? rawInput.new_string
        : typeof rawInput.newText === 'string'
          ? rawInput.newText
          : typeof rawInput.ReplacementContent === 'string'
            ? rawInput.ReplacementContent
            : typeof rawInput.content === 'string'
              ? rawInput.content
              : '';
    if (oldStr || newStr) {
      return {
        add: newStr ? newStr.split('\n').length : 0,
        del: oldStr ? oldStr.split('\n').length : 0
      };
    }
  }

  return { add: 0, del: 0 };
}

export function extractMiniHudToolTelemetry(
  nodes: EventNode[],
  activeRunIds?: Set<string> | null
): MiniHudToolTelemetry | null {
  if (!nodes || nodes.length === 0) return null;

  const scoped =
    activeRunIds && activeRunIds.size > 0
      ? nodes.filter((n) => activeRunIds.has(n.runId))
      : nodes.slice(-24);
  if (scoped.length === 0) return null;

  let totalAdditions = 0;
  let totalDeletions = 0;
  let latestToolNode: EventNode | null = null;

  for (const node of scoped) {
    if (node.type === 'tool_call' || node.type === 'tool_result') {
      const { add, del } = extractNodeDiffCounts(node);
      totalAdditions += add;
      totalDeletions += del;
    }
    if (node.type === 'tool_call' || node.type === 'thought') {
      latestToolNode = node;
    }
  }

  if (!latestToolNode) {
    if (totalAdditions > 0 || totalDeletions > 0) {
      return {
        nodeId: scoped[scoped.length - 1].id,
        category: 'edit',
        verbZh: '变更',
        verbEn: 'Diff',
        target: '',
        additions: totalAdditions,
        deletions: totalDeletions
      };
    }
    return null;
  }

  const meta = latestToolNode.meta ?? {};
  const rawInput =
    meta.rawInput && typeof meta.rawInput === 'object'
      ? (meta.rawInput as Record<string, unknown>)
      : {};
  const acpKind = String(meta.acpKind ?? '').toLowerCase();
  const toolName = String(meta.toolName ?? latestToolNode.title ?? '').toLowerCase();

  let category: MiniHudToolCategory = 'other';
  if (latestToolNode.type === 'thought' || acpKind === 'think') {
    category = 'think';
  } else if (toolName.includes('phasor_computer_') || toolName.includes('computer_')) {
    category = 'computer';
  } else if (toolName.includes('phasor_browser_') || toolName.includes('browser_')) {
    category = 'browser';
  } else if (
    acpKind === 'edit' ||
    /edit|write|replace|patch|create_file|multi_edit/i.test(toolName)
  ) {
    category = 'edit';
  } else if (acpKind === 'delete' || /delete|remove|rm_file/i.test(toolName)) {
    category = 'delete';
  } else if (acpKind === 'move' || /rename|move/i.test(toolName)) {
    category = 'move';
  } else if (acpKind === 'read' || /read|view_file|cat/i.test(toolName)) {
    category = 'read';
  } else if (acpKind === 'search' || /grep|glob|search|find|list_dir/i.test(toolName)) {
    category = 'search';
  } else if (acpKind === 'execute' || /bash|shell|exec|run_command|terminal/i.test(toolName)) {
    category = 'execute';
  } else if (acpKind === 'fetch' || /fetch|web_search|http|browse/i.test(toolName)) {
    category = 'fetch';
  }

  const verbs: Record<MiniHudToolCategory, { zh: string; en: string }> = {
    read: { zh: '读取', en: 'Read' },
    edit: { zh: '编辑', en: 'Edit' },
    delete: { zh: '删除', en: 'Delete' },
    move: { zh: '移动', en: 'Move' },
    search: { zh: '检索', en: 'Search' },
    execute: { zh: '执行', en: 'Exec' },
    think: { zh: '推演', en: 'Think' },
    fetch: { zh: '检索网页', en: 'Fetch' },
    browser: { zh: '浏览器', en: 'Browser' },
    computer: { zh: '桌面操控', en: 'Computer' },
    other: { zh: '调用', en: 'Tool' }
  };

  const locations = Array.isArray(meta.locations)
    ? (meta.locations as Array<{ path?: string; line?: number }>)
    : [];
  const firstLoc = locations.find((l) => typeof l?.path === 'string' && l.path);
  const candidatePath =
    firstLoc?.path ||
    (typeof rawInput.file_path === 'string' ? rawInput.file_path : '') ||
    (typeof rawInput.filePath === 'string' ? rawInput.filePath : '') ||
    (typeof rawInput.TargetFile === 'string' ? rawInput.TargetFile : '') ||
    (typeof rawInput.AbsolutePath === 'string' ? rawInput.AbsolutePath : '') ||
    (typeof rawInput.path === 'string' ? rawInput.path : '');

  const commandStr =
    (typeof rawInput.command === 'string' ? rawInput.command : '') ||
    (typeof rawInput.CommandLine === 'string' ? rawInput.CommandLine : '') ||
    (typeof rawInput.cmd === 'string' ? rawInput.cmd : '');

  let target = '';
  if (candidatePath) {
    const base = basenameOfPath(candidatePath);
    const lineNum =
      typeof firstLoc?.line === 'number' && firstLoc.line > 0 ? `#L${firstLoc.line}` : '';
    target = `${base}${lineNum}`;
  } else if (commandStr) {
    target = commandStr.replace(/\s+/g, ' ').trim().slice(0, 28);
  } else if (typeof rawInput.url === 'string' && rawInput.url) {
    try {
      const u = new URL(rawInput.url);
      target = u.host + (u.pathname !== '/' ? u.pathname.slice(0, 14) : '');
    } catch {
      target = rawInput.url.slice(0, 24);
    }
  } else if (typeof rawInput.pattern === 'string' && rawInput.pattern) {
    target = rawInput.pattern.slice(0, 22);
  } else {
    const cleanTitle = (latestToolNode.title || '')
      .replace(/^(Tool|Running|Calling):\s*/i, '')
      .trim();
    target = cleanTitle.slice(0, 26);
  }

  return {
    nodeId: latestToolNode.id,
    category,
    verbZh: verbs[category].zh,
    verbEn: verbs[category].en,
    target,
    additions: totalAdditions,
    deletions: totalDeletions
  };
}

export interface ApprovalPeekLine {
  text: string;
  tone: 'add' | 'del' | 'cmd' | 'neutral';
}

export interface ApprovalPeekSummary {
  kind: 'command' | 'diff' | 'args';
  filePath: string | null;
  lines: ApprovalPeekLine[];
}

export function extractApprovalPeekLines(
  approval: ApprovalRequest,
  maxLines = 5
): ApprovalPeekSummary | null {
  const raw =
    approval.rawInput && typeof approval.rawInput === 'object'
      ? (approval.rawInput as Record<string, unknown>)
      : null;

  const filePathRaw =
    (raw &&
      (typeof raw.file_path === 'string'
        ? raw.file_path
        : typeof raw.filePath === 'string'
          ? raw.filePath
          : typeof raw.TargetFile === 'string'
            ? raw.TargetFile
            : typeof raw.path === 'string'
              ? raw.path
              : '')) ||
    '';
  const filePath = filePathRaw ? basenameOfPath(filePathRaw) : null;

  const cmd =
    (raw &&
      (typeof raw.command === 'string'
        ? raw.command
        : typeof raw.CommandLine === 'string'
          ? raw.CommandLine
          : typeof raw.cmd === 'string'
            ? raw.cmd
            : '')) ||
    '';
  if (cmd.trim()) {
    const cmdLines = cmd
      .trim()
      .split('\n')
      .slice(0, maxLines)
      .map((l, idx) => ({
        text: idx === 0 ? `$ ${l.trim()}` : `  ${l.trim()}`,
        tone: 'cmd' as const
      }));
    return { kind: 'command', filePath, lines: cmdLines };
  }

  const patchStr =
    (raw &&
      (typeof raw.diff === 'string'
        ? raw.diff
        : typeof raw.patch === 'string'
          ? raw.patch
          : '')) ||
    (approval.description?.includes('@@') ? approval.description : '');
  if (patchStr.trim()) {
    const lines: ApprovalPeekLine[] = [];
    for (const row of patchStr.split('\n')) {
      if (row.startsWith('+++') || row.startsWith('---') || row.startsWith('@@')) continue;
      if (row.startsWith('+')) {
        lines.push({ text: row.slice(0, 72), tone: 'add' });
      } else if (row.startsWith('-')) {
        lines.push({ text: row.slice(0, 72), tone: 'del' });
      }
      if (lines.length >= maxLines) break;
    }
    if (lines.length > 0) {
      return { kind: 'diff', filePath, lines };
    }
  }

  if (raw) {
    const oldStr =
      typeof raw.old_string === 'string'
        ? raw.old_string
        : typeof raw.TargetContent === 'string'
          ? raw.TargetContent
          : '';
    const newStr =
      typeof raw.new_string === 'string'
        ? raw.new_string
        : typeof raw.ReplacementContent === 'string'
          ? raw.ReplacementContent
          : typeof raw.content === 'string'
            ? raw.content
            : '';
    if (oldStr || newStr) {
      const lines: ApprovalPeekLine[] = [];
      for (const r of oldStr.split('\n').filter(Boolean).slice(0, 2)) {
        lines.push({ text: `- ${r.trim().slice(0, 68)}`, tone: 'del' });
      }
      for (const r of newStr.split('\n').filter(Boolean).slice(0, maxLines - lines.length)) {
        lines.push({ text: `+ ${r.trim().slice(0, 68)}`, tone: 'add' });
      }
      if (lines.length > 0) {
        return { kind: 'diff', filePath, lines };
      }
    }
  }

  if (approval.description?.trim()) {
    const descLines = approval.description
      .trim()
      .split('\n')
      .filter(Boolean)
      .slice(0, maxLines)
      .map((line) => ({
        text: line.slice(0, 72),
        tone:
          line.startsWith('+')
            ? ('add' as const)
            : line.startsWith('-')
              ? ('del' as const)
              : ('neutral' as const)
      }));
    return {
      kind: /^(bash|shell|exec|run)/i.test(approval.toolName ?? '') ? 'command' : 'args',
      filePath,
      lines: descLines
    };
  }

  return null;
}

export interface MiniHudFormMeta {
  id: MiniHudFormFactor;
  category: 'classic' | 'desktop' | 'experimental';
  nameZh: string;
  nameEn: string;
  descZh: string;
  descEn: string;
  defaultEdge: 'left' | 'right' | 'top' | 'bottom';
}

export const MINI_HUD_FORM_CATALOG: readonly MiniHudFormMeta[] = [
  {
    id: 'edge-capsule',
    category: 'classic',
    nameZh: '边缘胶囊',
    nameEn: 'Edge Capsule',
    descZh: '经典极窄侧边/横排胶囊条，灵动徽章队列 + 环形额度一目了然',
    descEn: 'Slim floating pill bar with living agent queue and quota rings',
    defaultEdge: 'right'
  },
  {
    id: 'dynamic-island',
    category: 'classic',
    nameZh: '顶部灵动岛',
    nameEn: 'Dynamic Island',
    descZh: '吸顶横条微药丸，左右排开活跃 Agent，实时滚动播报工具脉搏与群聊发言',
    descEn: 'Top-docked slim pill with live tool telemetry ticker and instant alerts',
    defaultEdge: 'top'
  },
  {
    id: 'desk-pet-strip',
    category: 'desktop',
    nameZh: '任务栏桌宠',
    nameEn: 'Desk Pet Strip',
    descZh: '无外框透明底座，一排灵动伙伴直接停驻在任务栏上方陪你写代码',
    descEn: 'Borderless living agents perched cleanly above your taskbar',
    defaultEdge: 'bottom'
  },
  {
    id: 'magnetic-dial',
    category: 'desktop',
    nameZh: '磁吸半圆星盘',
    nameEn: 'Magnetic Dial',
    descZh: '贴边吸附的宣瓷半圆转盘，Agent 沿精密弧线表盘零重叠排布',
    descEn: 'Half-moon magnetic dial with agents arranged along a precision arc',
    defaultEdge: 'right'
  },
  {
    id: 'orbit-cluster',
    category: 'desktop',
    nameZh: '协作引力星群',
    nameEn: 'Orbit Cluster',
    descZh: '主协调 Agent 居中、协作伙伴沿相量轨道环绕，实时亮起宣瓷光丝流',
    descEn: 'Coordinator core with collaborating partner agents linked via silk filaments',
    defaultEdge: 'right'
  },
  {
    id: 'mercury-drop',
    category: 'experimental',
    nameZh: '液态水银珠',
    nameEn: 'Liquid Mercury Drop',
    descZh: 'SVG 液态融球动效，闲置聚为一颗温润瓷珠、悬停或协作时丝滑分裂',
    descEn: 'Gooey metaball drop that splits fluidly into individual agent orbs',
    defaultEdge: 'right'
  },
  {
    id: 'fanned-deck',
    category: 'experimental',
    nameZh: '探头折扇扑克',
    nameEn: 'Fanned Card Deck',
    descZh: '叠放的精致宣瓷卡堆，悬停优雅展开为折扇牌面，单点轻预览会话',
    descEn: 'Stacked porcelain cards that fan out into an interactive arc on hover',
    defaultEdge: 'bottom'
  },
  {
    id: 'flip-placard',
    category: 'experimental',
    nameZh: '微缩翻页桌牌',
    nameEn: 'Split-Flap Placard',
    descZh: '复古机械翻页牌风格，清晰播报当前活跃 Agent 工具动作、Diff 与剩余额度',
    descEn: 'Mechanical split-flap board announcing live tool telemetry, diffs and quota',
    defaultEdge: 'top'
  }
] as const;

export interface MiniHudSessionItem {
  taskId: string;
  agentId: string;
  title: string;
  status: Task['status'];
  kind: Task['kind'];
  subTopicKind: Task['subTopicKind'];
  activeModel: string | null;
  runningRunId: string | null;
  updatedAt: string;
  parentTaskId: string | null;
  hasPendingApproval: boolean;
  hasPendingQuestion: boolean;
  previewText: string | null;
  telemetry?: MiniHudToolTelemetry | null;
}

export interface MiniHudAgentSnapshot {
  agentId: string;
  spec: LivingBotSpec;
  mood: MiniHudBotMood;
  installed: boolean;
  authenticated: boolean;
  customSvg: string | null;
  activeTaskId: string | null;
  activeTaskTitle: string | null;
  activeModel: string | null;
  activityText: string | null;
  telemetry: MiniHudToolTelemetry | null;
  quotaPercentUsed: number | null;
  quotaSecondaryPercentUsed: number | null;
  quotaLabel: string | null;
  accountLabel: string | null;
  pendingApproval: ApprovalRequest | null;
  pendingQuestion: UserQuestionRequest | null;
  runningCount: number;
  subagentCount: number;
  activeSubTopicCount: number;
  sessions: MiniHudSessionItem[];
}

export interface MiniHudCollabDialogueTurn {
  agentId: string;
  senderName: string;
  text: string;
}

export interface MiniHudCollabScene {
  mode: MiniHudCollabMode;
  agentIds: string[];
  headline: string;
  speakerIndex: number;
  fromAgentId?: string | null;
  toAgentId?: string | null;
  speakerAgentId?: string | null;
  roomId?: string | null;
  roomName?: string | null;
  liveDialogue?: MiniHudCollabDialogueTurn[];
}

export interface ResolveMiniHudInput {
  settings: MiniHudSettings;
  agents: AgentDetection[];
  tasks: Task[];
  runsByTask: Record<string, Run[]>;
  nodesByTask: Record<string, EventNode[]>;
  approvals: ApprovalRequest[];
  pendingQuestions: UserQuestionRequest[];
  quotas: QuotaProfile[];
  botState?: BotStateSnapshot | null;
  nowMs?: number;
}

const DONE_RECENT_WINDOW_MS = 90_000;
const ERROR_RECENT_WINDOW_MS = 180_000;

function summarizePreview(raw?: string | null, maxLen = 82): string | null {
  if (!raw) return null;
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/[#>*_`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length <= maxLen ? cleaned : `${cleaned.slice(0, maxLen).trim()}…`;
}

function parseTimeMs(iso?: string | null): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function resolveMiniHudAgentSnapshots(input: ResolveMiniHudInput): MiniHudAgentSnapshot[] {
  const now = input.nowMs ?? Date.now();
  const agentMap = new Map(input.agents.map((a) => [a.id, a]));
  const taskMap = new Map(input.tasks.map((t) => [t.id, t]));

  const approvalByAgent = new Map<string, ApprovalRequest>();
  for (const ap of input.approvals) {
    if (ap.status !== 'pending') continue;
    if (!approvalByAgent.has(ap.agentId)) {
      approvalByAgent.set(ap.agentId, ap);
    }
  }

  const questionByAgent = new Map<string, UserQuestionRequest>();
  for (const q of input.pendingQuestions) {
    if (q.status !== 'pending') continue;
    const owner = q.agentId || taskMap.get(q.taskId)?.activeAgentId;
    if (owner && !questionByAgent.has(owner)) {
      questionByAgent.set(owner, q);
    }
  }

  const runsByAgent = new Map<string, Array<{ run: Run; task: Task | undefined }>>();
  for (const [taskId, runs] of Object.entries(input.runsByTask)) {
    const task = taskMap.get(taskId);
    for (const run of runs) {
      const list = runsByAgent.get(run.agentId) ?? [];
      list.push({ run, task });
      runsByAgent.set(run.agentId, list);
    }
  }

  const tasksByAgent = new Map<string, Task[]>();
  for (const task of input.tasks) {
    const list = tasksByAgent.get(task.activeAgentId) ?? [];
    list.push(task);
    tasksByAgent.set(task.activeAgentId, list);
  }

  const quotaByAgent = new Map<string, QuotaProfile>();
  for (const qp of input.quotas) {
    const prev = quotaByAgent.get(qp.agentId);
    if (!prev || (!prev.isDefault && qp.isDefault)) {
      quotaByAgent.set(qp.agentId, qp);
    }
  }

  const pinned =
    input.settings.visibleAgents.length > 0
      ? input.settings.visibleAgents
      : ['claude', 'codex', 'antigravity', 'dsh', 'gemini', 'codebuddy'];
  const orderedIds: string[] = [];
  const seen = new Set<string>();
  const addId = (id: string) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    orderedIds.push(id);
  };

  for (const id of pinned) addId(id);
  if (input.settings.displayFilter !== 'pinned') {
    for (const id of approvalByAgent.keys()) addId(id);
    for (const id of questionByAgent.keys()) addId(id);
    for (const [id, entries] of runsByAgent.entries()) {
      if (entries.some((e) => e.run.status === 'running')) addId(id);
    }
  }

  const snapshots: MiniHudAgentSnapshot[] = orderedIds.map((agentId) => {
    const det = agentMap.get(agentId);
    const spec = getLivingBotSpec(agentId, det?.label);
    const pendingApproval = approvalByAgent.get(agentId) ?? null;
    const pendingQuestion = questionByAgent.get(agentId) ?? null;
    const agentRuns = (runsByAgent.get(agentId) ?? [])
      .slice()
      .sort((a, b) => parseTimeMs(b.run.startedAt) - parseTimeMs(a.run.startedAt));
    const runningRuns = agentRuns.filter((e) => e.run.status === 'running');
    const latestEntry = runningRuns[0] ?? agentRuns[0] ?? null;
    const agentTasks = (tasksByAgent.get(agentId) ?? [])
      .slice()
      .sort((a, b) => parseTimeMs(b.updatedAt) - parseTimeMs(a.updatedAt));
    const activeTask = latestEntry?.task ?? agentTasks[0] ?? null;
    const latestNodes = activeTask ? (input.nodesByTask[activeTask.id] ?? []) : [];
    const lastNode = latestNodes.length > 0 ? latestNodes[latestNodes.length - 1] : null;
    const activeRunIdSet =
      runningRuns.length > 0 ? new Set(runningRuns.map((e) => e.run.id)) : null;

    let subagentCount = 0;
    if (activeRunIdSet && latestNodes.length > 0) {
      const subagentIds = new Set<string>();
      for (const node of latestNodes) {
        if (!activeRunIdSet.has(node.runId)) continue;
        if (node.meta?.stepType === 'subagent' || node.meta?.parentToolUseId) {
          subagentIds.add(String(node.meta.parentToolUseId || node.id));
        }
      }
      subagentCount = subagentIds.size;
    }

    let mood: MiniHudBotMood = 'idle';
    let activityText: string | null = null;
    if (pendingApproval) {
      mood = 'approval';
      activityText = pendingApproval.title || pendingApproval.description || pendingApproval.toolName;
    } else if (pendingQuestion) {
      mood = 'approval';
      activityText = pendingQuestion.questions[0]?.question || pendingQuestion.title;
    } else if (runningRuns.length > 0 || activeTask?.status === 'running') {
      const isThoughtNode = lastNode?.type === 'thought' || lastNode?.meta?.stepType === 'thought';
      mood = isThoughtNode ? 'thinking' : 'working';
      activityText =
        (lastNode?.title && lastNode.title.trim()) ||
        (activeTask?.title && activeTask.title.trim()) ||
        null;
    } else if (
      latestEntry?.run.status === 'failed' ||
      latestEntry?.run.status === 'rate_limited'
    ) {
      const endedMs = parseTimeMs(latestEntry.run.endedAt ?? latestEntry.run.startedAt);
      if (now - endedMs <= ERROR_RECENT_WINDOW_MS) {
        mood = 'error';
        activityText = latestEntry.task?.title || null;
      }
    } else if (latestEntry?.run.status === 'completed') {
      const endedMs = parseTimeMs(latestEntry.run.endedAt ?? latestEntry.run.startedAt);
      if (now - endedMs <= DONE_RECENT_WINDOW_MS) {
        mood = 'done';
        activityText = latestEntry.task?.title || null;
      }
    }

    const telemetry =
      mood === 'working' || mood === 'thinking' || mood === 'approval' || mood === 'done'
        ? extractMiniHudToolTelemetry(latestNodes, activeRunIdSet)
        : null;

    const qp = quotaByAgent.get(agentId);
    const liveWin = det?.quotaWindowPrimary ?? qp?.balanceInfo?.quotaWindowPrimary ?? null;
    const quotaPercentUsed =
      liveWin && typeof liveWin.usedPercent === 'number'
        ? Math.max(0, Math.min(100, Math.round(liveWin.usedPercent)))
        : typeof det?.liveQuotaPercent === 'number'
          ? Math.max(0, Math.min(100, Math.round(det.liveQuotaPercent)))
          : qp && typeof qp.window5hRemainingPercent === 'number'
            ? Math.max(0, Math.min(100, Math.round(100 - qp.window5hRemainingPercent)))
            : qp && qp.quotaUsedPercent > 0
              ? Math.max(0, Math.min(100, Math.round(qp.quotaUsedPercent)))
              : null;
    const quotaLabel =
      liveWin?.label ?? (quotaPercentUsed !== null ? `${100 - quotaPercentUsed}%` : null);

    const secondaryWin =
      det?.quotaWindowSecondary ?? qp?.balanceInfo?.quotaWindowSecondary ?? null;
    const quotaSecondaryPercentUsed =
      secondaryWin && typeof secondaryWin.usedPercent === 'number'
        ? Math.max(0, Math.min(100, Math.round(secondaryWin.usedPercent)))
        : qp && typeof qp.windowWeeklyRemainingPercent === 'number'
          ? Math.max(0, Math.min(100, Math.round(100 - qp.windowWeeklyRemainingPercent)))
          : null;

    const accountLabel = det?.activeAccountLabel ?? qp?.accountEmail ?? qp?.planLabel ?? null;

    const pendingApprovalTasks = new Set(
      input.approvals.filter((a) => a.status === 'pending').map((a) => a.taskId)
    );
    const pendingQuestionTasks = new Set(
      input.pendingQuestions.filter((q) => q.status === 'pending').map((q) => q.taskId)
    );
    const sessions: MiniHudSessionItem[] = agentTasks
      .filter((t) => !t.archived)
      .map((t) => {
        const taskRuns = input.runsByTask[t.id] ?? [];
        const runningRun = taskRuns.find((r) => r.status === 'running') ?? null;
        const tNodes = input.nodesByTask[t.id] ?? [];
        const latestMsgNode = [...tNodes]
          .reverse()
          .find(
            (n) =>
              n.type === 'message' ||
              n.type === 'tool_call' ||
              n.type === 'thought' ||
              n.type === 'status'
          );
        const sessionTelemetry = runningRun
          ? extractMiniHudToolTelemetry(tNodes, new Set([runningRun.id]))
          : null;
        return {
          taskId: t.id,
          agentId,
          title: t.title || t.id,
          status: runningRun ? 'running' : t.status,
          kind: t.kind,
          subTopicKind: t.subTopicKind ?? null,
          activeModel: runningRun?.model ?? t.activeModel ?? null,
          runningRunId: runningRun?.id ?? null,
          updatedAt: t.updatedAt,
          parentTaskId: t.parentTaskId ?? null,
          hasPendingApproval: pendingApprovalTasks.has(t.id),
          hasPendingQuestion: pendingQuestionTasks.has(t.id),
          previewText: summarizePreview(
            latestMsgNode?.content || latestMsgNode?.title || t.description
          ),
          telemetry: sessionTelemetry
        };
      })
      .sort((a, b) => {
        const score = (s: MiniHudSessionItem) =>
          (s.hasPendingApproval || s.hasPendingQuestion ? 4 : 0) +
          (s.status === 'running' ? 3 : s.status === 'review' ? 2 : 0);
        const diff = score(b) - score(a);
        if (diff !== 0) return diff;
        return parseTimeMs(b.updatedAt) - parseTimeMs(a.updatedAt);
      });

    const ownTaskIds = new Set(agentTasks.filter((t) => !t.archived).map((t) => t.id));
    const activeSubTopicCount = input.tasks.filter(
      (t) =>
        !t.archived &&
        Boolean(t.parentTaskId) &&
        ownTaskIds.has(t.parentTaskId!) &&
        (t.status === 'running' || t.status === 'review')
    ).length;

    const effectiveMood: MiniHudBotMood =
      mood === 'idle' && input.settings.idleDisplay === 'sleeping-bot' ? 'sleeping' : mood;

    return {
      agentId,
      spec,
      mood: effectiveMood,
      installed: Boolean(det?.available),
      authenticated: det?.authStatus === 'ready',
      customSvg: det?.iconSvg ?? null,
      activeTaskId:
        pendingApproval?.taskId ??
        pendingQuestion?.taskId ??
        sessions[0]?.taskId ??
        activeTask?.id ??
        null,
      activeTaskTitle: sessions[0]?.title ?? activeTask?.title ?? null,
      activeModel: latestEntry?.run.model ?? activeTask?.activeModel ?? det?.defaultModel ?? null,
      activityText,
      telemetry,
      quotaPercentUsed,
      quotaSecondaryPercentUsed,
      quotaLabel,
      accountLabel,
      pendingApproval,
      pendingQuestion,
      runningCount: runningRuns.length,
      subagentCount,
      activeSubTopicCount,
      sessions
    };
  });

  if (input.settings.displayFilter === 'active-only') {
    const active = snapshots.filter((s) => s.mood !== 'idle' && s.mood !== 'sleeping');
    return active.length > 0 ? active : snapshots.slice(0, 3);
  }

  if (input.settings.displayFilter === 'active-first') {
    const score = (m: MiniHudBotMood): number => {
      switch (m) {
        case 'approval':
          return 6;
        case 'error':
          return 5;
        case 'working':
          return 4;
        case 'thinking':
          return 3;
        case 'done':
          return 2;
        case 'playful':
          return 1;
        default:
          return 0;
      }
    };
    return [...snapshots].sort((a, b) => score(b.mood) - score(a.mood));
  }

  return snapshots;
}

export function resolveMiniHudCollabScene(
  snapshots: MiniHudAgentSnapshot[],
  tasks: Task[],
  botState?: BotStateSnapshot | null,
  nodesByTask?: Record<string, EventNode[]>,
  nowMs?: number
): MiniHudCollabScene {
  const now = nowMs ?? Date.now();

  // 1. Live Bot Group / Multi-Agent Chatroom
  const activeGroups = (botState?.groups ?? []).filter(
    (g) => !g.archived && g.memberBotIds.length >= 2
  );
  if (activeGroups.length > 0 && botState) {
    const groupMsgs = (botState.messages ?? []).filter((m) => m.channelKind === 'group');
    const latestGroupMsg = groupMsgs.length > 0 ? groupMsgs[groupMsgs.length - 1] : null;
    const isLiveGroup =
      Boolean(latestGroupMsg?.streaming) ||
      Boolean(botState.status?.busy && latestGroupMsg) ||
      (latestGroupMsg &&
        now - parseTimeMs((latestGroupMsg as { createdAt?: string }).createdAt) <= 45_000);

    const targetGroup =
      (latestGroupMsg && activeGroups.find((g) => g.id === latestGroupMsg.channelId)) ??
      (botState.status?.busy ? activeGroups[0] : null);

    if (targetGroup && (isLiveGroup || botState.status?.busy)) {
      const groupAgents = targetGroup.memberBotIds
        .map((botId) => botState.profiles.find((b) => b.id === botId)?.agentId)
        .filter((id): id is string => Boolean(id));
      const recentTurns: MiniHudCollabDialogueTurn[] = groupMsgs
        .filter((m) => m.channelId === targetGroup.id && m.content.trim())
        .slice(-4)
        .map((m) => {
          const prof = m.senderBotId
            ? botState.profiles.find((p) => p.id === m.senderBotId)
            : null;
          const aid = m.engineId || prof?.agentId || groupAgents[0] || 'claude';
          return {
            agentId: aid,
            senderName: m.senderName || prof?.name || getLivingBotSpec(aid).name,
            text: summarizePreview(m.content, 68) || m.content.slice(0, 68)
          };
        });
      const lastTurn = recentTurns[recentTurns.length - 1];
      const speakerAgentId = lastTurn?.agentId ?? groupAgents[0] ?? null;
      const speakerIdx = Math.max(0, groupAgents.indexOf(speakerAgentId ?? ''));
      if (groupAgents.length >= 2) {
        return {
          mode: 'group',
          agentIds: groupAgents.slice(0, 4),
          headline: lastTurn ? lastTurn.text : targetGroup.name,
          speakerIndex: speakerIdx,
          speakerAgentId,
          roomId: targetGroup.id,
          roomName: targetGroup.name,
          liveDialogue: recentTurns
        };
      }
    }
  }

  // 2. Real Inline Session Delegation (`type: 'delegation'`) or Recent Handover (`type: 'handover'`)
  if (nodesByTask) {
    let latestCollabNode: { node: EventNode; task: Task; ts: number } | null = null;
    for (const task of tasks) {
      if (task.archived) continue;
      const nodes = nodesByTask[task.id] ?? [];
      for (let i = nodes.length - 1; i >= Math.max(0, nodes.length - 20); i--) {
        const node = nodes[i];
        if (node.type !== 'delegation' && node.type !== 'handover') continue;
        const ts = parseTimeMs(node.createdAt);
        const ageWindow = task.status === 'running' ? 180_000 : 45_000;
        if (now - ts > ageWindow) continue;
        if (!latestCollabNode || ts > latestCollabNode.ts) {
          latestCollabNode = { node, task, ts };
        }
      }
    }
    if (latestCollabNode) {
      const { node, task } = latestCollabNode;
      const multiTargets = Array.isArray(node.meta?.targetAgents)
        ? (node.meta.targetAgents as unknown[]).filter(
            (x): x is string => typeof x === 'string' && Boolean(x)
          )
        : [];
      const metaTarget =
        (typeof node.meta?.targetAgentId === 'string' && node.meta.targetAgentId) ||
        (typeof node.meta?.delegateAgentId === 'string' && node.meta.delegateAgentId) ||
        multiTargets[0] ||
        null;
      const fromId =
        node.type === 'handover'
          ? typeof node.meta?.fromAgentId === 'string'
            ? node.meta.fromAgentId
            : node.agentId
          : task.activeAgentId;
      if (node.type === 'delegation' && multiTargets.length >= 2 && fromId) {
        const unique = [fromId, ...multiTargets.filter((id) => id !== fromId)].slice(0, 4);
        if (unique.length >= 3) {
          return {
            mode: 'collab',
            agentIds: unique,
            headline: summarizePreview(node.title || node.content, 56) || task.title,
            speakerIndex: 0,
            fromAgentId: fromId,
            toAgentId: unique[1]
          };
        }
      }
      const toId =
        node.type === 'handover'
          ? metaTarget || task.activeAgentId
          : metaTarget || (node.agentId !== fromId ? node.agentId : null);
      if (fromId && toId && fromId !== toId) {
        return {
          mode: node.type === 'handover' ? 'handoff' : 'relay',
          agentIds: [fromId, toId],
          headline: summarizePreview(node.title || node.content, 56) || task.title,
          speakerIndex: 0,
          fromAgentId: fromId,
          toAgentId: toId
        };
      }
    }
  }

  // 3. Active Collaborative Sub-Topics running alongside parent
  const activeSubTopics = tasks.filter(
    (t) =>
      !t.archived &&
      Boolean(t.parentTaskId) &&
      (t.status === 'running' || t.status === 'review')
  );
  if (activeSubTopics.length >= 2) {
    const parent = tasks.find((t) => t.id === activeSubTopics[0].parentTaskId);
    if (parent) {
      const unique = [
        parent.activeAgentId,
        ...activeSubTopics.map((t) => t.activeAgentId).filter((id) => id !== parent.activeAgentId)
      ];
      const deduped = Array.from(new Set(unique)).slice(0, 4);
      if (deduped.length >= 2) {
        return {
          mode: deduped.length >= 3 ? 'collab' : 'relay',
          agentIds: deduped,
          headline: activeSubTopics[0].title,
          speakerIndex: 0,
          fromAgentId: parent.activeAgentId,
          toAgentId: deduped[1]
        };
      }
    }
  } else if (activeSubTopics.length === 1) {
    const sub = activeSubTopics[0];
    const parent = tasks.find((t) => t.id === sub.parentTaskId);
    if (parent && parent.activeAgentId !== sub.activeAgentId) {
      return {
        mode: sub.status === 'running' ? 'relay' : 'handoff',
        agentIds: [parent.activeAgentId, sub.activeAgentId],
        headline: sub.title,
        speakerIndex: 0,
        fromAgentId: parent.activeAgentId,
        toAgentId: sub.activeAgentId
      };
    }
  }

  // 4. Multi-Agent Parallel Execution
  const runningSnapshots = snapshots.filter(
    (s) => s.mood === 'working' || s.mood === 'thinking' || s.mood === 'approval'
  );
  if (runningSnapshots.length >= 3) {
    return {
      mode: runningSnapshots.length >= 4 ? 'group' : 'collab',
      agentIds: runningSnapshots.slice(0, 4).map((s) => s.agentId),
      headline: runningSnapshots[0]?.activeTaskTitle ?? '',
      speakerIndex: 0,
      speakerAgentId: runningSnapshots[0]?.agentId ?? null
    };
  }
  if (runningSnapshots.length === 2) {
    return {
      mode: 'collab',
      agentIds: runningSnapshots.map((s) => s.agentId),
      headline: runningSnapshots[0]?.activeTaskTitle ?? '',
      speakerIndex: 0,
      fromAgentId: runningSnapshots[0]?.agentId ?? null,
      toAgentId: runningSnapshots[1]?.agentId ?? null
    };
  }

  return {
    mode: 'none',
    agentIds: [],
    headline: '',
    speakerIndex: 0
  };
}
