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
});
