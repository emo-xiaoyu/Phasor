import {
  DEFAULT_SETTINGS,
  type ApprovalRequest,
  type EventNode,
  type Run,
  type Task,
  type UserQuestionRequest
} from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import {
  extractApprovalPeekLines,
  extractMiniHudToolTelemetry,
  getLivingBotSpec,
  LIVING_BOT_CATALOG,
  MINI_HUD_FORM_CATALOG,
  resolveMiniHudAgentSnapshots,
  resolveMiniHudCollabScene,
  resolveMiniHudSkinTokens
} from '../living-bot-meta';

function makeTask(partial: Partial<Task>): Task {
  return {
    id: 'task-1',
    title: 'Sample Task',
    description: '',
    status: 'running',
    repoPath: 'd:/Phasor',
    branchName: 'main',
    worktreePath: 'd:/Phasor',
    isolatedWorktree: false,
    activeAgentId: 'claude',
    activeProfileId: null,
    activeModel: null,
    reasoningEffort: null,
    executionMode: 'full-auto',
    activeTurnBehavior: 'queue',
    sessionIds: {},
    parentTaskId: null,
    subTopicMode: null,
    createdAt: '2026-12-25T00:00:00.000Z',
    updatedAt: '2026-12-25T00:00:00.000Z',
    ...partial
  } as Task;
}

function makeRun(partial: Partial<Run>): Run {
  return {
    id: 'run-1',
    taskId: 'task-1',
    agentId: 'claude',
    profileId: null,
    model: 'claude-sonnet-4-6',
    status: 'running',
    startedAt: '2026-12-25T00:00:00.000Z',
    endedAt: null,
    summary: null,
    ...partial
  } as Run;
}

describe('Mini HUD Living Bot catalog & state resolver', () => {
  it('registers all 13 built-in brand specs (including Qwen) with glyph roles and all 8 curated form factors', () => {
    expect(LIVING_BOT_CATALOG).toHaveLength(13);
    expect(MINI_HUD_FORM_CATALOG).toHaveLength(8);
    const qwen = getLivingBotSpec('qwen');
    expect(qwen.name).toBe('Qwen');
    expect(qwen.glyphRoleZh).toContain('六芒');
    expect(qwen.actionsEn.working).toBeTruthy();
    const custom = getLivingBotSpec('custom-acp-bot', 'My ACP');
    expect(custom.name).toBe('My ACP');
    expect(custom.glyphRoleEn).toBeTruthy();
    expect(custom.actionsZh.working).toBeTruthy();
  });

  it('resolves Warm Alabaster, Cool Porcelain, and Obsidian skin tokens accurately', () => {
    const alabaster = resolveMiniHudSkinTokens('alabaster', false);
    expect(alabaster.alabaster).toBe(true);
    expect(alabaster.dark).toBe(false);
    expect(alabaster.accentHex).toBe('#9A5B25');
    expect(alabaster.cardHex).toBe('#FFFDF9');

    const porcelain = resolveMiniHudSkinTokens('porcelain', false);
    expect(porcelain.alabaster).toBe(false);
    expect(porcelain.dark).toBe(false);
    expect(porcelain.accentHex).toBe('#0EA5E9');

    const obsidian = resolveMiniHudSkinTokens('obsidian', false);
    expect(obsidian.dark).toBe(true);
    expect(obsidian.alabaster).toBe(false);
  });

  it('extracts live ACP tool & +N/-M diff micro-telemetry and inline approval command/diff previews', () => {
    const nodes: EventNode[] = [
      {
        id: 'n-edit-1',
        taskId: 't-1',
        runId: 'r-1',
        parentId: null,
        agentId: 'claude',
        type: 'tool_call',
        title: 'Edit App.tsx',
        content: '',
        meta: {
          acpKind: 'edit',
          locations: [{ path: '/workspace/apps/web/src/App.tsx', line: 42 }],
          additions: 18,
          deletions: 5
        },
        createdAt: '2026-12-25T00:00:50.000Z'
      }
    ];
    const telemetry = extractMiniHudToolTelemetry(nodes, new Set(['r-1']));
    expect(telemetry).not.toBeNull();
    expect(telemetry?.category).toBe('edit');
    expect(telemetry?.target).toBe('App.tsx#L42');
    expect(telemetry?.additions).toBe(18);
    expect(telemetry?.deletions).toBe(5);

    const cmdApproval: ApprovalRequest = {
      id: 'ap-cmd',
      taskId: 't-1',
      runId: 'r-1',
      agentId: 'claude',
      toolName: 'bash',
      title: 'Run tests',
      description: 'pnpm test',
      rawInput: { command: 'pnpm --filter @phasor/web test' },
      options: [],
      status: 'pending',
      selectedOptionId: null,
      createdAt: '2026-12-25T00:00:55.000Z',
      resolvedAt: null
    };
    const cmdPeek = extractApprovalPeekLines(cmdApproval);
    expect(cmdPeek?.kind).toBe('command');
    expect(cmdPeek?.lines[0]?.text).toBe('$ pnpm --filter @phasor/web test');

    const diffApproval: ApprovalRequest = {
      ...cmdApproval,
      id: 'ap-diff',
      toolName: 'edit_file',
      rawInput: {
        file_path: '/workspace/src/runtime.ts',
        old_string: 'const timeout = 1000;',
        new_string: 'const timeout = 5000;'
      }
    };
    const diffPeek = extractApprovalPeekLines(diffApproval);
    expect(diffPeek?.kind).toBe('diff');
    expect(diffPeek?.filePath).toBe('runtime.ts');
    expect(diffPeek?.lines.some((l) => l.tone === 'del')).toBe(true);
    expect(diffPeek?.lines.some((l) => l.tone === 'add')).toBe(true);
  });

  it('resolves strict priority: approval > error > working > thinking > done > idle', () => {
    const now = Date.parse('2026-12-25T00:01:00.000Z');
    const tasks = [
      makeTask({ id: 't-claude', activeAgentId: 'claude', status: 'running' }),
      makeTask({ id: 't-codex', activeAgentId: 'codex', status: 'running' }),
      makeTask({ id: 't-dsh', activeAgentId: 'dsh', status: 'done' }),
      makeTask({ id: 't-gemini', activeAgentId: 'gemini', status: 'failed' })
    ];
    const runsByTask: Record<string, Run[]> = {
      't-claude': [makeRun({ id: 'r1', taskId: 't-claude', agentId: 'claude', status: 'running' })],
      't-codex': [makeRun({ id: 'r2', taskId: 't-codex', agentId: 'codex', status: 'running' })],
      't-dsh': [
        makeRun({
          id: 'r3',
          taskId: 't-dsh',
          agentId: 'dsh',
          status: 'completed',
          endedAt: '2026-12-25T00:00:40.000Z'
        })
      ],
      't-gemini': [
        makeRun({
          id: 'r4',
          taskId: 't-gemini',
          agentId: 'gemini',
          status: 'failed',
          endedAt: '2026-12-25T00:00:30.000Z'
        })
      ]
    };
    const nodesByTask: Record<string, EventNode[]> = {
      't-codex': [
        {
          id: 'n1',
          taskId: 't-codex',
          runId: 'r2',
          parentId: null,
          agentId: 'codex',
          type: 'thought',
          title: 'Planning unit tests',
          content: '...',
          meta: {},
          createdAt: '2026-12-25T00:00:50.000Z'
        }
      ]
    };
    const approvals: ApprovalRequest[] = [
      {
        id: 'ap-1',
        taskId: 't-claude',
        runId: 'r1',
        agentId: 'claude',
        toolName: 'bash',
        title: 'Run pnpm test',
        description: 'pnpm test',
        options: [],
        status: 'pending',
        selectedOptionId: null,
        createdAt: '2026-12-25T00:00:55.000Z',
        resolvedAt: null
      }
    ];

    const snapshots = resolveMiniHudAgentSnapshots({
      settings: {
        ...DEFAULT_SETTINGS.miniHud,
        visibleAgents: ['claude', 'codex', 'dsh', 'gemini', 'qwen', 'kimi'],
        displayFilter: 'pinned'
      },
      agents: [],
      tasks,
      runsByTask,
      nodesByTask,
      approvals,
      pendingQuestions: [] as UserQuestionRequest[],
      quotas: [],
      nowMs: now
    });

    const byId = new Map(snapshots.map((s) => [s.agentId, s]));
    expect(byId.get('claude')?.mood).toBe('approval');
    expect(byId.get('codex')?.mood).toBe('thinking');
    expect(byId.get('dsh')?.mood).toBe('done');
    expect(byId.get('gemini')?.mood).toBe('error');
    expect(byId.get('qwen')?.mood).toBe('idle');
    expect(byId.get('kimi')?.mood).toBe('idle');
  });

  it('detects active sub-topic relay collaboration scene', () => {
    const parent = makeTask({ id: 't-parent', activeAgentId: 'claude', status: 'running' });
    const child = makeTask({
      id: 't-child',
      parentTaskId: 't-parent',
      activeAgentId: 'codex',
      title: 'Audit diff',
      status: 'running'
    });
    const snapshots = resolveMiniHudAgentSnapshots({
      settings: DEFAULT_SETTINGS.miniHud,
      agents: [],
      tasks: [parent, child],
      runsByTask: {},
      nodesByTask: {},
      approvals: [],
      pendingQuestions: [],
      quotas: []
    });
    const scene = resolveMiniHudCollabScene(snapshots, [parent, child]);
    expect(scene.mode).toBe('relay');
    expect(scene.agentIds).toEqual(['claude', 'codex']);
    expect(scene.fromAgentId).toBe('claude');
    expect(scene.toAgentId).toBe('codex');
    const claudeSnap = snapshots.find((s) => s.agentId === 'claude');
    expect(claudeSnap?.activeSubTopicCount).toBe(1);
  });

  it('detects inline @agent delegation nodes from nodesByTask (single relay and multi-target fan-out)', () => {
    const now = Date.parse('2026-12-25T00:01:00.000Z');
    const task = makeTask({ id: 't-inline', activeAgentId: 'claude', status: 'running' });
    const nodesByTask: Record<string, EventNode[]> = {
      't-inline': [
        {
          id: 'nd-1',
          taskId: 't-inline',
          runId: 'r-1',
          parentId: null,
          agentId: 'claude',
          type: 'delegation',
          title: 'Delegate API boundary audit to Codex',
          content: '@codex please review edge cases',
          meta: { targetAgentId: 'codex' },
          createdAt: '2026-12-25T00:00:52.000Z'
        }
      ]
    };
    const snapshots = resolveMiniHudAgentSnapshots({
      settings: DEFAULT_SETTINGS.miniHud,
      agents: [],
      tasks: [task],
      runsByTask: {},
      nodesByTask,
      approvals: [],
      pendingQuestions: [],
      quotas: [],
      nowMs: now
    });
    const scene = resolveMiniHudCollabScene(snapshots, [task], null, nodesByTask, now);
    expect(scene.mode).toBe('relay');
    expect(scene.fromAgentId).toBe('claude');
    expect(scene.toAgentId).toBe('codex');

    const fanOutNodes: Record<string, EventNode[]> = {
      't-inline': [
        {
          id: 'nd-2',
          taskId: 't-inline',
          runId: 'r-1',
          parentId: null,
          agentId: 'claude',
          type: 'delegation',
          title: 'Fan out to Codex and Qwen',
          content: '@codex @qwen parallel check',
          meta: { targetAgents: ['codex', 'qwen'] },
          createdAt: '2026-12-25T00:00:58.000Z'
        }
      ]
    };
    const fanScene = resolveMiniHudCollabScene(snapshots, [task], null, fanOutNodes, now);
    expect(fanScene.mode).toBe('collab');
    expect(fanScene.agentIds).toEqual(['claude', 'codex', 'qwen']);
  });

  it('exposes sorted selectable sessions per agent and honors sleeping-bot idleDisplay', () => {
    const older = makeTask({
      id: 't-old',
      title: 'Older Done Session',
      activeAgentId: 'claude',
      status: 'done',
      updatedAt: '2026-12-25T00:00:10.000Z'
    });
    const active = makeTask({
      id: 't-run',
      title: 'Live Running Session',
      activeAgentId: 'claude',
      status: 'running',
      updatedAt: '2026-12-25T00:00:05.000Z'
    });
    const archived = makeTask({
      id: 't-archived',
      title: 'Archived Session',
      activeAgentId: 'claude',
      status: 'done',
      archived: true
    });
    const snapshots = resolveMiniHudAgentSnapshots({
      settings: {
        ...DEFAULT_SETTINGS.miniHud,
        visibleAgents: ['claude', 'kimi'],
        idleDisplay: 'sleeping-bot'
      },
      agents: [],
      tasks: [older, active, archived],
      runsByTask: {
        't-run': [makeRun({ id: 'r-live', taskId: 't-run', agentId: 'claude', status: 'running' })]
      },
      nodesByTask: {},
      approvals: [],
      pendingQuestions: [],
      quotas: []
    });
    const claude = snapshots.find((s) => s.agentId === 'claude');
    const kimi = snapshots.find((s) => s.agentId === 'kimi');
    expect(claude?.sessions.map((s) => s.taskId)).toEqual(['t-run', 't-old']);
    expect(claude?.sessions[0]?.runningRunId).toBe('r-live');
    expect(kimi?.mood).toBe('sleeping');
  });
});
