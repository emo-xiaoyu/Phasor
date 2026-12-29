import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  appendBotGroupMemoryBullet,
  buildGroupTurnRoleInstructions,
  decideNextGroupFloorSpeaker,
  deriveSmartConversationTitle,
  extractFloorDirective,
  extractReactionDirectives,
  getGroupDepthMaxFollowUps,
  type GroupParticipantSpec,
  isSimpleGroupGreeting,
  parseGroupMentions,
  planGroupCrossTalkWaves,
  planGroupTurnWaves,
  readBotGroupMemory,
  reorderRemainingWavesByMentions,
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
