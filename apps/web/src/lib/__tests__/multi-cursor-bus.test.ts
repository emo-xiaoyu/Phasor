import { type EventNode, GeneralSettingsSchema } from '@phasor/protocol';
import { describe, expect, it, vi } from 'vitest';
import {
  deriveActiveCursors,
  emitBrowserCursorSignal,
  emitBrowserSummonTarget,
  extractRealRunActivity,
  extractStreamingPreviewActivity,
  getCursorChatPairs,
  getStickyNoteSuggestions,
  subscribeBrowserCursorSignals,
  subscribeBrowserSummonTarget
} from '../multiCursorBus';

describe('multiCursorBus & experimental lab defaults', () => {
  it('defaults all Phase 1, 2, 3 experimental lab toggles to false', () => {
    const parsed = GeneralSettingsSchema.parse({});
    expect(parsed.multiCursorStage).toEqual({
      enabled: false,
      mode: 'swarm',
      showInProcess: true,
      showInBrowserPreview: true,
      showInInlinePreview: true,
      opticalLinksAndNotes: false,
      cursorChatBubbles: false,
      previewRedlines: false
    });
    expect(parsed.experimentalLab).toEqual({
      previewMarkupSummon: false,
      previewHeatmapReplay: false,
      previewSplitCurtain: false,
      fileTreeHeatRadar: false,
      codeLaserScanDiff: false,
      topologySynapseFlow: false
    });
  });

  it('backs live swarm cursors strictly with real run actions (no synthetic placeholder labels)', () => {
    const cursors = deriveActiveCursors({
      surface: 'process',
      mode: 'swarm',
      locale: 'zh',
      primaryAgentId: 'claude',
      recentActionLabel: '编辑 App.tsx',
      realActionLabels: ['编辑 App.tsx', '读取 package.json', '执行 vitest']
    });
    expect(cursors).toHaveLength(3);
    expect(cursors.every((c) => c.isReal)).toBe(true);
    expect(cursors.map((c) => c.badge)).toEqual([
      '编辑 App.tsx',
      '读取 package.json',
      '执行 vitest'
    ]);
  });

  it('extracts real tool actions, thoughts, and browser activity from EventNodes', () => {
    const nowIso = new Date().toISOString();
    const nodes: EventNode[] = [
      {
        id: 'n1',
        taskId: 't1',
        runId: 'r1',
        parentId: null,
        agentId: 'claude',
        type: 'thought',
        title: 'Thinking',
        content: '正在检查 h1 标题样式',
        createdAt: nowIso,
        meta: {}
      },
      {
        id: 'n2',
        taskId: 't1',
        runId: 'r1',
        parentId: 'n1',
        agentId: 'claude',
        type: 'tool_call',
        title: 'phasor_browser_inspect',
        content: 'h1',
        createdAt: nowIso,
        meta: { acpKind: 'browser' }
      }
    ];
    const telemetry = extractRealRunActivity(nodes, 'r1', 'zh');
    expect(telemetry.hasBrowserActivity).toBe(true);
    expect(telemetry.currentAction).toBe('浏览器 inspect');
    expect(telemetry.realThoughts).toContain('正在检查 h1 标题样式');
  });

  it('extracts real streaming preview progress from html-preview source code', () => {
    const stats = extractStreamingPreviewActivity(
      '<style>.card{display:flex}</style><div class="card"></div>',
      'zh'
    );
    expect(stats.currentAction).toContain('第 1 行');
    expect(stats.recentActions).toContain('生成页面样式');
    expect(stats.recentActions).toContain('构建页面结构');
  });

  it('includes real active subagents and respects real-only mode', () => {
    const cursors = deriveActiveCursors({
      surface: 'process',
      mode: 'real',
      locale: 'en',
      primaryAgentId: 'antigravity',
      activeSubagents: [{ id: 's1', role: 'Code Reviewer', statusText: 'Auditing diff' }]
    });
    expect(cursors).toHaveLength(2);
    expect(cursors.every((c) => c.isReal)).toBe(true);
    expect(cursors[1]?.name).toBe('Code Reviewer');
    expect(cursors[1]?.badge).toBe('Auditing diff');
  });

  it('broadcasts real browser cursor signals and markup summon targets to subscribers', () => {
    const cursorListener = vi.fn();
    const unsubCursor = subscribeBrowserCursorSignals(cursorListener);
    emitBrowserCursorSignal({
      taskId: 'task-1',
      action: 'click',
      x: 120,
      y: 240,
      label: 'Click Submit'
    });
    expect(cursorListener).toHaveBeenCalledTimes(1);
    unsubCursor();

    const summonListener = vi.fn();
    const unsubSummon = subscribeBrowserSummonTarget(summonListener);
    emitBrowserSummonTarget({
      taskId: 'task-1',
      x: 200,
      y: 160,
      width: 120,
      height: 80,
      note: 'Make CTA larger'
    });
    expect(summonListener).toHaveBeenCalledTimes(1);
    emitBrowserSummonTarget(null);
    expect(summonListener).toHaveBeenCalledWith(null);
    unsubSummon();
  });

  it('restricts demo sticky notes and chat pairs strictly to demo surface', () => {
    expect(getStickyNoteSuggestions('demo', 'zh').length).toBeGreaterThan(0);
    expect(getStickyNoteSuggestions('browser', 'zh')).toEqual([]);
    expect(getCursorChatPairs('demo', 'en').length).toBeGreaterThan(0);
    expect(getCursorChatPairs('process', 'en')).toEqual([]);
  });
});
