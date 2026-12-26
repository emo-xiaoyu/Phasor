import type { EventNode } from '@phasor/protocol';
import { describe, expect, it } from 'vitest';
import {
  classifyToolCall,
  extractAllResultWrappedPhasorDelegations,
  extractAllShellWrappedPhasorDelegations,
  extractResultWrappedPhasorDelegation,
  extractShellWrappedPhasorDelegation
} from '../components/ExecutionTraceView';
import { classifyBotTraceStepDisplay } from '../lib/phasor-device-trace';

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
    expect(((parsed?.params.tasks ?? []) as Array<{ agent: string }>).map((t) => t.agent)).toEqual([
      'pi',
      'claude'
    ]);
  });

  it('parses OMP bash heredoc invocation (<<EOF) of mcp__phasor_workbench_phasor_delegate_agents', () => {
    const cmd = `mcp__phasor_workbench_phasor_delegate_agents - <<'EOF'
{
  "mode": "pipeline",
  "summary": "7 agents serial hello",
  "tasks": [
    { "agent": "codebuddy", "capability": "readOnly", "ref": "hello-codebuddy", "prompt": "hi" },
    { "agent": "pi", "capability": "readOnly", "ref": "hello-pi", "prompt": "hi" },
    { "agent": "claude", "capability": "readOnly", "ref": "hello-claude", "prompt": "hi" }
  ]
}
EOF`;
    const parsed = extractShellWrappedPhasorDelegation(cmd);
    expect(parsed).not.toBeNull();
    expect(parsed?.toolName).toBe('phasor_delegate_agents');
    expect(parsed?.params.mode).toBe('pipeline');
    expect(((parsed?.params.tasks ?? []) as Array<{ agent: string }>).map((t) => t.agent)).toEqual([
      'codebuddy',
      'pi',
      'claude'
    ]);

    const node: EventNode = {
      id: 'n-omp-heredoc',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'omp',
      title: 'OMP Tool: bash',
      content: JSON.stringify({ command: cmd }),
      meta: { toolName: 'bash', acpKind: 'execute' },
      createdAt: new Date().toISOString()
    };
    const classified = classifyToolCall(node);
    expect(classified.category).toBe('subagent');
    expect(classified.toolName).toBe('phasor_delegate_agents');
    expect(classified.delegationMode).toBe('pipeline');
    expect(classified.delegatedTasks?.map((t) => t.agentId)).toEqual(['codebuddy', 'pi', 'claude']);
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
    expect(
      ((extracted?.params.tasks ?? []) as Array<{ agent: string }>).map((t) => t.agent)
    ).toEqual(['omp', 'antigravity']);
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

  it('classifies bounded loop phasor_delegate_agents calls as "loop"', () => {
    const node: EventNode = {
      id: 'n-loop-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'antigravity',
      title: 'phasor_delegate_agents',
      content: JSON.stringify({
        mode: 'loop',
        maxRounds: 3,
        summary: 'Implement & critic review loop',
        tasks: [
          { id: 'impl', agent: 'codex', capability: 'write', prompt: 'Implement feature' },
          { id: 'review', agent: 'claude', capability: 'readOnly', prompt: 'Review and run tests' }
        ]
      }),
      meta: { toolName: 'phasor_delegate_agents', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };

    const classified = classifyToolCall(node);
    expect(classified.category).toBe('subagent');
    expect(classified.delegationMode).toBe('loop');
    expect(classified.delegatedTasks?.map((t) => t.agentId)).toEqual(['codex', 'claude']);
  });

  it('extracts ALL OMP CLI-flag phasor_spawn_worker calls from a single multi-line bash command', () => {
    const ompCmd = `echo "PHASOR_TASK_ID=$PHASOR_TASK_ID"
mcp__phasor_workbench_phasor_spawn_worker \\
  --parentTaskId "$PHASOR_TASK_ID" \\
  --title "agy-greeting" \\
  --agentId "antigravity" \\
  --worktreeMode "shared_parent" \\
  --prompt "请简短友好地向用户打个招呼。"
echo "---"
mcp__phasor_workbench_phasor_spawn_worker \\
  --parentTaskId "$PHASOR_TASK_ID" \\
  --title "pi-greeting" \\
  --agentId "pi" \\
  --worktreeMode "shared_parent" \\
  --prompt "请简短友好地向用户打个招呼。"`;

    const all = extractAllShellWrappedPhasorDelegations(ompCmd);
    expect(all).toHaveLength(2);
    expect(all[0].toolName).toBe('phasor_spawn_worker');
    expect(all[0].params.title).toBe('agy-greeting');
    expect(all[0].params.agentId).toBe('antigravity');
    expect(all[1].toolName).toBe('phasor_spawn_worker');
    expect(all[1].params.title).toBe('pi-greeting');
    expect(all[1].params.agentId).toBe('pi');
  });

  it('extracts ALL OpenCode execute tool_result metadata.toolCalls phasor_spawn_worker entries', () => {
    const resultJson = JSON.stringify({
      output: {
        metadata: {
          toolCalls: [
            {
              tool: 'phasor-workbench.phasor_spawn_worker',
              status: 'completed',
              input: { title: 'agy-greeting', agentId: 'antigravity', prompt: 'hi agy' }
            },
            {
              tool: 'phasor-workbench.phasor_spawn_worker',
              status: 'completed',
              input: { title: 'pi-greeting', agentId: 'pi', prompt: 'hi pi' }
            }
          ]
        }
      }
    });

    const all = extractAllResultWrappedPhasorDelegations(resultJson);
    expect(all).toHaveLength(2);
    expect(all.map((c) => c.params.title)).toEqual(['agy-greeting', 'pi-greeting']);
    expect(all.map((c) => c.params.agentId)).toEqual(['antigravity', 'pi']);
  });

  it('unwraps Grok ACP use_tool calls for both phasor_delegate_agents and phasor_spawn_worker', () => {
    const delegateNode: EventNode = {
      id: 'n-grok-del-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'grok',
      title: 'Grok Tool: use_tool',
      content: JSON.stringify({
        tool_name: 'phasor-workbench__phasor_delegate_agents',
        tool_input: {
          mode: 'loop',
          maxRounds: 2,
          summary: 'Pi 撰写 Slogan，dsh 严审，未通过由 Claude 修改',
          tasks: [
            { agent: 'pi', prompt: '写一句 50 字以内 Slogan' },
            { agent: 'claude', prompt: '根据审查意见修改' },
            { agent: 'dsh', prompt: '严格审查并给出 VERDICT' }
          ]
        }
      }),
      meta: { toolCallId: 'call-grok-1', toolName: 'use_tool', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };

    const delegateClassified = classifyToolCall(delegateNode);
    expect(delegateClassified.category).toBe('subagent');
    expect(delegateClassified.toolName).toBe('phasor_delegate_agents');
    expect(delegateClassified.delegationMode).toBe('loop');
    expect(delegateClassified.delegatedTasks?.map((t) => t.agentId)).toEqual([
      'pi',
      'claude',
      'dsh'
    ]);

    const workerNode: EventNode = {
      id: 'n-grok-worker-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'grok',
      title: 'Grok Tool: use_tool',
      content: JSON.stringify({
        tool_name: 'phasor-workbench__phasor_spawn_worker',
        tool_input: {
          parentTaskId: 't-1',
          title: 'Claude 向 Grok 打招呼',
          agentId: 'claude',
          worktreeMode: 'shared_parent',
          prompt: '向 Grok 打个招呼'
        }
      }),
      meta: { toolCallId: 'call-grok-2', toolName: 'use_tool', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };

    const workerClassified = classifyToolCall(workerNode);
    expect(workerClassified.category).toBe('subagent');
    expect(workerClassified.toolName).toBe('phasor_spawn_worker');
    expect(workerClassified.delegatedTasks?.[0]?.agentId).toBe('claude');
    expect(workerClassified.delegatedTasks?.[0]?.ref).toBe('Claude 向 Grok 打招呼');
  });

  it('classifies Phasor computer control skill reads, wrapped MCP calls, and browser actions distinctly', () => {
    const skillReadNode: EventNode = {
      id: 'n-cu-skill-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'antigravity',
      title: 'read_file',
      content: JSON.stringify({
        Path: 'C:/Users/laofeng/.gemini/config/skills/phasor-computer/SKILL.md'
      }),
      meta: { toolName: 'read_file', acpKind: 'read' },
      createdAt: new Date().toISOString()
    };
    const skillClassified = classifyToolCall(skillReadNode);
    expect(skillClassified.category).toBe('computer');
    expect(skillClassified.target).toContain('加载电脑控制能力');

    const wrappedMcpNode: EventNode = {
      id: 'n-cu-mcp-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'grok',
      title: 'Grok Tool: use_tool',
      content: JSON.stringify({
        tool_name: 'phasor-workbench__phasor_computer_ui_tree',
        tool_input: { hwnd: 12345 }
      }),
      meta: { toolName: 'use_tool', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };
    const mcpClassified = classifyToolCall(wrappedMcpNode);
    expect(mcpClassified.category).toBe('computer');
    expect(mcpClassified.target).toContain('读取界面控件树');

    const browserNode: EventNode = {
      id: 'n-br-mcp-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'antigravity',
      title: 'call_mcp_tool',
      content: JSON.stringify({
        ServerName: 'phasor-workbench',
        ToolName: 'phasor_browser_navigate',
        Arguments: { url: 'http://localhost:5173' }
      }),
      meta: { toolName: 'call_mcp_tool', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };
    const browserClassified = classifyToolCall(browserNode);
    expect(browserClassified.category).toBe('browser');
    expect(browserClassified.target).toBe('打开网页 · http://localhost:5173');

    const claudeBrowserSnapshot: EventNode = {
      id: 'n-br-claude-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'claude',
      title: 'Claude Tool: mcp__phasor-workbench__phasor_browser_snapshot',
      content: JSON.stringify({}),
      meta: { toolName: 'mcp__phasor-workbench__phasor_browser_snapshot', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };
    const snapClassified = classifyToolCall(claudeBrowserSnapshot);
    expect(snapClassified.category).toBe('browser');
    expect(snapClassified.target).toBe('读取页面元素快照');

    const codexBrowserClick: EventNode = {
      id: 'n-br-codex-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'codex',
      title: 'Codex Tool: phasor_browser_click',
      content: JSON.stringify({ ref: 'e12' }),
      meta: { toolName: 'phasor_browser_click', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };
    const clickClassified = classifyToolCall(codexBrowserClick);
    expect(clickClassified.category).toBe('browser');
    expect(clickClassified.target).toBe('点击页面元素 · e12');

    const shellBrowserScreenshot: EventNode = {
      id: 'n-br-shell-1',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'antigravity',
      title: 'run_command',
      content: JSON.stringify({
        CommandLine: 'curl -s http://127.0.0.1:4318/api/browser/screenshot'
      }),
      meta: { toolName: 'run_command', acpKind: 'execute' },
      createdAt: new Date().toISOString()
    };
    const shellClassified = classifyToolCall(shellBrowserScreenshot);
    expect(shellClassified.category).toBe('browser');
    expect(shellClassified.target).toBe('截取页面画面');

    const botBrowserStep = classifyBotTraceStepDisplay(
      {
        id: 's1',
        kind: 'tool_call',
        title: 'phasor_browser_type',
        detail: JSON.stringify({ ref: 'e5', text: 'Phasor' }),
        status: 'done',
        timestamp: new Date().toISOString()
      },
      true
    );
    expect(botBrowserStep.category).toBe('browser');
    expect(botBrowserStep.prefix).toBe('Phasor 浏览器');
    expect(botBrowserStep.label).toBe('输入文本 · Phasor');

    // Newer browser MCP tools + sourceRef/targetRef drag + English locale support
    const browserTabsNode: EventNode = {
      id: 'n-br-tabs',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'codex',
      title: 'phasor_browser_tabs',
      content: JSON.stringify({ action: 'new', url: 'http://localhost:5173' }),
      meta: { toolName: 'phasor_browser_tabs', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };
    expect(classifyToolCall(browserTabsNode, undefined, undefined, true).target).toBe(
      '管理浏览器标签页 · new · http://localhost:5173'
    );
    expect(classifyToolCall(browserTabsNode, undefined, undefined, false).target).toBe(
      'Manage browser tabs · new · http://localhost:5173'
    );

    const browserDragNode: EventNode = {
      id: 'n-br-drag',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'claude',
      title: 'mcp__phasor-workbench__phasor_browser_drag',
      content: JSON.stringify({ sourceRef: 'e4', targetRef: 'e9' }),
      meta: { toolName: 'mcp__phasor-workbench__phasor_browser_drag', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };
    expect(classifyToolCall(browserDragNode, undefined, undefined, true).target).toBe(
      '拖拽页面元素 · e4 → e9'
    );

    const browserHandoffNode: EventNode = {
      id: 'n-br-handoff',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'pi',
      title: 'phasor_browser_handoff',
      content: JSON.stringify({ reason: 'Please complete 2FA login' }),
      meta: { toolName: 'phasor_browser_handoff', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };
    expect(classifyToolCall(browserHandoffNode, undefined, undefined, true).target).toBe(
      '交由用户接管浏览器 · Please complete 2FA login'
    );

    const computerHotkeyNode: EventNode = {
      id: 'n-cu-hotkey',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'dsh',
      title: 'phasor_computer_hotkey',
      content: JSON.stringify({ keys: ['Ctrl', 'F'] }),
      meta: { toolName: 'phasor_computer_hotkey', acpKind: 'other' },
      createdAt: new Date().toISOString()
    };
    expect(classifyToolCall(computerHotkeyNode, undefined, undefined, true).target).toBe(
      '发送快捷键 · Ctrl+F'
    );
    expect(classifyToolCall(computerHotkeyNode, undefined, undefined, false).target).toBe(
      'Send hotkey · Ctrl+F'
    );

    const shellComputerWindows: EventNode = {
      id: 'n-cu-shell-win',
      taskId: 't-1',
      runId: 'r-1',
      parentId: null,
      type: 'tool_call',
      agentId: 'codex',
      title: 'run_command',
      content: JSON.stringify({
        CommandLine: 'curl -s http://127.0.0.1:4318/api/computer/windows'
      }),
      meta: { toolName: 'run_command', acpKind: 'execute' },
      createdAt: new Date().toISOString()
    };
    expect(classifyToolCall(shellComputerWindows, undefined, undefined, true).target).toBe(
      '枚举桌面窗口'
    );
  });
});
