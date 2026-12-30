import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PhasorStore } from '@phasor/core';
import type { Task, WsEvent } from '@phasor/protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BotRuntimeHost } from '../bot.js';
import { BotFleetService } from '../bot-fleet.js';
import {
  collectDelegationRunReport,
  PhasorRuntime,
  shouldInjectInlinePreviewHint
} from '../runtime.js';
import { handleMcpJsonRpc } from '../services/mcp-server.js';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-group-chat-test-'));
  tempDirs.push(dir);
  return dir;
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 8000,
  intervalMs = 40
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('Timed out waiting for group chat condition');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Agent Group Chat & Refactored Bot Group Chat', () => {
  it('Agent Group Chat: unmentioned message gets replies from every member; @mention triggers primary reply followed by ambient banter and emoji reactions', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const groupTask = runtime.createTask({
        title: '三引擎架构圆桌',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'rolling_roundtable',
          banterMode: 'all_chime_in',
          systemPrompt: '保持讨论精炼高信息密度。',
          rotationCursor: 0,
          readCursors: {},
          members: [
            {
              id: 'mbr-arch',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: '架构师 Alpha',
              handle: 'alpha',
              roleSummary: '系统架构',
              enabled: true
            },
            {
              id: 'mbr-back',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: '后端 Beta',
              handle: 'beta',
              roleSummary: '存储与并发',
              enabled: true
            },
            {
              id: 'mbr-front',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: '前端 Gamma',
              handle: 'gamma',
              roleSummary: '交互体验',
              enabled: true
            }
          ]
        }
      });

      // 1. Unmentioned message -> all 3 members reply in rolling roundtable under ONE user prompt node
      runtime.startRun(groupTask.id, {
        prompt: '大家觉得这套事件总线怎么设计最清晰？'
      });

      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 3 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const round1Runs = runtime.listRuns(groupTask.id);
      expect(round1Runs.map((r) => r.groupMemberId)).toEqual([
        'mbr-arch',
        'mbr-back',
        'mbr-front'
      ]);
      expect(round1Runs.every((r) => r.groupTurnRole === 'roundtable')).toBe(true);
      // Verify speaker 2 received speaker 1's reply in its prompt (rolling anti-repetition!)
      expect(round1Runs[1].prompt).toContain('架构师 Alpha');

      const nodesAfterRound1 = runtime.listTreeNodes(groupTask.id);
      const joinStatusNodes = nodesAfterRound1.filter(
        (n) => n.type === 'status' && n.meta?.kind === 'group_members_joined'
      );
      expect(joinStatusNodes).toHaveLength(1);
      expect(joinStatusNodes[0].content).toContain('架构师 Alpha');
      expect(joinStatusNodes[0].content).toContain('加入了群聊');
      const userPromptNodes1 = nodesAfterRound1.filter((n) => n.type === 'prompt');
      expect(userPromptNodes1).toHaveLength(1);

      // 2. @beta targeted message -> Beta answers as Primary first, then Alpha & Gamma chime in as Banter + attach 👍 reaction!
      runtime.startRun(groupTask.id, {
        prompt: '@beta 这个锁超时时间设多少合适？'
      });

      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 6 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const round2Runs = runtime.listRuns(groupTask.id).slice(3);
      expect(round2Runs[0].groupMemberId).toBe('mbr-back');
      expect(round2Runs[0].groupTurnRole).toBe('primary');

      const banterRuns = round2Runs.slice(1);
      expect(banterRuns.map((r) => r.groupMemberId).sort()).toEqual(['mbr-arch', 'mbr-front']);
      expect(banterRuns.every((r) => r.groupTurnRole === 'banter')).toBe(true);

      // Primary message node should automatically receive 👍 reactions from banter members and have clean text without raw <phasor-react/> tags
      const nodesAfterRound2 = runtime.listTreeNodes(groupTask.id);
      const primaryMsgNode = nodesAfterRound2.find(
        (n) => n.runId === round2Runs[0].id && n.type === 'message'
      );
      expect(primaryMsgNode).toBeDefined();
      const updatedTask = runtime.getTask(groupTask.id)!;
      const reactionsOnPrimary = updatedTask.nodeReactions?.[primaryMsgNode!.id] ?? [];
      expect(reactionsOnPrimary.some((r) => r.emoji === '👍' && r.actorIds.length === 2)).toBe(
        true
      );

      const banterMsgNodes = nodesAfterRound2.filter(
        (n) => banterRuns.some((br) => br.id === n.runId) && n.type === 'message'
      );
      expect(banterMsgNodes).toHaveLength(2);
      expect(banterMsgNodes.every((n) => !n.content.includes('<phasor-react'))).toBe(true);
    } finally {
      runtime.dispose();
    }
  }, 30_000);

  it('Refactored Bot Group Chat: supports roundtable all-reply, @mention + ambient banter, quote-reply, shared GROUP_MEMORY.md, and isolated worktree dispatch', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const events: WsEvent[] = [];
    const createdTasks: Task[] = [];

    const mockHost: BotRuntimeHost = {
      log: () => {},
      detectAgents: async () => [],
      listTasks: () => createdTasks,
      getTask: (id) => createdTasks.find((t) => t.id === id),
      createTask: vi.fn((input) => {
        const now = new Date().toISOString();
        const t: Task = {
          id: `wt-task-${createdTasks.length + 1}`,
          title: input.title,
          description: input.description ?? '',
          repoPath: input.repoPath,
          branchName: 'phasor/sub-bot-feature',
          worktreePath: path.join(dir, 'wt-1'),
          useWorktree: true,
          worktreeMode: 'isolated',
          status: 'running',
          activeAgentId: input.activeAgentId ?? 'codex',
          activeProfileId: null,
          activeModel: input.activeModel ?? null,
          executionMode: 'full-auto',
          reasoningEffort: 'medium',
          previewUrl: null,
          sessionIds: {},
          kind: 'task',
          parentTaskId: null,
          subTopicKind: null,
          forkFromNodeId: null,
          priority: 'normal',
          tags: input.tags ?? [],
          checklist: [],
          archived: false,
          pinned: false,
          createdAt: now,
          updatedAt: now
        };
        createdTasks.push(t);
        return t;
      }),
      listRuns: () => [],
      startRun: vi.fn(
        (taskId, input): import('@phasor/protocol').Run => ({
          id: 'wt-run-1',
          taskId,
          agentId: input.agentId ?? 'codex',
          profileId: null,
          model: null,
          executionMode: 'full-auto',
          reasoningEffort: 'medium',
          transportUsed: null,
          prompt: input.prompt,
          parentNodeId: null,
          sessionId: null,
          status: 'running',
          errorMessage: null,
          inputTokens: null,
          outputTokens: null,
          contextUsedTokens: null,
          contextWindowSize: null,
          startedAt: new Date().toISOString(),
          endedAt: null
        })
      ),
      handoverTask: vi.fn(),
      listApprovals: () => [],
      resolveApproval: () => null,
      getDiff: (taskId) => ({
        taskId,
        branchName: 'phasor/sub-bot-feature',
        worktreePath: path.join(dir, 'wt-1'),
        changedFiles: ['src/auth.ts'],
        stat: '1 file changed',
        diff: ''
      }),
      listQuotaProfiles: () => []
    };

    const fleet = new BotFleetService(
      mockHost,
      store,
      dir,
      (evt) => events.push(evt),
      () => {},
      (text) => ({ cleanText: text.trim(), actions: [] })
    );

    try {
      const botA = fleet.createProfile({
        name: '小王',
        handle: 'wang',
        agentId: 'claude',
        roleSummary: '架构师',
        runBootstrap: false
      });
      const botB = fleet.createProfile({
        name: '阿杰',
        handle: 'jie',
        agentId: 'codex',
        roleSummary: '后端工程师',
        runBootstrap: false
      });
      const botC = fleet.createProfile({
        name: '小玉',
        handle: 'yu',
        agentId: 'gemini',
        roleSummary: '前端体验官',
        runBootstrap: false
      });

      const grp = fleet.createGroup({
        name: '产品攻坚群',
        description: '架构与前后端攻坚',
        memberBotIds: [botA.id, botB.id, botC.id],
        boundProjectPath: dir
      });

      expect(grp.turnPolicy).toBe('roundtable');
      expect(grp.roundMode).toBe('parallel_burst');
      expect(grp.banterMode).toBe('smart_pick');

      const initialSystemMsgs = store.listBotMessages('group', grp.id);
      expect(initialSystemMsgs.some((m) => m.senderKind === 'system' && m.content.includes('加入了群聊'))).toBe(true);

      // 1. Unmentioned message in default parallel_burst + smart_pick -> all 3 bots reply in Wave 0, then 2 staggered cross-talk replies react to Wave 0!
      const r1 = await fleet.sendGroupMessage(grp.id, '今天先把登录流梳理一下');
      expect(r1.slice(0, 3)).toHaveLength(3);
      expect(r1.slice(0, 3).every((m) => m.turnRole === 'roundtable')).toBe(true);
      expect(r1.slice(3)).toHaveLength(2);
      expect(r1.slice(3).every((m) => m.turnRole === 'banter')).toBe(true);

      // 2. @jie -> 阿杰 answers as Primary, 小王 & 小玉 chime in as Banter + attach 👍 reaction
      const r2 = await fleet.sendGroupMessage(grp.id, '@jie 你看下 token 刷新接口');
      expect(r2).toHaveLength(3);
      expect(r2[0].senderBotId).toBe(botB.id);
      expect(r2[0].turnRole).toBe('primary');
      expect(r2.slice(1).map((m) => m.senderBotId).sort()).toEqual([botA.id, botC.id].sort());
      expect(r2.slice(1).every((m) => m.turnRole === 'banter')).toBe(true);

      const refreshedPrimary = store.getBotMessage(r2[0].id)!;
      expect((refreshedPrimary.reactions ?? []).some((rx) => rx.emoji === '👍')).toBe(true);

      // 3. Shared group memory (/remember-group) & isolated worktree dispatch + completion report
      await fleet.sendGroupMessage(grp.id, '/remember-group 所有接口返回必须带 requestId');
      expect(fleet.readGroupMemory(grp.id).content).toContain('所有接口返回必须带 requestId');
      expect((store.getBotGroup(grp.id)?.pinnedDecisions ?? []).length).toBe(1);

      const spawned = fleet.spawnGroupWorktreeTask(grp.id, {
        botId: botB.id,
        title: '重构 Token 刷新锁',
        prompt: '实现并发刷新防重入锁并补单测',
        sourceMessageId: r2[0].id
      });
      expect(spawned.task.useWorktree).toBe(true);
      expect(spawned.message.spawnedTaskId).toBe(spawned.task.id);

      fleet.onSpawnedWorktreeTaskFinished(spawned.task, {
        ...spawned.run,
        status: 'completed',
        endedAt: new Date().toISOString()
      });
      const allGroupMsgs = store.listBotMessages('group', grp.id);
      const finishNotice = allGroupMsgs[allGroupMsgs.length - 1];
      expect(finishNotice.spawnedTaskId).toBe(spawned.task.id);
      expect(finishNotice.content).toContain('src/auth.ts');
    } finally {
      fleet.dispose();
    }
  });

  it('enforces quota and authentication eligibility before allowing agents into group chat', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const baseAgent: import('@phasor/protocol').AgentDetection = {
        id: 'pi',
        label: 'Pi CLI',
        available: true,
        commandPath: '/usr/bin/pi',
        mode: 'cli',
        transport: 'jsonrpc',
        tier: 'primary',
        capabilities: {
          supportsEffort: true,
          supportsMode: true,
          supportsResume: true,
          supportsFork: true,
          supportsApproval: false,
          supportsAcpFallback: false,
          supportedTransports: ['native']
        },
        version: '1.0.0',
        authStatus: 'ready',
        statusDetail: null,
        configFilePath: null,
        accounts: [],
        activeAccountLabel: null,
        hasQuotaData: true,
        liveQuotaPercent: 100,
        quotaWindowPrimary: { label: '5h', usedPercent: 100, windowMins: 300, resetsAt: null },
        quotaWindowSecondary: null,
        quotaResetCards: null,
        balanceInfo: null,
        models: [],
        defaultModel: null,
        canInstall: true,
        installCommand: null,
        supportsMirrorInstall: true,
        supportsOAuthLogin: true,
        supportsDeviceAuth: true,
        supportsApiKeyInAccounts: true,
        oauthProviders: [],
        consoleKeyUrl: null,
        latestVersion: null,
        updateAvailable: false,
        updateCheckedAt: null,
        isCustomAcp: false,
        acpProtocolMode: 'hybrid_bridge',
        acpCommandArgs: [],
        description: null
      };

      // 1. 100% used quota -> ineligible
      const exhaustedRes = runtime.evaluateAgentGroupEligibility(baseAgent);
      expect(exhaustedRes.eligible).toBe(false);
      expect(exhaustedRes.reasonCode).toBe('quota_exhausted');

      // 2. Unauthenticated without third-party provider -> ineligible
      const unauthRes = runtime.evaluateAgentGroupEligibility({
        ...baseAgent,
        authStatus: 'unauthenticated',
        liveQuotaPercent: null,
        quotaWindowPrimary: null
      });
      expect(unauthRes.eligible).toBe(false);
      expect(unauthRes.reasonCode).toBe('unauthenticated');

      // 3. Not installed -> ineligible
      const missingRes = runtime.evaluateAgentGroupEligibility({
        ...baseAgent,
        available: false,
        authStatus: 'not_installed'
      });
      expect(missingRes.eligible).toBe(false);
      expect(missingRes.reasonCode).toBe('not_installed');

      // 4. Healthy remaining quota -> eligible with remaining percentage label
      const healthyRes = runtime.evaluateAgentGroupEligibility({
        ...baseAgent,
        liveQuotaPercent: 35,
        quotaWindowPrimary: { label: '5h', usedPercent: 35, windowMins: 300, resetsAt: null }
      });
      expect(healthyRes.eligible).toBe(true);
      expect(healthyRes.reasonCode).toBe('ok');
      expect(healthyRes.remainingPercent).toBe(65);
      expect(healthyRes.quotaLabelZh).toContain('65%');

      // 5. Adding a member later records join & leave timeline events
      const simGroup = runtime.createTask({
        title: '入群记录测试',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'parallel_burst',
          banterMode: 'smart_pick',
          systemPrompt: '',
          rotationCursor: 0,
          readCursors: {},
          members: [
            {
              id: 'm1',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Sim A',
              handle: 'sim-a',
              roleSummary: '',
              enabled: true
            }
          ]
        }
      });

      runtime.updateTask(simGroup.id, {
        groupConfig: {
          ...simGroup.groupConfig!,
          members: [
            ...simGroup.groupConfig!.members,
            {
              id: 'm2',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Sim B',
              handle: 'sim-b',
              roleSummary: '',
              enabled: true
            }
          ]
        }
      });

      const membershipNodes = runtime
        .listTreeNodes(simGroup.id)
        .filter((n) => n.type === 'status' && n.meta?.kind === 'group_members_joined');
      expect(membershipNodes).toHaveLength(2);
      expect(membershipNodes[0].content).toContain('Sim A');
      expect(membershipNodes[1].content).toContain('Sim B');

      // 6. Parallel opening burst automatically triggers staggered cross-talk wave where peers see opening replies
      runtime.startRun(simGroup.id, { prompt: '大家讨论一下今天吃什么' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(simGroup.id);
        return (
          runs.length === 4 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(simGroup.id).phase === 'idle'
        );
      });
      const parallelPlusCrossTalk = runtime.listRuns(simGroup.id);
      expect(parallelPlusCrossTalk.slice(0, 2).every((r) => r.groupTurnRole === 'roundtable')).toBe(
        true
      );
      expect(parallelPlusCrossTalk.slice(0, 2).every((r) => r.executionMode === 'full-auto')).toBe(
        true
      );
      expect(parallelPlusCrossTalk.slice(2).every((r) => r.executionMode === 'full-auto')).toBe(
        true
      );
      expect(parallelPlusCrossTalk.slice(2).every((r) => r.groupTurnRole === 'banter')).toBe(true);
      expect(parallelPlusCrossTalk[2].prompt).toContain('Cross-Talk');
      expect(parallelPlusCrossTalk[2].prompt).toContain('Sim A');

      // 7. Atomic single-owner group task claim prevents duplicate claiming while allowing distinct parallel sub-tasks
      const firstClaim = runtime.claimGroupTask(simGroup.id, {
        claimKey: 'main',
        title: '修复登录页 Bug',
        prompt: '排查并修复登录弹窗问题',
        memberId: 'm1',
        spawnWorktree: false
      });
      expect(firstClaim.claimed).toBe(true);
      expect(firstClaim.claim.claimedByMemberId).toBe('m1');

      const duplicateClaim = runtime.claimGroupTask(simGroup.id, {
        claimKey: 'main',
        title: '修复登录页 Bug',
        prompt: '我也想来修这个登录 Bug',
        memberId: 'm2',
        spawnWorktree: false
      });
      expect(duplicateClaim.claimed).toBe(false);
      expect(duplicateClaim.alreadyClaimedBy?.claimedByMemberId).toBe('m1');

      const distinctSubtaskClaim = runtime.claimGroupTask(simGroup.id, {
        claimKey: 'tests',
        title: '补充单测覆盖',
        prompt: '给登录流补齐回归单测',
        memberId: 'm2',
        spawnWorktree: false
      });
      expect(distinctSubtaskClaim.claimed).toBe(true);
      expect(distinctSubtaskClaim.claim.claimedByMemberId).toBe('m2');

      const claimNodes = runtime
        .listTreeNodes(simGroup.id)
        .filter((n) => n.type === 'status' && n.meta?.kind === 'group_task_claimed');
      expect(claimNodes).toHaveLength(2);
      expect(claimNodes[0].content).toContain('Sim A 认领了任务「修复登录页 Bug」');
      expect(claimNodes[1].content).toContain('Sim B 认领了任务「补充单测覆盖」');

      // 8. Auto-title generation: titleless task & pending group chat auto-title on first substantive prompt, while manual edits stick
      const titlelessTask = runtime.createTask({
        title: '',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'task',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null
      });
      expect(titlelessTask.title).toBe('新建任务');

      runtime.startRun(titlelessTask.id, {
        prompt: '帮我重构群聊右键菜单交互'
      });
      expect(runtime.getTask(titlelessTask.id)?.title).toBe('重构群聊右键菜单交互');

      const autoGroup = runtime.createTask({
        title: '',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'parallel_burst',
          banterMode: 'off',
          systemPrompt: '',
          rotationCursor: 0,
          readCursors: {},
          autoTitlePending: true,
          members: [
            {
              id: 'ag1',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Sim Alpha',
              handle: 'sim-alpha',
              roleSummary: '',
              enabled: true
            }
          ]
        }
      });
      expect(autoGroup.groupConfig?.autoTitlePending).toBe(true);
      runtime.startRun(autoGroup.id, { prompt: '大家讨论一下多端通知静默策略' });
      expect(runtime.getTask(autoGroup.id)?.title).toBe('讨论一下多端通知静默策略');
      expect(runtime.getTask(autoGroup.id)?.groupConfig?.autoTitlePending).toBe(false);

      // Manual rename must never be overwritten by subsequent prompts
      runtime.updateTask(autoGroup.id, { title: '通知策略专班群' });
      await waitForCondition(() => runtime.getAgentGroupPresence(autoGroup.id).phase === 'idle');
      runtime.startRun(autoGroup.id, { prompt: '顺便再看看日志清理怎么设计' });
      expect(runtime.getTask(autoGroup.id)?.title).toBe('通知策略专班群');
      await waitForCondition(() => runtime.getAgentGroupPresence(autoGroup.id).phase === 'idle');

      // 9. Citation marker stripping in report harvesting + precise inline-preview trigger matching
      const harvestedClean = collectDelegationRunReport([
        {
          id: 'n1',
          taskId: simGroup.id,
          runId: 'r-codex',
          parentId: null,
          type: 'message',
          agentId: 'codex',
          title: 'Codex Response',
          content: '惠州今天多云到晴，适合去西湖散步。\uE200cite\uE202turn0search0\uE202turn0search2',
          meta: {},
          createdAt: new Date().toISOString()
        },
        {
          id: 'n2',
          taskId: simGroup.id,
          runId: 'r-codex',
          parentId: 'n1',
          type: 'tool_result',
          agentId: 'codex',
          title: 'web_search',
          content: '{}',
          meta: {},
          createdAt: new Date().toISOString()
        },
        {
          id: 'n3',
          taskId: simGroup.id,
          runId: 'r-codex',
          parentId: 'n2',
          type: 'message',
          agentId: 'codex',
          title: 'Codex Response',
          content: '\uE201',
          meta: {},
          createdAt: new Date().toISOString()
        }
      ]);
      expect(harvestedClean).toBe('惠州今天多云到晴，适合去西湖散步。');
      expect(shouldInjectInlinePreviewHint('今天的天气适合做什么我在惠州')).toBe(false);
      expect(shouldInjectInlinePreviewHint('给我做一个 HTML 交互页面')).toBe(true);
      expect(shouldInjectInlinePreviewHint('生成一个 Excel 表格和 SVG 示意图')).toBe(true);
      expect(shouldInjectInlinePreviewHint('把这张图片直接展示出来')).toBe(true);
    } finally {
      runtime.dispose();
    }
  }, 30_000);

  it('P0 Context Continuity (Agent Group Chat): fixes concurrent-wave cross-round amnesia, hydrates cold-start/new members, and invalidates stale slots on member update', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const groupTask = runtime.createTask({
        title: '并发上下文连续性验证群',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'parallel_burst',
          banterMode: 'off',
          depthMode: 'concise',
          systemPrompt: '',
          rotationCursor: 0,
          readCursors: {},
          members: [
            {
              id: 'm-a',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Alpha',
              handle: 'alpha',
              roleSummary: '架构',
              enabled: true
            },
            {
              id: 'm-b',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Beta',
              handle: 'beta',
              roleSummary: '后端',
              enabled: true
            }
          ]
        }
      });

      // Seed active native CLI session slots for both members to exercise Warm Resume
      runtime.updateTask(groupTask.id, {
        sessionIds: {
          'member:m-a:simulator': 'sess-alpha-1',
          'member:m-b:simulator': 'sess-beta-1'
        }
      } as Parameters<typeof runtime.updateTask>[1]);

      // Round 1: parallel_burst -> both Alpha and Beta reply concurrently
      runtime.startRun(groupTask.id, { prompt: '第一轮请各自给出缓存方案要点' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 2 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const promptNodes1 = runtime
        .listTreeNodes(groupTask.id)
        .filter((n) => n.type === 'prompt' && n.meta?.isGroupUserPrompt);
      expect(promptNodes1).toHaveLength(1);
      const u1Id = promptNodes1[0].id;

      // Watermark invariant: after concurrent Wave 0, BOTH cursors stop at u1 (not after sibling replies!)
      const snapAfterR1 = runtime.getTask(groupTask.id)!;
      expect(snapAfterR1.groupConfig?.readCursors?.['m-a']).toBe(u1Id);
      expect(snapAfterR1.groupConfig?.readCursors?.['m-b']).toBe(u1Id);

      // Round 2: parallel_burst -> Warm Resume delivers Beta's R1 reply to Alpha and Alpha's R1 reply to Beta!
      runtime.startRun(groupTask.id, { prompt: '第二轮继续聊聊一致性兜底' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 4 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const round2Runs = runtime.listRuns(groupTask.id).slice(2);
      const alphaR2 = round2Runs.find((r) => r.groupMemberId === 'm-a')!;
      const betaR2 = round2Runs.find((r) => r.groupMemberId === 'm-b')!;
      expect(alphaR2.prompt).toContain('[群内近期未读对话上下文]');
      expect(alphaR2.prompt).toContain('[Beta]:');
      expect(alphaR2.prompt).not.toContain('[你此前发言');
      expect(betaR2.prompt).toContain('[群内近期未读对话上下文]');
      expect(betaR2.prompt).toContain('[Alpha]:');
      expect(betaR2.prompt).not.toContain('[你此前发言');

      const promptNodes2 = runtime
        .listTreeNodes(groupTask.id)
        .filter((n) => n.type === 'prompt' && n.meta?.isGroupUserPrompt);
      const u2Id = promptNodes2[1].id;
      expect(runtime.getTask(groupTask.id)?.groupConfig?.readCursors?.['m-a']).toBe(u2Id);
      expect(runtime.getTask(groupTask.id)?.groupConfig?.readCursors?.['m-b']).toBe(u2Id);

      // Round 3: Add a new mid-conversation member Gamma (m-c) AND simulate Alpha's native session resetting
      const curSnap = runtime.getTask(groupTask.id)!;
      runtime.updateTask(groupTask.id, {
        sessionIds: {
          'member:m-b:simulator': 'sess-beta-1'
        },
        groupConfig: {
          ...curSnap.groupConfig!,
          members: [
            ...curSnap.groupConfig!.members,
            {
              id: 'm-c',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Gamma',
              handle: 'gamma',
              roleSummary: '可观测性',
              enabled: true
            }
          ]
        }
      } as Parameters<typeof runtime.updateTask>[1]);

      runtime.startRun(groupTask.id, { prompt: '第三轮新成员也一起收尾' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 7 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const round3Runs = runtime.listRuns(groupTask.id).slice(4);
      const alphaR3 = round3Runs.find((r) => r.groupMemberId === 'm-a')!;
      const betaR3 = round3Runs.find((r) => r.groupMemberId === 'm-b')!;
      const gammaR3 = round3Runs.find((r) => r.groupMemberId === 'm-c')!;

      // Alpha's session was reset -> cold-start hydrated WITH own prior replies labeled [你此前发言 (Alpha)]
      expect(alphaR3.prompt).toContain('[群内近期对话上下文（冷启动补水）]');
      expect(alphaR3.prompt).toContain('[你此前发言 (Alpha)]:');
      expect(alphaR3.prompt).toContain('第一轮请各自给出缓存方案要点');

      // Gamma joined mid-chat -> cold-start hydrated with full prior discussion
      expect(gammaR3.prompt).toContain('[群内近期对话上下文（冷启动补水）]');
      expect(gammaR3.prompt).toContain('第一轮请各自给出缓存方案要点');
      expect(gammaR3.prompt).toContain('[Alpha]:');
      expect(gammaR3.prompt).toContain('[Beta]:');

      // Beta still holds an active native session -> strictly Warm Resume incremental (sees only R2 peers)
      expect(betaR3.prompt).toContain('[群内近期未读对话上下文]');
      expect(betaR3.prompt).not.toContain('第一轮请各自给出缓存方案要点');
      expect(betaR3.prompt).toContain('[Alpha]:');

      // Updating Beta's profileId invalidates Beta's stale cursor and member session slot automatically
      const preSwap = runtime.getTask(groupTask.id)!;
      runtime.updateTask(groupTask.id, {
        groupConfig: {
          ...preSwap.groupConfig!,
          members: preSwap.groupConfig!.members.map((m) =>
            m.id === 'm-b' ? { ...m, profileId: 'alt-profile' } : m
          )
        }
      });
      const postSwap = runtime.getTask(groupTask.id)!;
      expect(postSwap.groupConfig?.readCursors?.['m-b']).toBeUndefined();
      expect(postSwap.sessionIds?.['member:m-b:simulator']).toBeUndefined();
      expect(postSwap.groupConfig?.readCursors?.['m-a']).toBeDefined();
    } finally {
      runtime.dispose();
    }
  }, 30_000);

  it('P0 Context Continuity (Bot Group Chat): concurrent parallel_burst bots preserve sibling unread replies across rounds and cold-start hydrate new bots', async () => {
    const dir = createTempDir();
    const store = new PhasorStore(dir);
    const mockHost: BotRuntimeHost = {
      log: () => {},
      detectAgents: async () => [],
      listTasks: () => [],
      getTask: () => undefined,
      createTask: vi.fn(),
      listRuns: () => [],
      startRun: vi.fn(),
      handoverTask: vi.fn(),
      listApprovals: () => [],
      resolveApproval: () => null,
      getDiff: () => ({
        taskId: '',
        branchName: 'main',
        worktreePath: dir,
        changedFiles: [],
        stat: '',
        diff: ''
      }),
      listQuotaProfiles: () => []
    };

    const fleet = new BotFleetService(
      mockHost,
      store,
      dir,
      () => {},
      () => {},
      (text) => ({ cleanText: text.trim(), actions: [] })
    );

    try {
      const botA = fleet.createProfile({
        name: '阿明',
        handle: 'ming',
        agentId: 'claude',
        roleSummary: '后端',
        runBootstrap: false
      });
      const botB = fleet.createProfile({
        name: '小琳',
        handle: 'lin',
        agentId: 'codex',
        roleSummary: '前端',
        runBootstrap: false
      });
      const botC = fleet.createProfile({
        name: '老周',
        handle: 'zhou',
        agentId: 'gemini',
        roleSummary: '测试',
        runBootstrap: false
      });

      const grp = fleet.createGroup({
        name: 'Bot 并发验证群',
        description: '',
        memberBotIds: [botA.id, botB.id],
        turnPolicy: 'roundtable',
        roundMode: 'parallel_burst',
        banterMode: 'off',
        boundProjectPath: dir
      });

      // Seed active group native sessions for botA and botB
      store.upsertBotProfile({
        ...store.getBotProfile(botA.id)!,
        sessionIds: { [`group:${grp.id}`]: 'bot-sess-a' }
      });
      store.upsertBotProfile({
        ...store.getBotProfile(botB.id)!,
        sessionIds: { [`group:${grp.id}`]: 'bot-sess-b' }
      });

      const capturedPrompts: Array<{ botId: string; prompt: string }> = [];
      const origInvoke = (
        fleet as unknown as {
          invokeBotTurn: (
            bot: import('@phasor/protocol').BotProfile,
            opts: { prompt: string }
          ) => Promise<unknown>;
        }
      ).invokeBotTurn.bind(fleet);
      vi.spyOn(
        fleet as unknown as {
          invokeBotTurn: (
            bot: import('@phasor/protocol').BotProfile,
            opts: { prompt: string }
          ) => Promise<unknown>;
        },
        'invokeBotTurn'
      ).mockImplementation((bot, opts) => {
        capturedPrompts.push({ botId: bot.id, prompt: opts.prompt });
        return origInvoke(bot, opts);
      });

      // Round 1: parallel_burst with banterMode='off'
      const r1 = await fleet.sendGroupMessage(grp.id, '第一轮讨论接口鉴权');
      expect(r1).toHaveLength(2);

      const u1Msg = store
        .listBotMessages('group', grp.id)
        .find((m) => m.senderKind === 'user' && m.content.includes('第一轮讨论接口鉴权'))!;
      const grpAfterR1 = store.getBotGroup(grp.id)!;
      // Both concurrent bots' cursors must stay at u1Msg.id, NEVER past sibling's reply!
      expect(grpAfterR1.readCursors[botA.id]).toBe(u1Msg.id);
      expect(grpAfterR1.readCursors[botB.id]).toBe(u1Msg.id);

      // Round 2: Warm Resume delivers sibling's Round 1 reply without duplicating current user prompt
      capturedPrompts.length = 0;
      const r2 = await fleet.sendGroupMessage(grp.id, '第二轮补充降级策略');
      expect(r2).toHaveLength(2);

      const promptA2 = capturedPrompts.find((p) => p.botId === botA.id)!.prompt;
      const promptB2 = capturedPrompts.find((p) => p.botId === botB.id)!.prompt;
      expect(promptA2).toContain('[群内近期未读对话上下文]');
      expect(promptA2).toContain('[小琳]:');
      expect(promptB2).toContain('[群内近期未读对话上下文]');
      expect(promptB2).toContain('[阿明]:');

      // Round 3: Add botC mid-conversation -> botC receives cold-start hydration of prior turns
      fleet.updateGroup(grp.id, { memberBotIds: [botA.id, botB.id, botC.id] });
      capturedPrompts.length = 0;
      const r3 = await fleet.sendGroupMessage(grp.id, '第三轮请测试同学一起看下');
      expect(r3).toHaveLength(3);

      const promptC3 = capturedPrompts.find((p) => p.botId === botC.id)!.prompt;
      expect(promptC3).toContain('[群内近期对话上下文（冷启动补水）]');
      expect(promptC3).toContain('第一轮讨论接口鉴权');
      expect(promptC3).toContain('[阿明]:');
      expect(promptC3).toContain('[小琳]:');

      // Switching botB's agentId automatically clears its native sessionIds
      fleet.updateProfile(botB.id, { agentId: 'gemini' });
      expect(store.getBotProfile(botB.id)?.sessionIds).toEqual({});
    } finally {
      fleet.dispose();
    }
  });

  it('P1 Shared Room State Board & Artifact/Tool/Preview Compression (Agent Group Chat): injects shared board, worker reports, tool/artifact trails, attachment refs, and preview-compressed prose', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const groupTask = runtime.createTask({
        title: 'P1 共享状态板与上下文精修群',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'parallel_burst',
          banterMode: 'off',
          depthMode: 'concise',
          systemPrompt: '',
          rotationCursor: 0,
          readCursors: {},
          members: [
            {
              id: 'm-a',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Alpha',
              handle: 'alpha',
              roleSummary: '架构',
              enabled: true
            },
            {
              id: 'm-b',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Beta',
              handle: 'beta',
              roleSummary: '评审',
              enabled: true
            }
          ]
        }
      });

      // 1. Pin a consensus decision (and verify case-insensitive dedup)
      const dec1 = runtime.pinGroupDecision(groupTask.id, {
        content: '接口统一走 JSON-RPC 2.0 + Zod 校验',
        authorMemberId: 'm-a',
        authorName: 'Alpha'
      });
      const decDup = runtime.pinGroupDecision(groupTask.id, {
        content: '接口统一走 json-rpc 2.0 + zod 校验',
        authorMemberId: 'm-b',
        authorName: 'Beta'
      });
      expect(dec1?.id).toBeTruthy();
      expect(decDup?.id).toBe(dec1?.id);
      expect(runtime.getTask(groupTask.id)?.groupConfig?.pinnedDecisions).toHaveLength(1);

      // 2. Seed prior history containing:
      //    - user prompt with attachment
      //    - Alpha's tool calls + artifact + bulky html-preview reply with concluding recommendation
      //    - a finished sub-topic worker report with changed files
      const treeStore = (
        runtime as unknown as {
          trees: { append: (node: import('@phasor/protocol').EventNode) => void };
          recordArtifact: (input: {
            taskId: string;
            runId: string;
            sourceNodeId: string;
            filePath: string;
            changeType: 'created' | 'modified' | 'deleted' | 'report';
            summary: string;
          }) => void;
        }
      );
      const now = new Date().toISOString();

      treeStore.trees.append({
        id: 'u-attach-1',
        taskId: groupTask.id,
        runId: 'grp-seed',
        parentId: null,
        type: 'prompt',
        agentId: 'simulator',
        title: 'Group Prompt',
        content: '[Attached Image: arch.png] C:\\temp\\arch.png\n帮我看下这份架构草图',
        meta: { isGroupUserPrompt: true },
        createdAt: now
      });
      treeStore.trees.append({
        id: 'tc-1',
        taskId: groupTask.id,
        runId: 'run-alpha-seed',
        parentId: 'u-attach-1',
        type: 'tool_call',
        agentId: 'simulator',
        title: 'Tool: edit_file',
        content: '{}',
        meta: { groupMemberId: 'm-a', toolName: 'edit_file', acpKind: 'edit' },
        createdAt: now
      });
      treeStore.trees.append({
        id: 'tc-2',
        taskId: groupTask.id,
        runId: 'run-alpha-seed',
        parentId: 'tc-1',
        type: 'tool_call',
        agentId: 'simulator',
        title: 'Tool: edit_file',
        content: '{}',
        meta: { groupMemberId: 'm-a', toolName: 'edit_file', acpKind: 'edit' },
        createdAt: now
      });
      const bulkyHtml = `\`\`\`html-preview\n<!DOCTYPE html><html><style>${'.card{padding:8px;}\n'.repeat(90)}</style><body>OK</body></html>\n\`\`\`\n我的核心结论是先把错误码收敛为 4 类。`;
      treeStore.trees.append({
        id: 'msg-alpha-seed',
        taskId: groupTask.id,
        runId: 'run-alpha-seed',
        parentId: 'tc-2',
        type: 'message',
        agentId: 'simulator',
        title: 'Alpha',
        content: bulkyHtml,
        meta: { groupMemberId: 'm-a', groupMemberName: 'Alpha' },
        createdAt: now
      });
      treeStore.recordArtifact({
        taskId: groupTask.id,
        runId: 'run-alpha-seed',
        sourceNodeId: 'msg-alpha-seed',
        filePath: 'src/protocol/rpc.ts',
        changeType: 'modified',
        summary: 'Updated RPC schema'
      });
      treeStore.trees.append({
        id: 'wk-report-1',
        taskId: groupTask.id,
        runId: 'worker-report:wk-1',
        parentId: 'msg-alpha-seed',
        type: 'handover',
        agentId: 'simulator',
        title: 'Update from worker 错误码收敛单测',
        content: '错误码枚举与单测已全部通过。',
        meta: {
          workerUpdate: true,
          workerTitle: '错误码收敛单测',
          workerStatus: 'completed',
          changedFiles: ['src/rpc-errors.ts', 'src/rpc-errors.test.ts']
        },
        createdAt: now
      });

      // 3. Trigger a fresh round -> verify Beta sees shared state board, compressed preview + conclusion, tool/artifact trail, attachment badge, and worker report!
      runtime.startRun(groupTask.id, { prompt: '@beta 请核对上面交付是否齐全' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 1 &&
          runs[0].status === 'completed' &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const betaPrompt = runtime.listRuns(groupTask.id)[0].prompt;
      expect(betaPrompt).toContain('[群聊共享状态板]');
      expect(betaPrompt).toContain('接口统一走 JSON-RPC 2.0 + Zod 校验');
      expect(betaPrompt).toContain('src/protocol/rpc.ts(modified)');
      expect(betaPrompt).toContain('错误码收敛单测');
      expect(betaPrompt).toContain('src/rpc-errors.ts, src/rpc-errors.test.ts');
      expect(betaPrompt).toContain('[附件: 图片:arch.png]');
      expect(betaPrompt).toContain('[已输出可视化预览: html-preview');
      expect(betaPrompt).toContain('我的核心结论是先把错误码收敛为 4 类。');
      expect(betaPrompt).not.toContain('.card{padding:8px;}');
      expect(betaPrompt).toContain('[工具: edit_file×2 | 产物: src/protocol/rpc.ts]');
      expect(betaPrompt).toContain('[子任务汇报 (错误码收敛单测)]');
    } finally {
      runtime.dispose();
    }
  }, 30_000);

  it('P2 Active Recall MCP Tools, Decision Pin/Unpin & Enriched Reply-Quote Context: supports phasor_group_search_history, phasor_pin_group_decision, phasor_get_group_state, and full historical quote resolution', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const groupTask = runtime.createTask({
        title: 'P2 主动回查与引用增强群',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'parallel_burst',
          banterMode: 'off',
          depthMode: 'concise',
          systemPrompt: '',
          rotationCursor: 0,
          readCursors: {},
          members: [
            {
              id: 'm-a',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Alpha',
              handle: 'alpha',
              roleSummary: '后端',
              enabled: true
            },
            {
              id: 'm-b',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Beta',
              handle: 'beta',
              roleSummary: '安全',
              enabled: true
            }
          ]
        }
      });

      const internal = runtime as unknown as {
        trees: { append: (node: import('@phasor/protocol').EventNode) => void };
        recordArtifact: (input: {
          taskId: string;
          runId: string;
          sourceNodeId: string;
          filePath: string;
          changeType: 'created' | 'modified' | 'deleted' | 'report';
          summary: string;
        }) => void;
      };
      const now = new Date().toISOString();

      internal.trees.append({
        id: 'u-hist-1',
        taskId: groupTask.id,
        runId: 'grp-hist',
        parentId: null,
        type: 'prompt',
        agentId: 'simulator',
        title: 'Group Prompt',
        content: 'Webhook 验签窗口应该定多久？',
        meta: { isGroupUserPrompt: true },
        createdAt: now
      });
      internal.trees.append({
        id: 'tc-hist-1',
        taskId: groupTask.id,
        runId: 'run-alpha-hist',
        parentId: 'u-hist-1',
        type: 'tool_call',
        agentId: 'simulator',
        title: 'Tool: read_file',
        content: '{}',
        meta: { groupMemberId: 'm-a', toolName: 'read_file' },
        createdAt: now
      });
      internal.trees.append({
        id: 'msg-hist-1',
        taskId: groupTask.id,
        runId: 'run-alpha-hist',
        parentId: 'tc-hist-1',
        type: 'message',
        agentId: 'simulator',
        title: 'Alpha',
        content: '建议验签时间窗口设为 ±300 秒，同时把 Nonce 写入 Redis 防重放。',
        meta: { groupMemberId: 'm-a', groupMemberName: 'Alpha' },
        createdAt: now
      });
      internal.recordArtifact({
        taskId: groupTask.id,
        runId: 'run-alpha-hist',
        sourceNodeId: 'msg-hist-1',
        filePath: 'src/webhook/verify.ts',
        changeType: 'modified',
        summary: 'Added 300s timestamp replay guard'
      });

      const parseToolPayload = (res: Awaited<ReturnType<typeof handleMcpJsonRpc>>) => {
        const result = (res?.result ?? {}) as { content?: Array<{ text?: string }>; isError?: boolean };
        expect(result.isError).not.toBe(true);
        return JSON.parse(result.content?.[0]?.text ?? '{}');
      };

      // 1. MCP phasor_pin_group_decision
      const pinRes = parseToolPayload(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 1,
            method: 'tools/call',
            params: {
              name: 'phasor_pin_group_decision',
              arguments: { content: 'Webhook 验签窗口固定为 ±300 秒并启用 Redis Nonce 去重' }
            }
          },
          { taskId: groupTask.id }
        )
      );
      expect(pinRes.pinned).toBe(true);
      expect(pinRes.decision.content).toContain('±300 秒');

      // 2. MCP phasor_group_search_history (with neighbor context and artifact matching)
      const searchRes = parseToolPayload(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 2,
            method: 'tools/call',
            params: {
              name: 'phasor_group_search_history',
              arguments: { query: 'verify.ts', contextNeighbors: 1 }
            }
          },
          { taskId: groupTask.id }
        )
      );
      expect(searchRes.totalMatches).toBe(1);
      expect(searchRes.hits[0].id).toBe('msg-hist-1');
      expect(searchRes.hits[0].artifactRefs).toContain('src/webhook/verify.ts');
      expect(searchRes.hits[0].neighbors?.[0]?.content).toContain('Webhook 验签窗口');

      // 3. MCP phasor_get_group_state
      const stateRes = parseToolPayload(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 3,
            method: 'tools/call',
            params: {
              name: 'phasor_get_group_state',
              arguments: {}
            }
          },
          { taskId: groupTask.id }
        )
      );
      expect(stateRes.pinnedDecisions).toHaveLength(1);
      expect(stateRes.recentArtifacts[0].filePath).toBe('src/webhook/verify.ts');
      expect(stateRes.members).toHaveLength(2);
      expect(stateRes.totalTimelineItems).toBe(2);

      // 4. Reply-Quote enrichment resolves truncated excerpt to full message + parent question + tool/artifact trail
      runtime.startRun(groupTask.id, {
        prompt: '这里 300 秒对慢网回调够用吗？',
        replyQuote: {
          messageId: 'msg-hist-1',
          senderId: 'm-a',
          senderHandle: 'alpha',
          senderName: 'Alpha',
          excerpt: '建议验签时间...'
        }
      });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 1 &&
          runs[0].status === 'completed' &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const quotedPrompt = runtime.listRuns(groupTask.id)[0].prompt;
      expect(quotedPrompt).toContain('(对应当时的问题：Webhook 验签窗口应该定多久？)');
      expect(quotedPrompt).toContain('建议验签时间窗口设为 ±300 秒，同时把 Nonce 写入 Redis 防重放。');
      expect(quotedPrompt).toContain('[工具: read_file | 产物: src/webhook/verify.ts]');

      // 5. Unpin decision cleanly removes it
      const afterUnpin = runtime.unpinGroupDecision(groupTask.id, pinRes.decision.id);
      expect(afterUnpin?.groupConfig?.pinnedDecisions).toHaveLength(0);
    } finally {
      runtime.dispose();
    }
  }, 30_000);

  it('Tier 1 Group Chat Polish: mute/listening wake on @mention, clean continue marker divider, and silent stop/interjection without red Run Cancelled errors', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const groupTask = runtime.createTask({
        title: '第一梯队体验精修群',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'parallel_burst',
          banterMode: 'off',
          depthMode: 'concise',
          systemPrompt: '',
          rotationCursor: 0,
          readCursors: {},
          members: [
            {
              id: 'm-a',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Alpha',
              handle: 'alpha',
              roleSummary: '主发言',
              enabled: true
            },
            {
              id: 'm-b',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Beta',
              handle: 'beta',
              roleSummary: '旁听顾问',
              enabled: false
            },
            {
              id: 'm-c',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Gamma',
              handle: 'gamma',
              roleSummary: '副发言',
              enabled: true
            }
          ]
        }
      });

      // 1. Unmentioned Round 1: muted Beta stays silent, only Alpha & Gamma speak
      runtime.startRun(groupTask.id, { prompt: '先聊一下部署回滚方案' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 2 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });
      expect(
        runtime
          .listRuns(groupTask.id)
          .map((r) => r.groupMemberId)
          .sort()
      ).toEqual(['m-a', 'm-c']);

      // 2. Explicit @beta wakes muted Beta and delivers unread Round 1 context from Alpha & Gamma!
      runtime.startRun(groupTask.id, { prompt: '@beta 旁听完了你怎么看？' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 3 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });
      const betaRun = runtime.listRuns(groupTask.id)[2];
      expect(betaRun.groupMemberId).toBe('m-b');
      expect(betaRun.prompt).toContain('先聊一下部署回滚方案');
      expect(betaRun.prompt).toContain('[Alpha]:');
      expect(betaRun.prompt).toContain('[Gamma]:');

      // 3. Natural continueAgentGroupRound creates a clean isGroupContinueMarker node & staggered turn
      runtime.continueAgentGroupRound(groupTask.id);
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 4 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });
      const continuePromptNode = runtime
        .listTreeNodes(groupTask.id)
        .find((n) => n.type === 'prompt' && n.meta?.isGroupContinueMarker === true);
      expect(continuePromptNode).toBeDefined();
      const continueRun = runtime.listRuns(groupTask.id)[3];
      expect(continueRun.prompt).toContain('用户点击了「继续聊一轮」');
      expect(continueRun.prompt).not.toContain('碰撞观点并收敛下一步行动建议');

      // 4. Soft interjection / stopAgentGroupRound cancels silently with ZERO red "Run Cancelled" error nodes!
      runtime.startRun(groupTask.id, { prompt: '准备讨论灰度发布' });
      await new Promise((r) => setTimeout(r, 40));
      runtime.stopAgentGroupRound(groupTask.id);
      await waitForCondition(() => runtime.getAgentGroupPresence(groupTask.id).phase === 'idle');
      const cancelledErrorNodes = runtime
        .listTreeNodes(groupTask.id)
        .filter((n) => n.type === 'error' && n.title === 'Run Cancelled');
      expect(cancelledErrorNodes).toHaveLength(0);
    } finally {
      runtime.dispose();
    }
  }, 30_000);

  it('Tier 2 New Topic Boundary: preserves members while clearing sessions, read cursors, pinned decisions, artifacts, and worker reports across topics', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const groupTask = runtime.createTask({
        title: '第二梯队新话题测试群',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'parallel_burst',
          banterMode: 'off',
          depthMode: 'concise',
          systemPrompt: '',
          rotationCursor: 0,
          readCursors: {},
          members: [
            {
              id: 'm-a',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Alpha',
              handle: 'alpha',
              roleSummary: '架构主攻 · 提主方案与核心权衡',
              enabled: true
            },
            {
              id: 'm-b',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Beta',
              handle: 'beta',
              roleSummary: '红队挑刺 · 专找边界漏洞与反例',
              enabled: true
            }
          ]
        }
      });

      const internal = runtime as unknown as {
        trees: { append: (node: import('@phasor/protocol').EventNode) => void };
        recordArtifact: (input: {
          taskId: string;
          runId: string;
          sourceNodeId: string;
          filePath: string;
          changeType: 'created' | 'modified' | 'deleted' | 'report';
          summary: string;
        }) => void;
      };

      // 1. Run Topic 1 and populate pinned decision, artifact, and worker report
      runtime.startRun(groupTask.id, { prompt: '旧话题：支付网关幂等锁用哪套方案？' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 2 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      runtime.pinGroupDecision(groupTask.id, {
        content: '旧话题共识：支付回调统一用 Redis SETNX + TTL 60s',
        authorName: '用户'
      });
      const oldRun = runtime.listRuns(groupTask.id)[0];
      const oldMsgNode = runtime
        .listTreeNodes(groupTask.id)
        .find((n) => n.runId === oldRun.id && n.type === 'message');
      internal.recordArtifact({
        taskId: groupTask.id,
        runId: oldRun.id,
        sourceNodeId: oldMsgNode?.id ?? 'old-node',
        filePath: 'src/old-topic/payment-lock.ts',
        changeType: 'created',
        summary: 'Old topic payment lock'
      });
      internal.trees.append({
        id: 'old-worker-report',
        taskId: groupTask.id,
        runId: 'worker-report:old-1',
        parentId: oldMsgNode?.id ?? null,
        type: 'handover',
        agentId: 'simulator',
        title: 'Update from worker 旧话题压测脚本',
        content: '旧话题子任务交付完毕',
        meta: {
          workerUpdate: true,
          workerTitle: '旧话题压测脚本',
          workerStatus: 'completed',
          changedFiles: ['scripts/old-bench.ts']
        },
        createdAt: new Date().toISOString()
      });

      const stateBefore = runtime.getGroupStateSnapshot(groupTask.id);
      expect(stateBefore?.pinnedDecisions).toHaveLength(1);
      expect(stateBefore?.recentArtifacts.map((a) => a.filePath)).toContain(
        'src/old-topic/payment-lock.ts'
      );
      expect(stateBefore?.workerOutcomes).toHaveLength(1);

      // 2. Trigger one-click "New Topic" boundary divider
      const result = runtime.startNewGroupTopic(groupTask.id, {
        topicTitle: '新话题：前端虚拟列表优化'
      });
      expect(result).not.toBeNull();
      if (!result) throw new Error('Expected startNewGroupTopic result');
      expect(result.task.groupConfig?.members).toHaveLength(2);
      expect(result.task.groupConfig?.pinnedDecisions ?? []).toHaveLength(0);
      expect(Object.keys(result.task.groupConfig?.readCursors ?? {})).toHaveLength(0);
      expect(
        Object.keys(result.task.sessionIds ?? {}).filter((k) => k.startsWith('member:'))
      ).toHaveLength(0);
      expect(result.node.type).toBe('status');
      expect(result.node.meta?.kind).toBe('group_new_topic');
      expect(result.node.meta?.sessionCleared).toBe(true);

      // State Board is completely clean after the divider
      const stateAfter = runtime.getGroupStateSnapshot(groupTask.id);
      expect(stateAfter?.pinnedDecisions).toHaveLength(0);
      expect(stateAfter?.recentArtifacts).toHaveLength(0);
      expect(stateAfter?.workerOutcomes).toHaveLength(0);
      expect(stateAfter?.totalTimelineItems).toBe(0);

      // 3. Start a new round in Topic 2 -> ZERO bleed from Topic 1 messages, decisions, artifacts, or worker reports
      runtime.startRun(groupTask.id, { prompt: '长列表渲染卡顿怎么优化？' });
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 4 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const topic2Runs = runtime.listRuns(groupTask.id).slice(2);
      expect(topic2Runs).toHaveLength(2);
      for (const run of topic2Runs) {
        expect(run.prompt).toContain('长列表渲染卡顿怎么优化？');
        expect(run.prompt).toContain('[你的群内角色与观点张力]');
        expect(run.prompt).toContain('[IM 群聊短消息节奏铁律]');
        expect(run.prompt).not.toContain('支付网关幂等锁');
        expect(run.prompt).not.toContain('Redis SETNX');
        expect(run.prompt).not.toContain('src/old-topic/payment-lock.ts');
        expect(run.prompt).not.toContain('旧话题压测脚本');
      }
    } finally {
      runtime.dispose();
    }
  }, 30_000);

  it('Tier 3 Single-Member Retry, Live Listening Presence & Decoupled Physical vs Parallel Worktree Claims', async () => {
    const dataDir = createTempDir();
    const repoDir = createTempDir();
    const runtime = new PhasorRuntime(dataDir);

    try {
      const groupTask = runtime.createTask({
        title: '第三梯队重试与并行分工群',
        description: '',
        repoPath: repoDir,
        useWorktree: false,
        kind: 'session',
        activeAgentId: 'simulator',
        activeProfileId: null,
        activeModel: 'sim-standard',
        executionMode: 'full-auto',
        reasoningEffort: 'medium',
        previewUrl: null,
        groupConfig: {
          enabled: true,
          roundMode: 'rolling_roundtable',
          banterMode: 'off',
          depthMode: 'concise',
          systemPrompt: '',
          rotationCursor: 0,
          readCursors: {},
          members: [
            {
              id: 'm-a',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Alpha',
              handle: 'alpha',
              roleSummary: '前端开发',
              enabled: true
            },
            {
              id: 'm-b',
              agentId: 'simulator',
              profileId: null,
              model: 'sim-standard',
              reasoningEffort: 'medium',
              name: 'Beta',
              handle: 'beta',
              roleSummary: '后端开发',
              enabled: true
            }
          ]
        }
      });

      // 1. In rolling_roundtable, Wave 0 immediately surfaces the next queued member in listeningMembers!
      runtime.startRun(groupTask.id, { prompt: '聊聊接口鉴权方案' });
      const livePresence = runtime.getAgentGroupPresence(groupTask.id);
      expect(livePresence.speakingMembers).toHaveLength(1);
      expect(livePresence.listeningMembers).toHaveLength(1);
      expect(livePresence.listeningMembers[0].memberId).not.toBe(
        livePresence.speakingMembers[0].memberId
      );

      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 2 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });

      const userPromptCountBeforeRetry = runtime
        .listTreeNodes(groupTask.id)
        .filter((n) => n.type === 'prompt' && n.meta?.isGroupUserPrompt === true).length;
      expect(userPromptCountBeforeRetry).toBe(1);

      // 2. Single-member independent retry runs ONLY Beta without adding a duplicate user bubble or waking Alpha
      const retryRun = runtime.retryAgentGroupMemberTurn(groupTask.id, 'm-b');
      expect(retryRun.groupMemberId).toBe('m-b');
      await waitForCondition(() => {
        const runs = runtime.listRuns(groupTask.id);
        return (
          runs.length === 3 &&
          runs.every((r) => r.status === 'completed') &&
          runtime.getAgentGroupPresence(groupTask.id).phase === 'idle'
        );
      });
      const userPromptCountAfterRetry = runtime
        .listTreeNodes(groupTask.id)
        .filter((n) => n.type === 'prompt' && n.meta?.isGroupUserPrompt === true).length;
      expect(userPromptCountAfterRetry).toBe(1);
      expect(runtime.listRuns(groupTask.id)[2].prompt).toContain('聊聊接口鉴权方案');

      // 3. Explicit multi-member parallel work split:
      //    - Both members receive the parallel worktree dispatch guidance
      //    - Distinct scoped worktree claims ("frontend" + "backend") BOTH succeed without preempting peers
      //    - Duplicate claimKey ("frontend") is still rejected
      //    - Physical host resource lock ("browser") remains strictly 1-owner-exclusive in the same round!
      runtime.startRun(groupTask.id, {
        prompt: '@alpha 负责前端页面，@beta 负责后端接口，各自开独立 worktree 并行实现'
      });
      await waitForCondition(() => runtime.listRuns(groupTask.id).length >= 5);
      const parallelRuns = runtime.listRuns(groupTask.id).slice(3, 5);
      const alphaRun = parallelRuns.find((r) => r.groupMemberId === 'm-a')!;
      const betaRun = parallelRuns.find((r) => r.groupMemberId === 'm-b')!;
      expect(alphaRun).toBeDefined();
      expect(betaRun).toBeDefined();
      expect(alphaRun.prompt).toContain('[本轮已开启多人并行分工模式]');
      expect(betaRun.prompt).toContain('[本轮已开启多人并行分工模式]');

      const parseMcp = (res: Awaited<ReturnType<typeof handleMcpJsonRpc>>) => {
        const result = (res?.result ?? {}) as { content?: Array<{ text?: string }>; isError?: boolean };
        expect(result.isError).not.toBe(true);
        return JSON.parse(result.content?.[0]?.text ?? '{}');
      };

      const claimFrontend = parseMcp(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 11,
            method: 'tools/call',
            params: {
              name: 'phasor_claim_group_task',
              arguments: {
                claimKey: 'frontend',
                title: '前端页面实现',
                prompt: '实现前端组件',
                spawnWorktree: true
              }
            }
          },
          { taskId: groupTask.id, runId: alphaRun.id }
        )
      );
      expect(claimFrontend.claimed).toBe(true);
      expect(claimFrontend.workerTaskId).toBeTruthy();

      const claimBackend = parseMcp(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 12,
            method: 'tools/call',
            params: {
              name: 'phasor_claim_group_task',
              arguments: {
                claimKey: 'backend',
                title: '后端接口实现',
                prompt: '实现 REST API',
                spawnWorktree: true
              }
            }
          },
          { taskId: groupTask.id, runId: betaRun.id }
        )
      );
      expect(claimBackend.claimed).toBe(true);
      expect(claimBackend.workerTaskId).toBeTruthy();
      expect(claimBackend.workerTaskId).not.toBe(claimFrontend.workerTaskId);

      // Duplicate scope still atomically blocked
      const claimDuplicate = parseMcp(
        await handleMcpJsonRpc(
          runtime,
          {
            jsonrpc: '2.0',
            id: 13,
            method: 'tools/call',
            params: {
              name: 'phasor_claim_group_task',
              arguments: {
                claimKey: 'frontend',
                title: '重复前端认领',
                prompt: '重复实现前端',
                spawnWorktree: true
              }
            }
          },
          { taskId: groupTask.id, runId: betaRun.id }
        )
      );
      expect(claimDuplicate.claimed).toBe(false);

      // Physical host resource lock ("browser") stays strictly 1-owner-exclusive without killing Beta's parallel worktree!
      const browserLockA = runtime.acquireGroupRoundResourceLock(
        { taskId: groupTask.id, runId: alphaRun.id },
        'browser'
      );
      const browserLockB = runtime.acquireGroupRoundResourceLock(
        { taskId: groupTask.id, runId: betaRun.id },
        'browser'
      );
      expect(browserLockA.acquired).toBe(true);
      expect(browserLockB.acquired).toBe(false);

      // Wait for all runs (including spawned worker sub-topics) to settle cleanly before dispose
      await waitForCondition(() => {
        const groupIdle = runtime.getAgentGroupPresence(groupTask.id).phase === 'idle';
        const workerTasks = [claimFrontend.workerTaskId, claimBackend.workerTaskId].filter(
          (id): id is string => Boolean(id)
        );
        const workersDone = workerTasks.every((wid) =>
          runtime.listRuns(wid).every((r) => r.status !== 'running' && r.status !== 'queued')
        );
        return groupIdle && workersDone;
      }, 15_000);
    } finally {
      runtime.dispose();
    }
  }, 30_000);
});
