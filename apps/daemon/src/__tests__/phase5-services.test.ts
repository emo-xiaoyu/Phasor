import { createDefaultSettings, type Task, TaskSchema } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import {
  attributeProcessesToTasks,
  evaluateResourceAlerts
} from '../services/resource-monitor.js';
import { evaluateRelayStatus, generateRelayCredentials } from '../services/tunnel.js';
import {
  applyVoiceHotwords,
  collectProjectHotwords,
  transcribeVoiceAudio
} from '../services/voice.js';

function makeTask(id: string, title: string, worktreePath: string): Task {
  const now = new Date().toISOString();
  return TaskSchema.parse({
    id,
    kind: 'task',
    title,
    description: '',
    repoPath: 'D:/Phasor',
    branchName: 'feat/phase5-core',
    worktreePath,
    useWorktree: true,
    status: 'running',
    priority: 'normal',
    activeAgentId: 'codex',
    activeProfileId: null,
    previewUrl: null,
    createdAt: now,
    updatedAt: now
  });
}

describe('Phase 5 daemon services', () => {
  it('attributes descendant processes to tasks and marks only Phasor descendants killable', () => {
    const taskA = makeTask('task-a', 'Build Web UI', 'D:/Phasor/.worktrees/task-a');
    const res = attributeProcessesToTasks({
      daemonPid: 100,
      tasks: [taskA],
      terminalPids: new Map([['task-a', 200]]),
      rawProcesses: [
        { pid: 100, parentPid: 1, name: 'node.exe', cpuPercent: 1.2, memoryBytes: 80_000_000, command: 'node daemon' },
        { pid: 200, parentPid: 100, name: 'powershell.exe', cpuPercent: 0.5, memoryBytes: 40_000_000, command: 'powershell' },
        { pid: 201, parentPid: 200, name: 'vitest.exe', cpuPercent: 18.5, memoryBytes: 320_000_000, command: 'vitest run' },
        { pid: 300, parentPid: 100, name: 'codex.exe', cpuPercent: 4.0, memoryBytes: 150_000_000, command: 'codex --cwd D:/Phasor/.worktrees/task-a' },
        { pid: 999, parentPid: 1, name: 'chrome.exe', cpuPercent: 10.0, memoryBytes: 900_000_000, command: 'chrome' }
      ]
    });

    expect(res.taskUsages).toHaveLength(1);
    expect(res.taskUsages[0]?.taskId).toBe('task-a');
    expect(res.taskUsages[0]?.processCount).toBe(3);
    expect(res.taskUsages[0]?.cpuPercent).toBe(23);
    expect(res.killablePids.has(100)).toBe(false);
    expect(res.killablePids.has(999)).toBe(false);
    expect(res.killablePids.has(201)).toBe(true);
    expect(res.killablePids.has(300)).toBe(true);
  });

  it('evaluates host and per-task resource threshold alerts', () => {
    const settings = createDefaultSettings().resources;
    const alerts = evaluateResourceAlerts(
      {
        cpuPercent: 96,
        memoryPercent: 88,
        diskUsedPercent: 92,
        diskFreeBytes: 12 * 1024 ** 3,
        tasks: [
          {
            taskId: 't1',
            taskTitle: 'Heavy Build',
            agentId: 'codex',
            rootPids: [200],
            processCount: 2,
            cpuPercent: 60,
            memoryBytes: 5 * 1024 ** 3
          }
        ]
      },
      settings
    );

    expect(alerts.map((a) => a.kind)).toEqual(['cpu', 'memory', 'disk', 'task']);
    expect(alerts[0]?.level).toBe('critical');
  });

  it('corrects mixed Chinese/English technical hotwords and transcribes via custom OpenAI endpoint', async () => {
    const settings = createDefaultSettings();
    settings.voice.sttEngine = 'custom-openai';
    settings.voice.customSttUrl = 'https://stt.example.com/v1';
    settings.voice.customSttApiKey = 'sk-voice-test';

    const task = makeTask('t1', 'Voice Check', 'D:/Phasor');
    const hotwords = collectProjectHotwords(settings, task);
    const corrected = applyVoiceHotwords('请用飞瑟的我吹跑一下 vi test 和 typescript 检查', hotwords);
    expect(corrected.text).toContain('Phasor');
    expect(corrected.text).toContain('Worktree');
    expect(corrected.text).toContain('Vitest');
    expect(corrected.text).toContain('TypeScript');

    let capturedUrl = '';
    let capturedAuth = '';
    const result = await transcribeVoiceAudio(
      {
        audioBase64: Buffer.from('fake-audio-bytes').toString('base64'),
        mimeType: 'audio/webm',
        extraHotwords: []
      },
      settings,
      task,
      async (url, init) => {
        capturedUrl = String(url);
        capturedAuth = String((init?.headers as Record<string, string>)?.Authorization ?? '');
        return new Response(JSON.stringify({ text: '帮我检查 飞瑟 acp 状态' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    );

    expect(capturedUrl).toBe('https://stt.example.com/v1/audio/transcriptions');
    expect(capturedAuth).toBe('Bearer sk-voice-test');
    expect(result.text).toBe('帮我检查 Phasor ACP 状态');
    expect(result.appliedHotwords).toContain('Phasor');
    expect(result.appliedHotwords).toContain('ACP');
  });

  it('validates E2EE relay credentials and status transitions', () => {
    const creds = generateRelayCredentials();
    expect(creds.deviceId).toMatch(/^phasor-[a-f0-9]{12}$/);
    expect(creds.sharedSecret.length).toBeGreaterThanOrEqual(40);

    expect(
      evaluateRelayStatus({
        enabled: true,
        relayUrl: 'https://invalid-proto.example.com',
        deviceId: creds.deviceId,
        sharedSecret: creds.sharedSecret,
        e2eeEnabled: true
      }).status
    ).toBe('error');

    expect(
      evaluateRelayStatus({
        enabled: true,
        relayUrl: 'wss://relay.phasor.dev/ws',
        deviceId: creds.deviceId,
        sharedSecret: creds.sharedSecret,
        e2eeEnabled: true
      }).status
    ).toBe('ready');
  });
});
