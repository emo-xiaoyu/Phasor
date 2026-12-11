import { describe, expect, it } from 'vitest';
import { extractShellWrappedPhasorDelegation } from '../components/ExecutionTraceView';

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
});
