import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { EventNode } from '@phasor/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { collectDelegationRunReport, PhasorRuntime } from '../runtime.js';
import { handleMcpJsonRpc } from '../services/mcp-server.js';

const tempDirs: string[] = [];

function createTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 15_000,
  intervalMs = 50
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error('Timed out waiting for P1 orchestration condition');
}

function makeNode(partial: Partial<EventNode> & Pick<EventNode, 'type' | 'content'>): EventNode {
  return {
    id: partial.id ?? `n-${Math.random().toString(36).slice(2)}`,
    taskId: partial.taskId ?? 't1',
    runId: partial.runId ?? 'r1',
    parentId: partial.parentId ?? null,
    type: partial.type,
    agentId: partial.agentId ?? 'simulator',
    title: partial.title ?? '',
    content: partial.content,
    meta: partial.meta ?? {},
    createdAt: partial.createdAt ?? new Date().toISOString()
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // Ignore Windows temp handle timing
      }
    }
  }
});

describe('P1 Orchestration Core: Structured Handover Envelope & Hard Read-Only Enforcement', () => {
  it('rescues rich pre-tool reports even when post-tool closing prose exceeds 280 chars, and formats <phasor-handover>', () => {
    const richTable = [
      '## 核心安全审计发现',
      '1. `apps/daemon/src/auth.ts:88` 未限制失败重试速率，存在连续暴力枚举令牌风险，需引入滑动窗口限流并按来源 IP 与会话维度分别计数。',
      '2. `packages/core/src/secrets.ts:142` 轮换密钥时未及时清理旧内存缓存槽位，在多账号并发切换窗口期可能命中过期凭据副本。',
      '3. `apps/web/src/api.ts:310` 跨域预检头需进一步收紧本地端口白名单，避免开发调试配置误放行非受控来源的探测请求。',
      '4. `packages/adapters/src/transports/process-helper.ts:196` 子进程环境变量清洗需确保第三方 Provider 注入变量不会污染官方 OAuth 会话。',
      '5. `apps/daemon/src/services/mcp-server.ts:412` 工具参数校验需在进入业务层前统一拦截超长载荷，防止异常大 JSON 阻塞事件循环。',
      '6. 建议补充速率限制中间件并在单测中覆盖连续 10 次错误令牌触发 429、密钥原子版本号递增与旧会话即时失效的完整回归断言。',
      '7. 同时在只读审计路径上接入三层硬防线快照校验，确保任何审查节点即使误触发写操作也会在毫秒级内被回滚并记录审计事件。'
    ].join('\n');
    const mediumClosingNote =
      '我已经再次执行了 git status 与工作区只读一致性检查，确认整个审查过程中没有修改任何源码或配置文件，所有风险位置与行号均与当前 HEAD 完全一致，主控可以直接按上述 7 条清单安排后续修复优先级与负责人。'.repeat(
        3
      );
    expect(mediumClosingNote.length).toBeGreaterThan(280);
    expect(richTable.length).toBeGreaterThan(Math.ceil(mediumClosingNote.length * 1.6));

    const report = collectDelegationRunReport([
      makeNode({ type: 'message', content: richTable }),
      makeNode({ type: 'tool_call', content: '{"cmd":"git status"}' }),
      makeNode({ type: 'message', content: mediumClosingNote })
    ]);

    expect(report).toContain('## 核心安全审计发现');
    expect(report).toContain('apps/daemon/src/auth.ts:88');
    expect(report).toContain('确认整个审查过程中没有修改任何源码');

    const inlineHandoverReport = collectDelegationRunReport([
      makeNode({
        type: 'message',
        content: [
          '已完成复查，关键链路全部符合预期。',
          '<phasor-handover>{"summary":"只读复查通过","conclusions":["无越权写入"],"touchedFiles":["apps/daemon/src/runtime.ts#L555"],"verdict":"pass"}</phasor-handover>'
        ].join('\n')
      })
    ]);
    expect(inlineHandoverReport).toContain('[结构化交接信封 (Structured Handover)]');
    expect(inlineHandoverReport).toContain('只读复查通过');
    expect(inlineHandoverReport).toContain('`apps/daemon/src/runtime.ts#L555`');
    expect(inlineHandoverReport).not.toContain('<phasor-handover>');
  });

  it('enforces executionMode=plan on readOnly delegations and propagates MCP phasor_submit_report structured envelopes cleanly', async () => {
    const dataDir = createTempDir('phasor-p1-data-');
    const repoDir = createTempDir('phasor-p1-repo-');
    fs.writeFileSync(path.join(repoDir, 'index.ts'), 'export const v = 1;\n', 'utf8');

    const runtime = new PhasorRuntime(dataDir);

    try {
      const task = runtime.createTask({
        title: 'P1 结构化交接与只读保护验证',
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

      const dispatched = runtime.delegateAgentsFromMcp({
        taskId: task.id,
        mode: 'parallel',
        rationale: 'Read-only inspection with structured report',
        tasks: [
          {
            agent: 'simulator',
            capability: 'readOnly',
            prompt: '审查 index.ts 并汇报'
          },
          {
            agent: 'simulator',
            capability: 'readOnly',
            prompt: '核对导出类型'
          }
        ]
      });

      const roRunId = dispatched.dispatched[0].runId;
      await waitForCondition(() => {
        const r = runtime.getRun(roRunId);
        return Boolean(r && (r.status === 'running' || r.status === 'completed'));
      });

      // 1. Read-only delegation enforces native `plan` sandbox mode & zero file writes in workspace
      const roRun = runtime.getRun(roRunId)!;
      expect(roRun.executionMode).toBe('plan');

      // 2. phasor_submit_report is exposed to readOnly workers and produces a structured_handover node
      const listRes = await handleMcpJsonRpc(
        runtime,
        { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} },
        { taskId: task.id, runId: roRunId }
      );
      const toolNames = (
        (listRes?.result as { tools?: Array<{ name: string }> } | undefined)?.tools ?? []
      ).map((t) => t.name);
      expect(toolNames).toContain('phasor_submit_report');

      const submitRes = await handleMcpJsonRpc(
        runtime,
        {
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: {
            name: 'phasor_submit_report',
            arguments: {
              summary: 'index.ts 导出结构清晰且零副作用',
              conclusions: ['导出常量 v 类型推断准确'],
              touchedFiles: ['index.ts#L1'],
              verification: 'tsc --noEmit 通过',
              verdict: 'pass'
            }
          }
        },
        { taskId: task.id, runId: roRunId }
      );
      const parsedSubmit = JSON.parse(
        ((submitRes?.result as { content?: Array<{ text?: string }> })?.content?.[0]?.text) ?? '{}'
      );
      expect(parsedSubmit.ok).toBe(true);

      await waitForCondition(() =>
        runtime.listRuns(task.id).every((r) => r.status === 'completed')
      );

      const runNodes = runtime.listTreeNodes(task.id).filter((n) => n.runId === roRunId);
      const extracted = collectDelegationRunReport(runNodes);
      expect(extracted).toContain('[结构化交接信封 (Structured Handover)]');
      expect(extracted).toContain('`index.ts#L1`');
      expect(extracted).toContain('VERDICT: PASS');

      // Workspace remained completely clean (even simulator skipped .phasor-output write in plan mode!)
      expect(fs.readFileSync(path.join(repoDir, 'index.ts'), 'utf8')).toBe('export const v = 1;\n');
      expect(fs.existsSync(path.join(repoDir, '.phasor-output'))).toBe(false);
    } finally {
      runtime.dispose();
    }
  }, 30_000);
});
