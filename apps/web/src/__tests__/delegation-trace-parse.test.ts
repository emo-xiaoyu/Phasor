import { describe, expect, it } from 'vitest';
import type { EventNode } from '@phasor/protocol';
import {
  classifyToolCall,
  extractResultWrappedPhasorDelegation,
  extractShellWrappedPhasorDelegation
} from '../components/ExecutionTraceView';

describe('extractShellWrappedPhasorDelegation (OMP & shell-wrapped MCP calls)', () => {
  it('parses OMP bash invocation of mcp__phasor_workbench_phasor_delegate_agents', () => {
    const cmd = `mcp__phasor_workbench_phasor_delegate_agents -j '{
  "mode": "parallel",
  "summary": "用 Pi 和 Claude 分别向用户打招呼",
  "tasks": [
    {
      "agent": "pi",
      "capability": "readOnly",
      "ref": "pi-greet",
      "prompt": "请用中文简短地向用户打个招呼，并说明你是 Pi。"
    },
    {
      "agent": "claude",
      "capability": "readOnly",
      "ref": "claude-greet",
      "prompt": "请用中文简短地向用户打个招呼，并说明你是 Claude。"
    }
  ]
}'`;
    const parsed = extractShellWrappedPhasorDelegation(cmd);
    expect(parsed).not.toBeNull();
    expect(parsed?.toolName).toBe('phasor_delegate_agents');
    expect(parsed?.params.mode).toBe('parallel');
    expect(Array.isArray(parsed?.params.tasks)).toBe(true);
    expect((parsed?.params.tasks as Array<{ agent: string }>).map((t) => t.agent)).toEqual([
      'pi',
      'claude'
    ]);
  });

  it('ignores --help probes for MCP delegation wrappers', () => {
    const helpCmd =
      'mcp__phasor_workbench_phasor_get_orchestration_guide\necho "---HELP---"\nmcp__phasor_workbench_phasor_delegate_agents --help';
    expect(extractShellWrappedPhasorDelegation(helpCmd)).toBeNull();
  });

  it('parses shell-wrapped phasor_spawn_worker calls with escaped quotes', () => {
    const cmd =
      'mcp__phasor_workbench_phasor_spawn_worker -j \'{"title":"backend-audit","agentId":"codex","prompt":"Check API"}\'';
    const parsed = extractShellWrappedPhasorDelegation(cmd);
    expect(parsed?.toolName).toBe('phasor_spawn_worker');
    expect(parsed?.params.agentId).toBe('codex');
    expect(parsed?.params.title).toBe('backend-audit');
  });

  it('unwraps CodeBuddy DeferExecuteTool phasor_delegate_agents into subagent delegation step', () => {
    const node: EventNode = {
      id: 'n-cb-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'codebuddy',
      title: 'CodeBuddy Tool: DeferExecuteTool',
      content: JSON.stringify({
        toolName: 'mcp__phasor-workbench__phasor_delegate_agents',
        params: {
          mode: 'pipeline',
          summary: '7 agents serial hello',
          tasks: [
            { agent: 'omp', capability: 'readOnly', ref: 'omp-1', prompt: 'hi' },
            { agent: 'pi', capability: 'readOnly', ref: 'pi-2', prompt: 'hi' },
            { agent: 'claude', capability: 'readOnly', ref: 'claude-3', prompt: 'hi' }
          ]
        }
      }),
      meta: { toolName: 'DeferExecuteTool', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };

    const classified = classifyToolCall(node);
    expect(classified.category).toBe('subagent');
    expect(classified.toolName).toBe('phasor_delegate_agents');
    expect(classified.delegationMode).toBe('pipeline');
    expect(classified.delegatedTasks?.map((t) => t.agentId)).toEqual(['omp', 'pi', 'claude']);
  });

  it('extracts OpenCode execute tool_result metadata.toolCalls delegation payload', () => {
    const resultJson = JSON.stringify({
      output: {
        metadata: {
          toolCalls: [
            {
              tool: 'phasor-workbench.phasor_delegate_agents',
              status: 'completed',
              input: {
                mode: 'pipeline',
                summary: '6 agents serial hello',
                tasks: [
                  { agent: 'omp', capability: 'readOnly', ref: 'hello-omp', prompt: 'hi' },
                  { agent: 'antigravity', capability: 'readOnly', ref: 'hello-agy', prompt: 'hi' }
                ]
              }
            }
          ]
        }
      }
    });

    const extracted = extractResultWrappedPhasorDelegation(resultJson);
    expect(extracted?.toolName).toBe('phasor_delegate_agents');
    expect(extracted?.params.mode).toBe('pipeline');
    expect((extracted?.params.tasks as Array<{ agent: string }>).map((t) => t.agent)).toEqual([
      'omp',
      'antigravity'
    ]);
  });

  it('classifies staged fan-out/fan-in phasor_delegate_agents calls as "dag"', () => {
    const node: EventNode = {
      id: 'n-dag-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'antigravity',
      title: 'phasor_delegate_agents',
      content: JSON.stringify({
        mode: 'dag',
        summary: 'Parallel audit converging to fix plan',
        tasks: [
          { id: 'be', agent: 'codex', capability: 'readOnly', prompt: 'Check backend' },
          { id: 'fe', agent: 'claude', capability: 'readOnly', prompt: 'Check frontend' },
          { id: 'plan', agent: 'pi', dependsOn: ['be', 'fe'], prompt: 'Merge findings' }
        ]
      }),
      meta: { toolName: 'phasor_delegate_agents', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };

    const classified = classifyToolCall(node);
    expect(classified.category).toBe('subagent');
    expect(classified.delegationMode).toBe('dag');
    expect(classified.delegatedTasks?.map((t) => t.agentId)).toEqual(['codex', 'claude', 'pi']);
  });
});
