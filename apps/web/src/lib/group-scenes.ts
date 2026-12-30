import type { GroupRoundMode } from '@phasor/protocol';

export type GroupScenePresetId = 'free_chat' | 'tech_review' | 'brainstorm' | 'game_pk';

export interface GroupScenePreset {
  id: GroupScenePresetId;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
  recommendedRoundMode: GroupRoundMode;
  systemPromptZh: string;
  systemPromptEn: string;
  memberRolesZh: string[];
  memberRolesEn: string[];
}

export const GROUP_SCENE_PRESETS: ReadonlyArray<GroupScenePreset> = [
  {
    id: 'free_chat',
    labelZh: '自由同事群',
    labelEn: 'Casual Team',
    descZh: '自然闲聊、随时求助与自由碰撞',
    descEn: 'Relaxed peer chat, quick help, and open banter',
    recommendedRoundMode: 'parallel_burst',
    systemPromptZh: '',
    systemPromptEn: '',
    memberRolesZh: [],
    memberRolesEn: []
  },
  {
    id: 'tech_review',
    labelZh: '技术评审局',
    labelEn: 'Tech Review',
    descZh: '架构主攻 + 红队挑刺 + 工程落地 + 拍板收口',
    descEn: 'Architect + red-team critic + pragmatic builder + closer',
    recommendedRoundMode: 'rolling_roundtable',
    systemPromptZh:
      '本群为技术方案评审局：发言直指核心权衡与边界漏洞，鼓励有理有据地唱反调，不要客套附和，最后收敛为可落地共识。',
    systemPromptEn:
      'Tech review room: focus on trade-offs, edge cases, and concrete risks. Push back constructively rather than agreeing politely, and converge on actionable decisions.',
    memberRolesZh: [
      '架构主攻 · 提主方案与核心权衡',
      '红队挑刺 · 专找边界漏洞与反例',
      '工程落地 · 盯复杂度与可维护性',
      '性能安全 · 关注并发、限流与风险',
      '拍板收口 · 收敛分歧定行动项'
    ],
    memberRolesEn: [
      'Lead Architect · core design & trade-offs',
      'Red-Team Critic · edge cases & counterexamples',
      'Pragmatic Builder · simplicity & maintainability',
      'Perf & Security · concurrency & risk audit',
      'Closer · synthesize & call decisions'
    ]
  },
  {
    id: 'brainstorm',
    labelZh: '创意脑暴局',
    labelEn: 'Brainstorm',
    descZh: '激进破局 + 体验直觉 + 务实校验 + 聚焦收敛',
    descEn: 'Bold ideas + UX intuition + reality check + synthesis',
    recommendedRoundMode: 'rolling_roundtable',
    systemPromptZh:
      '本群为产品与创意脑暴局：优先发散有惊喜感的新点子，同时兼顾用户体验与落地成本，每棒给增量灵感不要重复别人说过的话。',
    systemPromptEn:
      'Product & creative brainstorm room: pitch fresh high-upside ideas, challenge UX assumptions, reality-check scope, and add new angles without repeating peers.',
    memberRolesZh: [
      '激进破局 · 提非常规高上限点子',
      '体验直觉 · 盯第一眼爽点与交互流畅度',
      '务实校验 · 算成本、排优先级与砍冗余',
      '跨界联想 · 引入其他领域妙招启发',
      '聚焦收敛 · 挑出 Top 2 方案定方向'
    ],
    memberRolesEn: [
      'Bold Ideator · unconventional high-upside bets',
      'UX Advocate · first-impression polish & delight',
      'Reality Checker · scope, cost & prioritization',
      'Lateral Thinker · cross-domain analogies',
      'Synthesizer · narrow down to top 2 bets'
    ]
  },
  {
    id: 'game_pk',
    labelZh: '游戏 / PK 局',
    labelEn: 'Game & PK',
    descZh: '毒舌挑刺 + 冷静推演 + 脑洞奇袭 + 气氛裁判',
    descEn: 'Sharp critic + calm logician + wildcard + lively host',
    recommendedRoundMode: 'rolling_roundtable',
    systemPromptZh:
      '本群为高能逻辑 PK 与解密游戏局：短句快节奏、有胜负欲、敢当场揪错反杀，该认罚就爽快认罚，气氛轻松有梗。',
    systemPromptEn:
      'High-energy logic PK and puzzle room: snappy short turns, sharp fact-checking, playful banter, own mistakes cleanly, and keep the energy lively.',
    memberRolesZh: [
      '毒舌挑刺 · 专抓推理漏洞毫不留情',
      '冷静推演 · 步步验证、零漏洞解题',
      '脑洞奇袭 · 反直觉破局与刁钻出题',
      '气氛裁判 · 点评高光、活跃节奏与收口',
      '极限找茬 · 专攻反例与边界陷阱'
    ],
    memberRolesEn: [
      'Sharp Critic · spot logic flaws ruthlessly',
      'Calm Logician · airtight step-by-step verification',
      'Wildcard · lateral leaps & tricky puzzles',
      'Lively Host · hype highlights & wrap rounds',
      'Edge-Case Hunter · counterexamples & traps'
    ]
  }
];

export const GROUP_QUICK_ROLE_TAGS: ReadonlyArray<{ zh: string; en: string }> = [
  { zh: '架构主攻 · 提主方案与核心权衡', en: 'Lead Architect · design & trade-offs' },
  { zh: '红队挑刺 · 专找边界漏洞与反例', en: 'Red-Team Critic · flaws & edge cases' },
  { zh: '工程落地 · 盯复杂度与可维护性', en: 'Pragmatic Builder · execution & clarity' },
  { zh: '用户体验 · 盯交互直觉与质感', en: 'UX Advocate · polish & usability' },
  { zh: '拍板收口 · 总结共识定下一步', en: 'Closer · synthesize & decide' },
  { zh: '脑洞破局 · 提非常规高上限思路', en: 'Wildcard · bold unconventional takes' }
];

const ALL_PRESET_ROLE_SET = new Set(
  GROUP_SCENE_PRESETS.flatMap((p) => [...p.memberRolesZh, ...p.memberRolesEn])
);

export function getGroupScenePreset(id: GroupScenePresetId): GroupScenePreset {
  return GROUP_SCENE_PRESETS.find((p) => p.id === id) ?? GROUP_SCENE_PRESETS[0];
}

/**
 * Applies a scene preset's complementary role summaries to a member roster.
 * Preserves any hand-written custom roles unless `forceOverwrite` is true.
 */
export function applyGroupSceneRoles<T extends { roleSummary: string }>(
  presetId: GroupScenePresetId,
  members: ReadonlyArray<T>,
  locale: 'zh' | 'en',
  forceOverwrite = false
): T[] {
  const preset = getGroupScenePreset(presetId);
  const roles = locale === 'zh' ? preset.memberRolesZh : preset.memberRolesEn;
  return members.map((m, idx) => {
    const trimmed = m.roleSummary.trim();
    const isAutoRole = !trimmed || ALL_PRESET_ROLE_SET.has(trimmed);
    if (!forceOverwrite && !isAutoRole) return m;
    if (roles.length === 0) {
      return isAutoRole ? { ...m, roleSummary: '' } : m;
    }
    return { ...m, roleSummary: roles[idx % roles.length] };
  });
}
