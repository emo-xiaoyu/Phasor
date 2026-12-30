import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  allocateRecencyWeightedBudgets,
  appendBotGroupMemoryBullet,
  buildGroupContextWindow,
  buildGroupSharedStateBoard,
  buildGroupTurnRoleInstructions,
  decideNextGroupFloorSpeaker,
  deriveSmartConversationTitle,
  extractAttachmentRefsFromText,
  extractFloorDirective,
  extractReactionDirectives,
  formatGroupContextWindowSections,
  getGroupDepthMaxFollowUps,
  type GroupContextTimelineItem,
  type GroupParticipantSpec,
  isExplicitParallelWorkSplit,
  isPrimaryHostedGroupActivity,
  isSimpleGroupGreeting,
  looksLikeNaturalUserHandoff,
  parseGroupMentions,
  planGroupCrossTalkWaves,
  planGroupTurnWaves,
  readBotGroupMemory,
  reorderRemainingWavesByMentions,
  resolveEnrichedGroupReplyQuote,
  resolveNextGroupReadCursor,
  searchGroupTimelineHistory,
  summarizeGroupMessageForContext,
  toggleMessageReaction,
  wantsEveryoneIndependentOutput,
  writeBotGroupMemory
} from '../index.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-grp-planner-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const SAMPLE_MEMBERS: GroupParticipantSpec[] = [
  {
    id: 'm-claude',
    name: '架构师老王',
    handle: 'arch-wang',
    agentId: 'claude',
    roleSummary: '架构与领域建模'
  },
  {
    id: 'm-codex',
    name: 'Codex 后端',
    handle: 'codex-dev',
    agentId: 'codex',
    roleSummary: '后端接口与状态机'
  },
  {
    id: 'm-gemini',
    name: '前端小玉',
    handle: 'xiaoyu',
    agentId: 'gemini',
    roleSummary: 'React 前端组件与动画交互'
  }
];

describe('Group Chat Turn Planner & Shared Utilities', () => {
  it('parses @everyone, CJK names, @handles, and unique engine aliases cleanly', () => {
    expect(parseGroupMentions('@全员 大家看看这个方案', SAMPLE_MEMBERS)).toEqual({
      mentionedIds: ['m-claude', 'm-codex', 'm-gemini'],
      everyone: true
    });

    expect(parseGroupMentions('请 @架构师老王 和 @codex 看下数据库事务', SAMPLE_MEMBERS)).toEqual({
      mentionedIds: ['m-claude', 'm-codex'],
      everyone: false
    });

    expect(parseGroupMentions('@xiaoyu 这个弹窗动效顺滑吗？', SAMPLE_MEMBERS)).toEqual({
      mentionedIds: ['m-gemini'],
      everyone: false
    });
  });

  it('schedules every member in rolling roundtable waves when unmentioned and rotates first speaker', () => {
    const round1 = planGroupTurnWaves({
      members: SAMPLE_MEMBERS,
      userText: '我们接下来怎么优化启动性能？',
      mentionedIds: [],
      everyone: false,
      policy: 'roundtable',
      roundMode: 'rolling_roundtable',
      banterMode: 'all_chime_in',
      rotationCursor: 0
    });

    expect(round1.waves).toHaveLength(3);
    expect(round1.waves.map((w) => w[0].memberId)).toEqual(['m-claude', 'm-codex', 'm-gemini']);
    expect(round1.waves.every((w) => w[0].turnRole === 'roundtable')).toBe(true);
    expect(round1.nextRotationCursor).toBe(1);

    const round2 = planGroupTurnWaves({
      members: SAMPLE_MEMBERS,
      userText: '那缓存失效怎么处理？',
      mentionedIds: [],
      everyone: false,
      policy: 'roundtable',
      roundMode: 'rolling_roundtable',
      banterMode: 'all_chime_in',
      rotationCursor: round1.nextRotationCursor
    });

    expect(round2.waves.map((w) => w[0].memberId)).toEqual(['m-codex', 'm-gemini', 'm-claude']);
    expect(round2.nextRotationCursor).toBe(2);
  });

  it('defaults to parallel_burst for unmentioned messages and smart_pick for @mention banter', () => {
    const fourMembers: GroupParticipantSpec[] = [
      ...SAMPLE_MEMBERS,
      { id: 'm-qa', name: '测试捉虫', handle: 'qa', agentId: 'antigravity', roleSummary: '自动化单测' }
    ];

    const unmentioned = planGroupTurnWaves({
      members: fourMembers,
      userText: '各自给一个方案',
      mentionedIds: [],
      everyone: false
    });
    expect(unmentioned.waves).toHaveLength(1);
    expect(unmentioned.waves[0]).toHaveLength(4);

    const mentioned = planGroupTurnWaves({
      members: fourMembers,
      userText: '@arch-wang 看看 React 单测方案',
      mentionedIds: ['m-claude'],
      everyone: false
    });
    expect(mentioned.primaryMemberIds).toEqual(['m-claude']);
    expect(mentioned.banterMemberIds).toHaveLength(2);
  });

  it('schedules parallel_burst in a single wave when configured', () => {
    const plan = planGroupTurnWaves({
      members: SAMPLE_MEMBERS,
      userText: '各自给一个命名方案',
      mentionedIds: [],
      everyone: false,
      policy: 'roundtable',
      roundMode: 'parallel_burst',
      banterMode: 'all_chime_in',
      rotationCursor: 0
    });

    expect(plan.waves).toHaveLength(1);
    expect(plan.waves[0].map((s) => s.memberId)).toEqual(['m-claude', 'm-codex', 'm-gemini']);
  });

  it('schedules @mentioned member as Primary first, then all remaining members in Banter waves', () => {
    const plan = planGroupTurnWaves({
      members: SAMPLE_MEMBERS,
      userText: '@codex-dev 这个重连状态机有没有死锁风险？',
      mentionedIds: ['m-codex'],
      everyone: false,
      policy: 'roundtable',
      roundMode: 'rolling_roundtable',
      banterMode: 'all_chime_in',
      rotationCursor: 0
    });

    expect(plan.primaryMemberIds).toEqual(['m-codex']);
    expect(plan.banterMemberIds).toEqual(['m-claude', 'm-gemini']);
    expect(plan.waves[0]).toEqual([{ memberId: 'm-codex', turnRole: 'primary' }]);
    const banterSlots = plan.waves.slice(1).flat();
    expect(banterSlots.map((s) => s.memberId)).toEqual(['m-claude', 'm-gemini']);
    expect(banterSlots.every((s) => s.turnRole === 'banter')).toBe(true);
  });

  it('treats quote-reply without explicit @mention as targeted Primary + remaining Banter', () => {
    const plan = planGroupTurnWaves({
      members: SAMPLE_MEMBERS,
      userText: '你说的第二点具体改哪个文件？',
      mentionedIds: [],
      everyone: false,
      quotedMemberId: 'm-gemini',
      policy: 'roundtable',
      roundMode: 'rolling_roundtable',
      banterMode: 'all_chime_in',
      rotationCursor: 0
    });

    expect(plan.primaryMemberIds).toEqual(['m-gemini']);
    expect(plan.waves[0]).toEqual([{ memberId: 'm-gemini', turnRole: 'primary' }]);
    expect(plan.banterMemberIds).toEqual(['m-claude', 'm-codex']);
  });

  it('respects banterMode smart_pick and off', () => {
    const fourMembers: GroupParticipantSpec[] = [
      ...SAMPLE_MEMBERS,
      { id: 'm-qa', name: '测试捉虫', handle: 'qa', agentId: 'antigravity', roleSummary: '自动化单测' }
    ];

    const smart = planGroupTurnWaves({
      members: fourMembers,
      userText: '@arch-wang 我们的 React 组件和单测怎么配合？',
      mentionedIds: ['m-claude'],
      everyone: false,
      policy: 'roundtable',
      banterMode: 'smart_pick',
      rotationCursor: 0
    });
    expect(smart.primaryMemberIds).toEqual(['m-claude']);
    expect(smart.banterMemberIds).toHaveLength(2);
    expect(smart.banterMemberIds).toContain('m-gemini');

    const off = planGroupTurnWaves({
      members: fourMembers,
      userText: '@arch-wang 只你回答即可',
      mentionedIds: ['m-claude'],
      everyone: false,
      policy: 'roundtable',
      banterMode: 'off',
      rotationCursor: 0
    });
    expect(off.waves).toHaveLength(1);
    expect(off.banterMemberIds).toEqual([]);
  });

  it('extracts <phasor-react/> directives and toggles message reactions', () => {
    const parsed = extractReactionDirectives(
      '说得很到位，补充一下超时重试即可！<phasor-react emoji="👍"/> <phasor-react>🎯</phasor-react>'
    );
    expect(parsed.cleanText).toBe('说得很到位，补充一下超时重试即可！');
    expect(parsed.emojis).toEqual(['👍', '🎯']);
    expect(parsed.silent).toBe(false);

    const silentReact = extractReactionDirectives('<phasor-react emoji="🔥"/> <phasor-silent/>');
    expect(silentReact.cleanText).toBe('');
    expect(silentReact.emojis).toEqual(['🔥']);
    expect(silentReact.silent).toBe(true);

    let list = toggleMessageReaction([], { emoji: '👍', actorId: 'm-claude', actorName: '老王' });
    list = toggleMessageReaction(list, { emoji: '👍', actorId: 'user', actorName: 'You' });
    expect(list).toEqual([{ emoji: '👍', actorIds: ['m-claude', 'user'], actorNames: ['老王', 'You'] }]);

    list = toggleMessageReaction(list, { emoji: '👍', actorId: 'user', actorName: 'You' });
    expect(list).toEqual([{ emoji: '👍', actorIds: ['m-claude'], actorNames: ['老王'] }]);
  });

  it('builds anti-repetition roundtable and ambient banter prompts and persists GROUP_MEMORY.md', () => {
    const prompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[1],
      roomName: '核心架构群',
      turnRole: 'banter',
      members: SAMPLE_MEMBERS,
      primaryTargetNames: ['架构师老王'],
      priorRoundReplies: [
        {
          senderName: '架构师老王',
          senderHandle: 'arch-wang',
          content: '建议先把协议层拆成独立 schema 包。',
          turnRole: 'primary'
        }
      ],
      pinnedDecisions: [{ content: '所有协议变更必须同步更新单测', authorName: 'You' }]
    });

    expect(prompt).toContain('Ambient Banter');
    expect(prompt).toContain('架构师老王');
    expect(prompt).toContain('所有协议变更必须同步更新单测');

    const tmp = makeTempDir();
    const initial = readBotGroupMemory(tmp, 'grp-1', '研发群');
    expect(initial).toContain('GROUP_MEMORY');
    appendBotGroupMemoryBullet(tmp, 'grp-1', '统一使用浅色瓷感视觉', '研发群');
    expect(readBotGroupMemory(tmp, 'grp-1')).toContain('- 统一使用浅色瓷感视觉');
    writeBotGroupMemory(tmp, 'grp-1', '# Custom Memory\n- Rule A\n');
    expect(readBotGroupMemory(tmp, 'grp-1')).toContain('Rule A');
  });

  it('plans staggered cross-talk waves after parallel opening and prioritizes peer @mentions', () => {
    const crossTalk = planGroupCrossTalkWaves({
      members: SAMPLE_MEMBERS,
      openingReplies: [
        {
          memberId: 'm-claude',
          senderName: '架构师老王',
          senderHandle: 'arch-wang',
          content: '我投牛肉面！@xiaoyu 你觉得晚上吃火锅怎么样？'
        },
        {
          memberId: 'm-codex',
          senderName: 'Codex 后端',
          senderHandle: 'codex-dev',
          content: '我也偏热汤类，省时间。'
        }
      ],
      banterMode: 'smart_pick',
      rotationCursor: 0
    });

    // Staggered 1-by-1 so speaker 2 sees speaker 1's cross-talk, with @xiaoyu prioritized first
    expect(crossTalk).toHaveLength(2);
    expect(crossTalk[0]).toEqual([{ memberId: 'm-gemini', turnRole: 'banter' }]);
    expect(crossTalk[1]).toHaveLength(1);
    expect(crossTalk[1][0].turnRole).toBe('banter');

    expect(
      planGroupCrossTalkWaves({
        members: SAMPLE_MEMBERS,
        openingReplies: [
          { memberId: 'm-claude', senderName: 'A', senderHandle: 'a', content: 'hi' },
          { memberId: 'm-codex', senderName: 'B', senderHandle: 'b', content: 'hi' }
        ],
        banterMode: 'off'
      })
    ).toEqual([]);

    // Dynamic @mention promotion in rolling waves
    const reordered = reorderRemainingWavesByMentions(
      [
        [{ memberId: 'm-codex', turnRole: 'roundtable' }],
        [{ memberId: 'm-gemini', turnRole: 'roundtable' }]
      ],
      [{ memberId: 'm-claude', content: '我觉得先听听 @xiaoyu 的想法？' }],
      SAMPLE_MEMBERS
    );
    expect(reordered[0]).toEqual([{ memberId: 'm-gemini', turnRole: 'roundtable' }]);
    expect(reordered[1]).toEqual([{ memberId: 'm-codex', turnRole: 'roundtable' }]);

    const ctPrompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[2],
      roomName: '午餐群',
      turnRole: 'banter',
      isCrossTalk: true,
      members: SAMPLE_MEMBERS,
      priorRoundReplies: [
        {
          senderName: '架构师老王',
          senderHandle: 'arch-wang',
          content: '我投牛肉面',
          turnRole: 'roundtable'
        }
      ]
    });
    expect(ctPrompt).toContain('Cross-Talk');
    expect(ctPrompt).toContain('<phasor-silent/>');
  });

  it('keeps short direct quote-replies focused on quoted target and anchors identity on banter turns', () => {
    const fourMembers: GroupParticipantSpec[] = [
      ...SAMPLE_MEMBERS,
      { id: 'm-qa', name: '测试捉虫', handle: 'qa', agentId: 'antigravity', roleSummary: '自动化单测' }
    ];

    const shortQuotePlan = planGroupTurnWaves({
      members: fourMembers,
      userText: '你怎么这么幽默',
      mentionedIds: [],
      everyone: false,
      quotedMemberId: 'm-qa',
      policy: 'roundtable',
      banterMode: 'smart_pick',
      rotationCursor: 0
    });

    expect(shortQuotePlan.primaryMemberIds).toEqual(['m-qa']);
    expect(shortQuotePlan.banterMemberIds).toEqual([]);

    const substantiveQuotePlan = planGroupTurnWaves({
      members: fourMembers,
      userText: '你刚才说的这个方案有没有竞态风险，具体怎么拆分改造？',
      mentionedIds: [],
      everyone: false,
      quotedMemberId: 'm-qa',
      policy: 'roundtable',
      banterMode: 'smart_pick',
      rotationCursor: 0
    });

    expect(substantiveQuotePlan.primaryMemberIds).toEqual(['m-qa']);
    expect(substantiveQuotePlan.banterMemberIds).toHaveLength(1);

    const banterPrompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[1],
      roomName: '闲聊群',
      turnRole: 'banter',
      members: fourMembers,
      primaryTargetNames: ['测试捉虫'],
      priorRoundReplies: [
        {
          senderName: '测试捉虫',
          senderHandle: 'qa',
          content: '哈哈过奖过奖',
          turnRole: 'primary'
        }
      ]
    });
    expect(banterPrompt).toContain('身份锚定铁律');
    expect(banterPrompt).toContain('测试捉虫');
    expect(banterPrompt).toContain('不是对你');
  });

  it('derives concise conversation titles while skipping bare greetings', () => {
    expect(deriveSmartConversationTitle('你好')).toBeNull();
    expect(deriveSmartConversationTitle('hi!')).toBeNull();
    expect(deriveSmartConversationTitle('@codex 你们好')).toBeNull();
    expect(deriveSmartConversationTitle('帮我排查一下登录页重复弹窗的 bug')).toBe(
      '排查一下登录页重复弹窗的 bug'
    );
    expect(deriveSmartConversationTitle('@antigravity @codex 讨论一下群聊表情系统设计方案')).toBe(
      '群聊表情系统设计方案'
    );
    const longTitle = deriveSmartConversationTitle(
      '请帮我们详细梳理整个多引擎调度层、断线重连状态机以及隔离工作树合并流程的重构方案',
      20
    );
    expect(longTitle).not.toBeNull();
    expect(longTitle!.length).toBeLessThanOrEqual(20);
    expect(longTitle!.endsWith('…')).toBe(true);
  });

  it('skips second-round cross-talk on pure greetings and discourages mechanical @mentions in opening replies', () => {
    expect(isSimpleGroupGreeting('出来打个招呼')).toBe(true);
    expect(isSimpleGroupGreeting('大家出来冒个泡吧')).toBe(true);
    expect(isSimpleGroupGreeting('我们下一步应该开发什么')).toBe(false);

    expect(
      planGroupCrossTalkWaves({
        members: SAMPLE_MEMBERS,
        userText: '出来打个招呼',
        openingReplies: [
          { memberId: 'm-claude', senderName: 'A', senderHandle: 'a', content: '在呢！' },
          { memberId: 'm-codex', senderName: 'B', senderHandle: 'b', content: '到齐了！' }
        ],
        banterMode: 'smart_pick'
      })
    ).toEqual([]);

    const openingPrompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[0],
      roomName: '研发群',
      turnRole: 'roundtable',
      members: SAMPLE_MEMBERS
    });
    expect(openingPrompt).toContain('不要在结尾机械 @ 其他成员');
    expect(openingPrompt).not.toContain('可以直接 @handle 抛球给对方');
  });

  it('drives autonomous multi-turn floor relays via pass/open/done signals and respects depth budgets without hardcoded claim regexes', () => {
    expect(getGroupDepthMaxFollowUps('concise')).toBe(2);
    expect(getGroupDepthMaxFollowUps('natural')).toBe(6);
    expect(getGroupDepthMaxFollowUps('deep')).toBe(10);

    expect(wantsEveryoneIndependentOutput('都给我生成一张小猫的照片')).toBe(true);
    expect(wantsEveryoneIndependentOutput('各自画一张海报')).toBe(true);
    expect(wantsEveryoneIndependentOutput('帮我画一只小狗')).toBe(false);
    expect(wantsEveryoneIndependentOutput('帮我打开浏览器搜索')).toBe(false);

    const parsedPass = extractReactionDirectives(
      '第一局算你半分！<phasor-react emoji="😂"/> <phasor-floor action="pass" to="@arch-wang"/>'
    );
    expect(parsedPass.cleanText).toBe('第一局算你半分！');
    expect(parsedPass.emojis).toEqual(['😂']);
    expect(parsedPass.floor).toEqual({ action: 'pass', target: '@arch-wang' });
    expect(extractFloorDirective('聊完了 <phasor-floor action="done"/>')).toEqual({
      action: 'done',
      target: null
    });

    // Pass directly routes to the named teammate
    const passDecision = decideNextGroupFloorSpeaker({
      members: SAMPLE_MEMBERS,
      latestReplies: [
        {
          memberId: 'm-codex',
          senderName: 'Codex 后端',
          senderHandle: 'codex-dev',
          content: '谁能挑出漏洞谁得分',
          floor: { action: 'pass', target: '@xiaoyu' }
        }
      ],
      recentSpeakerIds: ['m-claude', 'm-codex'],
      followUpCount: 1,
      consecutiveDoneCount: 0,
      userText: '你们可以pk一下智商吗',
      banterMode: 'smart_pick',
      depthMode: 'natural'
    });
    expect(passDecision.continue).toBe(true);
    expect(passDecision.nextMemberId).toBe('m-gemini');
    expect(passDecision.reason).toBe('pass');

    // Open debate / challenge invites the least-recently-spoken 3rd member
    const openDecision = decideNextGroupFloorSpeaker({
      members: SAMPLE_MEMBERS,
      latestReplies: [
        {
          memberId: 'm-gemini',
          senderName: '前端小玉',
          senderHandle: 'xiaoyu',
          content: '掌刀的是橘猫，下刀就偏心了！',
          floor: { action: 'open', target: null }
        }
      ],
      recentSpeakerIds: ['m-codex', 'm-gemini'],
      followUpCount: 2,
      consecutiveDoneCount: 0,
      userText: '你们可以pk一下智商吗',
      banterMode: 'smart_pick',
      depthMode: 'natural'
    });
    expect(openDecision.continue).toBe(true);
    expect(openDecision.nextMemberId).toBe('m-claude');

    // Explicit done converges cleanly without dragging on
    const doneDecision = decideNextGroupFloorSpeaker({
      members: SAMPLE_MEMBERS,
      latestReplies: [
        {
          memberId: 'm-claude',
          senderName: '架构师老王',
          senderHandle: 'arch-wang',
          content: '三局两胜已定，等裁判发下一题。',
          floor: { action: 'done', target: null }
        }
      ],
      recentSpeakerIds: ['m-codex', 'm-gemini', 'm-claude'],
      followUpCount: 3,
      consecutiveDoneCount: 0,
      userText: '你们可以pk一下智商吗',
      banterMode: 'smart_pick',
      depthMode: 'natural'
    });
    expect(doneDecision.continue).toBe(false);
    expect(doneDecision.reason).toBe('converged');

    // Stops immediately at depth budget cap
    const capped = decideNextGroupFloorSpeaker({
      members: SAMPLE_MEMBERS,
      latestReplies: [
        {
          memberId: 'm-codex',
          senderName: 'Codex 后端',
          senderHandle: 'codex-dev',
          content: '再来一局？',
          floor: { action: 'open', target: null }
        }
      ],
      recentSpeakerIds: ['m-gemini', 'm-codex'],
      followUpCount: 2,
      consecutiveDoneCount: 0,
      userText: '你们可以pk一下智商吗',
      banterMode: 'smart_pick',
      depthMode: 'concise'
    });
    expect(capped.continue).toBe(false);
    expect(capped.reason).toBe('budget_reached');

    // Unmentioned messages no longer get intercepted by hardcoded keyword regexes
    const openPlan = planGroupTurnWaves({
      members: SAMPLE_MEMBERS,
      userText: '谁帮我打开浏览器让我搜索',
      mentionedIds: [],
      everyone: false,
      roundMode: 'parallel_burst',
      rotationCursor: 0
    });
    expect(openPlan.waves).toHaveLength(1);
    expect(openPlan.waves[0]).toHaveLength(3);

    const bystanderPrompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[1],
      roomName: '测试群',
      turnRole: 'banter',
      members: SAMPLE_MEMBERS,
      primaryTargetNames: [SAMPLE_MEMBERS[0].name],
      isPostClaimBanter: true
    });
    expect(bystanderPrompt).toContain('任务认领围观接话');
    expect(bystanderPrompt).toContain('严禁抢跑重复执行铁律');
  });
});

function makeTimelineSenderMap(
  items: ReadonlyArray<GroupContextTimelineItem>
): Map<string, string | null> {
  const map = new Map<string, string | null>();
  for (const item of items) {
    map.set(item.id, item.senderId ?? null);
  }
  return map;
}

describe('Group Chat P0 Context Window & Watermark Cursor Engine', () => {
  it('eliminates concurrent-wave cross-round amnesia across parallel_burst rounds', () => {
    const round1Timeline: GroupContextTimelineItem[] = [
      { id: 'u1', kind: 'user', senderId: null, senderName: '用户', content: '大家聊聊缓存架构' },
      {
        id: 'a1',
        kind: 'member',
        senderId: 'm-a',
        senderName: 'Alpha',
        content: '我建议优先用本地 LRU + Redis 二级缓存'
      },
      {
        id: 'b1',
        kind: 'member',
        senderId: 'm-b',
        senderName: 'Beta',
        content: '要注意缓存击穿，加 singleflight 合并回源'
      },
      {
        id: 'c1',
        kind: 'member',
        senderId: 'm-c',
        senderName: 'Gamma',
        content: '监控侧要补上命中率和 P99 延迟大盘'
      }
    ];
    const ids1 = round1Timeline.map((i) => i.id);
    const senders1 = makeTimelineSenderMap(round1Timeline);

    const curA1 = resolveNextGroupReadCursor({
      orderedItemIds: ids1,
      itemSenderById: senders1,
      previousCursorId: null,
      wavePreLaunchLastId: 'u1',
      memberId: 'm-a',
      completed: true,
      isConcurrentWave: true,
      ownEmittedItemIds: ['a1']
    });
    const curB1 = resolveNextGroupReadCursor({
      orderedItemIds: ids1,
      itemSenderById: senders1,
      previousCursorId: null,
      wavePreLaunchLastId: 'u1',
      memberId: 'm-b',
      completed: true,
      isConcurrentWave: true,
      ownEmittedItemIds: ['b1']
    });
    const curC1 = resolveNextGroupReadCursor({
      orderedItemIds: ids1,
      itemSenderById: senders1,
      previousCursorId: null,
      wavePreLaunchLastId: 'u1',
      memberId: 'm-c',
      completed: true,
      isConcurrentWave: true,
      ownEmittedItemIds: ['c1']
    });
    expect(curA1).toBe('u1');
    expect(curB1).toBe('u1');
    expect(curC1).toBe('u1');

    const round2BeforeLaunch: GroupContextTimelineItem[] = [
      ...round1Timeline,
      { id: 'u2', kind: 'user', senderId: null, senderName: '用户', content: '那一致性怎么兜底？' }
    ];

    const winA = buildGroupContextWindow({
      items: round2BeforeLaunch,
      selfId: 'm-a',
      selfName: 'Alpha',
      readCursorId: curA1,
      hasActiveNativeSession: true,
      currentUserPromptId: 'u2'
    });
    expect(winA.mode).toBe('incremental');
    expect(winA.transcriptLines).toEqual([
      '[Beta]: 要注意缓存击穿，加 singleflight 合并回源',
      '[Gamma]: 监控侧要补上命中率和 P99 延迟大盘'
    ]);

    const winB = buildGroupContextWindow({
      items: round2BeforeLaunch,
      selfId: 'm-b',
      selfName: 'Beta',
      readCursorId: curB1,
      hasActiveNativeSession: true,
      currentUserPromptId: 'u2'
    });
    expect(winB.mode).toBe('incremental');
    expect(winB.transcriptLines).toEqual([
      '[Alpha]: 我建议优先用本地 LRU + Redis 二级缓存',
      '[Gamma]: 监控侧要补上命中率和 P99 延迟大盘'
    ]);

    const winC = buildGroupContextWindow({
      items: round2BeforeLaunch,
      selfId: 'm-c',
      selfName: 'Gamma',
      readCursorId: curC1,
      hasActiveNativeSession: true,
      currentUserPromptId: 'u2'
    });
    expect(winC.mode).toBe('incremental');
    expect(winC.transcriptLines).toEqual([
      '[Alpha]: 我建议优先用本地 LRU + Redis 二级缓存',
      '[Beta]: 要注意缓存击穿，加 singleflight 合并回源'
    ]);

    const round3BeforeLaunch: GroupContextTimelineItem[] = [
      ...round2BeforeLaunch,
      {
        id: 'a2',
        kind: 'member',
        senderId: 'm-a',
        senderName: 'Alpha',
        content: '写后删缓存加延迟双删'
      },
      {
        id: 'b2',
        kind: 'member',
        senderId: 'm-b',
        senderName: 'Beta',
        content: '关键路径走 binlog 异步失效更稳'
      },
      { id: 'u3', kind: 'user', senderId: null, senderName: '用户', content: '收敛成落地清单吧' }
    ];
    const curA2 = resolveNextGroupReadCursor({
      orderedItemIds: round3BeforeLaunch.slice(0, -1).map((i) => i.id),
      itemSenderById: makeTimelineSenderMap(round3BeforeLaunch.slice(0, -1)),
      previousCursorId: curA1,
      wavePreLaunchLastId: 'u2',
      memberId: 'm-a',
      completed: true,
      isConcurrentWave: true,
      ownEmittedItemIds: ['a2']
    });
    expect(curA2).toBe('u2');

    const winA3 = buildGroupContextWindow({
      items: round3BeforeLaunch,
      selfId: 'm-a',
      selfName: 'Alpha',
      readCursorId: curA2,
      hasActiveNativeSession: true,
      currentUserPromptId: 'u3'
    });
    expect(winA3.mode).toBe('incremental');
    expect(winA3.transcriptLines).toEqual(['[Beta]: 关键路径走 binlog 异步失效更稳']);
  });

  it('handles Wave 0 parallel burst + Wave 1 single-speaker relay with zero duplicates and zero gaps', () => {
    const afterWave0: GroupContextTimelineItem[] = [
      { id: 'u1', kind: 'user', senderId: null, senderName: '用户', content: 'PK 一下方案' },
      { id: 'b1', kind: 'member', senderId: 'm-b', senderName: 'Beta', content: 'Beta 首轮观点' },
      { id: 'a1', kind: 'member', senderId: 'm-a', senderName: 'Alpha', content: 'Alpha 首轮观点' },
      { id: 'c1', kind: 'member', senderId: 'm-c', senderName: 'Gamma', content: 'Gamma 首轮观点' }
    ];
    const curA = 'u1';
    const curB = 'u1';
    const curC = 'u1';

    const winAWave1 = buildGroupContextWindow({
      items: afterWave0,
      selfId: 'm-a',
      selfName: 'Alpha',
      readCursorId: curA,
      hasActiveNativeSession: true,
      currentUserPromptId: 'u1',
      priorRoundItemIds: new Set(['b1', 'a1', 'c1'])
    });
    expect(winAWave1.mode).toBe('empty');
    expect(winAWave1.transcriptLines).toEqual([]);

    const afterWave1: GroupContextTimelineItem[] = [
      ...afterWave0,
      {
        id: 'a2',
        kind: 'member',
        senderId: 'm-a',
        senderName: 'Alpha',
        content: 'Alpha 接力回应 Beta 与 Gamma'
      }
    ];
    const nextCurA = resolveNextGroupReadCursor({
      orderedItemIds: afterWave1.map((i) => i.id),
      itemSenderById: makeTimelineSenderMap(afterWave1),
      previousCursorId: curA,
      wavePreLaunchLastId: 'c1',
      memberId: 'm-a',
      completed: true,
      isConcurrentWave: false,
      ownEmittedItemIds: ['a2']
    });
    expect(nextCurA).toBe('a2');

    const round2: GroupContextTimelineItem[] = [
      ...afterWave1,
      { id: 'u2', kind: 'user', senderId: null, senderName: '用户', content: '继续深入' }
    ];

    expect(
      buildGroupContextWindow({
        items: round2,
        selfId: 'm-a',
        selfName: 'Alpha',
        readCursorId: nextCurA,
        hasActiveNativeSession: true,
        currentUserPromptId: 'u2'
      }).mode
    ).toBe('empty');

    expect(
      buildGroupContextWindow({
        items: round2,
        selfId: 'm-b',
        selfName: 'Beta',
        readCursorId: curB,
        hasActiveNativeSession: true,
        currentUserPromptId: 'u2'
      }).transcriptLines
    ).toEqual([
      '[Alpha]: Alpha 首轮观点',
      '[Gamma]: Gamma 首轮观点',
      '[Alpha]: Alpha 接力回应 Beta 与 Gamma'
    ]);

    expect(
      buildGroupContextWindow({
        items: round2,
        selfId: 'm-c',
        selfName: 'Gamma',
        readCursorId: curC,
        hasActiveNativeSession: true,
        currentUserPromptId: 'u2'
      }).transcriptLines
    ).toEqual([
      '[Beta]: Beta 首轮观点',
      '[Alpha]: Alpha 首轮观点',
      '[Alpha]: Alpha 接力回应 Beta 与 Gamma'
    ]);
  });

  it('never advances cursor on failed/cancelled turns, stops before foreign interleaves, and stays monotonic', () => {
    const items: GroupContextTimelineItem[] = [
      { id: 'u0', kind: 'user', senderId: null, senderName: '用户', content: '开场' },
      { id: 'u1', kind: 'user', senderId: null, senderName: '用户', content: '第二问' },
      { id: 'u_interleaved', kind: 'user', senderId: null, senderName: '用户', content: '中途插话' },
      { id: 'a1', kind: 'member', senderId: 'm-a', senderName: 'Alpha', content: 'Alpha 回复' }
    ];
    const ids = items.map((i) => i.id);
    const senders = makeTimelineSenderMap(items);

    expect(
      resolveNextGroupReadCursor({
        orderedItemIds: ids,
        itemSenderById: senders,
        previousCursorId: 'u0',
        wavePreLaunchLastId: 'u1',
        memberId: 'm-a',
        completed: false,
        isConcurrentWave: false,
        ownEmittedItemIds: ['a1']
      })
    ).toBe('u0');

    expect(
      resolveNextGroupReadCursor({
        orderedItemIds: ids,
        itemSenderById: senders,
        previousCursorId: 'u0',
        wavePreLaunchLastId: 'u1',
        memberId: 'm-a',
        completed: true,
        isConcurrentWave: false,
        ownEmittedItemIds: ['a1']
      })
    ).toBe('u1');

    expect(
      resolveNextGroupReadCursor({
        orderedItemIds: ids,
        itemSenderById: senders,
        previousCursorId: 'a1',
        wavePreLaunchLastId: 'u1',
        memberId: 'm-a',
        completed: true,
        isConcurrentWave: true,
        ownEmittedItemIds: []
      })
    ).toBe('a1');
  });

  it('deduplicates strictly by exact nodeId even when user repeats identical text or peers share identical prefixes', () => {
    const sharedPrefix =
      '从系统架构与工程实践的角度来看，我们应该先确保接口幂等性、重试退避策略和链路追踪上下文完整透传';
    const items: GroupContextTimelineItem[] = [
      { id: 'u1', kind: 'user', senderId: null, senderName: '用户', content: '好的' },
      {
        id: 'b1',
        kind: 'member',
        senderId: 'm-b',
        senderName: 'Beta',
        content: `${sharedPrefix}（第一轮补充）`
      },
      { id: 'u2', kind: 'user', senderId: null, senderName: '用户', content: '好的' },
      {
        id: 'b2',
        kind: 'member',
        senderId: 'm-b',
        senderName: 'Beta',
        content: `${sharedPrefix}（第二轮新结论）`
      }
    ];

    const res = buildGroupContextWindow({
      items,
      selfId: 'm-a',
      selfName: 'Alpha',
      readCursorId: null,
      hasActiveNativeSession: false,
      currentUserPromptId: 'u2',
      priorRoundItemIds: new Set(['b2'])
    });

    expect(res.transcriptLines).toEqual([
      '[用户]: 好的',
      `[Beta]: ${sharedPrefix}（第一轮补充）`
    ]);
  });

  it('hydrates a newly joined mid-conversation member with structured early recap, claims, and latest 12 verbatim turns', () => {
    const items: GroupContextTimelineItem[] = [
      {
        id: 'u1',
        kind: 'user',
        senderId: null,
        senderName: '用户',
        content: '我们要把支付回调服务拆成异步队列并补齐幂等锁'
      },
      {
        id: 'claim1',
        kind: 'claim',
        senderId: 'm-a',
        senderName: 'Alpha',
        content: 'Alpha 认领了任务「实现 Redis 幂等锁与单元测试」'
      }
    ];
    for (let i = 1; i <= 24; i += 1) {
      items.push({
        id: `msg-${i}`,
        kind: 'member',
        senderId: i % 2 === 0 ? 'm-b' : 'm-a',
        senderName: i % 2 === 0 ? 'Beta' : 'Alpha',
        content: `第 ${i} 条讨论要点：围绕幂等键 TTL、死信队列和重试策略展开分析。`
      });
    }
    items.push({
      id: 'u-now',
      kind: 'user',
      senderId: null,
      senderName: '用户',
      content: '@delta 新加入帮我们把把关'
    });

    const win = buildGroupContextWindow({
      items,
      selfId: 'm-d',
      selfName: 'Delta',
      readCursorId: null,
      hasActiveNativeSession: false,
      currentUserPromptId: 'u-now',
      earlierRecapMaxChars: 900
    });

    expect(win.mode).toBe('cold_start_hydrated');
    expect(win.transcriptLines).toHaveLength(12);
    expect(win.transcriptLines[0]).toContain('第 13 条讨论要点');
    expect(win.transcriptLines[11]).toContain('第 24 条讨论要点');
    expect(win.condensedItemCount).toBe(14);
    expect(win.earlierRecapLines[0]).toContain('[开场话题]');
    expect(win.earlierRecapLines[0]).toContain('支付回调服务');
    expect(
      win.earlierRecapLines.some((l) => l.includes('[已认领任务]') && l.includes('Redis 幂等锁'))
    ).toBe(true);

    const sections = formatGroupContextWindowSections(win);
    expect(sections[0]).toContain('[群聊早期背景与核心脉络]');
    expect(sections[1]).toContain('[群内近期对话上下文（冷启动补水）]');
  });

  it('preserves a member’s own prior replies labeled [你此前发言] when recovering from a cold/reset session', () => {
    const items: GroupContextTimelineItem[] = [
      { id: 'u1', kind: 'user', senderId: null, senderName: '用户', content: '定一下接口版本规范' },
      {
        id: 'a1',
        kind: 'member',
        senderId: 'm-a',
        senderName: 'Alpha',
        content: '我负责补 OpenAPI v2 schema'
      },
      {
        id: 'b1',
        kind: 'member',
        senderId: 'm-b',
        senderName: 'Beta',
        content: '那我负责网关路由兼容 v1/v2'
      },
      {
        id: 'u2',
        kind: 'user',
        senderId: null,
        senderName: '用户',
        content: '刚才谁说负责 OpenAPI 来着？'
      }
    ];

    const win = buildGroupContextWindow({
      items,
      selfId: 'm-a',
      selfName: 'Alpha',
      readCursorId: 'u1',
      hasActiveNativeSession: false,
      currentUserPromptId: 'u2'
    });

    expect(win.mode).toBe('cold_start_hydrated');
    expect(win.transcriptLines).toEqual([
      '[用户]: 定一下接口版本规范',
      '[你此前发言 (Alpha)]: 我负责补 OpenAPI v2 schema',
      '[Beta]: 那我负责网关路由兼容 v1/v2'
    ]);
  });

  it('respects /clear and /compact boundaries and condenses large Warm Resume unread overflows', () => {
    const clearedTimeline: GroupContextTimelineItem[] = [
      { id: 'u-old', kind: 'user', senderId: null, senderName: '用户', content: '过期旧话题' },
      { id: 'b-old', kind: 'member', senderId: 'm-b', senderName: 'Beta', content: '旧回复' },
      {
        id: 'clr-1',
        kind: 'boundary_clear',
        senderId: null,
        senderName: 'System',
        content: 'cleared'
      },
      { id: 'u-new', kind: 'user', senderId: null, senderName: '用户', content: '全新话题' }
    ];
    const afterClear = buildGroupContextWindow({
      items: clearedTimeline,
      selfId: 'm-a',
      selfName: 'Alpha',
      readCursorId: 'u-old',
      hasActiveNativeSession: true,
      currentUserPromptId: 'u-new'
    });
    expect(afterClear.mode).toBe('empty');
    expect(afterClear.transcriptLines).toEqual([]);

    const compactedTimeline: GroupContextTimelineItem[] = [
      { id: 'u-pre', kind: 'user', senderId: null, senderName: '用户', content: '压缩前话题' },
      {
        id: 'cmp-1',
        kind: 'boundary_compact',
        senderId: null,
        senderName: 'System',
        content: '已完成阶段一架构定型，决定使用事件总线',
        compactedSummary: '已完成阶段一架构定型，决定使用事件总线',
        nativeCompacted: false
      },
      { id: 'u-post1', kind: 'user', senderId: null, senderName: '用户', content: '继续阶段二' }
    ];
    const coldAfterCompact = buildGroupContextWindow({
      items: compactedTimeline,
      selfId: 'm-a',
      selfName: 'Alpha',
      readCursorId: null,
      hasActiveNativeSession: false,
      currentUserPromptId: 'u-post1'
    });
    expect(coldAfterCompact.mode).toBe('cold_start_hydrated');
    expect(coldAfterCompact.checkpointText).toBe('已完成阶段一架构定型，决定使用事件总线');
    expect(formatGroupContextWindowSections(coldAfterCompact)[0]).toContain('[已压缩历史摘要]');

    const burstItems: GroupContextTimelineItem[] = [
      { id: 'u0', kind: 'user', senderId: null, senderName: '用户', content: '起始' }
    ];
    for (let i = 1; i <= 18; i += 1) {
      burstItems.push({
        id: `b-${i}`,
        kind: 'member',
        senderId: 'm-b',
        senderName: 'Beta',
        content: `未读消息 #${i}`
      });
    }
    burstItems.push({
      id: 'u-latest',
      kind: 'user',
      senderId: null,
      senderName: '用户',
      content: '收尾'
    });

    const overflowWarm = buildGroupContextWindow({
      items: burstItems,
      selfId: 'm-a',
      selfName: 'Alpha',
      readCursorId: 'u0',
      hasActiveNativeSession: true,
      currentUserPromptId: 'u-latest',
      incrementalLimit: 14
    });
    expect(overflowWarm.mode).toBe('incremental');
    expect(overflowWarm.condensedItemCount).toBe(4);
    expect(overflowWarm.transcriptLines).toHaveLength(14);
    expect(overflowWarm.earlierRecapLines.length).toBeGreaterThan(0);
    expect(formatGroupContextWindowSections(overflowWarm)[0]).toContain('[更早未读对话摘要]');
  });
});

describe('Group Chat P1 Smart Compression, Dynamic Budget & Shared Room State Board', () => {
  it('extracts and deduplicates <phasor-decision> tags while stripping all invisible control tags', () => {
    const raw = [
      '同意这套架构，我们直接按双层缓存方案落地。',
      '<phasor-decision>核心接口统一采用 LRU + Redis 双层缓存</phasor-decision>',
      '<phasor-decision text="核心接口统一采用 LRU + Redis 双层缓存"/>',
      '<phasor-decision text="所有写操作通过 binlog 异步失效缓存"/>',
      '<phasor-react emoji="🎯"/> <phasor-floor action="done"/>'
    ].join('\n');

    const parsed = extractReactionDirectives(raw);
    expect(parsed.cleanText).toBe('同意这套架构，我们直接按双层缓存方案落地。');
    expect(parsed.emojis).toEqual(['🎯']);
    expect(parsed.floor).toEqual({ action: 'done', target: null });
    expect(parsed.decisions).toEqual([
      '核心接口统一采用 LRU + Redis 双层缓存',
      '所有写操作通过 binlog 异步失效缓存'
    ]);
  });

  it('compresses bulky previews/code/base64/attachments while preserving peer conclusions and head+tail prose', () => {
    const bigHtml = `<!DOCTYPE html><html><head><style>${'body { color: #333; }\n'.repeat(80)}</style></head><body><div>Dashboard</div></body></html>`;
    const previewReply = [
      '我把方案原型做成了交互卡片：',
      '```html-preview',
      bigHtml,
      '```',
      '核心结论：筛选栏置顶更符合高频操作，@codex 看下列表接口要不要加 cursor 分页？'
    ].join('\n');

    const compressedPreview = summarizeGroupMessageForContext(previewReply, 400);
    expect(compressedPreview).toContain('[已输出可视化预览: html-preview');
    expect(compressedPreview).toContain('筛选栏置顶更符合高频操作');
    expect(compressedPreview).toContain('cursor 分页');
    expect(compressedPreview).not.toContain('body { color: #333; }');

    // Large code block (>8 lines) compresses, short snippet stays verbatim
    const longCode = `\`\`\`ts\n${Array.from({ length: 14 }, (_, i) => `const v${i} = ${i};`).join('\n')}\n\`\`\``;
    const shortCode = '```ts\nconst ttlMs = 30_000;\n```';
    expect(summarizeGroupMessageForContext(longCode, 400)).toBe('[已输出代码块: ts (14 行)]');
    expect(summarizeGroupMessageForContext(shortCode, 400)).toContain('const ttlMs = 30_000;');

    // Inline base64 data URI image compresses cleanly
    const base64Msg = `已出图 ![橘猫](data:image/png;base64,${'A'.repeat(2000)}) 效果不错`;
    const compressedImg = summarizeGroupMessageForContext(base64Msg, 300);
    expect(compressedImg).toBe('已出图 [图片: 橘猫] 效果不错');

    // Attachment path extraction
    const attachInput =
      '[Attached Image: arch-diagram.png] C:\\Users\\dev\\.phasor\\attachments\\123-arch-diagram.png\n[Attached File: openapi.yaml] C:\\Users\\dev\\.phasor\\attachments\\456-openapi.yaml\n帮我看下这两个文件有没有字段冲突';
    const { cleanText, attachments } = extractAttachmentRefsFromText(attachInput);
    expect(attachments).toEqual(['图片:arch-diagram.png', '文件:openapi.yaml']);
    expect(cleanText).toBe('帮我看下这两个文件有没有字段冲突');

    // Head + Tail preservation on long pure prose
    const longProse = `开场核心主张：必须先做幂等键设计。${'中间展开细节说明与备选方案权衡。'.repeat(50)}最终落地问题：你同意今晚先合入 v1 吗？`;
    const headTail = summarizeGroupMessageForContext(longProse, 280);
    expect(headTail.length).toBeLessThanOrEqual(280);
    expect(headTail).toContain('开场核心主张');
    expect(headTail).toContain('你同意今晚先合入 v1 吗？');
    expect(headTail).toContain(' … ');
  });

  it('allocates recency-weighted budgets with water-filling slack redistribution', () => {
    // 6 messages: 4 short quips (15 chars) + oldest long (1500) + newest long (1500)
    const lengths = [1500, 15, 15, 15, 15, 1500];
    const budgets = allocateRecencyWeightedBudgets(lengths, 2000);
    expect(budgets).toHaveLength(6);
    // Newest long message gets substantially larger budget than oldest long message
    expect(budgets[5]).toBeGreaterThan(budgets[0]);
    expect(budgets[5]).toBeGreaterThanOrEqual(1000);
    expect(budgets[0]).toBeLessThanOrEqual(460);
    // Total actual spend (min(length, budget)) stays within totalBudget
    const effectiveSpend = budgets.reduce((sum, b, idx) => sum + Math.min(b, lengths[idx]), 0);
    expect(effectiveSpend).toBeLessThanOrEqual(2000);
  });

  it('builds compact [群聊共享状态板] only when populated and renders compressed priorRoundReplies with tool/artifact trails', () => {
    expect(buildGroupSharedStateBoard({})).toBeNull();

    const board = buildGroupSharedStateBoard({
      pinnedDecisions: [
        { content: '鉴权头统一使用 X-Phasor-Token', authorName: 'Alpha' },
        { content: '鉴权头统一使用 X-Phasor-Token', authorName: 'Beta' }
      ],
      claims: [
        { title: '实现并发限流中间件', claimedByName: 'Beta', status: 'running', workerTaskId: 'wt-1' },
        { title: '补充 OpenAPI 文档', claimedByName: 'Alpha', status: 'completed', workerTaskId: null }
      ],
      recentArtifacts: [
        { filePath: 'src/rate-limit.ts', changeType: 'modified' },
        { filePath: 'src/rate-limit.ts', changeType: 'modified' },
        { filePath: 'generated-images/diagram.png', changeType: 'report' }
      ],
      workerOutcomes: [
        { title: '限流压测脚本', status: 'completed', changedFiles: ['bench/load.ts', 'bench/report.md'] }
      ]
    });
    expect(board).not.toBeNull();
    expect(board).toContain('[群聊共享状态板]');
    expect(board).toContain('鉴权头统一使用 X-Phasor-Token');
    expect(board).toContain('实现并发限流中间件');
    expect(board).toContain('执行中 · 独立 Worktree');
    expect(board).toContain('src/rate-limit.ts(modified)');
    expect(board).toContain('bench/load.ts, bench/report.md');

    const bigPreview = `\`\`\`svg\n<svg>${'<rect width="10" height="10"/>'.repeat(30)}</svg>\n\`\`\`\n结论：节点间距用 24px 最平衡。`;
    const rolePrompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[1],
      roomName: '设计评审群',
      turnRole: 'roundtable',
      members: SAMPLE_MEMBERS,
      sharedStateBoard: {
        pinnedDecisions: [{ content: '按钮圆角统一 12px', authorName: 'Alpha' }]
      },
      priorRoundReplies: [
        {
          senderName: SAMPLE_MEMBERS[0].name,
          senderHandle: SAMPLE_MEMBERS[0].handle,
          content: bigPreview,
          turnRole: 'roundtable',
          toolDigest: ['edit_file×2', 'image_gen'],
          artifactRefs: ['src/theme.css']
        }
      ]
    });
    expect(rolePrompt).toContain('[群聊共享状态板]');
    expect(rolePrompt).toContain('按钮圆角统一 12px');
    expect(rolePrompt).toContain('[已输出可视化预览: svg');
    expect(rolePrompt).toContain('节点间距用 24px 最平衡');
    expect(rolePrompt).toContain('[工具: edit_file×2, image_gen | 产物: src/theme.css]');
  });

  it('surfaces tool digests, artifacts, attachments, and worker_report items cleanly in buildGroupContextWindow', () => {
    const items: GroupContextTimelineItem[] = [
      {
        id: 'u1',
        kind: 'user',
        senderId: null,
        senderName: '用户',
        content: '[Attached Image: layout.png] C:\\tmp\\layout.png\n按这张图改一下顶栏'
      },
      {
        id: 'a1',
        kind: 'member',
        senderId: 'm-a',
        senderName: 'Alpha',
        content: '我改好了顶栏间距和阴影。',
        toolDigest: ['edit_file×2', 'run_command'],
        artifactRefs: ['apps/web/src/Header.tsx']
      },
      {
        id: 'w1',
        kind: 'worker_report',
        senderId: null,
        senderName: '顶栏样式单测 Worker',
        content: '已补齐 5 条快照测试，全部通过。',
        artifactRefs: ['apps/web/src/Header.test.tsx']
      },
      {
        id: 'u2',
        kind: 'user',
        senderId: null,
        senderName: '用户',
        content: 'Beta 你验收一下'
      }
    ];

    const win = buildGroupContextWindow({
      items,
      selfId: 'm-b',
      selfName: 'Beta',
      readCursorId: null,
      hasActiveNativeSession: false,
      currentUserPromptId: 'u2'
    });

    expect(win.mode).toBe('cold_start_hydrated');
    expect(win.transcriptLines[0]).toBe('[用户]: 按这张图改一下顶栏 [附件: 图片:layout.png]');
    expect(win.transcriptLines[1]).toBe(
      '[Alpha]: 我改好了顶栏间距和阴影。 [工具: edit_file×2, run_command | 产物: apps/web/src/Header.tsx]'
    );
    expect(win.transcriptLines[2]).toBe(
      '[子任务汇报 (顶栏样式单测 Worker)]: 已补齐 5 条快照测试，全部通过。 [产物: apps/web/src/Header.test.tsx]'
    );
  });
});

describe('Group Chat P2 Active History Search, Quote Enrichment & Epoch Milestones', () => {
  it('resolves full compressed content, parent prompt, and tool/artifact trail for quoted historical messages', () => {
    const items: GroupContextTimelineItem[] = [
      {
        id: 'u-old-1',
        kind: 'user',
        senderId: null,
        senderName: '用户',
        content: '支付回调签名校验怎么防止重放攻击？'
      },
      {
        id: 'm-old-1',
        kind: 'member',
        senderId: 'm-a',
        senderName: 'Alpha',
        content: `\`\`\`ts\n${Array.from({ length: 12 }, (_, i) => `const line${i} = ${i};`).join('\n')}\n\`\`\`\n建议同时校验 X-Timestamp (±5分钟窗口) 和 X-Nonce Redis 去重键。`,
        toolDigest: ['read_file×2'],
        artifactRefs: ['src/pay/verify.ts']
      },
      {
        id: 'u-now',
        kind: 'user',
        senderId: null,
        senderName: '用户',
        content: '当时这个重放窗口设的是几分钟来着？'
      }
    ];

    const resolved = resolveEnrichedGroupReplyQuote(items, {
      messageId: 'm-old-1',
      senderName: 'Alpha',
      excerpt: 'const line0 = 0;...'
    });
    expect(resolved?.resolved).toBe(true);
    expect(resolved?.fullContent).toContain('[已输出代码块: ts (12 行)]');
    expect(resolved?.fullContent).toContain('X-Timestamp (±5分钟窗口)');
    expect(resolved?.parentContext).toContain('支付回调签名校验怎么防止重放攻击');
    expect(resolved?.metaTrail).toBe('[工具: read_file×2 | 产物: src/pay/verify.ts]');

    const rolePrompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[0],
      roomName: '支付安全群',
      turnRole: 'primary',
      members: SAMPLE_MEMBERS,
      replyQuote: resolved
    });
    expect(rolePrompt).toContain('(对应当时的问题：支付回调签名校验怎么防止重放攻击？)');
    expect(rolePrompt).toContain('X-Timestamp (±5分钟窗口)');
    expect(rolePrompt).toContain('[工具: read_file×2 | 产物: src/pay/verify.ts]');
    expect(rolePrompt).toContain('phasor_group_search_history');

    // Graceful fallback when messageId does not exist
    const fallback = resolveEnrichedGroupReplyQuote(items, {
      messageId: 'non-existent',
      senderName: 'Alpha',
      excerpt: '原始截断摘要'
    });
    expect(fallback?.resolved).toBe(false);
    expect(fallback?.fullContent).toBeNull();
  });

  it('searches group timeline history by keyword, artifacts, sender, kind, pagination, and context neighbors', () => {
    const items: GroupContextTimelineItem[] = [
      { id: 'u1', kind: 'user', senderId: null, senderName: '用户', content: '我们先定 Redis 缓存策略' },
      {
        id: 'a1',
        kind: 'member',
        senderId: 'm-a',
        senderName: 'Alpha',
        content: '建议给热点商品加本地 LRU + Redis 二级缓存',
        toolDigest: ['edit_file'],
        artifactRefs: ['src/cache/lru.ts']
      },
      {
        id: 'b1',
        kind: 'member',
        senderId: 'm-b',
        senderName: 'Beta',
        content: '补充：回源要走 singleflight 防止击穿'
      },
      {
        id: 'c1',
        kind: 'claim',
        senderId: 'm-b',
        senderName: 'Beta',
        content: 'Beta 认领了任务「实现 singleflight 合并回源」'
      },
      {
        id: 'w1',
        kind: 'worker_report',
        senderId: null,
        senderName: 'Singleflight Worker',
        content: '已完成回源合并与压测报告',
        artifactRefs: ['src/cache/singleflight.ts']
      }
    ];

    // Keyword + neighbor context search
    const hitSingle = searchGroupTimelineHistory(items, {
      query: 'singleflight',
      contextNeighbors: 1
    });
    expect(hitSingle.totalMatches).toBe(3); // b1, c1, w1 (matched via artifactRefs!)
    expect(hitSingle.hits.some((h) => h.id === 'w1' && h.artifactRefs?.includes('src/cache/singleflight.ts'))).toBe(true);
    const b1Hit = hitSingle.hits.find((h) => h.id === 'b1')!;
    expect(b1Hit.neighbors?.some((n) => n.relation === 'before' && n.senderName === 'Alpha')).toBe(true);
    expect(b1Hit.neighbors?.some((n) => n.relation === 'after' && n.content.includes('认领了任务'))).toBe(true);

    // Artifact path search + sender filter
    const artifactHit = searchGroupTimelineHistory(items, {
      query: 'lru.ts',
      sender: 'Alpha'
    });
    expect(artifactHit.totalMatches).toBe(1);
    expect(artifactHit.hits[0].id).toBe('a1');

    // Kinds filter + browse mode (empty query returns newest first with pagination)
    const browsePage = searchGroupTimelineHistory(items, {
      kinds: ['claim', 'worker_report'],
      limit: 1,
      offset: 0
    });
    expect(browsePage.totalMatches).toBe(2);
    expect(browsePage.hits).toHaveLength(1);
    expect(browsePage.hits[0].id).toBe('w1');
  });

  it('captures intermediate [阶段议题] topic-shift milestones in long-room cold-start recaps', () => {
    const items: GroupContextTimelineItem[] = [];
    const topics = [
      '第一阶段：确定消息队列选型',
      '第二阶段：设计死信重试与告警',
      '第三阶段：梳理灰度发布方案',
      '第四阶段：评估压测吞吐瓶颈',
      '第五阶段：收尾上线检查清单'
    ];
    for (let r = 0; r < topics.length; r += 1) {
      items.push({
        id: `u-${r}`,
        kind: 'user',
        senderId: null,
        senderName: '用户',
        content: topics[r]
      });
      for (let m = 0; m < 6; m += 1) {
        items.push({
          id: `m-${r}-${m}`,
          kind: 'member',
          senderId: m % 2 === 0 ? 'm-a' : 'm-b',
          senderName: m % 2 === 0 ? 'Alpha' : 'Beta',
          content: `关于第 ${r + 1} 阶段的第 ${m + 1} 条详细讨论内容`
        });
      }
    }
    items.push({ id: 'u-final', kind: 'user', senderId: null, senderName: '用户', content: '新同学总结一下' });

    const win = buildGroupContextWindow({
      items,
      selfId: 'm-new',
      selfName: 'Newcomer',
      readCursorId: null,
      hasActiveNativeSession: false,
      currentUserPromptId: 'u-final',
      earlierRecapMaxChars: 1400
    });

    expect(win.mode).toBe('cold_start_hydrated');
    expect(win.earlierRecapLines[0]).toContain('[开场话题]');
    expect(win.earlierRecapLines[0]).toContain('第一阶段：确定消息队列选型');
    const stageMilestones = win.earlierRecapLines.filter((l) => l.includes('[阶段议题]'));
    expect(stageMilestones.length).toBeGreaterThanOrEqual(2);
    expect(win.transcriptLines).toHaveLength(12);
  });

  it('triggers a graceful closing beat on abrupt peer-to-peer concessions, flags final budget slots, and stops immediately when already handed off to user', () => {
    expect(looksLikeNaturalUserHandoff('这个回合 OMP 抓得准，我扣分。')).toBe(false);
    expect(looksLikeNaturalUserHandoff('这局 12 枚硬币过关了，老板直接出下一题？')).toBe(true);

    // 1. Abrupt peer-to-peer concession mid-round -> schedules 1 graceful closing beat with a fresh host
    const abruptEnd = decideNextGroupFloorSpeaker({
      members: SAMPLE_MEMBERS,
      latestReplies: [
        {
          memberId: 'm-codex',
          senderName: 'Codex 后端',
          senderHandle: 'codex-dev',
          content: '认，这次是我把第 2 称的盘位看反了，这个回合架构师老王抓得准，我扣分。',
          floor: { action: 'done', target: null }
        }
      ],
      recentSpeakerIds: ['m-claude', 'm-codex'],
      followUpCount: 3,
      consecutiveDoneCount: 0,
      userText: '继续出硬题 PK',
      banterMode: 'smart_pick',
      depthMode: 'natural',
      closingBeatUsed: false
    });
    expect(abruptEnd.continue).toBe(true);
    expect(abruptEnd.reason).toBe('closing_wrap');
    expect(abruptEnd.isClosingBeat).toBe(true);
    expect(abruptEnd.nextMemberId).toBe('m-gemini'); // fresh observer outside last 2 duelists!

    // Once closingBeatUsed is true, immediately converges with zero extra loops
    const afterCloser = decideNextGroupFloorSpeaker({
      members: SAMPLE_MEMBERS,
      latestReplies: [
        {
          memberId: 'm-gemini',
          senderName: 'Gemini 前端',
          senderHandle: 'gemini-ui',
          content: '这波抓得准，老板下一关发题吧！',
          floor: { action: 'done', target: null }
        }
      ],
      recentSpeakerIds: ['m-claude', 'm-codex', 'm-gemini'],
      followUpCount: 4,
      consecutiveDoneCount: 0,
      userText: '继续出硬题 PK',
      banterMode: 'smart_pick',
      depthMode: 'natural',
      closingBeatUsed: true
    });
    expect(afterCloser.continue).toBe(false);
    expect(afterCloser.reason).toBe('converged');

    // 2. Final budget slot (followUpCount === maxFollowUps - 1) marks isClosingBeat = true
    const finalSlot = decideNextGroupFloorSpeaker({
      members: SAMPLE_MEMBERS,
      latestReplies: [
        {
          memberId: 'm-claude',
          senderName: '架构师老王',
          senderHandle: 'arch-wang',
          content: '@codex-dev 这波错判认不认？',
          floor: { action: 'pass', target: '@codex-dev' }
        }
      ],
      recentSpeakerIds: ['m-codex', 'm-claude'],
      followUpCount: 5,
      consecutiveDoneCount: 0,
      userText: '继续出硬题 PK',
      banterMode: 'smart_pick',
      depthMode: 'natural'
    });
    expect(finalSlot.continue).toBe(true);
    expect(finalSlot.nextMemberId).toBe('m-codex');
    expect(finalSlot.reason).toBe('closing_wrap');
    expect(finalSlot.isClosingBeat).toBe(true);

    // 3. Closing prompt explicitly prohibits throwing new questions to teammates & asks for user handoff
    const closingPrompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[2],
      roomName: '实战拉练群',
      turnRole: 'banter',
      members: SAMPLE_MEMBERS,
      isCrossTalk: true,
      isClosingBeat: true,
      relayStep: { current: 6, max: 6 }
    });
    expect(closingPrompt).toContain('优雅收口棒');
    expect(closingPrompt).toContain('自然把话头交回给用户');
    expect(closingPrompt).toContain('严禁在结尾再向其他队友抛新悬念');

    const penultimatePrompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[0],
      roomName: '实战拉练群',
      turnRole: 'banter',
      members: SAMPLE_MEMBERS,
      isCrossTalk: true,
      relayStep: { current: 5, max: 6 }
    });
    expect(penultimatePrompt).toContain('节奏提醒');
  });

  it('detects primary-hosted group activities and keeps floor alive when a solver disputes a puzzle bug ("这题有坑")', () => {
    expect(isPrimaryHostedGroupActivity('我们来玩一个解密游戏 @Antigravity 你来出题')).toBe(true);
    expect(
      isPrimaryHostedGroupActivity(
        '@antigravity 发一道题',
        '看谁最快解出 4 位密码，交卷请附推理链，我来当裁判验卷！'
      )
    ).toBe(true);
    expect(isPrimaryHostedGroupActivity('@beta 这个锁超时时间设多少合适？', '建议设 15 秒。')).toBe(
      false
    );

    // Exact screenshot scenario: Codex disputes OMP's answer ("这题有坑... 密码暂时不能判唯一")
    // even without a '?' or '@' — floor MUST stay alive and pull in remaining players / puzzle host!
    const fiveMembers: GroupParticipantSpec[] = [
      { id: 'm-agy', name: 'Antigravity', handle: 'antigravity', agentId: 'antigravity', roleSummary: '主持' },
      { id: 'm-omp', name: 'OMP', handle: 'omp', agentId: 'omp', roleSummary: '推理' },
      { id: 'm-codex', name: 'Codex CLI', handle: 'codex', agentId: 'codex', roleSummary: '校验' },
      { id: 'm-cb', name: 'CodeBuddy', handle: 'codebuddy', agentId: 'codebuddy', roleSummary: '工程' },
      { id: 'm-wb', name: 'WorkBuddy', handle: 'workbuddy', agentId: 'workbuddy', roleSummary: '产品' }
    ];
    const nextAfterDispute = decideNextGroupFloorSpeaker({
      members: fiveMembers,
      latestReplies: [
        {
          memberId: 'm-codex',
          senderName: 'Codex CLI',
          senderHandle: 'codex',
          content:
            '这题有坑，OMP 的 5824 先别急着收卷：对第二条 5678 它是 2A0B，不是 1A1B。逐条回执还没对齐，密码暂时不能判唯一。',
          floor: { action: 'done', target: null }
        }
      ],
      recentSpeakerIds: ['m-agy', 'm-omp', 'm-codex'],
      followUpCount: 2,
      consecutiveDoneCount: 0,
      userText: '我们来玩一个解密游戏 @antigravity 你来出题',
      banterMode: 'smart_pick',
      depthMode: 'natural',
      primaryHostMemberId: 'm-agy'
    });
    expect(nextAfterDispute.continue).toBe(true);
    expect(nextAfterDispute.nextMemberId).toBe('m-agy'); // Host boosted (+6) to judge "这题有坑 / 不能判唯一"!
  });

  it('supports muted/listening members (silent on unmentioned rounds, woken on explicit @mention) and staggered natural +1 continuation', () => {
    const membersWithMuted: GroupParticipantSpec[] = [
      { id: 'm-1', name: 'Alpha', handle: 'alpha', agentId: 'claude', enabled: true },
      { id: 'm-2', name: 'Beta', handle: 'beta', agentId: 'codex', enabled: false },
      { id: 'm-3', name: 'Gamma', handle: 'gamma', agentId: 'gemini', enabled: true },
      { id: 'm-4', name: 'Delta', handle: 'delta', agentId: 'omp', enabled: false }
    ];

    // 1. Unmentioned message -> muted Beta & Delta stay silent
    const openPlan = planGroupTurnWaves({
      members: membersWithMuted,
      userText: '聊聊缓存过期策略',
      mentionedIds: [],
      everyone: false,
      roundMode: 'parallel_burst'
    });
    expect(openPlan.primaryMemberIds).toEqual(['m-1', 'm-3']);

    // 2. Explicit @beta wakes muted Beta as Primary; Delta stays silent; active Alpha & Gamma may banter
    const wakePlan = planGroupTurnWaves({
      members: membersWithMuted,
      userText: '@beta 旁听完了来点评一句',
      mentionedIds: ['m-2'],
      everyone: false,
      banterMode: 'all_chime_in'
    });
    expect(wakePlan.primaryMemberIds).toEqual(['m-2']);
    expect(wakePlan.banterMemberIds.sort()).toEqual(['m-1', 'm-3']);
    expect(wakePlan.banterMemberIds).not.toContain('m-4');

    // Roster prompt annotates listening members
    const rosterPrompt = buildGroupTurnRoleInstructions({
      self: membersWithMuted[0],
      roomName: '测试群',
      turnRole: 'roundtable',
      members: membersWithMuted
    });
    expect(rosterPrompt).toContain('@beta (Beta，当前旁听静音中)');

    // 3. Natural +1 continuation schedules 1~2 staggered teammates excluding lastSpeakerId
    const fiveActive: GroupParticipantSpec[] = [
      { id: 'm-1', name: 'A', handle: 'a', agentId: 'claude', enabled: true },
      { id: 'm-2', name: 'B', handle: 'b', agentId: 'codex', enabled: true },
      { id: 'm-3', name: 'C', handle: 'c', agentId: 'gemini', enabled: true },
      { id: 'm-4', name: 'D', handle: 'd', agentId: 'omp', enabled: true }
    ];
    const contPlan = planGroupTurnWaves({
      members: fiveActive,
      userText: '继续聊一轮',
      mentionedIds: [],
      everyone: false,
      roundMode: 'parallel_burst',
      continueDiscussion: true,
      lastSpeakerId: 'm-1',
      rotationCursor: 0
    });
    expect(contPlan.waves).toHaveLength(2);
    expect(contPlan.waves.every((w) => w.length === 1)).toBe(true);
    expect(contPlan.primaryMemberIds).not.toContain('m-1');
  });

  it('injects persona tension directive for assigned roleSummary and enforces IM short-message rhythm rules', () => {
    const withPersona = buildGroupTurnRoleInstructions({
      self: {
        id: 'm-critic',
        name: 'Codex CLI',
        handle: 'codex',
        agentId: 'codex',
        roleSummary: '红队挑刺 · 专找边界漏洞与反例'
      },
      roomName: '技术评审局',
      turnRole: 'banter',
      members: SAMPLE_MEMBERS,
      isCrossTalk: true,
      relayStep: { current: 2, max: 6 }
    });
    expect(withPersona).toContain('[你的群内角色与观点张力]');
    expect(withPersona).toContain('红队挑刺 · 专找边界漏洞与反例');
    expect(withPersona).toContain('[IM 群聊短消息节奏铁律]');
    expect(withPersona).toContain('≤ 200 字');
    expect(withPersona).toContain('≤ 120 字');
    expect(withPersona).toContain('仅当');

    const withoutPersona = buildGroupTurnRoleInstructions({
      self: {
        id: 'm-plain',
        name: 'Plain',
        handle: 'plain',
        agentId: 'gemini'
      },
      roomName: '自由同事群',
      turnRole: 'roundtable',
      members: SAMPLE_MEMBERS
    });
    expect(withoutPersona).not.toContain('[你的群内角色与观点张力]');
    expect(withoutPersona).toContain('[IM 群聊短消息节奏铁律]');
  });

  it('detects explicit multi-member parallel work splits while excluding casual greetings and single-owner requests', () => {
    expect(
      isExplicitParallelWorkSplit('@alpha 负责前端页面，@beta 负责后端接口', ['m-a', 'm-b'])
    ).toBe(true);
    expect(isExplicitParallelWorkSplit('你们分工各自开独立 worktree 并行实现这两个模块')).toBe(
      true
    );
    expect(isExplicitParallelWorkSplit('Split the work in separate worktrees please')).toBe(true);

    expect(isExplicitParallelWorkSplit('谁帮我打开浏览器查一下天气')).toBe(false);
    expect(isExplicitParallelWorkSplit('我们来玩解密游戏')).toBe(false);
    expect(isExplicitParallelWorkSplit('@alpha @beta 出来打个招呼', ['m-a', 'm-b'])).toBe(false);

    const parallelPrompt = buildGroupTurnRoleInstructions({
      self: SAMPLE_MEMBERS[0],
      roomName: '开发冲刺群',
      turnRole: 'primary',
      members: SAMPLE_MEMBERS,
      isParallelWorkSplit: true
    });
    expect(parallelPrompt).toContain('[本轮已开启多人并行分工模式]');
    expect(parallelPrompt).toContain('spawnWorktree: true');
  });
});
