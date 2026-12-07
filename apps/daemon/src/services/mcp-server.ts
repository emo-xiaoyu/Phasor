import {
  CreateTaskInputSchema,
  HandoverInputSchema,
  StartRunInputSchema,
  UpdateTaskInputSchema
} from '@phasor/protocol';
import type { PhasorRuntime } from '../runtime.js';

export interface McpJsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export const PHASOR_MCP_PROTOCOL_VERSION = '2024-11-05';

export const PHASOR_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'phasor_list_tasks',
    description:
      'List tasks on the Phasor workbench board, optionally filtered by status (todo, planning, running, review, done, failed).',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['todo', 'planning', 'running', 'review', 'done', 'failed']
        },
        limit: { type: 'number', minimum: 1, maximum: 200 }
      }
    }
  },
  {
    name: 'phasor_get_task',
    description: 'Get full details of a Phasor task including recent runs and artifacts.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' }
      },
      required: ['taskId']
    }
  },
  {
    name: 'phasor_create_task',
    description:
      'Create a new isolated task card on the Phasor board (optionally starting an agent run immediately).',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        prompt: { type: 'string' },
        repoPath: { type: 'string' },
        agentId: {
          type: 'string',
          enum: ['antigravity', 'claude', 'codex', 'pi', 'dsh', 'gemini', 'opencode', 'simulator']
        },
        model: { type: 'string' },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
        useWorktree: { type: 'boolean' },
        startImmediately: { type: 'boolean' }
      },
      required: ['title', 'prompt', 'repoPath']
    }
  },
  {
    name: 'phasor_update_task_status',
    description: 'Move a Phasor task to a new board column status or update its priority.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        status: {
          type: 'string',
          enum: ['todo', 'planning', 'running', 'review', 'done', 'failed']
        },
        priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] }
      },
      required: ['taskId']
    }
  },
  {
    name: 'phasor_start_run',
    description: 'Start a new agent execution run inside an existing Phasor task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        prompt: { type: 'string' },
        agentId: {
          type: 'string',
          enum: ['antigravity', 'claude', 'codex', 'pi', 'dsh', 'gemini', 'opencode', 'simulator']
        },
        model: { type: 'string' }
      },
      required: ['taskId', 'prompt']
    }
  },
  {
    name: 'phasor_handover_task',
    description:
      'Package a structured handover summary (goal + worktree diff + recent trajectory) and hand off a task to another agent.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        targetAgentId: {
          type: 'string',
          enum: ['antigravity', 'claude', 'codex', 'pi', 'dsh', 'gemini', 'opencode', 'simulator']
        },
        reason: { type: 'string' },
        additionalInstruction: { type: 'string' }
      },
      required: ['taskId', 'targetAgentId']
    }
  },
  {
    name: 'phasor_list_artifacts',
    description: 'List deliverable artifacts recorded for a Phasor task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' }
      },
      required: ['taskId']
    }
  },
  {
    name: 'phasor_read_artifact',
    description:
      'Read a file inside a Phasor task worktree (strictly sandboxed inside the task worktreePath).',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        filePath: { type: 'string' }
      },
      required: ['taskId', 'filePath']
    }
  },
  {
    name: 'phasor_list_agents',
    description: 'List available agent adapters, CLI detection status, and auth readiness.',
    inputSchema: {
      type: 'object',
      properties: {
        refresh: { type: 'boolean' }
      }
    }
  }
];

function toolSuccess(data: unknown) {
  return {
    content: [
      {
        type: 'text',
        text: typeof data === 'string' ? data : JSON.stringify(data, null, 2)
      }
    ]
  };
}

function toolError(message: string) {
  return {
    isError: true,
    content: [{ type: 'text', text: message }]
  };
}

async function executeToolCall(
  runtime: PhasorRuntime,
  name: string,
  args: Record<string, unknown>
): Promise<ReturnType<typeof toolSuccess> | ReturnType<typeof toolError>> {
  switch (name) {
    case 'phasor_list_tasks': {
      const status = typeof args.status === 'string' ? args.status : undefined;
      const limit = typeof args.limit === 'number' ? Math.min(Math.max(args.limit, 1), 200) : 50;
      const tasks = runtime
        .listTasks()
        .filter((t) => (!status ? true : t.status === status))
        .slice(0, limit);
      return toolSuccess({ count: tasks.length, tasks });
    }

    case 'phasor_get_task': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) return toolError('Missing required argument: taskId');
      const task = runtime.getTask(taskId);
      if (!task) return toolError(`Task not found: ${taskId}`);
      const runs = runtime.listRuns(taskId);
      const artifacts = runtime.listArtifacts(taskId);
      return toolSuccess({ task, runs, artifacts });
    }

    case 'phasor_create_task': {
      const promptText = typeof args.prompt === 'string' ? args.prompt : '';
      const parsed = CreateTaskInputSchema.safeParse({
        title: args.title,
        description: promptText,
        repoPath: args.repoPath,
        ...(args.agentId ? { activeAgentId: args.agentId } : {}),
        ...(args.priority ? { priority: args.priority } : {}),
        ...(typeof args.useWorktree === 'boolean' ? { useWorktree: args.useWorktree } : {})
      });
      if (!parsed.success) {
        return toolError(`Invalid create_task arguments: ${JSON.stringify(parsed.error.flatten())}`);
      }
      const task = runtime.createTask(parsed.data);
      let run = null;
      if (args.startImmediately === true && promptText.trim()) {
        run = runtime.startRun(task.id, {
          agentId: task.activeAgentId,
          prompt: promptText,
          ...(typeof args.model === 'string' && args.model.trim() ? { model: args.model.trim() } : {})
        });
      }
      return toolSuccess({ task, run });
    }

    case 'phasor_update_task_status': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) return toolError('Missing required argument: taskId');
      const parsed = UpdateTaskInputSchema.safeParse({
        ...(args.status ? { status: args.status } : {}),
        ...(args.priority ? { priority: args.priority } : {})
      });
      if (!parsed.success) {
        return toolError(`Invalid update arguments: ${JSON.stringify(parsed.error.flatten())}`);
      }
      const updated = runtime.updateTask(taskId, parsed.data);
      if (!updated) return toolError(`Task not found: ${taskId}`);
      return toolSuccess(updated);
    }

    case 'phasor_start_run': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) return toolError('Missing required argument: taskId');
      const task = runtime.getTask(taskId);
      if (!task) return toolError(`Task not found: ${taskId}`);
      const parsed = StartRunInputSchema.safeParse({
        agentId: args.agentId ?? task.activeAgentId,
        prompt: args.prompt,
        ...(args.model ? { model: args.model } : {})
      });
      if (!parsed.success) {
        return toolError(`Invalid start_run arguments: ${JSON.stringify(parsed.error.flatten())}`);
      }
      const run = runtime.startRun(taskId, parsed.data);
      return toolSuccess(run);
    }

    case 'phasor_handover_task': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) return toolError('Missing required argument: taskId');
      const parsed = HandoverInputSchema.safeParse({
        targetAgentId: args.targetAgentId,
        ...(args.reason ? { reason: args.reason } : {}),
        ...(args.additionalInstruction
          ? { additionalInstruction: args.additionalInstruction }
          : {})
      });
      if (!parsed.success) {
        return toolError(`Invalid handover arguments: ${JSON.stringify(parsed.error.flatten())}`);
      }
      const run = runtime.handoverTask(taskId, parsed.data);
      return toolSuccess(run);
    }

    case 'phasor_list_artifacts': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) return toolError('Missing required argument: taskId');
      return toolSuccess({ artifacts: runtime.listArtifacts(taskId) });
    }

    case 'phasor_read_artifact': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      const filePath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
      if (!taskId || !filePath) {
        return toolError('Missing required arguments: taskId and filePath');
      }
      const content = runtime.readArtifactFile(taskId, filePath);
      if (content === null) {
        return toolError(`Artifact not found or outside task worktree: ${filePath}`);
      }
      return toolSuccess({ path: filePath, content });
    }

    case 'phasor_list_agents': {
      const agents = await runtime.detectAgents(args.refresh === true);
      return toolSuccess({ agents });
    }

    default:
      return toolError(`Unknown MCP tool: ${name}`);
  }
}

export async function handleMcpJsonRpc(
  runtime: PhasorRuntime,
  req: McpJsonRpcRequest
): Promise<McpJsonRpcResponse | null> {
  const id = req.id ?? null;

  if (!req || req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Invalid JSON-RPC 2.0 Request' }
    };
  }

  // Notifications have no id and expect no response body
  if (req.method === 'notifications/initialized' && req.id === undefined) {
    return null;
  }

  try {
    switch (req.method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            protocolVersion: PHASOR_MCP_PROTOCOL_VERSION,
            capabilities: {
              tools: {}
            },
            serverInfo: {
              name: 'phasor-mcp',
              version: '0.1.0'
            }
          }
        };

      case 'ping':
        return { jsonrpc: '2.0', id, result: {} };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          id,
          result: {
            tools: PHASOR_MCP_TOOLS
          }
        };

      case 'tools/call': {
        const params = req.params ?? {};
        const toolName = typeof params.name === 'string' ? params.name : '';
        const toolArgs =
          params.arguments && typeof params.arguments === 'object'
            ? (params.arguments as Record<string, unknown>)
            : {};
        if (!toolName) {
          return {
            jsonrpc: '2.0',
            id,
            error: { code: -32602, message: 'Missing tool name in tools/call' }
          };
        }
        const result = await executeToolCall(runtime, toolName, toolArgs);
        return { jsonrpc: '2.0', id, result };
      }

      default:
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Method not found: ${req.method}` }
        };
    }
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: {
        code: -32603,
        message: err instanceof Error ? err.message : String(err)
      }
    };
  }
}
