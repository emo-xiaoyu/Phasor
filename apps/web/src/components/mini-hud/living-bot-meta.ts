import type {
  AgentDetection,
  ApprovalRequest,
  BotStateSnapshot,
  EventNode,
  MiniHudBotMood,
  MiniHudCollabMode,
  MiniHudFormFactor,
  MiniHudSettings,
  QuotaProfile,
  Run,
  Task,
  UserQuestionRequest
} from '@phasor/protocol';

export interface LivingBotSpec {
  id: string;
  name: string;
  accent: string;
  roleZh: string;
  roleEn: string;
  actionsZh: Record<MiniHudBotMood, string>;
  actionsEn: Record<MiniHudBotMood, string>;
}

export const LIVING_BOT_CATALOG: readonly LivingBotSpec[] = [
  {
    id: 'claude',
    name: 'Claude',
    accent: '#DA7758',
    roleZh: 'Clawd 珊瑚钳蟹',
    roleEn: 'Clawd Coral Critter',
    actionsZh: {
      idle: 'Claude 星芒',
      working: '蟹钳横行敲',
      thinking: '左钳托腮想',
      approval: '双钳高举招',
      done: '剪刀手欢呼',
      error: '四脚朝天抖',
      sleeping: '缩钳方块团',
      playful: '螃蟹横滑步'
    },
    actionsEn: {
      idle: 'Claude Starburst',
      working: 'Claw Scuttle',
      thinking: 'Chin-Rest Think',
      approval: 'Dual Claw Wave',
      done: 'Victory Snap',
      error: 'Flip Kick Error',
      sleeping: 'Tucked Nap',
      playful: 'Crab Moonwalk'
    }
  },
  {
    id: 'codex',
    name: 'Codex',
    accent: '#10A37F',
    roleZh: '无脚翡翠六瓣花核',
    roleEn: 'Emerald Hex-Bloom',
    actionsZh: {
      idle: 'OpenAI 六环',
      working: '花核陀螺旋',
      thinking: '花瓣呼吸绽',
      approval: '翡翠雷达脉冲',
      done: '六瓣星绽放',
      error: '卡齿逆转抖',
      sleeping: '合拢低悬眠',
      playful: '竹蜻蜓起飞'
    },
    actionsEn: {
      idle: 'OpenAI Knot',
      working: 'Turbine Spin',
      thinking: 'Petal Pulse',
      approval: 'Radar Ping',
      done: 'Hex Bloom Burst',
      error: 'Stutter Jam',
      sleeping: 'Low Hover Nap',
      playful: 'Propeller Lift'
    }
  },
  {
    id: 'dsh',
    name: 'DeepSeek',
    accent: '#4D6BFE',
    roleZh: '蓝发女仆鲸鱼娘',
    roleEn: 'DeepSeek Whale-Girl',
    actionsZh: {
      idle: 'DeepSeek 蓝鲸',
      working: '晃鳍打工',
      thinking: '碳基无语眼',
      approval: '扬鳍求审',
      done: '抱鲸摸鱼',
      error: '耷鳍哭哭忙',
      sleeping: '枕鲸打盹',
      playful: '晃触须撒娇'
    },
    actionsEn: {
      idle: 'DeepSeek Whale',
      working: 'Fin-Flutter Work',
      thinking: 'Deadpan CoT',
      approval: 'Alert Fin Wave',
      done: 'Whale Plushie Hug',
      error: 'Server Busy Droop',
      sleeping: 'Whale Pillow Nap',
      playful: 'Heart Bounce'
    }
  },
  {
    id: 'antigravity',
    name: 'Antigravity',
    accent: '#3186FF',
    roleZh: 'Google 四色失重翼',
    roleEn: 'Zero-G Rainbow Wing',
    actionsZh: {
      idle: '四色失重弧',
      working: '反重力推环',
      thinking: '失重慢倾飘',
      approval: '牵引光束升',
      done: '四色极光爆',
      error: '失重乱滚红',
      sleeping: '低能悬浮眠',
      playful: '零重力倒立'
    },
    actionsEn: {
      idle: 'Zero-G Arch',
      working: 'Pulse Levitation',
      thinking: 'Zero-G Drift',
      approval: 'Tractor Beam',
      done: 'Aurora Burst',
      error: 'Zero-G Tumble',
      sleeping: 'Standby Hover',
      playful: 'Inverted Float'
    }
  },
  {
    id: 'gemini',
    name: 'Gemini',
    accent: '#3186FF',
    roleZh: 'Google 四色双子星',
    roleEn: 'Twin-Spark Starling',
    actionsZh: {
      idle: '四色双子星',
      working: '双星绕轨转',
      thinking: '星芒摇摆校',
      approval: '超新星强闪',
      done: '三星连珠冠',
      error: '双星失相坠',
      sleeping: '伴星依偎眠',
      playful: '∞字穿花舞'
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
    id: 'codebuddy',
    name: 'CodeBuddy',
    accent: '#6C4DFF',
    roleZh: '紫青赛博猫',
    roleEn: 'Cyber-Cat',
    actionsZh: {
      idle: 'CodeBuddy 猫',
      working: '猫爪狂敲尾',
      thinking: '歪头猫耳听',
      approval: '直尾拍拍喊',
      done: '咪眼甩尾乐',
      error: '受惊炸毛抖',
      sleeping: '盘尾猫咪团',
      playful: '转圈追猫尾'
    },
    actionsEn: {
      idle: 'CodeBuddy Mark',
      working: 'Paw-Tap Tail',
      thinking: 'Curious Tilt',
      approval: 'Alert Tail',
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
    roleZh: '翡翠办公猫',
    roleEn: 'Emerald Office Cat',
    actionsZh: {
      idle: 'WorkBuddy 猫',
      working: '批阅盖绿章',
      thinking: '审阅扫文档',
      approval: '摇铃日程催',
      done: '下班撒绿花',
      error: '冒气卡工位',
      sleeping: '工位午休团',
      playful: '猫爪击掌赞'
    },
    actionsEn: {
      idle: 'WorkBuddy Mark',
      working: 'Checkmark Stamp',
      thinking: 'Doc Scan',
      approval: 'Desk Bell Alert',
      done: 'Green Check',
      error: 'Desk Glitch',
      sleeping: 'Desk Nap Loaf',
      playful: 'Paw High-Five'
    }
  },
  {
    id: 'grok',
    name: 'Grok',
    accent: '#18181B',
    roleZh: 'xAI 蚀环黑曜球',
    roleEn: 'Eclipse Ring Orb',
    actionsZh: {
      idle: 'xAI 黑洞环',
      working: '星环光刃旋',
      thinking: '引力透镜摆',
      approval: '星环金芒警',
      done: '日食贝利珠',
      error: '星环错位闪',
      sleeping: '月食平环眠',
      playful: '星环呼啦圈'
    },
    actionsEn: {
      idle: 'xAI Slash',
      working: 'Kinetic Ring',
      thinking: 'Gravity Sway',
      approval: 'Amber Ring Alert',
      done: 'Diamond Eclipse',
      error: 'Ring Glitch',
      sleeping: 'Flat Eclipse',
      playful: 'Cosmic Hula'
    }
  },
  {
    id: 'opencode',
    name: 'OpenCode',
    accent: '#27272A',
    roleZh: '机械掀盖终端机',
    roleEn: 'Mechanical Terminal Bot',
    actionsZh: {
      idle: 'OpenCode 框',
      working: '掀盖吐绿码',
      thinking: '微掀盖闪标',
      approval: '弹盖 [Y/n]',
      done: '脱帽笑脸屏',
      error: '掀盖红屏抖',
      sleeping: '合盖呼吸灯',
      playful: '打字机回车'
    },
    actionsEn: {
      idle: 'OpenCode Frame',
      working: 'Lid Pop & Code',
      thinking: 'Prompt Blink',
      approval: 'Lid [Y/n] Alert',
      done: 'Hat-Tip Smile',
      error: 'Red Screen Shake',
      sleeping: 'Closed Lid Nap',
      playful: 'Carriage Return'
    }
  },
  {
    id: 'pi',
    name: 'Pi',
    accent: '#18181B',
    roleZh: '双足 π 行走机',
    roleEn: 'Bipedal Pi Walker',
    actionsZh: {
      idle: 'Pi 几何块',
      working: '双足大步跑',
      thinking: '单腿金鸡立',
      approval: '高抬腿跺脚',
      done: '踢踏劈叉跳',
      error: '绊脚踉跄抖',
      sleeping: '蹲坐缩腿眠',
      playful: '倒立蹬双腿'
    },
    actionsEn: {
      idle: 'Pi Block',
      working: 'Brisk March',
      thinking: 'One-Leg Balance',
      approval: 'High-Step Alert',
      done: 'Heel-Click Split',
      error: 'Stumble Shake',
      sleeping: 'Tucked Crouch',
      playful: 'Handstand Kick'
    }
  },
  {
    id: 'omp',
    name: 'Oh My Pi',
    accent: '#9362F4',
    roleZh: '霓虹双足 π 疾速机',
    roleEn: 'Neon Turbo Pi',
    actionsZh: {
      idle: 'Oh My Pi',
      working: '霓虹音速冲',
      thinking: '霓虹充能晃',
      approval: '霓虹连跳闪',
      done: '滑步霓虹星',
      error: '过载霓虹闪',
      sleeping: '暗紫节能眠',
      playful: '炫酷后空翻'
    },
    actionsEn: {
      idle: 'Oh My Pi',
      working: 'Neon Turbo Sprint',
      thinking: 'Neon Charge',
      approval: 'Neon Leap Alert',
      done: 'Star Skid Stop',
      error: 'Overload Glitch',
      sleeping: 'Dim Violet Nap',
      playful: 'Neon Backflip'
    }
  },
  {
    id: 'kimi',
    name: 'Kimi',
    accent: '#1783FF',
    roleZh: '月之暗面蓝月豆灵',
    roleEn: 'Blue Moon Sprite',
    actionsZh: {
      idle: 'Kimi 蓝月点',
      working: '蓝月绕轨充',
      thinking: '颠抛蓝月玩',
      approval: '蓝月铃脉冲',
      done: '蓝月星芒冠',
      error: '蓝月脱轨晃',
      sleeping: '抱月小夜灯',
      playful: '头顶颠蓝球'
    },
    actionsEn: {
      idle: 'Kimi Mark',
      working: 'Moon-Dot Orbit',
      thinking: 'Moon Juggle',
      approval: 'Blue Bell Ping',
      done: 'Starlight Crown',
      error: 'Off-Orbit Wobble',
      sleeping: 'Moon Nightlight',
      playful: 'Head Bounce'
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
    accent: '#0EA5E9',
    roleZh: '自定义 ACP 光核',
    roleEn: 'Custom ACP Core',
    actionsZh: {
      idle: label,
      working: '光核脉冲运行',
      thinking: '相位校准思考',
      approval: '光环脉冲求审',
      done: '棱镜星绽放',
      error: '相位失锁抖动',
      sleeping: '低功耗休眠',
      playful: '相量空翻'
    },
    actionsEn: {
      idle: label,
      working: 'Core Pulse',
      thinking: 'Phase Drift',
      approval: 'Halo Alert',
      done: 'Prism Burst',
      error: 'Phase Fault',
      sleeping: 'Low-Power Nap',
      playful: 'Phasor Flip'
    }
  };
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
    descZh: '经典极窄侧边/横排胶囊条，灵动 Bot 队列 + 环形额度一目了然',
    descEn: 'Slim floating pill bar with living bot queue and quota rings',
    defaultEdge: 'right'
  },
  {
    id: 'dynamic-island',
    category: 'classic',
    nameZh: '顶部灵动岛',
    nameEn: 'Dynamic Island',
    descZh: '吸顶横条微药丸，左右排开活跃 Bot，实时滚动播报状态与群聊发言',
    descEn: 'Top-docked slim pill with live agent ticker and instant alerts',
    defaultEdge: 'top'
  },
  {
    id: 'desk-pet-strip',
    category: 'desktop',
    nameZh: '任务栏桌宠',
    nameEn: 'Desk Pet Strip',
    descZh: '无外框透明底座，一排小灵直接坐在任务栏上方陪你写代码与串门',
    descEn: 'Borderless living mascots perched right above your taskbar',
    defaultEdge: 'bottom'
  },
  {
    id: 'magnetic-dial',
    category: 'desktop',
    nameZh: '磁吸半圆星盘',
    nameEn: 'Magnetic Dial',
    descZh: '贴边吸附的瓷白半圆转盘，Bot 沿精密弧线表盘零重叠排布',
    descEn: 'Half-moon magnetic dial with agents arranged along a precision arc',
    defaultEdge: 'right'
  },
  {
    id: 'orbit-cluster',
    category: 'desktop',
    nameZh: '协作引力星群',
    nameEn: 'Orbit Cluster',
    descZh: '主协调 Agent 居中、协作伙伴沿相量轨道环绕，实时亮起委派与子主题光纤',
    descEn: 'Coordinator core with collaborating partner bots orbiting along optical rings',
    defaultEdge: 'right'
  },
  {
    id: 'mercury-drop',
    category: 'experimental',
    nameZh: '液态水银珠',
    nameEn: 'Liquid Mercury Drop',
    descZh: 'SVG 液态融球动效，闲置聚为一颗液态珠、悬停或协作时丝滑分裂',
    descEn: 'Gooey metaball drop that splits fluidly into individual agent orbs',
    defaultEdge: 'right'
  },
  {
    id: 'fanned-deck',
    category: 'experimental',
    nameZh: '探头折扇扑克',
    nameEn: 'Fanned Card Deck',
    descZh: '叠放的精致瓷卡堆，悬停优雅展开为折扇牌面，单点轻预览会话',
    descEn: 'Stacked mini cards that fan out into an interactive arc on hover',
    defaultEdge: 'bottom'
  },
  {
    id: 'flip-placard',
    category: 'experimental',
    nameZh: '微缩翻页桌牌',
    nameEn: 'Split-Flap Placard',
    descZh: '复古机械翻页牌风格，清晰播报当前活跃 Agent 动作、发言与剩余额度',
    descEn: 'Mechanical split-flap board announcing live agent status and quota',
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

  // Collect approvals & HITL questions per agent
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

  // Group all runs by agentId
  const runsByAgent = new Map<string, Array<{ run: Run; task: Task | undefined }>>();
  for (const [taskId, runs] of Object.entries(input.runsByTask)) {
    const task = taskMap.get(taskId);
    for (const run of runs) {
      const list = runsByAgent.get(run.agentId) ?? [];
      list.push({ run, task });
      runsByAgent.set(run.agentId, list);
    }
  }

  // Also inspect active tasks even if runsByTask hasn't been hydrated yet
  const tasksByAgent = new Map<string, Task[]>();
  for (const task of input.tasks) {
    const list = tasksByAgent.get(task.activeAgentId) ?? [];
    list.push(task);
    tasksByAgent.set(task.activeAgentId, list);
  }

  // Quota lookup per agent (prefer default or first profile with primary window)
  const quotaByAgent = new Map<string, QuotaProfile>();
  for (const qp of input.quotas) {
    const prev = quotaByAgent.get(qp.agentId);
    if (!prev || (!prev.isDefault && qp.isDefault)) {
      quotaByAgent.set(qp.agentId, qp);
    }
  }

  // Determine candidate agent IDs according to user configuration + active runs
  const pinned = input.settings.visibleAgents.length > 0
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
    const agentRuns = (runsByAgent.get(agentId) ?? []).slice().sort(
      (a, b) => parseTimeMs(b.run.startedAt) - parseTimeMs(a.run.startedAt)
    );
    const runningRuns = agentRuns.filter((e) => e.run.status === 'running');
    const latestEntry = runningRuns[0] ?? agentRuns[0] ?? null;
    const agentTasks = (tasksByAgent.get(agentId) ?? []).slice().sort(
      (a, b) => parseTimeMs(b.updatedAt) - parseTimeMs(a.updatedAt)
    );
    const activeTask = latestEntry?.task ?? agentTasks[0] ?? null;
    const latestNodes = activeTask ? (input.nodesByTask[activeTask.id] ?? []) : [];
    const lastNode = latestNodes.length > 0 ? latestNodes[latestNodes.length - 1] : null;

    // Count live subagent nodes on active task
    let subagentCount = 0;
    if (runningRuns.length > 0 && latestNodes.length > 0) {
      const activeRunIds = new Set(runningRuns.map((e) => e.run.id));
      const subagentIds = new Set<string>();
      for (const node of latestNodes) {
        if (!activeRunIds.has(node.runId)) continue;
        if (node.meta?.stepType === 'subagent' || node.meta?.parentToolUseId) {
          subagentIds.add(String(node.meta.parentToolUseId || node.id));
        }
      }
      subagentCount = subagentIds.size;
    }

    // Resolve mood by strict priority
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
    } else if (latestEntry?.run.status === 'failed' || latestEntry?.run.status === 'rate_limited') {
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

    // Quota percentage extraction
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
      liveWin?.label ??
      (quotaPercentUsed !== null ? `${100 - quotaPercentUsed}%` : null);

    const secondaryWin = det?.quotaWindowSecondary ?? qp?.balanceInfo?.quotaWindowSecondary ?? null;
    const quotaSecondaryPercentUsed =
      secondaryWin && typeof secondaryWin.usedPercent === 'number'
        ? Math.max(0, Math.min(100, Math.round(secondaryWin.usedPercent)))
        : qp && typeof qp.windowWeeklyRemainingPercent === 'number'
          ? Math.max(0, Math.min(100, Math.round(100 - qp.windowWeeklyRemainingPercent)))
          : null;

    const accountLabel = det?.activeAccountLabel ?? qp?.accountEmail ?? qp?.planLabel ?? null;

    // Build full selectable session/task list for this agent (non-archived, running & pending first)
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
          .find((n) => n.type === 'message' || n.type === 'tool_call' || n.type === 'thought' || n.type === 'status');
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
          previewText: summarizePreview(latestMsgNode?.content || latestMsgNode?.title || t.description)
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

    // Count active collaborative sub-topics under any parent task coordinated by this agent
    const ownTaskIds = new Set(agentTasks.filter((t) => !t.archived).map((t) => t.id));
    const activeSubTopicCount = input.tasks.filter(
      (t) =>
        !t.archived &&
        Boolean(t.parentTaskId) &&
        ownTaskIds.has(t.parentTaskId!) &&
        (t.status === 'running' || t.status === 'review')
    ).length;

    // Honor idleDisplay preference: show cozy sleeping-bot instead of static logo when idle
    const effectiveMood: MiniHudBotMood =
      mood === 'idle' && input.settings.idleDisplay === 'sleeping-bot' ? 'sleeping' : mood;

    return {
      agentId,
      spec,
      mood: effectiveMood,
      installed: Boolean(det?.available),
      authenticated: det?.authStatus === 'ready',
      customSvg: det?.iconSvg ?? null,
      activeTaskId: pendingApproval?.taskId ?? pendingQuestion?.taskId ?? sessions[0]?.taskId ?? activeTask?.id ?? null,
      activeTaskTitle: sessions[0]?.title ?? activeTask?.title ?? null,
      activeModel: latestEntry?.run.model ?? activeTask?.activeModel ?? det?.defaultModel ?? null,
      activityText,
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
        case 'approval': return 6;
        case 'error': return 5;
        case 'working': return 4;
        case 'thinking': return 3;
        case 'done': return 2;
        case 'playful': return 1;
        default: return 0;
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

  // 1. Live Bot Group / Multi-Agent Chatroom (highest interactivity when actively streaming or recent message!)
  const activeGroups = (botState?.groups ?? []).filter((g) => !g.archived && g.memberBotIds.length >= 2);
  if (activeGroups.length > 0 && botState) {
    const groupMsgs = (botState.messages ?? []).filter((m) => m.channelKind === 'group');
    const latestGroupMsg = groupMsgs.length > 0 ? groupMsgs[groupMsgs.length - 1] : null;
    const isLiveGroup =
      Boolean(latestGroupMsg?.streaming) ||
      Boolean(botState.status?.busy && latestGroupMsg) ||
      (latestGroupMsg && now - parseTimeMs((latestGroupMsg as { createdAt?: string }).createdAt) <= 45_000);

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
          const prof = m.senderBotId ? botState.profiles.find((p) => p.id === m.senderBotId) : null;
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
      const metaTarget =
        (typeof node.meta?.targetAgentId === 'string' && node.meta.targetAgentId) ||
        (typeof node.meta?.delegateAgentId === 'string' && node.meta.delegateAgentId) ||
        (Array.isArray(node.meta?.targetAgents) && typeof node.meta.targetAgents[0] === 'string'
          ? (node.meta.targetAgents[0] as string)
          : null);
      const fromId =
        node.type === 'handover'
          ? (typeof node.meta?.fromAgentId === 'string' ? node.meta.fromAgentId : node.agentId)
          : task.activeAgentId;
      const toId =
        node.type === 'handover'
          ? (metaTarget || task.activeAgentId)
          : (metaTarget || (node.agentId !== fromId ? node.agentId : null));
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

  // 3. Active Collaborative Sub-Topic running alongside parent
  const activeSubTopic = tasks.find(
    (t) => !t.archived && Boolean(t.parentTaskId) && (t.status === 'running' || t.status === 'review')
  );
  if (activeSubTopic) {
    const parent = tasks.find((t) => t.id === activeSubTopic.parentTaskId);
    if (parent && parent.activeAgentId !== activeSubTopic.activeAgentId) {
      return {
        mode: activeSubTopic.status === 'running' ? 'relay' : 'handoff',
        agentIds: [parent.activeAgentId, activeSubTopic.activeAgentId],
        headline: activeSubTopic.title,
        speakerIndex: 0,
        fromAgentId: parent.activeAgentId,
        toAgentId: activeSubTopic.activeAgentId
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
