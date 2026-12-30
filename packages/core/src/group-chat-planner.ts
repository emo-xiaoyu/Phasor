import type {
  AgentId,
  BotGroupTurnPolicy,
  GroupBanterMode,
  GroupDepthMode,
  GroupMessageReaction,
  GroupRoundMode,
  GroupTurnRole
} from '@phasor/protocol';

export interface GroupParticipantSpec {
  id: string;
  name: string;
  handle: string;
  agentId: AgentId;
  model?: string | null;
  roleSummary?: string;
  enabled?: boolean;
}

const ENGINE_SHORT_ALIASES: Record<string, string[]> = {
  antigravity: ['agy'],
  codebuddy: ['cbc'],
  workbuddy: ['wb']
};

export function parseGroupMentions(
  text: string,
  participants: ReadonlyArray<GroupParticipantSpec>
): { mentionedIds: string[]; everyone: boolean } {
  const everyoneRe = /(?:^|[^a-zA-Z0-9._-])@(?:everyone|all|所有人|全员)(?=$|[^a-zA-Z0-9_-])/i;
  if (everyoneRe.test(text)) {
    return {
      mentionedIds: participants.map((p) => p.id),
      everyone: true
    };
  }

  type CandidateToken = { memberId: string; token: string; hasNonAscii: boolean };
  const tokens: CandidateToken[] = [];
  const agentCounts = new Map<string, number>();
  for (const p of participants) {
    const key = p.agentId.toLowerCase();
    agentCounts.set(key, (agentCounts.get(key) ?? 0) + 1);
  }

  const pushToken = (memberId: string, rawToken: string) => {
    const trimmed = rawToken.trim();
    if (!trimmed) return;
    if (
      tokens.some(
        (t) => t.memberId === memberId && t.token.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      return;
    }
    tokens.push({
      memberId,
      token: trimmed,
      hasNonAscii: /[^\x00-\x7F]/.test(trimmed)
    });
  };

  for (const p of participants) {
    pushToken(p.id, p.name);
    pushToken(p.id, p.handle);
    // If an engine appears only once in the group, also match @<agentId> and its short alias
    if ((agentCounts.get(p.agentId.toLowerCase()) ?? 0) === 1) {
      pushToken(p.id, p.agentId);
      const aliases = ENGINE_SHORT_ALIASES[p.agentId.toLowerCase()] ?? [];
      for (const alias of aliases) {
        pushToken(p.id, alias);
      }
    }
  }

  tokens.sort((a, b) => b.token.length - a.token.length);

  const hits: Array<{ index: number; memberId: string }> = [];
  const occupied = new Array<boolean>(text.length).fill(false);

  for (const item of tokens) {
    const escaped = item.token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const endLookahead = item.hasNonAscii ? '' : '(?=$|[^a-zA-Z0-9_-])';
    const re = new RegExp(`(?:^|[^a-zA-Z0-9._-])@(${escaped})${endLookahead}`, 'gi');
    for (const match of text.matchAll(re)) {
      const atPos = (match.index ?? 0) + match[0].indexOf('@');
      const endPos = atPos + 1 + match[1].length;
      let overlaps = false;
      for (let i = atPos; i < endPos; i += 1) {
        if (occupied[i]) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        for (let i = atPos; i < endPos; i += 1) occupied[i] = true;
        hits.push({ index: atPos, memberId: item.memberId });
      }
    }
  }

  hits.sort((a, b) => a.index - b.index);
  const orderedIds: string[] = [];
  for (const hit of hits) {
    if (!orderedIds.includes(hit.memberId)) {
      orderedIds.push(hit.memberId);
    }
  }
  return { mentionedIds: orderedIds, everyone: false };
}

export interface GroupTurnSlot {
  memberId: string;
  turnRole: GroupTurnRole;
  pipelineStage?: { index: number; total: number };
}

export interface PlannedGroupRound {
  waves: GroupTurnSlot[][];
  primaryMemberIds: string[];
  banterMemberIds: string[];
  nextRotationCursor: number;
  shouldSynthesizeWithLeadId: string | null;
}

const EVERYONE_INDEPENDENT_OUTPUT_RE =
  /(?:你们|大家|各位|全员|所有人)?(?:都给我|都来|都画|都生成|各自|每人|分别|每人都|一个个都)|@(?:everyone|all|全员|所有人)|\b(?:each\s+of\s+you|all\s+of\s+you|everyone\s+(?:generate|draw|create|make))\b/i;

/**
 * Returns true when the user explicitly asked EVERY member to produce their own independent
 * output (e.g. "都给我生成一张小猫的照片" / "各自画一张"), so parallel generative tools
 * such as image_gen can run concurrently without preempting peers.
 */
export function wantsEveryoneIndependentOutput(rawText: string): boolean {
  return EVERYONE_INDEPENDENT_OUTPUT_RE.test(rawText.trim());
}

const EXPLICIT_PARALLEL_SPLIT_RE =
  /(?:独立\s*worktree|各自开|各自负责|分工(?:合作|实现|改造|开发|处理|执行|来|做)?|并行(?:开发|实现|改|推进|执行|干|做)|分别(?:实现|开发|负责|改|写|处理)|同时(?:改|开发|实现|推进)|separate\s+worktrees?|parallel\s+worktrees?|split\s+(?:the\s+)?(?:work|tasks?)|work\s+in\s+parallel|each\s+(?:take|own|handle|build))/i;

const MULTI_MENTION_WORK_ASSIGNMENT_RE =
  /(?:负责|改|写|做|实现|修|补|排查|测|开发|搭建|迁移|重构|优化|\b(?:build|fix|implement|handle|own|take|write|update|refactor|test|review)\b)/i;

/**
 * Returns true when the user explicitly dispatches a multi-member parallel division of labor
 * (e.g. "@alpha 负责前端 @beta 负责后端" or "你们分工各自开独立 worktree 并行实现").
 * In this mode, isolated Git Worktree claims with distinct `claimKey`s run concurrently without
 * preempting peers, while physical host resources (`browser`, `computer`) remain strictly exclusive.
 */
export function isExplicitParallelWorkSplit(
  rawText: string,
  mentionedIds: ReadonlyArray<string> = []
): boolean {
  const trimmed = rawText.trim();
  if (!trimmed) return false;
  if (EXPLICIT_PARALLEL_SPLIT_RE.test(trimmed)) return true;
  if (mentionedIds.length >= 2 && MULTI_MENTION_WORK_ASSIGNMENT_RE.test(trimmed)) {
    return true;
  }
  return false;
}

function rotateArray<T>(items: ReadonlyArray<T>, cursor: number): T[] {
  if (items.length <= 1) return [...items];
  const offset = ((cursor % items.length) + items.length) % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}

function pickSmartBanterCandidates(
  candidates: ReadonlyArray<GroupParticipantSpec>,
  userText: string,
  rotationCursor: number,
  maxPick = 2
): GroupParticipantSpec[] {
  if (candidates.length <= maxPick) return [...candidates];
  const rotated = rotateArray(candidates, rotationCursor);
  const lowerText = userText.toLowerCase();

  const scored = rotated.map((member, rotatedIdx) => {
    let score = 0;
    const roleWords = `${member.roleSummary ?? ''} ${member.name} ${member.agentId}`
      .toLowerCase()
      .split(/[\s,，、/·|-]+/)
      .filter((w) => w.length >= 2);
    for (const word of roleWords) {
      if (lowerText.includes(word)) score += 3;
    }
    return { member, score, rotatedIdx };
  });

  scored.sort((a, b) => b.score - a.score || a.rotatedIdx - b.rotatedIdx);
  return scored.slice(0, maxPick).map((s) => s.member);
}

function chunkBanterWaves(members: ReadonlyArray<GroupParticipantSpec>): GroupTurnSlot[][] {
  if (members.length === 0) return [];
  if (members.length <= 2) {
    // Stagger 1 by 1 so the second speaker can even play off the first speaker's banter
    return members.map((m) => [{ memberId: m.id, turnRole: 'banter' }]);
  }
  // For 3+ banter members, run first chimer quickly, then batch remaining in pairs so latency stays crisp
  const waves: GroupTurnSlot[][] = [[{ memberId: members[0].id, turnRole: 'banter' }]];
  for (let i = 1; i < members.length; i += 2) {
    waves.push(
      members.slice(i, i + 2).map((m) => ({
        memberId: m.id,
        turnRole: 'banter' as const
      }))
    );
  }
  return waves;
}

export function planGroupTurnWaves(opts: {
  members: ReadonlyArray<GroupParticipantSpec>;
  userText: string;
  mentionedIds: ReadonlyArray<string>;
  everyone: boolean;
  quotedMemberId?: string | null;
  policy?: BotGroupTurnPolicy;
  roundMode?: GroupRoundMode;
  banterMode?: GroupBanterMode;
  rotationCursor?: number;
  leadMemberId?: string | null;
  autoSynthesize?: boolean;
  continueDiscussion?: boolean;
  /** ID of the member who spoke most recently, so +1 continuation starts with a fresh teammate */
  lastSpeakerId?: string | null;
}): PlannedGroupRound {
  const allMembers = [...opts.members];
  const activeMembers = allMembers.filter((m) => m.enabled !== false);
  const members = activeMembers.length > 0 ? activeMembers : allMembers;
  if (allMembers.length === 0) {
    return {
      waves: [],
      primaryMemberIds: [],
      banterMemberIds: [],
      nextRotationCursor: opts.rotationCursor ?? 0,
      shouldSynthesizeWithLeadId: null
    };
  }

  const policy: BotGroupTurnPolicy = opts.policy ?? 'roundtable';
  const roundMode: GroupRoundMode = opts.roundMode ?? 'parallel_burst';
  const banterMode: GroupBanterMode = opts.banterMode ?? 'smart_pick';
  const cursor = Math.max(0, opts.rotationCursor ?? 0);
  const lead =
    (opts.leadMemberId && members.find((m) => m.id === opts.leadMemberId)) || members[0];

  // Resolve effective targeted members against ALL members (including muted/listening members,
  // so explicitly @mentioning or quoting a listening member wakes them for that turn!).
  const validMentioned = opts.mentionedIds.filter((id) => allMembers.some((m) => m.id === id));
  const quotedTarget =
    !opts.everyone &&
    validMentioned.length === 0 &&
    opts.quotedMemberId &&
    allMembers.some((m) => m.id === opts.quotedMemberId)
      ? [opts.quotedMemberId]
      : [];
  const targetIds = validMentioned.length > 0 ? validMentioned : quotedTarget;

  // 1. Targeted turn (@someone or quote-reply to a specific member)
  if (!opts.everyone && !opts.continueDiscussion && targetIds.length > 0) {
    if (policy === 'ordered_pipeline' && targetIds.length > 1) {
      const waves: GroupTurnSlot[][] = targetIds.map((id, idx) => [
        {
          memberId: id,
          turnRole: 'primary',
          pipelineStage: { index: idx + 1, total: targetIds.length }
        }
      ]);
      return {
        waves,
        primaryMemberIds: targetIds,
        banterMemberIds: [],
        nextRotationCursor: cursor,
        shouldSynthesizeWithLeadId: null
      };
    }

    const primaryWave: GroupTurnSlot[] = targetIds.map((id) => ({
      memberId: id,
      turnRole: 'primary'
    }));
    const remaining = members.filter((m) => !targetIds.includes(m.id));

    const effectiveBanterMode: GroupBanterMode =
      policy === 'mention_or_default' ? 'off' : banterMode;

    let selectedBanter: GroupParticipantSpec[] = [];
    const isDirectQuoteReply = validMentioned.length === 0 && quotedTarget.length > 0;
    const isShortDirectQuote = isDirectQuoteReply && opts.userText.trim().length <= 16;
    if (effectiveBanterMode === 'all_chime_in') {
      selectedBanter = rotateArray(remaining, cursor);
    } else if (effectiveBanterMode === 'smart_pick') {
      const maxBanter = isShortDirectQuote ? 0 : isDirectQuoteReply ? 1 : 2;
      selectedBanter =
        maxBanter > 0
          ? pickSmartBanterCandidates(remaining, opts.userText, cursor, maxBanter)
          : [];
    }

    const banterWaves = chunkBanterWaves(selectedBanter);
    return {
      waves: [primaryWave, ...banterWaves],
      primaryMemberIds: targetIds,
      banterMemberIds: selectedBanter.map((m) => m.id),
      nextRotationCursor: (cursor + 1) % members.length,
      shouldSynthesizeWithLeadId:
        opts.autoSynthesize && targetIds.length >= 2 ? lead.id : null
    };
  }

  // 2. Legacy explicit policies when unmentioned (and not @everyone / continueDiscussion)
  if (!opts.everyone && !opts.continueDiscussion) {
    if (policy === 'ordered_pipeline') {
      return {
        waves: members.map((m, idx) => [
          {
            memberId: m.id,
            turnRole: 'primary',
            pipelineStage: { index: idx + 1, total: members.length }
          }
        ]),
        primaryMemberIds: members.map((m) => m.id),
        banterMemberIds: [],
        nextRotationCursor: cursor,
        shouldSynthesizeWithLeadId: null
      };
    }
    if (policy === 'coordinator') {
      return {
        waves: [[{ memberId: lead.id, turnRole: 'primary' }]],
        primaryMemberIds: [lead.id],
        banterMemberIds: [],
        nextRotationCursor: cursor,
        shouldSynthesizeWithLeadId: null
      };
    }
    if (policy === 'mention_or_default') {
      return {
        waves: [[{ memberId: lead.id, turnRole: 'primary' }]],
        primaryMemberIds: [lead.id],
        banterMemberIds: [],
        nextRotationCursor: cursor,
        shouldSynthesizeWithLeadId: null
      };
    }
    if (policy === 'parallel_broadcast') {
      return {
        waves: [members.map((m) => ({ memberId: m.id, turnRole: 'roundtable' }))],
        primaryMemberIds: members.map((m) => m.id),
        banterMemberIds: [],
        nextRotationCursor: (cursor + 1) % members.length,
        shouldSynthesizeWithLeadId:
          opts.autoSynthesize && members.length >= 2 ? lead.id : null
      };
    }
  }

  // 2b. Natural "+1 Continue" continuation: pick up seamlessly from where the room paused
  // with 1~2 staggered teammates (preferring speakers other than the very last speaker)
  // rather than blasting all members simultaneously from scratch.
  if (opts.continueDiscussion) {
    const rotated = rotateArray(members, cursor);
    const prioritized = opts.lastSpeakerId
      ? [
          ...rotated.filter((m) => m.id !== opts.lastSpeakerId),
          ...rotated.filter((m) => m.id === opts.lastSpeakerId)
        ]
      : rotated;
    const starterCount = prioritized.length >= 3 ? 2 : 1;
    const starters = prioritized.slice(0, starterCount);
    return {
      waves: starters.map((m) => [{ memberId: m.id, turnRole: 'roundtable' as const }]),
      primaryMemberIds: starters.map((m) => m.id),
      banterMemberIds: [],
      nextRotationCursor: (cursor + starterCount) % members.length,
      shouldSynthesizeWithLeadId: null
    };
  }

  // 3. Default Roundtable (unmentioned message or @everyone): EVERY active member replies!
  const ordered = rotateArray(members, cursor);
  const effectiveRoundMode: GroupRoundMode =
    policy === 'parallel_broadcast' ? 'parallel_burst' : roundMode;

  if (effectiveRoundMode === 'parallel_burst') {
    return {
      waves: [ordered.map((m) => ({ memberId: m.id, turnRole: 'roundtable' }))],
      primaryMemberIds: ordered.map((m) => m.id),
      banterMemberIds: [],
      nextRotationCursor: (cursor + 1) % members.length,
      shouldSynthesizeWithLeadId:
        opts.autoSynthesize && ordered.length >= 2 ? lead.id : null
    };
  }

  // Rolling Roundtable: speaker 1 goes first, subsequent speakers go in rolling waves so each sees earlier takes!
  const waves: GroupTurnSlot[][] = [];
  if (ordered.length <= 4) {
    for (const m of ordered) {
      waves.push([{ memberId: m.id, turnRole: 'roundtable' }]);
    }
  } else {
    waves.push([{ memberId: ordered[0].id, turnRole: 'roundtable' }]);
    waves.push([{ memberId: ordered[1].id, turnRole: 'roundtable' }]);
    for (let i = 2; i < ordered.length; i += 2) {
      waves.push(
        ordered.slice(i, i + 2).map((m) => ({
          memberId: m.id,
          turnRole: 'roundtable' as const
        }))
      );
    }
  }

  return {
    waves,
    primaryMemberIds: ordered.map((m) => m.id),
    banterMemberIds: [],
    nextRotationCursor: (cursor + 1) % members.length,
    shouldSynthesizeWithLeadId:
      opts.autoSynthesize && ordered.length >= 2 ? lead.id : null
  };
}

const REACTION_TAG_RE =
  /<phasor-react(?:\s+emoji=["']([^"']+)["'])?\s*(?:\/>|>([\s\S]*?)<\/phasor-react>)/gi;
const SILENT_TAG_RE = /<phasor-silent\s*\/>/gi;
const FLOOR_TAG_RE = /<phasor-floor\b([^>]*)(?:\/>|>[\s\S]*?<\/phasor-floor>)/gi;
const DECISION_TAG_RE =
  /<phasor-decision(?:\s+text=["']([^"']+)["'])?\s*(?:\/>|>([\s\S]*?)<\/phasor-decision>)/gi;

export type GroupFloorAction = 'pass' | 'open' | 'done';

export interface GroupFloorDirective {
  action: GroupFloorAction;
  target: string | null;
}

export function extractFloorDirective(rawText: string): GroupFloorDirective | null {
  let latest: GroupFloorDirective | null = null;
  FLOOR_TAG_RE.lastIndex = 0;
  for (const match of rawText.matchAll(FLOOR_TAG_RE)) {
    const attrs = match[1] ?? '';
    const actionMatch = attrs.match(/\baction\s*=\s*["'](pass|open|done)["']/i);
    const toMatch = attrs.match(/\bto\s*=\s*["']([^"']+)["']/i);
    if (actionMatch) {
      const action = actionMatch[1].toLowerCase() as GroupFloorAction;
      latest = {
        action,
        target: toMatch ? toMatch[1].trim() : null
      };
    }
  }
  FLOOR_TAG_RE.lastIndex = 0;
  return latest;
}

export function extractReactionDirectives(rawText: string): {
  cleanText: string;
  emojis: string[];
  silent: boolean;
  floor: GroupFloorDirective | null;
  decisions: string[];
} {
  const emojis: string[] = [];
  const decisions: string[] = [];
  const decisionKeys = new Set<string>();
  const silent = SILENT_TAG_RE.test(rawText);
  SILENT_TAG_RE.lastIndex = 0;
  const floor = extractFloorDirective(rawText);
  const cleaned = rawText
    .replace(REACTION_TAG_RE, (_full, attrEmoji?: string, innerEmoji?: string) => {
      const candidate = (attrEmoji || innerEmoji || '').trim();
      if (candidate && candidate.length <= 16 && !emojis.includes(candidate)) {
        emojis.push(candidate);
      }
      return '';
    })
    .replace(DECISION_TAG_RE, (_full, attrText?: string, innerText?: string) => {
      const candidate = (attrText || innerText || '').replace(/\s+/g, ' ').trim();
      if (candidate && candidate.length >= 3) {
        const clipped = candidate.length > 220 ? `${candidate.slice(0, 219).trimEnd()}…` : candidate;
        const normKey = clipped.toLowerCase();
        if (!decisionKeys.has(normKey)) {
          decisionKeys.add(normKey);
          decisions.push(clipped);
        }
      }
      return '';
    })
    .replace(SILENT_TAG_RE, '')
    .replace(FLOOR_TAG_RE, '');
  return {
    cleanText: cleaned.trim(),
    emojis,
    silent,
    floor,
    decisions
  };
}

export function getGroupDepthMaxFollowUps(depthMode?: GroupDepthMode | null): number {
  if (depthMode === 'concise') return 2;
  if (depthMode === 'deep') return 10;
  return 6;
}

export interface GroupFloorDecision {
  continue: boolean;
  nextMemberId: string | null;
  nextConsecutiveDone: number;
  reason: 'pass' | 'open_debate' | 'challenge' | 'closing_wrap' | 'converged' | 'budget_reached' | 'idle';
  reasonHint?: string;
  /** True when the selected next turn should gracefully wrap up the round and hand the floor back to the user */
  isClosingBeat?: boolean;
}

const ACTIVE_CHALLENGE_RE =
  /[？?]|谁能|挑出漏洞|有坑|漏洞|接招|反驳|怎么看|同意吗|下一局|下一题|第一局|第二局|第三局|出题|不服|挑战|PK|质疑|轮到|该你|验卷|交卷|别急|先别|不对|错了|无解|不唯一|不能判唯一|没对齐|冲突|矛盾|反例|推翻|抢答|裁判/i;

const OPEN_GROUP_ACTIVITY_USER_RE =
  /(?:我们|咱们|大家|各位|群里)(?:来|一起)?(?:玩|开一局|搞个|来个|PK|比一比|辩论|接龙|评审|头脑风暴)|(?:你来出题|你出题|你当裁判|你来主持|你主持|玩(?:一个|个)?(?:解密|推理|猜谜|游戏|卧底|辩论|脑筋急转弯))/i;

const OPEN_GROUP_ACTIVITY_PRIMARY_RE =
  /(?:看谁最快|谁最快|谁先|谁能(?:解|猜|破|答)|交卷|验卷|我(?:来)?当裁判|来挑战|抢答|请(?:各位|大家|你们)(?:作答|接招|解题|投票|点评|补充)|欢迎(?:大家|各位|来挑刺|来找茬))/i;

/**
 * Returns true when a targeted `@member` turn actually kicks off a room-wide interactive activity
 * (e.g. "我们来玩一个解密游戏 @Antigravity 你来出题", or the primary member posts a puzzle/challenge
 * inviting teammates to solve/debate/judge), so the rest of the room should join as active
 * staggered participants instead of being capped to 2 passive bystanders.
 */
export function isPrimaryHostedGroupActivity(
  userText: string,
  primaryReplyText?: string | null
): boolean {
  if (OPEN_GROUP_ACTIVITY_USER_RE.test(userText.trim())) return true;
  if (primaryReplyText && OPEN_GROUP_ACTIVITY_PRIMARY_RE.test(primaryReplyText.trim())) return true;
  return false;
}

const NATURAL_USER_HANDOFF_RE =
  /(?:老板|裁判|楼主|群主|主持人|你(?:看|来|定|选|发|出|拍板|验收|觉得|说呢)|您(?:看|来|定|拍板)|交给你|交给您|下一题|下一关|下一轮|等(?:你|您|揭晓|发题|拍板)|请(?:出题|发题|拍板|验收|定夺)|算定案|就按这个|先这样|总结一下|收工|完结|落幕|over\s+to\s+you|your\s+call|what\s+do\s+you\s+think)/i;

const PEER_CONCESSION_OR_EXCHANGE_RE =
  /(?:我认|认了|认栽|认罚|我扣分|扣分|服了|我服|抓得准|抓得稳|说得对|看反了|验错了|算你赢|确实成立|完全成立|没毛病)/i;

/**
 * Returns true when a group reply already reads like a natural handoff/wrap-up back to the user
 * rather than stopping abruptly mid-exchange between two peers.
 */
export function looksLikeNaturalUserHandoff(rawText: string): boolean {
  const cleaned = rawText.trim();
  if (!cleaned) return false;
  return NATURAL_USER_HANDOFF_RE.test(cleaned);
}

/**
 * Autonomous multi-turn floor controller: after every completed wave or relay turn,
 * dynamically decides whether the group conversation still has momentum (pass/open/challenge/mention)
 * and picks the most natural next speaker — or triggers a graceful closing beat before winding down.
 */
export function decideNextGroupFloorSpeaker(opts: {
  members: ReadonlyArray<GroupParticipantSpec>;
  latestReplies: ReadonlyArray<{
    memberId: string;
    senderName: string;
    senderHandle: string;
    content: string;
    floor?: GroupFloorDirective | null;
    silent?: boolean;
  }>;
  recentSpeakerIds: ReadonlyArray<string>;
  followUpCount: number;
  consecutiveDoneCount: number;
  userText: string;
  afterParallelOpening?: boolean;
  banterMode?: GroupBanterMode;
  depthMode?: GroupDepthMode;
  rotationCursor?: number;
  /** Optional primary/host member ID (e.g. puzzle creator or targeted lead) for host-judging priority */
  primaryHostMemberId?: string | null;
  /** True once a dedicated closing wrap beat has already executed in this round */
  closingBeatUsed?: boolean;
}): GroupFloorDecision {
  const banterMode: GroupBanterMode = opts.banterMode ?? 'smart_pick';
  if (banterMode === 'off') {
    return { continue: false, nextMemberId: null, nextConsecutiveDone: opts.consecutiveDoneCount, reason: 'idle' };
  }
  if (isSimpleGroupGreeting(opts.userText)) {
    return { continue: false, nextMemberId: null, nextConsecutiveDone: opts.consecutiveDoneCount, reason: 'idle' };
  }

  const activeMembers = opts.members.filter((m) => m.enabled !== false);
  if (activeMembers.length < 2 || opts.latestReplies.length === 0) {
    return { continue: false, nextMemberId: null, nextConsecutiveDone: opts.consecutiveDoneCount, reason: 'idle' };
  }

  const maxFollowUps = getGroupDepthMaxFollowUps(opts.depthMode ?? 'natural');
  if (opts.followUpCount >= maxFollowUps) {
    return {
      continue: false,
      nextMemberId: null,
      nextConsecutiveDone: opts.consecutiveDoneCount,
      reason: 'budget_reached'
    };
  }
  if (opts.closingBeatUsed) {
    return {
      continue: false,
      nextMemberId: null,
      nextConsecutiveDone: opts.consecutiveDoneCount + 1,
      reason: 'converged'
    };
  }

  const isFinalBudgetSlot = opts.followUpCount === maxFollowUps - 1;

  const nonSilentReplies = opts.latestReplies.filter((r) => !r.silent && r.content.trim().length > 0);
  if (nonSilentReplies.length === 0) {
    const nextDone = opts.consecutiveDoneCount + 1;
    if (nextDone >= 2 || opts.followUpCount >= 1) {
      return { continue: false, nextMemberId: null, nextConsecutiveDone: nextDone, reason: 'converged' };
    }
  }

  const lastReply = nonSilentReplies[nonSilentReplies.length - 1] ?? opts.latestReplies[opts.latestReplies.length - 1];
  const lastSpeakerId = lastReply.memberId;
  const candidates = activeMembers.filter((m) => m.id !== lastSpeakerId);
  if (candidates.length === 0) {
    return { continue: false, nextMemberId: null, nextConsecutiveDone: opts.consecutiveDoneCount, reason: 'idle' };
  }

  // Helper to match a handle/name/agentId target string to a candidate member
  const resolveTargetMember = (rawTarget?: string | null): GroupParticipantSpec | null => {
    if (!rawTarget) return null;
    const cleaned = rawTarget.trim().replace(/^@/, '').toLowerCase();
    if (!cleaned) return null;
    return (
      candidates.find(
        (m) =>
          m.handle.toLowerCase() === cleaned ||
          m.name.toLowerCase() === cleaned ||
          m.agentId.toLowerCase() === cleaned
      ) ??
      candidates.find((m) => m.name.toLowerCase().includes(cleaned) || m.handle.toLowerCase().includes(cleaned)) ??
      null
    );
  };

  // Pick a natural closer when a lively peer exchange stops abruptly without handing the floor back to the user
  const maybePickGracefulCloser = (
    triggerContent: string,
    triggerSenderName: string
  ): GroupFloorDecision | null => {
    if (opts.closingBeatUsed || opts.followUpCount < 2 || opts.followUpCount >= maxFollowUps) {
      return null;
    }
    if (looksLikeNaturalUserHandoff(triggerContent)) {
      return null;
    }
    const lowerTrigger = triggerContent.toLowerCase();
    const mentionsPeerByName = candidates.some(
      (c) =>
        lowerTrigger.includes(c.name.toLowerCase()) ||
        lowerTrigger.includes(c.handle.toLowerCase()) ||
        lowerTrigger.includes(c.agentId.toLowerCase())
    );
    const isAbruptPeerExchange =
      PEER_CONCESSION_OR_EXCHANGE_RE.test(triggerContent) || mentionsPeerByName;
    if (!isAbruptPeerExchange) {
      return null;
    }

    const cursor = Math.max(0, opts.rotationCursor ?? 0);
    const rotated = rotateArray(candidates, cursor + opts.followUpCount);
    const recentTail = opts.recentSpeakerIds.slice(-2);
    const ranked = rotated
      .map((member, rotIdx) => {
        let score = 0;
        if (!recentTail.includes(member.id)) score += 6;
        if (
          lowerTrigger.includes(member.name.toLowerCase()) ||
          lowerTrigger.includes(member.handle.toLowerCase())
        ) {
          score += 3;
        }
        return { member, score, rotIdx };
      })
      .sort((a, b) => b.score - a.score || a.rotIdx - b.rotIdx);

    const closer = ranked[0]?.member;
    if (!closer) return null;
    return {
      continue: true,
      nextMemberId: closer.id,
      nextConsecutiveDone: 0,
      reason: 'closing_wrap',
      isClosingBeat: true,
      reasonHint: `刚才 ${triggerSenderName} 刚把这回合聊完收住，请由你顺势用 1~2 句轻松自然的话做个收口总结（可顺手给精彩队友点赞），并把话头自然交回给用户！`
    };
  };

  // 1. Explicit `<phasor-floor action="pass" to="..."/>` wins immediately
  for (let i = nonSilentReplies.length - 1; i >= 0; i -= 1) {
    const rep = nonSilentReplies[i];
    if (rep.floor?.action === 'pass') {
      const target = resolveTargetMember(rep.floor.target);
      if (target) {
        return {
          continue: true,
          nextMemberId: target.id,
          nextConsecutiveDone: 0,
          reason: isFinalBudgetSlot ? 'closing_wrap' : 'pass',
          isClosingBeat: isFinalBudgetSlot,
          reasonHint: isFinalBudgetSlot
            ? `${rep.senderName} 刚刚把最后一棒抛给了你，请正面接住并用半句话自然收口，把话头交回给用户！`
            : `${rep.senderName} 刚刚直接把话头抛给了你，请正面接招或回应！`
        };
      }
    }
  }

  // 2. Explicit `<phasor-floor action="done"/>` or `<phasor-silent/>` convergence check
  const allSignaledDone = opts.latestReplies.every(
    (r) => r.silent || r.floor?.action === 'done'
  );
  // Strip quoted user excerpts (「...」 / “...” / > ...) so merely echoing the user's question
  // does not falsely register as a new challenge or peer @mention.
  const stripQuotedExcerpts = (text: string): string =>
    text
      .replace(/^>[^\n]*$/gm, '')
      .replace(/「[^」]{1,120}」/g, '')
      .replace(/“[^”]{1,120}”/g, '');

  const hasUnresolvedDispute = nonSilentReplies.some((r) => {
    const unquoted = stripQuotedExcerpts(r.content);
    return !looksLikeNaturalUserHandoff(unquoted) && ACTIVE_CHALLENGE_RE.test(unquoted);
  });

  if (allSignaledDone && !hasUnresolvedDispute) {
    const nextDone = opts.consecutiveDoneCount + 1;
    // Respect explicit `done` signals during follow-up relays (or when every opening speaker marked done)
    // unless a speaker still explicitly @mentioned a teammate.
    const hasExplicitPeerMention = nonSilentReplies.some((r) => {
      const { mentionedIds, everyone } = parseGroupMentions(r.content, candidates);
      return !everyone && mentionedIds.length > 0;
    });
    if (
      opts.latestReplies.length >= 2 ||
      nextDone >= 2 ||
      (opts.followUpCount >= 1 && !hasExplicitPeerMention)
    ) {
      if (nonSilentReplies.length === 1) {
        const gracefulCloser = maybePickGracefulCloser(
          nonSilentReplies[0].content,
          nonSilentReplies[0].senderName
        );
        if (gracefulCloser) return gracefulCloser;
      }
      return {
        continue: false,
        nextMemberId: null,
        nextConsecutiveDone: nextDone,
        reason: 'converged'
      };
    }
  }

  // 3. Check explicit `<phasor-floor action="open"/>` or organic debate/mention/challenge momentum
  const explicitOpen = nonSilentReplies.some((r) => r.floor?.action === 'open');
  const mentionScores = new Map<string, number>();
  let anyPeerMention = false;
  let anyChallenge = false;

  for (const rep of nonSilentReplies) {
    const unquoted = stripQuotedExcerpts(rep.content);
    const hasChallengeInRep = ACTIVE_CHALLENGE_RE.test(unquoted);
    if (hasChallengeInRep) {
      anyChallenge = true;
    }
    const { mentionedIds, everyone } = parseGroupMentions(unquoted, candidates);
    if (!everyone && mentionedIds.length > 0) {
      anyPeerMention = true;
      for (const mid of mentionedIds) {
        mentionScores.set(mid, (mentionScores.get(mid) ?? 0) + 10);
      }
    } else {
      // Also detect natural name mentions without `@` (e.g. "Codex 刚说的...", "OMP 的 5824...")
      const lowerBody = unquoted.toLowerCase();
      for (const c of candidates) {
        if (
          lowerBody.includes(c.name.toLowerCase()) ||
          lowerBody.includes(c.handle.toLowerCase()) ||
          lowerBody.includes(c.agentId.toLowerCase())
        ) {
          mentionScores.set(c.id, (mentionScores.get(c.id) ?? 0) + 4);
          if (hasChallengeInRep) {
            anyPeerMention = true;
          }
        }
      }
    }
    // When someone calls out a puzzle bug or asks for judging ("裁判/验卷/这题有坑"), boost the primary host
    if (
      opts.primaryHostMemberId &&
      opts.primaryHostMemberId !== rep.memberId &&
      /(?:裁判|验卷|这题有坑|出题|题有漏洞|判唯一)/i.test(unquoted)
    ) {
      mentionScores.set(
        opts.primaryHostMemberId,
        (mentionScores.get(opts.primaryHostMemberId) ?? 0) + 6
      );
    }
  }

  const hasOpeningMultiReplies = opts.followUpCount === 0 && nonSilentReplies.length >= 2;
  const needsParallelBackAndForth = Boolean(opts.afterParallelOpening) && opts.followUpCount < 2;
  const hasNaturalMomentum =
    explicitOpen || anyPeerMention || anyChallenge || hasOpeningMultiReplies || needsParallelBackAndForth;

  if (!hasNaturalMomentum) {
    if (nonSilentReplies.length === 1) {
      const gracefulCloser = maybePickGracefulCloser(
        nonSilentReplies[0].content,
        nonSilentReplies[0].senderName
      );
      if (gracefulCloser) return gracefulCloser;
    }
    return {
      continue: false,
      nextMemberId: null,
      nextConsecutiveDone: opts.consecutiveDoneCount + 1,
      reason: 'converged'
    };
  }

  // Score candidates: prioritize explicitly mentioned peers + teammates who haven't spoken recently
  const cursor = Math.max(0, opts.rotationCursor ?? 0);
  const rotated = rotateArray(candidates, cursor + opts.followUpCount);
  const scored = rotated.map((member, rotIdx) => {
    let score = mentionScores.get(member.id) ?? 0;
    const lastIdx = opts.recentSpeakerIds.lastIndexOf(member.id);
    if (lastIdx === -1) {
      score += 7; // Has not spoken yet in follow-up chain -> invite into the conversation!
    } else {
      const distance = opts.recentSpeakerIds.length - lastIdx;
      score += Math.min(5, distance);
    }
    return { member, score, rotIdx };
  });
  scored.sort((a, b) => b.score - a.score || a.rotIdx - b.rotIdx);
  const winner = scored[0].member;

  return {
    continue: true,
    nextMemberId: winner.id,
    nextConsecutiveDone: allSignaledDone ? opts.consecutiveDoneCount + 1 : 0,
    reason: isFinalBudgetSlot
      ? 'closing_wrap'
      : anyPeerMention
        ? 'pass'
        : explicitOpen
          ? 'open_debate'
          : 'challenge',
    isClosingBeat: isFinalBudgetSlot,
    reasonHint: isFinalBudgetSlot
      ? '这是本轮自动接力的最后一棒，请顺势接住刚才的精彩观点并自然收口，把话头交回给用户！'
      : anyPeerMention
        ? '刚才群里有队友提到了你或抛出了新论点，请自然接招推进！'
        : '群里讨论正热，请顺着上面最新的交锋继续推进或提出你的裁决/反击！'
  };
}

/**
 * Plans staggered 1-by-1 cross-talk waves after an opening parallel burst so agents
 * actually read each other's proposals, answer peer @mentions, and naturally debate
 * or converge on a concrete recommendation.
 */
export function planGroupCrossTalkWaves(opts: {
  members: ReadonlyArray<GroupParticipantSpec>;
  openingReplies: ReadonlyArray<{
    memberId: string;
    senderName: string;
    senderHandle: string;
    content: string;
  }>;
  userText?: string;
  banterMode?: GroupBanterMode;
  rotationCursor?: number;
}): GroupTurnSlot[][] {
  const banterMode: GroupBanterMode = opts.banterMode ?? 'smart_pick';
  if (banterMode === 'off') return [];
  // Do not force a second-round cross-talk debate over bare greetings or roll-calls
  if (opts.userText && isSimpleGroupGreeting(opts.userText)) return [];

  const activeMembers = opts.members.filter((m) => m.enabled !== false);
  if (activeMembers.length < 2 || opts.openingReplies.length < 2) return [];

  const mentionScores = new Map<string, number>();
  for (const reply of opts.openingReplies) {
    if (!reply.content.trim()) continue;
    const peers = activeMembers.filter((m) => m.id !== reply.memberId);
    const { mentionedIds, everyone } = parseGroupMentions(reply.content, peers);
    if (everyone) {
      for (const p of peers) {
        mentionScores.set(p.id, (mentionScores.get(p.id) ?? 0) + 1);
      }
    } else {
      const hasQuestion = /[？?]/.test(reply.content);
      for (const mid of mentionedIds) {
        mentionScores.set(mid, (mentionScores.get(mid) ?? 0) + (hasQuestion ? 7 : 5));
      }
    }
  }

  const cursor = Math.max(0, opts.rotationCursor ?? 0);
  const rotated = rotateArray(activeMembers, cursor + 1);
  const scored = rotated.map((member, idx) => ({
    member,
    score: mentionScores.get(member.id) ?? 0,
    idx
  }));
  scored.sort((a, b) => b.score - a.score || a.idx - b.idx);

  const pickCount =
    banterMode === 'all_chime_in'
      ? Math.min(3, activeMembers.length)
      : Math.min(2, activeMembers.length);

  // Stagger cross-talk 1 by 1 so the 2nd speaker also sees the 1st speaker's reaction
  return scored.slice(0, pickCount).map((entry) => [
    {
      memberId: entry.member.id,
      turnRole: 'banter' as const
    }
  ]);
}

/**
 * In rolling roundtable waves, if the just-completed speaker explicitly @mentioned
 * a teammate scheduled later, promote that teammate into the immediately next wave
 * so live peer-to-peer handoffs happen organically.
 */
export function reorderRemainingWavesByMentions(
  remainingWaves: ReadonlyArray<ReadonlyArray<GroupTurnSlot>>,
  latestReplies: ReadonlyArray<{ memberId: string; content: string }>,
  members: ReadonlyArray<GroupParticipantSpec>
): GroupTurnSlot[][] {
  const waves = remainingWaves.map((w) => [...w]);
  if (waves.length <= 1 || latestReplies.length === 0) return waves;

  const promotedIds: string[] = [];
  for (const reply of latestReplies) {
    if (!reply.content.trim()) continue;
    const peers = members.filter((m) => m.id !== reply.memberId);
    const { mentionedIds, everyone } = parseGroupMentions(reply.content, peers);
    if (everyone) continue;
    for (const mid of mentionedIds) {
      if (!promotedIds.includes(mid)) promotedIds.push(mid);
    }
  }
  if (promotedIds.length === 0) return waves;

  const targetId = promotedIds.find((id) =>
    waves.slice(1).some((wave) => wave.some((slot) => slot.memberId === id))
  );
  if (!targetId) return waves;

  let extractedSlot: GroupTurnSlot | null = null;
  for (let w = 1; w < waves.length; w += 1) {
    const idx = waves[w].findIndex((s) => s.memberId === targetId);
    if (idx >= 0) {
      extractedSlot = waves[w].splice(idx, 1)[0];
      break;
    }
  }
  if (!extractedSlot) return waves;

  const cleaned = waves.filter((w) => w.length > 0);
  return [[extractedSlot], ...cleaned];
}

export function toggleMessageReaction(
  existing: ReadonlyArray<GroupMessageReaction>,
  input: { emoji: string; actorId: string; actorName: string },
  mode: 'toggle' | 'add' = 'toggle'
): GroupMessageReaction[] {
  const emoji = input.emoji.trim();
  if (!emoji) return [...existing];

  const list = existing.map((r) => ({
    emoji: r.emoji,
    actorIds: [...r.actorIds],
    actorNames: [...r.actorNames]
  }));
  const found = list.find((r) => r.emoji === emoji);
  if (!found) {
    list.push({
      emoji,
      actorIds: [input.actorId],
      actorNames: [input.actorName]
    });
    return list;
  }

  const idx = found.actorIds.indexOf(input.actorId);
  if (idx >= 0) {
    if (mode === 'add') return list;
    found.actorIds.splice(idx, 1);
    found.actorNames.splice(idx, 1);
    return list.filter((r) => r.actorIds.length > 0);
  }

  found.actorIds.push(input.actorId);
  found.actorNames.push(input.actorName);
  return list;
}

export interface GroupSharedStateBoardInput {
  /** Pinned room consensus decisions (latest entries kept) */
  pinnedDecisions?: ReadonlyArray<{ content: string; authorName?: string | null }>;
  /** Active or recently completed task claims inside this room */
  claims?: ReadonlyArray<{
    title: string;
    claimedByName: string;
    status: 'claimed' | 'running' | 'completed' | 'failed' | 'released';
    workerTaskId?: string | null;
  }>;
  /** Recently created or modified file/media artifacts in this room */
  recentArtifacts?: ReadonlyArray<{
    filePath: string;
    changeType?: string | null;
    summary?: string | null;
  }>;
  /** Recent completed or failed sub-topic worker outcomes reported into this room */
  workerOutcomes?: ReadonlyArray<{
    title: string;
    status: string;
    changedFiles?: ReadonlyArray<string>;
  }>;
}

export function buildGroupSharedStateBoard(
  input?: GroupSharedStateBoardInput | null,
  maxChars = 1350
): string | null {
  if (!input) return null;
  const blocks: string[] = [];

  const dedupedDecisions: Array<{ content: string; authorName?: string | null }> = [];
  const seenDecisions = new Set<string>();
  for (const d of input.pinnedDecisions ?? []) {
    const clean = d.content.replace(/\s+/g, ' ').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seenDecisions.has(key)) continue;
    seenDecisions.add(key);
    dedupedDecisions.push({ content: clean, authorName: d.authorName });
  }
  if (dedupedDecisions.length > 0) {
    const lines = dedupedDecisions
      .slice(-6)
      .map(
        (d, idx) =>
          `  ${idx + 1}. ${collapseToSingleLine(d.content, 140)}${d.authorName ? ` (${d.authorName})` : ''}`
      );
    blocks.push(`- 已达成共识：\n${lines.join('\n')}`);
  }

  const allClaims = input.claims ?? [];
  if (allClaims.length > 0) {
    const activeClaims = allClaims.filter((c) => c.status === 'claimed' || c.status === 'running');
    const settledClaims = allClaims
      .filter((c) => c.status !== 'claimed' && c.status !== 'running')
      .slice(-4);
    const orderedClaims = [...activeClaims.slice(-4), ...settledClaims].slice(0, 6);
    const statusLabel = (s: string): string => {
      if (s === 'running' || s === 'claimed') return '执行中';
      if (s === 'completed') return '已完成';
      if (s === 'failed') return '失败';
      return '已释放';
    };
    const lines = orderedClaims.map(
      (c) =>
        `  - 「${collapseToSingleLine(c.title, 72)}」→ ${c.claimedByName}（${statusLabel(c.status)}${c.workerTaskId ? ' · 独立 Worktree' : ''}）`
    );
    blocks.push(`- 任务认领与分工：\n${lines.join('\n')}`);
  }

  const seenArtifacts = new Set<string>();
  const uniqueArtifacts: Array<{ filePath: string; changeType?: string | null }> = [];
  for (const art of [...(input.recentArtifacts ?? [])].reverse()) {
    const fp = art.filePath.trim();
    if (!fp || seenArtifacts.has(fp)) continue;
    seenArtifacts.add(fp);
    uniqueArtifacts.push({ filePath: fp, changeType: art.changeType });
    if (uniqueArtifacts.length >= 8) break;
  }
  if (uniqueArtifacts.length > 0) {
    const items = uniqueArtifacts
      .reverse()
      .map((a) => `${a.filePath}${a.changeType ? `(${a.changeType})` : ''}`);
    blocks.push(`- 近期文件与产物：${items.join('、')}`);
  }

  const workerOutcomes = (input.workerOutcomes ?? []).slice(-4);
  if (workerOutcomes.length > 0) {
    const lines = workerOutcomes.map((w) => {
      const files = (w.changedFiles ?? []).slice(0, 4);
      const filesSuffix =
        files.length > 0
          ? `，变更: ${files.join(', ')}${(w.changedFiles?.length ?? 0) > 4 ? ` 等 ${w.changedFiles!.length} 个文件` : ''}`
          : '';
      return `  - 「${collapseToSingleLine(w.title, 64)}」[${w.status}]${filesSuffix}`;
    });
    blocks.push(`- 子任务交付记录：\n${lines.join('\n')}`);
  }

  if (blocks.length === 0) return null;
  const full = `[群聊共享状态板]\n${blocks.join('\n')}`;
  if (full.length <= maxChars) return full;
  return `${full.slice(0, Math.max(120, maxChars - 1)).trimEnd()}…`;
}

export function buildGroupTurnRoleInstructions(opts: {
  self: GroupParticipantSpec;
  roomName: string;
  turnRole: GroupTurnRole;
  members: ReadonlyArray<GroupParticipantSpec>;
  priorRoundReplies?: ReadonlyArray<{
    senderName: string;
    senderHandle?: string;
    content: string;
    turnRole?: GroupTurnRole | null;
    toolDigest?: ReadonlyArray<string>;
    artifactRefs?: ReadonlyArray<string>;
  }>;
  primaryTargetNames?: ReadonlyArray<string>;
  replyQuote?: {
    senderName: string;
    excerpt: string;
    fullContent?: string | null;
    parentContext?: string | null;
    metaTrail?: string | null;
  } | null;
  continueDiscussion?: boolean;
  isCrossTalk?: boolean;
  isClaimedTaskOwner?: boolean;
  isPostClaimBanter?: boolean;
  isParallelWorkSplit?: boolean;
  isClosingBeat?: boolean;
  floorPromptHint?: string;
  relayStep?: { current: number; max: number };
  pipelineStage?: { index: number; total: number };
  sharedMemory?: string;
  pinnedDecisions?: ReadonlyArray<{ content: string; authorName?: string | null }>;
  sharedStateBoard?: GroupSharedStateBoardInput | null;
}): string {
  const roster = opts.members
    .map(
      (m) =>
        `- @${m.handle} (${m.name}${m.roleSummary ? `，专长：${m.roleSummary}` : ''}${m.enabled === false ? '，当前旁听静音中' : ''})`
    )
    .join('\n');

  const personaDirective = opts.self.roleSummary?.trim()
    ? `\n- [你的群内角色与观点张力]：你在本群的定位是「**${opts.self.roleSummary.trim()}**」。请鲜明保持这一视角与性格（例如红队/挑刺位要敢于唱反调、找反例与边界漏洞；架构/破局位要果断给方向；工程/务实位要盯复杂度与成本；收口/裁判位要抓重点定结论），与其他队友形成真实观点碰撞，不要全员同一个腔调客套附和！`
    : '';

  const lines: string[] = [
    `[Phasor Group Chat Room: "${opts.roomName}"]`,
    `你的群内昵称：${opts.self.name} (@${opts.self.handle}${opts.self.roleSummary ? `，专长：${opts.self.roleSummary}` : ''})`,
    `[同群成员]\n${roster}`,
    `[群聊自然对话基本原则]\n- 像微信/Slack 里的聪明老同事一样自然、直接、有主见地聊天。**严禁**复读「大家好我是 xxx，引擎是 xxx，我的强项是…」这类死板自我介绍。${personaDirective}\n- **[IM 群聊短消息节奏铁律]**：群聊不是写周报或长篇论文！在普通讨论、方案碰撞、PK 或闲聊中，**严禁**使用 \`#\`/\`##\`/\`###\` 多级标题或冗长编号大纲——首波亮出 1 个最核心立场 + 1~2 句理由（尽量 ≤ 200 字），接力/插话严格保持 **1~3 句真实群聊短句（≤ 120 字）**；**仅当**用户明确要求输出完整代码、长文档、HTML/SVG/图表可视化预览，或你独占认领了具体交付任务时，才放开篇幅完整交付。\n- **克制使用 @，严禁动不动就带上其他成员**：默认直接面向用户或自然表达自己的观点即可；**只有**当你真的在回应某位队友刚说的某个具体观点、或确实要把具体事项交接给某个人时，才自然带上对方。严禁在打招呼、寒暄或首波回复结尾机械群发 @xxx @yyy 拉人接棒或点名！\n- 如果是日常决策、产品方案、脑暴等非代码话题，**严禁**生硬提及 git 状态、未提交文件、schema 或 worktree。\n- **群聊内严禁套娃委派/建子主题**：当前已是 Agent 群聊房间，严禁调用 \`phasor_delegate_agents\`（内联委派）或 \`phasor_spawn_worker\`（新建子主题），同群协作请直接在当前房间内对话。\n- [智能任务认领与独占执行机制]：\n  1. **单人独占操作**（打开浏览器、操作电脑、单一文件小改、执行命令、单张生图等）：如果你具备对应工具能力并决定出手，直接调用工具或先调 \`phasor_claim_group_task\`（\`claimKey: "main"\`, \`spawnWorktree: false\`）即可——Phasor 运行时会在首个实质动作发起时自动原子锁定认领权，并把未动手的队友平滑切入围观状态。\n  2. **显式多人并行分工**（当用户明确点名不同成员负责不同模块，或要求「分工 / 各自开独立 worktree / 并行实现」时）：每人只认领**属于自己的那一块**，调用 \`phasor_claim_group_task({ claimKey: "<子任务slug如frontend/backend/tests>", title: "...", prompt: "...", spawnWorktree: true })\` 各自拉起独立 Git Worktree 并行推进，互不抢占队友；但宿主机物理资源（浏览器 / 桌面控制）仍严格 1 人独占，不可争抢。\n  3. 若工具返回已被其他成员认领（\`claimed: false\` 或 \`skipped: true\`），**严禁**重复动手，只需简短回应确认交给对方或用 \`<phasor-react emoji="👍"/> <phasor-silent/>\` 静默即可。\n  4. 若用户只是在闲聊、辩论、PK 或明确要求「各自 / 都生成一份」，正常各自发挥，不要调用 \`phasor_claim_group_task\`。${opts.isParallelWorkSplit ? `\n- **[本轮已开启多人并行分工模式]**：用户本轮明确要求多人各自并行负责不同子任务。请只认领你负责的那一块，务必传入区分度清晰的 \`claimKey\` 并设置 \`spawnWorktree: true\` 在独立 Worktree 中并行开发，避免直接在同一分支覆写队友文件。` : ''}\n- [多轮持续对话与共识隐形标签（用户不可见，放在回复最末尾）]：\n  - 若你刚抛题、反杀、挑刺或想点名某位队友接招，末尾附 \`<phasor-floor action="pass" to="@对方handle"/>\`；\n  - 若话题/PK/方案讨论正热、值得队友继续接力推进，末尾附 \`<phasor-floor action="open"/>\`；\n  - 若已经回答清楚、达成共识或该等用户拍板，末尾附 \`<phasor-floor action="done"/>\`；\n  - 若全群刚明确敲定了关键方案或分工共识，可附 \`<phasor-decision>一句话共识</phasor-decision>\` 写入共享状态板（仅在真正拍板时使用）。\n- [历史按需主动回查]：如需核对更早轮次的具体发言、决策、报错或文件产物，可直接调用 \`phasor_group_search_history\` / \`phasor_get_group_state\` 按关键词回查，无需臆测。`
  ];

  if (opts.sharedMemory?.trim()) {
    lines.push(`[群共享记忆 GROUP_MEMORY.md]\n${opts.sharedMemory.trim()}`);
  }
  if (opts.sharedStateBoard) {
    const mergedBoard: GroupSharedStateBoardInput = {
      ...opts.sharedStateBoard,
      pinnedDecisions: [
        ...(opts.pinnedDecisions ?? []),
        ...(opts.sharedStateBoard.pinnedDecisions ?? [])
      ]
    };
    const renderedBoard = buildGroupSharedStateBoard(mergedBoard);
    if (renderedBoard) {
      lines.push(renderedBoard);
    }
  } else if (opts.pinnedDecisions && opts.pinnedDecisions.length > 0) {
    lines.push(
      `[群置顶共识]\n${opts.pinnedDecisions
        .slice(-8)
        .map((d, i) => `${i + 1}. ${d.content}${d.authorName ? ` (by ${d.authorName})` : ''}`)
        .join('\n')}`
    );
  }
  if (opts.replyQuote) {
    const quoteBody = (opts.replyQuote.fullContent?.trim() || opts.replyQuote.excerpt).trim();
    const quoteLines = [
      `[用户引用的历史消息 (来自 ${opts.replyQuote.senderName})]`
    ];
    if (opts.replyQuote.parentContext?.trim()) {
      quoteLines.push(`(对应当时的问题：${opts.replyQuote.parentContext.trim()})`);
    }
    quoteLines.push(`> ${quoteBody.replace(/\n/g, '\n> ')}`);
    if (opts.replyQuote.metaTrail?.trim()) {
      quoteLines.push(opts.replyQuote.metaTrail.trim());
    }
    lines.push(quoteLines.join('\n'));
  }

  const prior = (opts.priorRoundReplies ?? []).filter(
    (r) =>
      r.content.trim().length > 0 ||
      (r.toolDigest && r.toolDigest.length > 0) ||
      (r.artifactRefs && r.artifactRefs.length > 0)
  );
  if (prior.length > 0) {
    const preCleanedPrior = prior.map((r) => summarizeGroupMessageForContext(r.content, 2400));
    const budgets = allocateRecencyWeightedBudgets(
      preCleanedPrior.map((s) => s.length),
      4200,
      {
        latestFloor: 420,
        latestCeiling: 1400,
        midFloor: 280,
        midCeiling: 900,
        olderFloor: 200,
        olderCeiling: 520
      }
    );
    lines.push(
      `[本轮群里刚刚发言的内容]\n${prior
        .map((r, idx) => {
          const body = summarizeGroupMessageForContext(preCleanedPrior[idx], budgets[idx]);
          const trail = formatTimelineMetaTrail({
            toolDigest: r.toolDigest,
            artifactRefs: r.artifactRefs
          });
          return `【${r.senderName}${r.senderHandle ? ` (@${r.senderHandle})` : ''}${r.turnRole === 'banter' ? ' · 插话' : ''}】：\n${body}${trail ? `\n${trail}` : ''}`;
        })
        .join('\n\n')}`
    );
  }

  if (opts.turnRole === 'banter' && opts.isCrossTalk) {
    const isFinalBeat =
      Boolean(opts.isClosingBeat) ||
      Boolean(opts.relayStep && opts.relayStep.current >= opts.relayStep.max);
    const isPenultimateBeat =
      !isFinalBeat &&
      Boolean(opts.relayStep && opts.relayStep.max >= 3 && opts.relayStep.current === opts.relayStep.max - 1);
    const relayMeta = opts.relayStep
      ? `（当前自动接力第 ${opts.relayStep.current}/${opts.relayStep.max} 棒${isFinalBeat ? ' · 收口棒' : ''}）`
      : isFinalBeat
        ? '（收口棒）'
        : '';

    if (isFinalBeat) {
      lines.push(
        `[本轮你的发言模式：优雅收口棒 (Graceful Closing Beat)${relayMeta}]`,
        `- ${opts.floorPromptHint || '这是本轮自动接力的最后一条发言（后面不再自动点名队友）。请由你顺势做个干脆漂亮的自然收尾！'}`,
        `- **自然接住 + 漂亮收尾**：用 **1~3 句鲜活口语化短话** 先接住刚才这一回合的亮点/胜负/共识（可顺手附 \`<phasor-react emoji="👏"/>\` / \`🔥\` / \`😂\` 给上一位高光队友点赞），再用半句话自然把话头交回给用户（例如「这局算定案了，老板直接发下一关？」或「大方向齐了，你看先从哪一步落地？」）。`,
        `- **收口铁律**：严禁在结尾再向其他队友抛新悬念、出新题或点名接招，不要出现「xxx 你怎么看？」；末尾固定附 \`<phasor-floor action="done"/>\`，且严禁修改工作区文件。`
      );
    } else {
      lines.push(
        `[本轮你的发言模式：多轮自然接力讨论 / 群友碰撞 (Cross-Talk)${relayMeta}]`,
        `- ${opts.floorPromptHint || '上面队友刚刚推进了讨论或抛出了新观点，请顺着最新发言自然接招、反击、补充或收敛结论。'}`,
        `- **自然接话、克制 @**：聚焦回应上面最值得推进的 1 个交锋点（确需指代时只提那 1 位队友，不要把群里其他人都 @ 一遍），严禁复读自己或别人已经说过的话。`,
        `- **自然精炼**：严格控制在 **1~3 句真实群聊短句（≤ 120 字，禁止起 Markdown 标题或长清单）**，把讨论、PK 或方案真正往前推进一步！`,
        ...(isPenultimateBeat
          ? [
              `- **节奏提醒**：本轮即将收口（之后最多再接 1 棒），请尽量推动本回合出结果/定结论，不要再开启全新支线。`
            ]
          : []),
        `- **流控与自然收口**：还想让某位队友接招就在末尾附 \`<phasor-floor action="pass" to="@handle"/>\`，想继续保持热度附 \`<phasor-floor action="open"/>\`；如果觉得已经分出胜负/聊透/认输，附 \`<phasor-floor action="done"/>\` 时请顺手用半句话自然总结并把话头交回给用户（如「这局算过关了，老板下一题？」），避免说完半截突然冷场；不想插话可只回 \`<phasor-react emoji="👍"/> <phasor-silent/>\`。`,
        `- 轻量讨论接力环节严禁修改或删除工作区文件。`
      );
    }
  } else if (opts.turnRole === 'banter' && opts.isPostClaimBanter) {
    const ownerLabel =
      opts.primaryTargetNames && opts.primaryTargetNames.length > 0
        ? opts.primaryTargetNames.join('、')
        : '认领该任务的队友';
    lines.push(
      `[本轮你的发言模式：任务认领围观接话 (Post-Claim Bystander)]`,
      `- ⚠️ **严禁抢跑重复执行铁律**：本任务已由 **${ownerLabel}** 独占认领并处理（见上方结果）。你只是同群围观队友 **${opts.self.name}**，**严禁**重复动手执行该任务，也**严禁**调用生图、浏览器、桌面控制、写文件、跑命令等任何工具！`,
      `- 请用 **1~2 句轻松自然的群聊短话** 围观接话：如果对方顺利交付，顺嘴点赞/点评/补个小建议；如果对方遇到报错或翻车，可以自然调侃一句并主动说明「需要的话 @我 我随时能补位顶上」（本轮先别擅自动手）。`,
      `- **表情与静默**：可在末尾附 \`<phasor-react emoji="👍"/>\`（可选 👍、🎯、🔥、😂、🤔、💡、⚡、✅、❤️、👏、🎉、👀）；如果觉得没必要多说，只回复 \`<phasor-react emoji="👍"/> <phasor-silent/>\` 即可安静围观。`
    );
  } else if (opts.turnRole === 'banter') {
    const targetsLabel =
      opts.primaryTargetNames && opts.primaryTargetNames.length > 0
        ? opts.primaryTargetNames.join('、')
        : '被点名的群友';
    lines.push(
      `[本轮你的发言模式：群友围观接话 / 闲聊互动 (Ambient Banter)]`,
      `- ⚠️ **身份锚定铁律**：用户刚刚是对 **${targetsLabel}** 说话（或引用了 ${targetsLabel} 的消息），**不是对你（${opts.self.name}）说话！** 你只是同群旁观的第三方队友 **${opts.self.name}**，严禁以「我」自居替 ${targetsLabel} 领功、辩解或第一人称代答！`,
      `- ${targetsLabel} 已经完成了主回复（见上方）。你可以以第三方视角自然补一句看法或轻互动，不要顺手把其他无关队友也 @ 进来。`,
      `- **直接接话、有性格**：像真人群聊一样鲜活自然，严格控制在 **1~3 句短话**（禁止多级标题、长篇清单或死板客套话）。`,
      `- **表情与静默**：可在末尾附 \`<phasor-react emoji="👍"/>\`（可选 👍、🎯、🔥、😂、🤔、💡、⚡、✅、❤️、👏、🎉、👀）；如果觉得没必要再插话，只回复 \`<phasor-react emoji="👍"/> <phasor-silent/>\` 即可。`
    );
  } else if (opts.turnRole === 'roundtable') {
    if (opts.continueDiscussion) {
      lines.push(
        `[本轮你的发言模式：顺着继续聊 (+1 自然延续)]`,
        `- 用户点击了「继续聊一轮」，希望你们顺着刚才停下的地方自然往下接——如果是解密/PK/游戏就继续交锋或开下一回合；如果是方案/讨论就进一步拆解、挑刺或收敛。`,
        `- 直接紧接最新发言，控制在精炼的 **2~4 句自然短话** 内，严禁复读，也不要机械把全群人都 @ 一遍。`
      );
    } else if (prior.length > 0) {
      lines.push(
        `[本轮你的发言模式：自然接力讨论（你已看到前序 ${prior.length} 位群友的发言）]`,
        `- **必须建立在前面群友的发言之上**：顺着前面最有价值的观点给出增量判断、补充盲区或提出折中方案（只在确需指代时提及对应队友，不要机械群发 @ 其他人）。`,
        `- **反复读铁律**：严禁把前面群友已经讲过的相同建议换个说法再说一遍！篇幅精炼（3~6 句或 2~3 条要点）。`
      );
    } else {
      lines.push(
        `[本轮你的发言模式：群聊首波发言]`,
        `- 直接面向用户自然回复：如果只是打招呼/寒暄，轻松简短回 1~2 句即可；如果是方案、技术或决策问题，直接亮出你最核心、有鲜明立场的判断（3~5 句或 2~3 条清晰要点，不要长篇大论，不要自我介绍）。`,
        `- **不要在结尾机械 @ 其他成员**：直接说完自己的想法即可，严禁在末尾顺手 @ 群里其他人点名、催冒泡或抛球接棒。`
      );
    }
  } else if (opts.turnRole === 'synthesis') {
    lines.push(
      `[本轮你的发言模式：群聊总结收口 (Synthesis)]`,
      `- 请综合上方各位群友的观点、分歧与补充，整理出清晰可执行的最终共识与下一步分工建议。不要再 @ 其他成员。`
    );
  } else if (opts.pipelineStage) {
    lines.push(
      `[本轮你的发言模式：顺序流水线第 ${opts.pipelineStage.index}/${opts.pipelineStage.total} 棒]`,
      `- 请在上方前序成员产出的基础上继续推进你负责的工序，直接输出增量成果。`
    );
  } else if (opts.isClaimedTaskOwner) {
    lines.push(
      `[本轮你的发言模式：任务唯一认领者 (Exclusive Task Owner)]`,
      `- Phasor 已为你原子锁定本任务的唯一执行权，同群其他成员不会重复动手，请直接高效完成并简明汇报结果！`,
      `- 请勿重复调用 \`phasor_claim_group_task\`，也无需在结尾机械 @ 其他成员。`
    );
  } else {
    lines.push(
      `[本轮你的发言模式：被点名主答者 (Primary Respondent)]`,
      `- 用户本轮明确点名（或引用回复）了你！请正面、清晰、高质量地直接回复用户的问题，无需刻意 @ 其他成员。`
    );
  }

  return lines.join('\n\n');
}

const GENERIC_GREETING_RE =
  /^(?:你好|你们好|大家好|嗨|哈喽|早|早上好|下午好|晚上好|在吗|在么|有人吗|有人么|报个到|报到|出来打个招呼|打个招呼|出来冒个泡|冒个泡|测试|test|hi|hello|hey|yo)[!！。.~～?？\s]*$/i;

export function isSimpleGroupGreeting(rawText: string): boolean {
  const cleaned = rawText
    .replace(/(?:^|\s)@(?:all|everyone|全员|所有人|[a-zA-Z0-9_\-\u4e00-\u9fa5]+)/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return true;
  if (GENERIC_GREETING_RE.test(cleaned)) return true;
  return /^(?:大家|各位|你们)?(?:都)?(?:出来)?(?:打个招呼|打招呼|冒个泡|冒泡|报个到|报到|签个到|签到|在吗|在么|你好|哈喽|早安|晚安)[吧呀啊吗么哦呢!！。.~～?？\s]*$/i.test(
    cleaned
  );
}

/**
 * Derives a crisp, human-readable conversation/task title from an initial user prompt
 * or description. Returns null when the input is only a bare greeting so auto-titling
 * waits for the first substantive message.
 */
export function deriveSmartConversationTitle(rawText: string, maxLen = 28): string | null {
  const withoutAttachments = rawText
    .replace(/^\[(Image|File)\][^\r\n]*$/gim, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/(?:^|\s)@[a-zA-Z0-9\u4e00-\u9fa5._-]+/g, ' ')
    .replace(/[#>*_~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!withoutAttachments || GENERIC_GREETING_RE.test(withoutAttachments)) {
    return null;
  }

  let cleaned = withoutAttachments
    .replace(
      /^(?:请你?|麻烦你?|帮我|帮忙|请帮我|大家|各位|你们|咱们|我想让你|能不能帮我|可以帮我|自由讨论一下|自由讨论|讨论一下|聊聊)\s*/i,
      ''
    )
    .replace(/^(?:please\s+|can you\s+|could you\s+|help me\s+|let'?s\s+)/i, '')
    .trim();

  if (!cleaned || GENERIC_GREETING_RE.test(cleaned)) {
    cleaned = withoutAttachments;
  }

  // Prefer the first sentence/clause when multi-sentence
  const firstClause = cleaned.split(/[。！？\n;；]/)[0]?.trim() || cleaned;
  const candidate = firstClause.length >= 4 ? firstClause : cleaned;
  const trimmed = candidate.replace(/[，,、:：?？!！.。]+$/, '').trim();
  if (!trimmed) return null;

  const isMostlyAscii = /^[\x00-\x7F\s]+$/.test(trimmed);
  const limit = isMostlyAscii ? Math.max(maxLen, 42) : maxLen;
  if (trimmed.length <= limit) return trimmed;
  return `${trimmed.slice(0, limit - 1).trimEnd()}…`;
}

// ---------------------------------------------------------------------------
// Group Chat Smart Message Compression, Dynamic Budget & Context Engine (P0/P1)
// ---------------------------------------------------------------------------

const ATTACHED_LINE_RE = /^\[Attached (Image|File): ([^\]]+)\]\s+(.+)$/gim;
const LEGACY_ATTACH_LINE_RE = /^\[(Image|File)\]\s+(.+)$/gim;
const FENCED_BLOCK_RE = /```([a-zA-Z0-9_.-]*)\s*\r?\n([\s\S]*?)```/g;
const DATA_URI_IMG_RE = /!\[([^\]]*)\]\(data:image\/[^)]+\)/gi;
const LOCAL_MD_IMG_RE = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
const CITATION_CONTROL_RE = /\uE200[^\uE201]*\uE201?|\uE201|\uE202/g;
const VISUAL_PREVIEW_LANGS = new Set([
  'html-preview',
  'html',
  'svg',
  'mermaid',
  'echarts',
  'chart',
  'jsx-preview',
  'tsx-preview'
]);

function extractBasename(rawPath: string): string {
  const clean = rawPath.split('?')[0].split('#')[0].trim();
  const parts = clean.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] || clean || 'file';
}

function formatApproxCharCount(len: number): string {
  if (len >= 1000) return `${(len / 1000).toFixed(1)}k 字`;
  return `${len} 字`;
}

/**
 * Extracts `[Attached Image/File: ...]` metadata lines from user prompt text
 * so historical context entries show clean attachment badges without leaking verbose temp paths.
 */
export function extractAttachmentRefsFromText(rawText: string): {
  cleanText: string;
  attachments: string[];
} {
  const attachments: string[] = [];
  const seen = new Set<string>();
  const pushRef = (kind: string, label: string) => {
    const prefix = kind.toLowerCase() === 'image' ? '图片' : '文件';
    const entry = `${prefix}:${label.trim()}`;
    if (label.trim() && !seen.has(entry)) {
      seen.add(entry);
      attachments.push(entry);
    }
  };

  let stripped = rawText.replace(ATTACHED_LINE_RE, (_full, kind: string, name: string) => {
    pushRef(kind, name);
    return '';
  });
  stripped = stripped.replace(LEGACY_ATTACH_LINE_RE, (_full, kind: string, pathVal: string) => {
    pushRef(kind, extractBasename(pathVal));
    return '';
  });

  return {
    cleanText: stripped.replace(/\n{3,}/g, '\n\n').trim(),
    attachments
  };
}

/**
 * Code-, preview-, and attachment-aware message compressor for group context injection.
 * Replaces bulky HTML/SVG/Mermaid previews and large code blocks with semantic placeholders
 * so peer prose conclusions and questions are never crowded out, then uses head+tail trimming
 * when text still exceeds `maxChars`.
 */
export function summarizeGroupMessageForContext(rawText: string, maxChars: number): string {
  if (!rawText) return '';
  const { cleanText: tagStripped } = extractReactionDirectives(rawText);
  const { cleanText: attachStripped } = extractAttachmentRefsFromText(tagStripped);

  let text = attachStripped
    .replace(CITATION_CONTROL_RE, '')
    .replace(FENCED_BLOCK_RE, (full, rawLang: string, body: string) => {
      const lang = (rawLang || '').trim().toLowerCase();
      const trimmedBody = body.trim();
      const lineCount = trimmedBody ? trimmedBody.split(/\r?\n/).length : 0;
      if (VISUAL_PREVIEW_LANGS.has(lang) && trimmedBody.length > 120) {
        return `[已输出可视化预览: ${lang} (约 ${formatApproxCharCount(trimmedBody.length)})]`;
      }
      if (trimmedBody.length > 220 || lineCount > 8) {
        return `[已输出代码块: ${lang || 'code'} (${lineCount} 行)]`;
      }
      return full;
    })
    .replace(DATA_URI_IMG_RE, (_full, alt: string) => `[图片: ${alt.trim() || '内联图片'}]`)
    .replace(LOCAL_MD_IMG_RE, (_full, alt: string, url: string) => {
      const label = alt.trim() || extractBasename(url);
      return `[图片产物: ${label}]`;
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (text.length <= maxChars) return text;
  if (maxChars < 160) {
    return `${text.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
  }

  // Head + Tail preservation: retain opening thesis (~68%) AND closing recommendation/question (~24%)
  const separator = ' … ';
  const usable = maxChars - separator.length;
  const headLen = Math.max(80, Math.floor(usable * 0.7));
  const tailLen = Math.max(36, usable - headLen);
  const head = text.slice(0, headLen).trimEnd();
  const tail = text.slice(text.length - tailLen).trimStart();
  text = `${head}${separator}${tail}`;
  return text.length <= maxChars ? text : `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

export interface BudgetAllocationPolicy {
  latestFloor?: number;
  latestCeiling?: number;
  midFloor?: number;
  midCeiling?: number;
  olderFloor?: number;
  olderCeiling?: number;
}

/**
 * Recency-weighted water-filling budget allocator:
 * gives newer turns higher caps while automatically redistributing unused character budget
 * from short quips to substantive messages without exceeding `totalBudgetChars`.
 */
export function allocateRecencyWeightedBudgets(
  itemLengths: ReadonlyArray<number>,
  totalBudgetChars: number,
  policy?: BudgetAllocationPolicy
): number[] {
  const n = itemLengths.length;
  if (n === 0) return [];
  const totalBudget = Math.max(n * 80, totalBudgetChars);

  const latestFloor = policy?.latestFloor ?? 360;
  const latestCeiling = policy?.latestCeiling ?? 1250;
  const midFloor = policy?.midFloor ?? 260;
  const midCeiling = policy?.midCeiling ?? 800;
  const olderFloor = policy?.olderFloor ?? 180;
  const olderCeiling = policy?.olderCeiling ?? 460;

  const weights: number[] = [];
  const ceilings: number[] = [];
  const floors: number[] = [];

  for (let i = 0; i < n; i += 1) {
    const distFromEnd = n - 1 - i;
    if (distFromEnd < 2) {
      weights.push(2.4);
      floors.push(latestFloor);
      ceilings.push(latestCeiling);
    } else if (distFromEnd < 5) {
      weights.push(1.5);
      floors.push(midFloor);
      ceilings.push(midCeiling);
    } else {
      weights.push(0.9);
      floors.push(olderFloor);
      ceilings.push(olderCeiling);
    }
  }

  // Water-filling: short items claim only their actual length, leaving slack for longer items
  const allocated = new Array<number>(n).fill(0);
  const needsMore = new Array<boolean>(n).fill(true);
  let remainingBudget = totalBudget;

  for (let pass = 0; pass < 4 && remainingBudget > 0; pass += 1) {
    let activeWeightSum = 0;
    for (let i = 0; i < n; i += 1) {
      if (needsMore[i]) activeWeightSum += weights[i];
    }
    if (activeWeightSum <= 0) break;

    let spentThisPass = 0;
    for (let i = 0; i < n; i += 1) {
      if (!needsMore[i]) continue;
      const share = Math.floor((remainingBudget * weights[i]) / activeWeightSum);
      const cap = Math.min(ceilings[i], Math.max(itemLengths[i], 1));
      const roomLeft = cap - allocated[i];
      if (roomLeft <= 0) {
        needsMore[i] = false;
        continue;
      }
      const grant = Math.min(roomLeft, Math.max(share, 1));
      allocated[i] += grant;
      spentThisPass += grant;
      if (allocated[i] >= cap) {
        needsMore[i] = false;
      }
    }
    if (spentThisPass <= 0) break;
    remainingBudget -= spentThisPass;
  }

  // Ensure every item receives at least a readable minimum budget if totalBudget allows
  for (let i = 0; i < n; i += 1) {
    const minNeeded = Math.min(itemLengths[i], floors[i]);
    if (allocated[i] < minNeeded && remainingBudget > 0) {
      const topUp = Math.min(minNeeded - allocated[i], remainingBudget);
      allocated[i] += topUp;
      remainingBudget -= topUp;
    }
  }

  return allocated.map((val, i) => Math.max(80, Math.min(val || floors[i], ceilings[i])));
}

function formatTimelineMetaTrail(meta: {
  toolDigest?: ReadonlyArray<string>;
  artifactRefs?: ReadonlyArray<string>;
  attachmentRefs?: ReadonlyArray<string>;
}): string {
  const parts: string[] = [];
  if (meta.attachmentRefs && meta.attachmentRefs.length > 0) {
    parts.push(`附件: ${meta.attachmentRefs.slice(0, 5).join(', ')}`);
  }
  if (meta.toolDigest && meta.toolDigest.length > 0) {
    parts.push(`工具: ${meta.toolDigest.slice(0, 6).join(', ')}`);
  }
  if (meta.artifactRefs && meta.artifactRefs.length > 0) {
    parts.push(`产物: ${meta.artifactRefs.slice(0, 6).join(', ')}`);
  }
  return parts.length > 0 ? `[${parts.join(' | ')}]` : '';
}

export interface GroupContextTimelineItem {
  id: string;
  kind: 'user' | 'member' | 'claim' | 'worker_report' | 'boundary_clear' | 'boundary_compact';
  senderId?: string | null;
  senderName: string;
  content: string;
  /** Optional summary payload when kind === 'boundary_compact' */
  compactedSummary?: string | null;
  /** True when the compact boundary was handled natively inside the active session */
  nativeCompacted?: boolean;
  /** Compact list of tools executed during this turn (e.g. ['edit_file×2', 'image_gen']) */
  toolDigest?: ReadonlyArray<string>;
  /** Compact list of file/media artifacts created or modified during this turn */
  artifactRefs?: ReadonlyArray<string>;
  /** Compact list of user-attached images/files on a prompt turn */
  attachmentRefs?: ReadonlyArray<string>;
}

export interface BuildGroupContextWindowOptions {
  /** Chronologically ordered group timeline items */
  items: ReadonlyArray<GroupContextTimelineItem>;
  /** Current speaking member ID */
  selfId: string;
  /** Current speaking member display name (used to label own turns during cold-start recovery) */
  selfName: string;
  /** Persisted read cursor ID for this member, if any */
  readCursorId?: string | null;
  /**
   * True only when the member actually holds an active native CLI session to resume.
   * When false (new member joined mid-chat, session expired/cleared, or stateless adapter),
   * full cold-start hydration is triggered so the member receives structured early context
   * plus the recent verbatim window (including its own prior turns).
   */
  hasActiveNativeSession: boolean;
  /** Force full cold-start window regardless of readCursorId (e.g. synthesis turn) */
  forceFullWindow?: boolean;
  /** Exact ID of the current round's user prompt item to exclude from history */
  currentUserPromptId?: string | null;
  /** Exact item IDs already included in [本轮已有群友发言] for exact deduplication */
  priorRoundItemIds?: ReadonlySet<string> | ReadonlyArray<string>;
  /** Fallback text matches used only when priorRoundItemIds is empty */
  priorRoundFallbackMatches?: ReadonlyArray<{ senderName: string; content: string }>;
  /** Max verbatim lines in Warm Resume incremental mode (default: 14) */
  incrementalLimit?: number;
  /** Max verbatim lines in Cold-Start Hydration mode (default: 12) */
  coldStartRecentLimit?: number;
  /** Max character budget for deterministic earlier recap (default: 1400) */
  earlierRecapMaxChars?: number;
  /** Total dynamic character budget across verbatim transcript lines (default: 5600 warm / 4800 cold) */
  totalTranscriptBudgetChars?: number;
  /** Optional explicit per-member ceiling override (default: recency-weighted up to 1250) */
  perMemberItemMaxChars?: number;
  /** Optional explicit per-user ceiling override (default: recency-weighted up to 1000) */
  perUserItemMaxChars?: number;
}

export interface GroupContextWindowResult {
  mode: 'incremental' | 'cold_start_hydrated' | 'empty';
  /** Non-native /compact checkpoint summary (populated only on cold-start / post-compact entry) */
  checkpointText: string | null;
  /** Deterministic structured recap of turns earlier than the verbatim window */
  earlierRecapLines: string[];
  /** Formatted verbatim transcript lines in chronological order */
  transcriptLines: string[];
  /** Count of eligible history items after boundary and deduplication filters */
  eligibleItemCount: number;
  /** Count of earlier items condensed into earlierRecapLines */
  condensedItemCount: number;
}

function collapseToSingleLine(text: string, maxChars: number): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length <= maxChars) return compact;
  return `${compact.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

function formatTimelineLabel(
  item: GroupContextTimelineItem,
  selfId: string,
  selfName: string,
  isWarmResume: boolean
): string {
  if (item.kind === 'user') return '用户';
  if (item.kind === 'claim') return '任务认领';
  if (item.kind === 'worker_report') return `子任务汇报 (${item.senderName || 'Worker'})`;
  if (!isWarmResume && item.senderId && item.senderId === selfId) {
    return `你此前发言 (${selfName})`;
  }
  return item.senderName || '成员';
}

function buildDeterministicEarlierRecap(
  earlierItems: ReadonlyArray<GroupContextTimelineItem>,
  selfId: string,
  selfName: string,
  isWarmResume: boolean,
  maxChars: number
): string[] {
  if (earlierItems.length === 0 || maxChars <= 0) return [];

  const headerLines: string[] = [];
  const usedIds = new Set<string>();
  let usedChars = 0;

  const tryPushHeader = (line: string, itemId?: string): boolean => {
    const cost = line.length + (headerLines.length > 0 ? 1 : 0);
    if (usedChars + cost > maxChars && headerLines.length > 0) return false;
    headerLines.push(line);
    usedChars += cost;
    if (itemId) usedIds.add(itemId);
    return true;
  };

  // 1. Anchor with the opening user topic so late joiners understand the room's original goal
  const firstUser = earlierItems.find((item) => item.kind === 'user');
  if (firstUser) {
    const cleanTopic = summarizeGroupMessageForContext(firstUser.content, 200);
    tryPushHeader(`- [开场话题]: ${collapseToSingleLine(cleanTopic, 160)}`, firstUser.id);
  }

  // 2. Preserve up to 4 most recent task claim records so nobody duplicates claimed work
  const claimItems = earlierItems.filter((item) => item.kind === 'claim').slice(-4);
  for (const claim of claimItems) {
    if (usedIds.has(claim.id)) continue;
    tryPushHeader(`- [已认领任务]: ${collapseToSingleLine(claim.content, 120)}`, claim.id);
  }

  // 3. Preserve up to 3 most recent finished worker deliverables
  const workerItems = earlierItems.filter((item) => item.kind === 'worker_report').slice(-3);
  for (const report of workerItems) {
    if (usedIds.has(report.id)) continue;
    const cleanReport = summarizeGroupMessageForContext(report.content, 150);
    const trail = formatTimelineMetaTrail({ artifactRefs: report.artifactRefs });
    tryPushHeader(
      `- [子任务交付 (${report.senderName})]: ${collapseToSingleLine(cleanReport, 110)}${trail ? ` ${trail}` : ''}`,
      report.id
    );
  }

  // 3b. For long rooms (14+ earlier items spanning multiple user rounds), capture up to 3 intermediate
  // topic-shift milestones so cold-starting members see the room's chronological progression.
  if (earlierItems.length >= 14) {
    const intermediateUsers = earlierItems.filter(
      (item) => item.kind === 'user' && !usedIds.has(item.id)
    );
    if (intermediateUsers.length > 0) {
      const picked: GroupContextTimelineItem[] = [];
      if (intermediateUsers.length <= 3) {
        picked.push(...intermediateUsers);
      } else {
        // Pick evenly distributed epoch anchors across intermediate rounds
        const step = (intermediateUsers.length - 1) / 2;
        for (let k = 0; k < 3; k += 1) {
          const candidate = intermediateUsers[Math.round(k * step)];
          if (candidate && !picked.some((p) => p.id === candidate.id)) {
            picked.push(candidate);
          }
        }
      }
      for (const topic of picked) {
        const cleanShift = summarizeGroupMessageForContext(topic.content, 120);
        if (!cleanShift || cleanShift.length < 4) continue;
        tryPushHeader(`- [阶段议题]: ${collapseToSingleLine(cleanShift, 100)}`, topic.id);
      }
    }
  }

  // 4. Fill remaining budget with recency-biased 1-line turn digests right before the verbatim window
  const remainingPool = earlierItems.filter((item) => !usedIds.has(item.id));
  const tailDigests: string[] = [];
  const omissionReserve = 36;
  let tailChars = 0;

  for (let i = remainingPool.length - 1; i >= 0; i -= 1) {
    const item = remainingPool[i];
    const label = formatTimelineLabel(item, selfId, selfName, isWarmResume);
    const cleanSnippet = summarizeGroupMessageForContext(item.content, 140);
    const line = `- [${label}]: ${collapseToSingleLine(cleanSnippet, 88)}`;
    const cost = line.length + 1;
    const needsOmissionMarker = i > 0;
    const effectiveLimit = maxChars - (needsOmissionMarker ? omissionReserve : 0);
    if (usedChars + tailChars + cost > effectiveLimit) {
      break;
    }
    tailDigests.unshift(line);
    tailChars += cost;
  }

  const omittedCount = remainingPool.length - tailDigests.length;
  const result = [...headerLines];
  if (omittedCount > 0) {
    result.push(`- …（此前共省略 ${omittedCount} 条更早讨论）…`);
  }
  result.push(...tailDigests);
  return result;
}

/**
 * Builds the deterministic context window for a group member's upcoming turn.
 *
 * - Warm Resume (`hasActiveNativeSession && cursor found in active boundary scope`):
 *   delivers strictly incremental unread peer/user/worker messages after `readCursorId`,
 *   skipping the member's own turns and exact `priorRoundItemIds`, with overflow condensation
 *   if unread backlog exceeds `incrementalLimit`.
 * - Cold Start Hydration (new member joining mid-chat, reset/expired native session,
 *   post-`/compact` boundary, or `forceFullWindow`):
 *   delivers any `/compact` checkpoint + a deterministic zero-LLM-cost earlier recap +
 *   the latest `coldStartRecentLimit` messages verbatim, explicitly preserving the member's
 *   own prior messages as `[你此前发言 (...)]` so reset sessions recall their commitments.
 * - Smart Budget & Compression (P1):
 *   replaces bulky previews/code blocks with semantic placeholders, preserves head+tail on long
 *   turns, allocates recency-weighted water-filling character budgets, and appends compact tool,
 *   artifact, and attachment trails.
 */
export function buildGroupContextWindow(
  opts: BuildGroupContextWindowOptions
): GroupContextWindowResult {
  const incrementalLimit = Math.max(1, opts.incrementalLimit ?? 14);
  const coldStartRecentLimit = Math.max(1, opts.coldStartRecentLimit ?? 12);
  const earlierRecapMaxChars = Math.max(200, opts.earlierRecapMaxChars ?? 1400);

  // 1. Respect explicit /clear and /compact boundaries
  let latestBoundaryIdx = -1;
  for (let i = opts.items.length - 1; i >= 0; i -= 1) {
    const kind = opts.items[i].kind;
    if (kind === 'boundary_clear' || kind === 'boundary_compact') {
      latestBoundaryIdx = i;
      break;
    }
  }

  let scopedItems: ReadonlyArray<GroupContextTimelineItem> = opts.items;
  let boundaryCheckpoint: string | null = null;
  if (latestBoundaryIdx >= 0) {
    const boundary = opts.items[latestBoundaryIdx];
    scopedItems = opts.items.slice(latestBoundaryIdx + 1);
    if (boundary.kind === 'boundary_compact' && !boundary.nativeCompacted) {
      const rawSummary = (boundary.compactedSummary ?? boundary.content ?? '').trim();
      if (rawSummary) {
        boundaryCheckpoint = rawSummary;
      }
    }
  }

  // 2. Determine Warm Resume vs Cold-Start Hydration
  const cursorIdx =
    !opts.forceFullWindow && opts.readCursorId
      ? scopedItems.findIndex((item) => item.id === opts.readCursorId)
      : -1;
  const isWarmResume =
    !opts.forceFullWindow && Boolean(opts.hasActiveNativeSession) && cursorIdx >= 0;

  const candidateItems = isWarmResume ? scopedItems.slice(cursorIdx + 1) : scopedItems;

  const priorIdSet =
    opts.priorRoundItemIds instanceof Set
      ? opts.priorRoundItemIds
      : new Set(opts.priorRoundItemIds ?? []);
  const fallbackMatches =
    priorIdSet.size === 0 ? (opts.priorRoundFallbackMatches ?? []) : [];

  // 3. Filter current prompt, exact prior-round replies, and (in Warm Resume) self messages
  const eligible: GroupContextTimelineItem[] = [];
  for (const item of candidateItems) {
    if (item.kind === 'boundary_clear' || item.kind === 'boundary_compact') continue;
    const hasBody = item.content.trim().length > 0;
    const hasMeta =
      (item.toolDigest && item.toolDigest.length > 0) ||
      (item.artifactRefs && item.artifactRefs.length > 0) ||
      (item.attachmentRefs && item.attachmentRefs.length > 0);
    if (!hasBody && !hasMeta) continue;

    if (opts.currentUserPromptId && item.id === opts.currentUserPromptId) {
      continue;
    }
    if (priorIdSet.has(item.id)) {
      continue;
    }
    if (isWarmResume && item.senderId && item.senderId === opts.selfId) {
      continue;
    }
    const trimmed = item.content.trim();
    if (
      item.kind === 'member' &&
      fallbackMatches.length > 0 &&
      fallbackMatches.some((r) => {
        if (r.senderName !== item.senderName) return false;
        const rTrim = r.content.trim();
        if (!rTrim) return false;
        if (trimmed === rTrim) return true;
        const prefix = rTrim.slice(0, 60);
        return prefix.length >= 24 && trimmed.includes(prefix);
      })
    ) {
      continue;
    }

    eligible.push(item);
  }

  const windowLimit = isWarmResume ? incrementalLimit : coldStartRecentLimit;
  const earlierItems =
    eligible.length > windowLimit ? eligible.slice(0, eligible.length - windowLimit) : [];
  const recentItems = eligible.length > windowLimit ? eligible.slice(-windowLimit) : eligible;

  const earlierRecapLines = buildDeterministicEarlierRecap(
    earlierItems,
    opts.selfId,
    opts.selfName,
    isWarmResume,
    earlierRecapMaxChars
  );

  // 4. Smart code/preview compression + recency-weighted water-filling character budget
  const preCleanedRecent = recentItems.map((item) => {
    const extracted = extractAttachmentRefsFromText(item.content);
    const mergedAttachments =
      extracted.attachments.length > 0 || (item.attachmentRefs && item.attachmentRefs.length > 0)
        ? Array.from(new Set([...(item.attachmentRefs ?? []), ...extracted.attachments]))
        : undefined;
    const preCompressed = summarizeGroupMessageForContext(extracted.cleanText, 2200);
    return { item, preCompressed, mergedAttachments };
  });

  const defaultTotalBudget = isWarmResume ? 5600 : 4800;
  const totalBudget = Math.max(
    600,
    opts.totalTranscriptBudgetChars ?? defaultTotalBudget
  );
  const budgets = allocateRecencyWeightedBudgets(
    preCleanedRecent.map((entry) => entry.preCompressed.length),
    totalBudget,
    opts.perMemberItemMaxChars
      ? {
          latestCeiling: Math.max(120, opts.perMemberItemMaxChars),
          midCeiling: Math.max(120, opts.perMemberItemMaxChars),
          olderCeiling: Math.max(120, Math.min(460, opts.perMemberItemMaxChars))
        }
      : undefined
  );

  const transcriptLines = preCleanedRecent.map((entry, idx) => {
    const { item, preCompressed, mergedAttachments } = entry;
    const label = formatTimelineLabel(item, opts.selfId, opts.selfName, isWarmResume);
    let itemBudget = budgets[idx];
    if (item.kind === 'user' && opts.perUserItemMaxChars) {
      itemBudget = Math.min(itemBudget, Math.max(120, opts.perUserItemMaxChars));
    }
    const body = summarizeGroupMessageForContext(preCompressed, itemBudget);
    const trail = formatTimelineMetaTrail({
      attachmentRefs: mergedAttachments,
      toolDigest: item.toolDigest,
      artifactRefs: item.artifactRefs
    });
    if (!body && trail) {
      return `[${label}]: ${trail}`;
    }
    return `[${label}]: ${body}${trail ? ` ${trail}` : ''}`;
  });

  const checkpointText = !isWarmResume ? boundaryCheckpoint : null;
  const hasContent =
    Boolean(checkpointText) || earlierRecapLines.length > 0 || transcriptLines.length > 0;

  return {
    mode: !hasContent
      ? 'empty'
      : isWarmResume
        ? 'incremental'
        : 'cold_start_hydrated',
    checkpointText,
    earlierRecapLines,
    transcriptLines,
    eligibleItemCount: eligible.length,
    condensedItemCount: earlierItems.length
  };
}

/**
 * Formats a `GroupContextWindowResult` into clean, consistent prompt sections
 * shared by both Agent Group Chat and Bot Group Chat.
 */
export function formatGroupContextWindowSections(result: GroupContextWindowResult): string[] {
  const sections: string[] = [];
  if (result.checkpointText) {
    sections.push(`[已压缩历史摘要]\n${result.checkpointText}`);
  }
  if (result.earlierRecapLines.length > 0) {
    const heading =
      result.mode === 'incremental'
        ? '[更早未读对话摘要]'
        : '[群聊早期背景与核心脉络]';
    sections.push(`${heading}\n${result.earlierRecapLines.join('\n')}`);
  }
  if (result.transcriptLines.length > 0) {
    const heading =
      result.mode === 'incremental'
        ? '[群内近期未读对话上下文]'
        : '[群内近期对话上下文（冷启动补水）]';
    sections.push(`${heading}\n${result.transcriptLines.join('\n')}`);
  }
  return sections;
}

export interface ResolveNextGroupReadCursorOptions {
  /** Chronologically ordered canonical timeline item IDs AFTER the wave settled */
  orderedItemIds: ReadonlyArray<string>;
  /** Map or record of itemId -> senderId (member/bot ID); user/system items map to null/undefined */
  itemSenderById: ReadonlyMap<string, string | null> | Record<string, string | null | undefined>;
  /** Member's persisted read cursor ID before this wave */
  previousCursorId?: string | null;
  /**
   * Highest canonical timeline item ID that existed RIGHT BEFORE this wave launched.
   * For concurrent waves, every completed speaker advances monotonically only up to this watermark
   * so concurrent siblings' replies emitted after this point remain unread for the next round.
   */
  wavePreLaunchLastId?: string | null;
  /** Current member ID */
  memberId: string;
  /** True ONLY when this member's run completed cleanly (not failed/cancelled/preempted) */
  completed: boolean;
  /** True when 2+ members executed concurrently in this wave */
  isConcurrentWave: boolean;
  /** Canonical timeline item IDs emitted by this member during this wave */
  ownEmittedItemIds?: ReadonlyArray<string>;
}

/**
 * Computes the strictly monotonic next read cursor for a group member after a wave finishes.
 *
 * Invariants:
 * 1. Failed, cancelled, rate-limited, or preempted turns NEVER advance the cursor.
 * 2. Multi-speaker concurrent waves advance only to `wavePreLaunchLastId` (never past siblings'
 *    concurrent messages), eliminating cross-round amnesia between parallel speakers.
 * 3. Single-speaker waves advance over contiguous own outputs after `wavePreLaunchLastId`,
 *    stopping immediately before any interleaved foreign item (user message, worker report, etc.).
 * 4. Cursors never move backwards within the same timeline.
 */
export function resolveNextGroupReadCursor(
  opts: ResolveNextGroupReadCursorOptions
): string | null {
  const prev = opts.previousCursorId ?? null;
  if (!opts.completed || opts.orderedItemIds.length === 0) {
    return prev;
  }

  const indexById = new Map<string, number>();
  for (let i = 0; i < opts.orderedItemIds.length; i += 1) {
    indexById.set(opts.orderedItemIds[i], i);
  }

  const getSender = (id: string): string | null => {
    if (opts.itemSenderById instanceof Map) {
      return opts.itemSenderById.get(id) ?? null;
    }
    return (opts.itemSenderById as Record<string, string | null | undefined>)[id] ?? null;
  };

  const prevIdx = prev ? (indexById.get(prev) ?? -1) : -1;
  const preLaunchIdx = opts.wavePreLaunchLastId
    ? (indexById.get(opts.wavePreLaunchLastId) ?? -1)
    : -1;

  let candidateIdx = preLaunchIdx;

  if (!opts.isConcurrentWave) {
    const ownIds = opts.ownEmittedItemIds ?? [];
    if (ownIds.length > 0) {
      const ownSet = new Set(ownIds);
      let maxOwnIdx = -1;
      for (const id of ownIds) {
        const idx = indexById.get(id);
        if (idx !== undefined && idx > maxOwnIdx) {
          maxOwnIdx = idx;
        }
      }
      if (maxOwnIdx > preLaunchIdx) {
        let lastSafeIdx = preLaunchIdx;
        const startIdx = Math.max(0, preLaunchIdx + 1);
        for (let i = startIdx; i <= maxOwnIdx; i += 1) {
          const itemId = opts.orderedItemIds[i];
          if (ownSet.has(itemId) || getSender(itemId) === opts.memberId) {
            lastSafeIdx = i;
          } else {
            break;
          }
        }
        candidateIdx = lastSafeIdx;
      }
    }
  }

  const finalIdx = Math.max(prevIdx, candidateIdx);
  if (finalIdx >= 0) {
    return opts.orderedItemIds[finalIdx];
  }
  return prev;
}

// ---------------------------------------------------------------------------
// Group Chat Reply-Quote Context Resolution & Active History Search (P2)
// ---------------------------------------------------------------------------

export interface ResolvedGroupReplyQuote {
  senderName: string;
  excerpt: string;
  fullContent: string | null;
  parentContext: string | null;
  metaTrail: string | null;
  resolved: boolean;
}

/**
 * Resolves a user's `replyQuote` against the full canonical room timeline so quoting an old
 * message from 20+ turns ago delivers its full smart-compressed content, tool/artifact trail,
 * and the immediately preceding user question instead of only a truncated UI snippet.
 */
export function resolveEnrichedGroupReplyQuote(
  items: ReadonlyArray<GroupContextTimelineItem>,
  replyQuote?: {
    messageId?: string | null;
    senderName: string;
    excerpt: string;
  } | null
): ResolvedGroupReplyQuote | null {
  if (!replyQuote) return null;
  const fallback: ResolvedGroupReplyQuote = {
    senderName: replyQuote.senderName,
    excerpt: replyQuote.excerpt,
    fullContent: null,
    parentContext: null,
    metaTrail: null,
    resolved: false
  };
  if (!replyQuote.messageId) return fallback;

  const targetIdx = items.findIndex((item) => item.id === replyQuote.messageId);
  if (targetIdx < 0) return fallback;

  const target = items[targetIdx];
  const fullContent = summarizeGroupMessageForContext(target.content, 1100);
  const extracted = extractAttachmentRefsFromText(target.content);
  const mergedAttachments =
    extracted.attachments.length > 0 || (target.attachmentRefs && target.attachmentRefs.length > 0)
      ? Array.from(new Set([...(target.attachmentRefs ?? []), ...extracted.attachments]))
      : undefined;
  const metaTrail =
    formatTimelineMetaTrail({
      attachmentRefs: mergedAttachments,
      toolDigest: target.toolDigest,
      artifactRefs: target.artifactRefs
    }) || null;

  let parentContext: string | null = null;
  if (target.kind !== 'user') {
    for (let i = targetIdx - 1; i >= Math.max(0, targetIdx - 8); i -= 1) {
      const candidate = items[i];
      if (candidate.kind === 'boundary_clear' || candidate.kind === 'boundary_compact') break;
      if (candidate.kind === 'user' && candidate.content.trim()) {
        parentContext = collapseToSingleLine(
          summarizeGroupMessageForContext(candidate.content, 220),
          180
        );
        break;
      }
    }
  }

  return {
    senderName: replyQuote.senderName || target.senderName,
    excerpt: replyQuote.excerpt,
    fullContent: fullContent || replyQuote.excerpt,
    parentContext,
    metaTrail,
    resolved: true
  };
}

export interface SearchGroupTimelineHistoryOptions {
  /** Optional keyword / phrase query (supports CJK substrings and multi-token English/Chinese) */
  query?: string | null;
  /** Optional sender filter (matches senderId, senderName, or 'user'/'用户') */
  sender?: string | null;
  /** Optional item kind whitelist */
  kinds?: ReadonlyArray<'user' | 'member' | 'claim' | 'worker_report'>;
  /** Max results to return (default 10, max 25) */
  limit?: number;
  /** Pagination offset (default 0) */
  offset?: number;
  /** Number of surrounding timeline messages to attach as context per hit (0..2, default 0) */
  contextNeighbors?: number;
  /** Max character length per returned content body (default 900) */
  maxContentChars?: number;
}

export interface GroupHistorySearchHit {
  id: string;
  index: number;
  kind: 'user' | 'member' | 'claim' | 'worker_report';
  senderId: string | null;
  senderName: string;
  content: string;
  toolDigest?: string[];
  artifactRefs?: string[];
  attachmentRefs?: string[];
  score: number;
  neighbors?: Array<{
    relation: 'before' | 'after';
    senderName: string;
    content: string;
  }>;
}

export interface GroupHistorySearchResult {
  totalTimelineItems: number;
  totalMatches: number;
  offset: number;
  limit: number;
  hits: GroupHistorySearchHit[];
}

/**
 * Deterministic on-demand active recall search over a group chat's full timeline.
 * Supports relevance-scored keyword search (CJK + multi-token), sender/kind filtering,
 * artifact/tool matching, pagination, and optional surrounding-turn context neighbors.
 */
export function searchGroupTimelineHistory(
  items: ReadonlyArray<GroupContextTimelineItem>,
  opts: SearchGroupTimelineHistoryOptions = {}
): GroupHistorySearchResult {
  const limit = Math.max(1, Math.min(25, Math.floor(opts.limit ?? 10)));
  const offset = Math.max(0, Math.floor(opts.offset ?? 0));
  const neighborRadius = Math.max(0, Math.min(2, Math.floor(opts.contextNeighbors ?? 0)));
  const maxContentChars = Math.max(120, Math.min(2000, Math.floor(opts.maxContentChars ?? 900)));

  const searchable: Array<{
    item: GroupContextTimelineItem;
    kind: 'user' | 'member' | 'claim' | 'worker_report';
    index: number;
  }> = [];

  for (const item of items) {
    if (item.kind === 'boundary_clear' || item.kind === 'boundary_compact') continue;
    const hasContent =
      item.content.trim().length > 0 ||
      Boolean(item.toolDigest?.length) ||
      Boolean(item.artifactRefs?.length) ||
      Boolean(item.attachmentRefs?.length);
    if (!hasContent) continue;
    searchable.push({ item, kind: item.kind, index: searchable.length });
  }

  const kindSet = opts.kinds && opts.kinds.length > 0 ? new Set(opts.kinds) : null;
  const senderFilter = opts.sender?.trim().toLowerCase() || '';
  const rawQuery = opts.query?.trim() || '';
  const normQuery = rawQuery.toLowerCase();
  const queryTerms = Array.from(
    new Set(
      normQuery
        .split(/[\s,，。、;；:：/\\|()（）[\]【】]+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 1)
    )
  );

  const scored: Array<{
    entry: (typeof searchable)[number];
    score: number;
  }> = [];

  for (const entry of searchable) {
    const { item, kind } = entry;
    if (kindSet && !kindSet.has(kind)) continue;

    if (senderFilter) {
      const isUserMatch =
        kind === 'user' &&
        (senderFilter === 'user' || senderFilter === '用户' || senderFilter === 'me');
      const senderIdMatch = (item.senderId ?? '').toLowerCase() === senderFilter;
      const senderNameMatch = item.senderName.toLowerCase().includes(senderFilter);
      if (!isUserMatch && !senderIdMatch && !senderNameMatch) continue;
    }

    if (!normQuery) {
      // Browse mode: newest first
      scored.push({ entry, score: entry.index + 1 });
      continue;
    }

    const contentLower = item.content.toLowerCase();
    const senderLower = item.senderName.toLowerCase();
    const metaLower = [
      ...(item.toolDigest ?? []),
      ...(item.artifactRefs ?? []),
      ...(item.attachmentRefs ?? [])
    ]
      .join(' ')
      .toLowerCase();

    let score = 0;
    if (contentLower.includes(normQuery)) {
      score += 12;
    }
    if (metaLower.includes(normQuery)) {
      score += 10;
    }
    for (const term of queryTerms) {
      if (contentLower.includes(term)) score += 4;
      if (metaLower.includes(term)) score += 5;
      if (senderLower.includes(term)) score += 2;
    }

    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.entry.index - a.entry.index;
  });

  const paged = scored.slice(offset, offset + limit);
  const hits: GroupHistorySearchHit[] = paged.map(({ entry, score }) => {
    const { item, kind, index } = entry;
    const extracted = extractAttachmentRefsFromText(item.content);
    const mergedAttachments =
      extracted.attachments.length > 0 || (item.attachmentRefs && item.attachmentRefs.length > 0)
        ? Array.from(new Set([...(item.attachmentRefs ?? []), ...extracted.attachments]))
        : undefined;

    let neighbors: GroupHistorySearchHit['neighbors'];
    if (neighborRadius > 0) {
      neighbors = [];
      for (let offsetIdx = -neighborRadius; offsetIdx <= neighborRadius; offsetIdx += 1) {
        if (offsetIdx === 0) continue;
        const nEntry = searchable[index + offsetIdx];
        if (!nEntry) continue;
        neighbors.push({
          relation: offsetIdx < 0 ? 'before' : 'after',
          senderName: nEntry.item.senderName,
          content: collapseToSingleLine(
            summarizeGroupMessageForContext(nEntry.item.content, 200),
            160
          )
        });
      }
    }

    return {
      id: item.id,
      index,
      kind,
      senderId: item.senderId ?? null,
      senderName: item.senderName,
      content: summarizeGroupMessageForContext(extracted.cleanText || item.content, maxContentChars),
      ...(item.toolDigest?.length ? { toolDigest: [...item.toolDigest] } : {}),
      ...(item.artifactRefs?.length ? { artifactRefs: [...item.artifactRefs] } : {}),
      ...(mergedAttachments?.length ? { attachmentRefs: mergedAttachments } : {}),
      score,
      ...(neighbors && neighbors.length > 0 ? { neighbors } : {})
    };
  });

  return {
    totalTimelineItems: searchable.length,
    totalMatches: scored.length,
    offset,
    limit,
    hits
  };
}
