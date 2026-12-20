import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildWorkbenchSkillStub,
  syncInstalledBuiltinSkills,
  syncWorkbenchSkillToAllAgents
} from './builtin-skills.js';

export function getWorkbenchMcpScriptPath(): string {
  return path.join(os.homedir(), '.phasor', 'bin', 'phasor-mcp.cjs');
}

const PHASOR_MCP_STDIO_BRIDGE_SOURCE = `#!/usr/bin/env node
'use strict';
const readline = require('node:readline');

const DAEMON_URL = (process.env.PHASOR_DAEMON_URL || 'http://127.0.0.1:4318').replace(/\\/+$/, '');
const TASK_ID = process.env.PHASOR_TASK_ID || '';
const RUN_ID = process.env.PHASOR_RUN_ID || '';
const ACCESS_TOKEN = (process.env.PHASOR_ACCESS_TOKEN || '').trim();

const LOCAL_TOOLS = [
  {
    name: 'phasor_get_task_context',
    description: 'Read the current Phasor task metadata, checklist, parent topic, and child sub-topics.',
    inputSchema: { type: 'object', properties: { taskId: { type: 'string' } } }
  },
  {
    name: 'phasor_update_checklist',
    description: 'Update or check off checklist items on the current Phasor task.',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        completeText: { type: 'string', description: 'Substring of a checklist item to mark as done' },
        addItems: { type: 'array', items: { type: 'string' }, description: 'New checklist item titles to append' },
        items: {
          type: 'array',
          items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' }, done: { type: 'boolean' } }, required: ['text', 'done'] }
        }
      }
    }
  },
  {
    name: 'phasor_spawn_subtopic',
    description:
      '[EXPLICIT SUB-TOPIC ONLY] Spawn a collaborating sub-topic under the current Phasor task. After spawning all requested sub-topics, briefly tell the user what was created and END YOUR TURN immediately without polling or sleeping — Phasor will collect all results and wake you automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string' },
        initialPrompt: { type: 'string' },
        prompt: { type: 'string' },
        agentId: { type: 'string' },
        worktreeMode: { type: 'string', enum: ['shared_parent', 'isolated'] }
      },
      required: ['title']
    }
  },
  {
    name: 'phasor_advance_status',
    description: 'Advance the current Phasor task status on the Kanban board (e.g. to "review" or "done").',
    inputSchema: {
      type: 'object',
      properties: {
        taskId: { type: 'string' },
        status: { type: 'string', enum: ['todo', 'planning', 'running', 'review', 'done'] }
      },
      required: ['status']
    }
  }
];
const LOCAL_TOOL_NAMES = new Set(LOCAL_TOOLS.map((t) => t.name));

function send(obj) {
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...obj }) + '\\n');
}

function authHeaders(extra) {
  return {
    'Content-Type': 'application/json',
    'X-Phasor-Mcp-Bridge': 'stdio',
    ...(TASK_ID ? { 'X-Phasor-Task-Id': TASK_ID } : {}),
    ...(RUN_ID ? { 'X-Phasor-Run-Id': RUN_ID } : {}),
    ...(ACCESS_TOKEN ? { Authorization: 'Bearer ' + ACCESS_TOKEN } : {}),
    ...(extra || {})
  };
}

async function callApi(urlPath, init) {
  const res = await fetch(DAEMON_URL + urlPath, {
    ...init,
    headers: authHeaders(init && init.headers ? init.headers : null)
  });
  const text = await res.text();
  if (!res.ok) throw new Error('HTTP ' + res.status + ': ' + text);
  return text ? JSON.parse(text) : {};
}

async function callDaemonMcp(payload) {
  const res = await fetch(DAEMON_URL + '/api/mcp/rpc', {
    method: 'POST',
    headers: authHeaders(null),
    body: JSON.stringify(payload)
  });
  const text = await res.text();
  if (!res.ok) throw new Error('Daemon MCP HTTP ' + res.status + ': ' + text);
  return text ? JSON.parse(text) : null;
}

async function listAllTools() {
  const merged = [...LOCAL_TOOLS];
  const seen = new Set(LOCAL_TOOL_NAMES);
  try {
    const rpc = await callDaemonMcp({ jsonrpc: '2.0', id: 'list', method: 'tools/list', params: {} });
    const daemonTools = rpc && rpc.result && Array.isArray(rpc.result.tools) ? rpc.result.tools : [];
    for (const tool of daemonTools) {
      if (tool && typeof tool.name === 'string' && !seen.has(tool.name)) {
        seen.add(tool.name);
        merged.push(tool);
      }
    }
  } catch {
    // Keep local workbench tools available even if daemon MCP probe temporarily fails
  }
  return merged;
}

async function handleLocalToolCall(name, args) {
  const targetId = (args && args.taskId) || TASK_ID;
  if (!targetId) throw new Error('PHASOR_TASK_ID is not set and no taskId was provided.');

  if (name === 'phasor_get_task_context') {
    const tasks = await callApi('/api/tasks');
    const task = tasks.find((t) => t.id === targetId);
    if (!task) throw new Error('Task not found: ' + targetId);
    const parent = task.parentTaskId ? tasks.find((t) => t.id === task.parentTaskId) : null;
    const subTopics = tasks.filter((t) => t.parentTaskId === targetId).map((t) => ({ id: t.id, title: t.title, status: t.status, agentId: t.activeAgentId }));
    return { id: task.id, title: task.title, description: task.description, status: task.status, branchName: task.branchName, checklist: task.checklist || [], parent: parent ? { id: parent.id, title: parent.title } : null, subTopics };
  }

  if (name === 'phasor_update_checklist') {
    const tasks = await callApi('/api/tasks');
    const task = tasks.find((t) => t.id === targetId);
    if (!task) throw new Error('Task not found: ' + targetId);
    let next = Array.isArray(task.checklist) ? task.checklist.map((c) => ({ ...c })) : [];
    if (Array.isArray(args.items)) {
      next = args.items.map((item, idx) => ({ id: item.id || ('chk-' + Date.now() + '-' + idx), text: String(item.text), done: Boolean(item.done) }));
    }
    if (Array.isArray(args.addItems)) {
      for (const text of args.addItems) {
        if (typeof text === 'string' && text.trim()) {
          next.push({ id: 'chk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), text: text.trim(), done: false });
        }
      }
    }
    if (typeof args.completeText === 'string' && args.completeText.trim()) {
      const needle = args.completeText.trim().toLowerCase();
      next = next.map((c) => (c.text.toLowerCase().includes(needle) ? { ...c, done: true } : c));
    }
    const updated = await callApi('/api/tasks/' + encodeURIComponent(targetId), { method: 'PATCH', body: JSON.stringify({ checklist: next }) });
    return { ok: true, checklist: updated.checklist };
  }

  if (name === 'phasor_spawn_subtopic') {
    const promptText = String(args.initialPrompt || args.prompt || '').trim();
    if (promptText) {
      const spawned = await callApi('/api/tasks/' + encodeURIComponent(targetId) + '/workers', {
        method: 'POST',
        body: JSON.stringify({
          title: args.title,
          agentId: args.agentId || undefined,
          worktreeMode: args.worktreeMode || 'shared_parent',
          prompt: promptText,
          autoReportToParent: true,
          autoWakeParent: true
        })
      });
      const worker = spawned.worker || spawned;
      return {
        ok: true,
        subTopicId: worker.id,
        workerTaskId: worker.id,
        runId: spawned.run ? spawned.run.id : null,
        title: worker.title,
        agentId: worker.activeAgentId,
        status: worker.status,
        note: 'Sub-topic worker started asynchronously. Do NOT poll or sleep — briefly tell the user what sub-topics were opened and end your turn immediately. Phasor will automatically deliver all reports and wake you up for final synthesis once all finish.'
      };
    }
    const sub = await callApi('/api/tasks/' + encodeURIComponent(targetId) + '/subtopics', {
      method: 'POST',
      body: JSON.stringify({
        title: args.title,
        subTopicKind: 'delegate',
        worktreeMode: args.worktreeMode || 'shared_parent',
        activeAgentId: args.agentId || undefined
      })
    });
    return { ok: true, subTopicId: sub.id, title: sub.title, status: sub.status };
  }

  if (name === 'phasor_advance_status') {
    const updated = await callApi('/api/tasks/' + encodeURIComponent(targetId), {
      method: 'PATCH',
      body: JSON.stringify({ status: args.status })
    });
    return { ok: true, id: updated.id, status: updated.status };
  }

  throw new Error('Unknown tool: ' + name);
}

const rl = readline.createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try { msg = JSON.parse(trimmed); } catch { return; }
  const { id, method, params } = msg;
  if (method === 'initialize') {
    send({
      id,
      result: {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'phasor-workbench', version: '1.1.0' },
        capabilities: { tools: {} }
      }
    });
    return;
  }
  if (method === 'notifications/initialized') return;
  if (method === 'tools/list') {
    const tools = await listAllTools();
    send({ id, result: { tools } });
    return;
  }
  if (method === 'tools/call') {
    const toolName = params && params.name;
    const rawArgs = (params && params.arguments) || {};
    if (LOCAL_TOOL_NAMES.has(toolName)) {
      try {
        const data = await handleLocalToolCall(toolName, rawArgs);
        send({ id, result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] } });
      } catch (err) {
        send({ id, result: { isError: true, content: [{ type: 'text', text: err && err.message ? err.message : String(err) }] } });
      }
      return;
    }
    try {
      const forwardedArgs = TASK_ID && rawArgs && !rawArgs.taskId ? { ...rawArgs, taskId: TASK_ID } : rawArgs;
      const rpc = await callDaemonMcp({
        jsonrpc: '2.0',
        id: id !== undefined ? id : 'call',
        method: 'tools/call',
        params: { name: toolName, arguments: forwardedArgs }
      });
      if (rpc && rpc.result !== undefined) {
        send({ id, result: rpc.result });
      } else if (rpc && rpc.error) {
        send({ id, result: { isError: true, content: [{ type: 'text', text: rpc.error.message || 'MCP call failed' }] } });
      } else {
        send({ id, result: { isError: true, content: [{ type: 'text', text: 'Empty response from Phasor daemon MCP.' }] } });
      }
    } catch (err) {
      send({ id, result: { isError: true, content: [{ type: 'text', text: err && err.message ? err.message : String(err) }] } });
    }
    return;
  }
  if (id !== undefined) {
    send({ id, error: { code: -32601, message: 'Method not found: ' + method } });
  }
});
`;

export function ensureWorkbenchMcpBridgeAndSkills(): void {
  try {
    const mcpPath = getWorkbenchMcpScriptPath();
    fs.mkdirSync(path.dirname(mcpPath), { recursive: true });
    fs.writeFileSync(mcpPath, PHASOR_MCP_STDIO_BRIDGE_SOURCE, 'utf8');

    const skillContent = buildWorkbenchSkillStub();
    if (process.env.VITEST) {
      for (const dir of [
        path.join(os.homedir(), '.phasor', 'skills', 'phasor-workbench'),
        path.join(os.homedir(), '.agents', 'skills', 'phasor-workbench')
      ]) {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, 'SKILL.md'), skillContent, 'utf8');
      }
    } else {
      syncWorkbenchSkillToAllAgents(skillContent);
      syncInstalledBuiltinSkills();
    }
  } catch {
    // Non-fatal startup sync
  }
}
