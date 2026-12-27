import { type Task, TaskSchema } from '@phasor/protocol';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  INSPECTOR_MAX_WIDTH,
  INSPECTOR_MIN_WIDTH,
  loadPersistedCanvasBoards,
  loadPersistedCanvasState,
  parsePhasorDeepLink,
  usePhasorStore
} from '../store';

function makeTask(id: string, repoPath = 'D:\\Phasor'): Task {
  return TaskSchema.parse({
    id,
    title: `Task ${id}`,
    description: '',
    status: 'todo',
    kind: 'session',
    repoPath,
    worktreePath: repoPath,
    branchName: 'main',
    useWorktree: false,
    activeAgentId: 'claude',
    activeProfileId: null,
    activeModel: null,
    executionMode: 'full-auto',
    reasoningEffort: 'medium',
    previewUrl: null,
    archived: false,
    createdAt: '2026-12-27T00:00:00.000Z',
    updatedAt: '2026-12-27T00:00:00.000Z'
  });
}

describe('Spatial Canvas multi-board persistence & deep-link parsing', () => {
  const origWindow = (globalThis as { window?: unknown }).window;
  let storageMap: Map<string, string>;

  beforeEach(() => {
    storageMap = new Map<string, string>();
    const mockLocalStorage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, String(v));
      },
      removeItem: (k: string) => {
        storageMap.delete(k);
      },
      clear: () => {
        storageMap.clear();
      }
    };
    (globalThis as { window?: unknown }).window = {
      ...(typeof origWindow === 'object' && origWindow ? origWindow : {}),
      localStorage: mockLocalStorage
    };

    usePhasorStore.setState({
      tasks: [
        makeTask('t1', 'D:\\RepoA'),
        makeTask('t2', 'D:\\RepoB'),
        makeTask('t3', 'D:\\RepoA')
      ],
      hydratedTaskIds: { t1: true, t2: true, t3: true },
      activeCanvasBoardId: 'board-main',
      canvasItems: [],
      canvasWidgets: [],
      canvasPipelines: [],
      canvasPast: [],
      canvasFuture: [],
      canvasInitialized: true,
      canvasBoards: [
        { id: 'board-main', name: 'Main Board', items: [], widgets: [], pipelines: [] },
        { id: 'board-sec', name: 'Second Board', items: [], widgets: [], pipelines: [] }
      ]
    });
  });

  afterEach(() => {
    (globalThis as { window?: unknown }).window = origWindow;
  });

  it('persists canvas window additions, moves, presets, viewport saves, undo/redo, and task.deleted across all boards on reload', () => {
    const store = usePhasorStore.getState();

    // 1. Add t1 and t2 to Main Board, move t1, and pan/zoom viewport
    store.addTaskToCanvas('t1', { x: 100, y: 120 }, false);
    store.addTaskToCanvas('t2', { x: 760, y: 120 }, false);
    usePhasorStore
      .getState()
      .commitCanvasPositions([{ taskId: 't1', x: 240, y: 180, width: 640, height: 540 }]);
    usePhasorStore.getState().updateCanvasWindow('t2', { accent: 'violet' });
    usePhasorStore.getState().setCanvasBoardViewport('board-main', { x: -80, y: -40, zoom: 0.9 });

    // Verify reload hydration from phasor.canvas.boards.v1 retains moved items despite viewport save!
    let reloadedBoards = loadPersistedCanvasBoards(loadPersistedCanvasState().items);
    expect(reloadedBoards.activeBoardId).toBe('board-main');
    const reloadedMain = reloadedBoards.boards.find((b) => b.id === 'board-main');
    expect(reloadedMain?.items.map((i) => i.taskId)).toEqual(['t1', 't2']);
    expect(reloadedMain?.items[0]?.x).toBe(240);
    expect(reloadedMain?.items[0]?.width).toBe(640);
    expect(reloadedMain?.items[1]?.accent).toBe('violet');
    expect(reloadedMain?.viewport).toEqual({ x: -80, y: -40, zoom: 0.9 });

    // 2. Switch to Second Board, add t2 and t3, apply repo cluster layout + batch update
    usePhasorStore.getState().switchCanvasBoard('board-sec');
    usePhasorStore.getState().addTaskToCanvas('t2', { x: 60, y: 60 }, false);
    usePhasorStore.getState().addTaskToCanvas('t3', { x: 400, y: 60 }, false);
    usePhasorStore.getState().applyCanvasRepoClusterLayout();
    usePhasorStore.getState().batchUpdateCanvasWindows(['t2', 't3'], { minimized: true });

    reloadedBoards = loadPersistedCanvasBoards(loadPersistedCanvasState().items);
    expect(reloadedBoards.activeBoardId).toBe('board-sec');
    const reloadedSec = reloadedBoards.boards.find((b) => b.id === 'board-sec');
    expect(reloadedSec?.items).toHaveLength(2);
    expect(reloadedSec?.items.every((i) => i.minimized)).toBe(true);

    // 3. Undo & redo on Second Board also sync phasor.canvas.boards.v1
    usePhasorStore.getState().undoCanvasLayout();
    reloadedBoards = loadPersistedCanvasBoards(loadPersistedCanvasState().items);
    expect(
      reloadedBoards.boards.find((b) => b.id === 'board-sec')?.items.every((i) => !i.minimized)
    ).toBe(true);

    usePhasorStore.getState().redoCanvasLayout();
    reloadedBoards = loadPersistedCanvasBoards(loadPersistedCanvasState().items);
    expect(
      reloadedBoards.boards.find((b) => b.id === 'board-sec')?.items.every((i) => i.minimized)
    ).toBe(true);

    // 4. Deleting task t2 via WS removes t2 from BOTH active Second Board and inactive Main Board!
    usePhasorStore.getState().applyWsEvent({ event: 'task.deleted', payload: { id: 't2' } });
    reloadedBoards = loadPersistedCanvasBoards(loadPersistedCanvasState().items);
    expect(
      reloadedBoards.boards.find((b) => b.id === 'board-sec')?.items.map((i) => i.taskId)
    ).toEqual(['t3']);
    expect(
      reloadedBoards.boards.find((b) => b.id === 'board-main')?.items.map((i) => i.taskId)
    ).toEqual(['t1']);
  });

  it('clamps inspectorWidth cleanly within [380, 1120] and parses phasor:// deep links', () => {
    usePhasorStore.getState().setInspectorWidth(200);
    expect(usePhasorStore.getState().inspectorWidth).toBe(INSPECTOR_MIN_WIDTH);

    usePhasorStore.getState().setInspectorWidth(1600);
    expect(usePhasorStore.getState().inspectorWidth).toBe(INSPECTOR_MAX_WIDTH);

    expect(parsePhasorDeepLink('phasor://task/task-abc-123')).toEqual({ taskId: 'task-abc-123' });
    expect(parsePhasorDeepLink('phasor:///task/task-xyz/')).toEqual({ taskId: 'task-xyz' });
    expect(parsePhasorDeepLink('phasor://settings/miniHud')).toEqual({
      openSettings: true,
      settingsTab: 'miniHud'
    });
    expect(parsePhasorDeepLink('phasor://open?pair=PAIR999')).toEqual({ pairCode: 'PAIR999' });
    expect(parsePhasorDeepLink('https://example.com')).toBeNull();
  });
});
