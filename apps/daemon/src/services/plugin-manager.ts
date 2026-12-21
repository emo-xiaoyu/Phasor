import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import {
  type CustomAcpAgentConfig,
  type CustomMcpServer,
  type InstallPluginInput,
  type MarketplacePluginEntry,
  type MarketplaceRegistry,
  MarketplaceRegistrySchema,
  type PhasorPluginManifest,
  PhasorPluginManifestSchema,
  type PluginPermission,
  type PluginUiSlot,
  type PromptSnippet,
  type RuntimePluginInfo,
  resolveLocalizedText,
  type ScaffoldPluginInput,
  type SpecialistPreset,
  type StoredPluginState,
  type UpdatePluginStateInput
} from '@phasor/protocol';
import type { McpToolDefinition } from './mcp-server.js';

export interface SyncedPluginTaskDraft {
  externalId?: string;
  title: string;
  description: string;
  priority?: 'low' | 'medium' | 'high' | 'urgent';
  preferredAgentId?: string;
}

export interface ActivePluginUiPanel {
  pluginId: string;
  pluginName: { zh: string; en: string };
  panelId: string;
  slot: PluginUiSlot;
  title: { zh: string; en: string };
  url: string;
  icon: string | null;
}

interface DiscoveredPluginOnDisk {
  manifest: PhasorPluginManifest;
  installDir: string;
  source: 'marketplace' | 'local-global' | 'local-workspace' | 'git-url';
  iconSvg: string | null;
}

const REMOTE_REGISTRY_URL =
  'https://raw.githubusercontent.com/emo-xiaoyu/Phasor/main/marketplace/registry.json';
const WORKER_TIMEOUT_MS = 15_000;

const EMBEDDED_FALLBACK_REGISTRY: MarketplaceRegistry = {
  registryVersion: 1,
  updatedAt: '2026-12-20T00:00:00.000Z',
  plugins: []
};

function sanitizeSvg(rawSvg: string | null | undefined): string | null {
  if (!rawSvg) return null;
  const trimmed = rawSvg.trim();
  if (!trimmed.startsWith('<svg') || trimmed.length > 32_768) return null;
  if (/<script\b|on[a-z]+\s*=|javascript:/i.test(trimmed)) return null;
  return trimmed;
}

function toBilingual(val: string | { zh: string; en: string } | undefined, fallback = ''): { zh: string; en: string } {
  if (!val) return { zh: fallback, en: fallback };
  if (typeof val === 'string') return { zh: val, en: val };
  return { zh: val.zh || val.en || fallback, en: val.en || val.zh || fallback };
}

function compareSemVer(candidate: string, current: string): number {
  const a = candidate.replace(/^v/i, '').split('-')[0]!.split('.').map((n) => Number(n) || 0);
  const b = current.replace(/^v/i, '').split('-')[0]!.split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

const ISOLATED_WORKER_SCRIPT = `
import { parentPort, workerData } from 'node:worker_threads';

function isAllowedNetworkHost(hostname, permissions) {
  const host = String(hostname || '').toLowerCase();
  if (!host) return false;
  for (const perm of permissions) {
    if (perm === 'network:*') return true;
    if (perm.startsWith('network:')) {
      const allowed = perm.slice('network:'.length).toLowerCase();
      if (host === allowed || host.endsWith('.' + allowed)) {
        return true;
      }
    }
  }
  return false;
}

function isLoopbackHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]';
}

async function checkedRequest(url, options = {}, permissions = []) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP/HTTPS URLs are supported in plugin http client');
  }
  if (!isAllowedNetworkHost(parsed.hostname, permissions)) {
    throw new Error(\`Network access to "\${parsed.hostname}" is not declared in phasor-plugin.json permissions\`);
  }
  if (isLoopbackHost(parsed.hostname) && !permissions.includes('network:' + parsed.hostname.toLowerCase())) {
    throw new Error('Loopback requests require explicit hostname permission in phasor-plugin.json');
  }
  const timeoutMs = Math.min(Math.max(Number(options.timeoutMs || 12000), 500), 14000);
  const headers = { ...(options.headers || {}) };
  let body = undefined;
  if (options.body !== undefined) {
    if (typeof options.body === 'string') {
      body = options.body;
    } else {
      body = JSON.stringify(options.body);
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
    }
  }
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body,
    signal: AbortSignal.timeout(timeoutMs)
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

async function main() {
  const { entryFileUrl, hookKind, targetKey, payload, contextData } = workerData;
  const logs = [];
  const ctx = {
    pluginId: contextData.pluginId,
    pluginDir: contextData.pluginDir,
    permissions: Object.freeze([...(contextData.permissions || [])]),
    config: Object.freeze({ ...(contextData.config || {}) }),
    task: contextData.task || null,
    logger: {
      info: (msg) => logs.push({ level: 'info', msg: String(msg) }),
      warn: (msg) => logs.push({ level: 'warn', msg: String(msg) }),
      error: (msg) => logs.push({ level: 'error', msg: String(msg) })
    },
    http: {
      async requestText(url, options) {
        const res = await checkedRequest(url, options, contextData.permissions || []);
        return { status: res.status, text: res.text };
      },
      async requestJson(url, options) {
        const res = await checkedRequest(url, options, contextData.permissions || []);
        if (!res.ok) {
          throw new Error(\`HTTP \${res.status}: \${res.text.slice(0, 240)}\`);
        }
        return res.text ? JSON.parse(res.text) : {};
      }
    }
  };

  const mod = await import(entryFileUrl);
  const plugin = mod.default || mod;

  let result = null;
  if (hookKind === 'activate') {
    if (typeof plugin.onActivate === 'function') {
      await plugin.onActivate(ctx);
    }
    result = { activated: true };
  } else if (hookKind === 'pullTasks') {
    const sources = plugin.taskSources || {};
    const handler = sources[targetKey] || sources.default || Object.values(sources)[0];
    if (!handler || typeof handler.pullTasks !== 'function') {
      throw new Error(\`Plugin "\${contextData.pluginId}" does not export taskSources["\${targetKey}"].pullTasks\`);
    }
    result = await handler.pullTasks(ctx);
  } else if (hookKind === 'taskStatusChanged') {
    const sources = plugin.taskSources || {};
    for (const handler of Object.values(sources)) {
      if (handler && typeof handler.onTaskStatusChanged === 'function') {
        await handler.onTaskStatusChanged(payload, ctx);
      }
    }
    result = { ok: true };
  } else if (hookKind === 'mcpTool') {
    const fn = plugin.mcpTools?.[targetKey];
    if (typeof fn !== 'function') {
      throw new Error(\`Plugin "\${contextData.pluginId}" does not export mcpTools["\${targetKey}"]\`);
    }
    result = await fn(payload || {}, ctx);
  } else if (hookKind === 'workflowNode') {
    const fn = plugin.workflowNodes?.[targetKey];
    if (typeof fn !== 'function') {
      throw new Error(\`Plugin "\${contextData.pluginId}" does not export workflowNodes["\${targetKey}"]\`);
    }
    result = await fn(payload || {}, ctx);
  } else {
    throw new Error(\`Unknown plugin hookKind: \${hookKind}\`);
  }

  parentPort.postMessage({ ok: true, result, logs });
}

main().catch((err) => {
  parentPort.postMessage({
    ok: false,
    error: err instanceof Error ? err.message : String(err)
  });
});
`;

function buildBundledPluginSource(entry: MarketplacePluginEntry): {
  manifest: PhasorPluginManifest;
  mainJs?: string;
  skillMd?: { slug: string; content: string };
  uiHtml?: string;
} {
  const baseManifest: PhasorPluginManifest = {
    id: entry.id,
    name: entry.name,
    version: entry.version,
    description: entry.description,
    author: entry.author,
    repository: entry.repo,
    license: 'GPL-3.0-or-later',
    categories: entry.categories,
    minPhasorVersion: entry.minPhasorVersion,
    permissions: entry.permissions,
    configSchema: entry.configSchema,
    main: './index.mjs',
    contributes: {
      taskSources: [],
      mcpTools: [],
      mcpServers: [],
      skills: [],
      specialists: [],
      slashCommands: [],
      acpAgents: [],
      workflowNodes: [],
      browserRecipes: [],
      uiPanels: [],
      themes: []
    }
  };

  switch (entry.id) {
    case 'com.phasor.github-issues':
      baseManifest.contributes.taskSources = [{ id: 'github', supportsTwoWaySync: false }];
      baseManifest.contributes.mcpTools = [
        {
          name: 'github_list_repo_issues',
          description: 'Fetch open GitHub issues from the repository configured in the GitHub Issues plugin.',
          inputSchema: {
            type: 'object',
            properties: {
              limit: { type: 'number', description: 'Max issues to fetch (1-30)' }
            }
          }
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  taskSources: {
    github: {
      async pullTasks(ctx) {
        const repo = (ctx.config.repo || '').trim();
        if (!repo) throw new Error('请在插件配置中填写 GitHub 仓库 (owner/repo)');
        const labels = (ctx.config.labels || '').trim();
        const qs = new URLSearchParams({ state: 'open', per_page: '15' });
        if (labels) qs.set('labels', labels);
        const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Phasor-Plugin' };
        if (ctx.config.token) headers.Authorization = \`Bearer \${ctx.config.token}\`;
        const issues = await ctx.http.requestJson(\`https://api.github.com/repos/\${repo}/issues?\${qs}\`, { headers });
        return (Array.isArray(issues) ? issues : [])
          .filter((it) => !it.pull_request)
          .map((it) => ({
            externalId: String(it.number),
            title: \`[GH #\${it.number}] \${it.title}\`,
            description: String(it.body || '').slice(0, 2000)
          }));
      }
    }
  },
  mcpTools: {
    async github_list_repo_issues(args, ctx) {
      const repo = (ctx.config.repo || '').trim();
      if (!repo) return { error: 'Repository (owner/repo) is not configured in com.phasor.github-issues' };
      const limit = Math.min(Math.max(Number(args.limit || 10), 1), 30);
      const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'Phasor-Plugin' };
      if (ctx.config.token) headers.Authorization = \`Bearer \${ctx.config.token}\`;
      const issues = await ctx.http.requestJson(\`https://api.github.com/repos/\${repo}/issues?state=open&per_page=\${limit}\`, { headers });
      return (Array.isArray(issues) ? issues : [])
        .filter((it) => !it.pull_request)
        .map((it) => ({ number: it.number, title: it.title, url: it.html_url, state: it.state }));
    }
  }
};\n`
      };

    case 'com.phasor.linear-sync':
      baseManifest.contributes.taskSources = [{ id: 'linear', supportsTwoWaySync: false }];
      baseManifest.contributes.mcpTools = [
        {
          name: 'linear_list_team_issues',
          description: 'Query active Linear issues for the configured Team Key.',
          inputSchema: { type: 'object', properties: {} }
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `const QUERY = \`query($team: String!) {
  issues(filter: { team: { key: { eq: $team } }, state: { type: { nin: ["completed", "canceled"] } } }, first: 15) {
    nodes { identifier title description priorityLabel url }
  }
}\`;

export default {
  taskSources: {
    linear: {
      async pullTasks(ctx) {
        const team = (ctx.config.team || '').trim();
        const token = (ctx.config.token || '').trim();
        if (!team || !token) throw new Error('请在插件配置中填写 Linear Team Key 与 API Key');
        const res = await ctx.http.requestJson('https://api.linear.app/graphql', {
          method: 'POST',
          headers: { Authorization: token },
          body: { query: QUERY, variables: { team } }
        });
        const nodes = res?.data?.issues?.nodes || [];
        return nodes.map((n) => ({
          externalId: n.identifier,
          title: \`[\${n.identifier}] \${n.title}\`,
          description: String(n.description || n.url || '').slice(0, 2000)
        }));
      }
    }
  },
  mcpTools: {
    async linear_list_team_issues(_args, ctx) {
      const team = (ctx.config.team || '').trim();
      const token = (ctx.config.token || '').trim();
      if (!team || !token) return { error: 'Linear Team Key or API Key not configured' };
      const res = await ctx.http.requestJson('https://api.linear.app/graphql', {
        method: 'POST',
        headers: { Authorization: token },
        body: { query: QUERY, variables: { team } }
      });
      return res?.data?.issues?.nodes || [];
    }
  }
};\n`
      };

    case 'com.phasor.jira-jql':
      baseManifest.contributes.taskSources = [{ id: 'jira', supportsTwoWaySync: false }];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  taskSources: {
    jira: {
      async pullTasks(ctx) {
        const base = (ctx.config.endpoint || '').trim().replace(/\\/+$/, '');
        const token = (ctx.config.token || '').trim();
        if (!base || !token) throw new Error('请在插件配置中填写 Jira 地址与 API Token');
        const jql = (ctx.config.jql || 'order by updated DESC').trim();
        const email = (ctx.config.email || '').trim();
        const auth = email
          ? 'Basic ' + Buffer.from(\`\${email}:\${token}\`).toString('base64')
          : \`Bearer \${token}\`;
        const qs = new URLSearchParams({ jql, maxResults: '15', fields: 'summary,description,status' });
        const data = await ctx.http.requestJson(\`\${base}/rest/api/2/search?\${qs}\`, {
          headers: { Authorization: auth, Accept: 'application/json' }
        });
        return (data?.issues || []).map((it) => ({
          externalId: it.key,
          title: \`[Jira \${it.key}] \${it.fields?.summary || it.key}\`,
          description: typeof it.fields?.description === 'string' ? it.fields.description.slice(0, 2000) : ''
        }));
      }
    }
  }
};\n`
      };

    case 'com.phasor.gitlab-issues':
      baseManifest.contributes.taskSources = [{ id: 'gitlab', supportsTwoWaySync: false }];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  taskSources: {
    gitlab: {
      async pullTasks(ctx) {
        const base = (ctx.config.endpoint || 'https://gitlab.com').trim().replace(/\\/+$/, '');
        const project = (ctx.config.project || '').trim();
        if (!project) throw new Error('请在插件配置中填写 GitLab 项目路径或 ID');
        const headers = {};
        if (ctx.config.token) headers['PRIVATE-TOKEN'] = ctx.config.token.trim();
        const list = await ctx.http.requestJson(
          \`\${base}/api/v4/projects/\${encodeURIComponent(project)}/issues?state=opened&per_page=15\`,
          { headers }
        );
        return (Array.isArray(list) ? list : []).map((it) => ({
          externalId: String(it.iid),
          title: \`[GL #\${it.iid}] \${it.title}\`,
          description: String(it.description || '').slice(0, 2000)
        }));
      }
    }
  }
};\n`
      };

    case 'com.phasor.feishu-meego':
      baseManifest.contributes.taskSources = [{ id: 'feishu-meego', supportsTwoWaySync: false }];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  taskSources: {
    'feishu-meego': {
      async pullTasks(ctx) {
        const base = (ctx.config.endpoint || 'https://project.feishu.cn').trim().replace(/\\/+$/, '');
        const space = (ctx.config.space || '').trim();
        const token = (ctx.config.token || '').trim();
        const typeKey = (ctx.config.workItemType || 'story').trim();
        if (!space || !token) throw new Error('请填写飞书项目空间 Key 与访问 Token');
        const res = await ctx.http.requestJson(
          \`\${base}/open_api/\${encodeURIComponent(space)}/work_item/\${encodeURIComponent(typeKey)}/query\`,
          {
            method: 'POST',
            headers: { 'X-Plugin-Token': token },
            body: { page_num: 1, page_size: 15 }
          }
        );
        const items = res?.data || [];
        return (Array.isArray(items) ? items : []).map((it) => ({
          externalId: String(it.id),
          title: \`[Meego #\${it.id}] \${it.name || 'Work Item'}\`,
          description: String(it.description || '').slice(0, 2000)
        }));
      }
    }
  }
};\n`
      };

    case 'com.phasor.zentao-sync':
      baseManifest.contributes.taskSources = [{ id: 'zentao', supportsTwoWaySync: false }];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  taskSources: {
    zentao: {
      async pullTasks(ctx) {
        const base = (ctx.config.endpoint || '').trim().replace(/\\/+$/, '');
        const project = (ctx.config.project || '').trim();
        const token = (ctx.config.token || '').trim();
        if (!base || !project || !token) throw new Error('请填写禅道地址、项目 ID 与 Token');
        const res = await ctx.http.requestJson(
          \`\${base}/api.php/v1/projects/\${encodeURIComponent(project)}/tasks?limit=15\`,
          { headers: { Token: token } }
        );
        const tasks = res?.tasks || [];
        return (Array.isArray(tasks) ? tasks : []).map((t) => ({
          externalId: String(t.id),
          title: \`[禅道 #\${t.id}] \${t.name}\`,
          description: String(t.desc || '').replace(/<[^>]+>/g, '').slice(0, 2000)
        }));
      }
    }
  }
};\n`
      };

    case 'com.phasor.tapd-sync':
      baseManifest.contributes.taskSources = [{ id: 'tapd', supportsTwoWaySync: false }];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  taskSources: {
    tapd: {
      async pullTasks(ctx) {
        const wsId = (ctx.config.workspaceId || '').trim();
        const token = (ctx.config.token || '').trim();
        if (!wsId || !token) throw new Error('请填写 TAPD Workspace ID 与访问令牌');
        const auth = ctx.config.apiUser
          ? 'Basic ' + Buffer.from(\`\${ctx.config.apiUser.trim()}:\${token}\`).toString('base64')
          : \`Bearer \${token}\`;
        const res = await ctx.http.requestJson(
          \`https://api.tapd.cn/stories?workspace_id=\${encodeURIComponent(wsId)}&limit=15\`,
          { headers: { Authorization: auth } }
        );
        const rows = res?.data || [];
        return (Array.isArray(rows) ? rows : []).map((row) => {
          const s = row.Story || row;
          return {
            externalId: String(s.id || ''),
            title: \`[TAPD #\${s.id}] \${s.name || 'Story'}\`,
            description: String(s.description || '').replace(/<[^>]+>/g, '').slice(0, 2000)
          };
        });
      }
    }
  }
};\n`
      };

    default:
      // com.phasor.architecture-radar
      baseManifest.contributes.skills = ['./skills/arch-radar/SKILL.md'];
      baseManifest.contributes.specialists = [
        {
          handle: 'arch-guard',
          name: { zh: '架构解耦守卫', en: 'Architecture Guard' },
          description: { zh: '检查模块边界、循环依赖与巨石文件耦合', en: 'Audits module coupling, boundaries, and oversized monoliths' },
          systemPrompt:
            'You are @arch-guard, a strict software architecture reviewer focusing on low coupling, clean domain boundaries, and modular file sizes (<800 lines).',
          preferredAgentId: null
        }
      ];
      baseManifest.contributes.mcpTools = [
        {
          name: 'arch_radar_budget',
          description: 'Return the active architectural file-size & coupling budget configured for this workspace.',
          inputSchema: { type: 'object', properties: {} }
        }
      ];
      baseManifest.contributes.uiPanels = [
        {
          id: 'arch-radar',
          slot: 'inspector.tab',
          title: { zh: '架构雷达', en: 'Arch Radar' },
          entry: './ui/index.html'
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  mcpTools: {
    async arch_radar_budget(_args, ctx) {
      return {
        maxFileLinesBudget: Number(ctx.config.maxFileLinesBudget || 800),
        taskRepoPath: ctx.task?.repoPath || null,
        recommendation: 'Split service/UI modules exceeding maxFileLinesBudget into cohesive domain slices.'
      };
    }
  }
};\n`,
        skillMd: {
          slug: 'arch-radar',
          content: `---
name: arch-radar
description: Workspace architecture decoupling and module boundary audit checklist contributed by Architecture Radar plugin.
---

# Architecture Radar Checklist
1. Keep domain contracts in protocol schemas without leaking CLI/UI specifics.
2. Split files exceeding the configured line budget into cohesive domain modules.
3. Call \`arch_radar_budget\` to inspect the active workspace threshold.
`
        },
        uiHtml: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Architecture Radar</title>
  <style>
    body { margin: 0; padding: 16px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: #F5F6F8; color: #0F172A; }
    .card { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 16px; padding: 14px 16px; margin-bottom: 12px; }
    .badge { display: inline-block; background: #E0F2FE; color: #0369A1; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
    h3 { margin: 6px 0 4px; font-size: 14px; }
    p { margin: 0; font-size: 12px; color: #475569; line-height: 1.5; }
    button { margin-top: 10px; background: #0F172A; color: #FFF; border: 0; border-radius: 10px; padding: 7px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">Sandboxed Plugin UI Slot · inspector.tab</span>
    <h3>架构解耦雷达 (Architecture Radar)</h3>
    <p id="task-info">插件沙盒面板已就绪，可通过 @arch-guard 在对话中发起模块耦合度审查。</p>
    <button id="insert-btn">在输入框填入 @arch-guard 审查指令</button>
  </div>
  <script>
    window.addEventListener('message', (e) => {
      if (e.data && e.data.type === 'phasor:context' && e.data.task) {
        document.getElementById('task-info').textContent =
          '当前会话：' + e.data.task.title + ' (' + (e.data.task.branchName || 'workspace') + ')';
      }
    });
    document.getElementById('insert-btn').addEventListener('click', () => {
      window.parent.postMessage({
        type: 'phasor-plugin:insert-prompt',
        prompt: '@arch-guard 请结合 arch_radar_budget 审查当前改动的耦合度、模块边界与单文件行数预算。'
      }, '*');
    });
    window.parent.postMessage({ type: 'phasor-plugin:ready' }, '*');
  </script>
</body>
</html>`
      };
  }
}

export class PluginManager {
  private readonly dataDir: string;
  private readonly globalPluginsDir: string;
  private readonly registryCacheFile: string;
  private readonly bundledRegistryPath: string | null;
  private readonly getPluginStates: () => Record<string, StoredPluginState>;
  private readonly savePluginStates: (next: Record<string, StoredPluginState>) => void;
  private readonly getWorkspaceDirs: () => string[];
  private readonly getTaskSummary: (taskId?: string) => {
    id: string;
    title: string;
    status: string;
    repoPath: string;
    worktreePath: string;
  } | null;
  private readonly onChanged: (pluginId?: string) => void;
  private readonly onLog: (level: 'info' | 'warn' | 'error', message: string) => void;

  private discovered = new Map<string, DiscoveredPluginOnDisk>();
  private runtimeErrors = new Map<string, string>();
  private cachedRegistry: MarketplaceRegistry | null = null;
  private watcher: fs.FSWatcher | null = null;
  private watchDebounce: ReturnType<typeof setTimeout> | null = null;

  constructor(opts: {
    dataDir: string;
    getPluginStates: () => Record<string, StoredPluginState>;
    savePluginStates: (next: Record<string, StoredPluginState>) => void;
    getWorkspaceDirs: () => string[];
    getTaskSummary: (taskId?: string) => {
      id: string;
      title: string;
      status: string;
      repoPath: string;
      worktreePath: string;
    } | null;
    onChanged: (pluginId?: string) => void;
    onLog: (level: 'info' | 'warn' | 'error', message: string) => void;
  }) {
    this.dataDir = opts.dataDir;
    this.globalPluginsDir = path.join(opts.dataDir, 'plugins');
    this.registryCacheFile = path.join(opts.dataDir, 'marketplace-cache.json');
    this.getPluginStates = opts.getPluginStates;
    this.savePluginStates = opts.savePluginStates;
    this.getWorkspaceDirs = opts.getWorkspaceDirs;
    this.getTaskSummary = opts.getTaskSummary;
    this.onChanged = opts.onChanged;
    this.onLog = opts.onLog;
    this.bundledRegistryPath = this.resolveBundledRegistryPath();

    fs.mkdirSync(this.globalPluginsDir, { recursive: true });
    this.reloadFromDisk();
    this.startDevWatcher();
  }

  private resolveBundledRegistryPath(): string | null {
    const currentDir =
      typeof __dirname === 'string'
        ? __dirname
        : import.meta.url
          ? path.dirname(fileURLToPath(import.meta.url))
          : process.cwd();
    const candidates = [
      path.resolve(process.cwd(), 'marketplace', 'registry.json'),
      path.resolve(currentDir, '../marketplace/registry.json'),
      path.resolve(currentDir, '../../marketplace/registry.json'),
      path.resolve(currentDir, '../../../marketplace/registry.json'),
      path.resolve(currentDir, '../../../../marketplace/registry.json')
    ];
    for (const file of candidates) {
      if (fs.existsSync(file)) return file;
    }
    return null;
  }

  private startDevWatcher(): void {
    try {
      this.watcher = fs.watch(this.globalPluginsDir, { persistent: false }, () => {
        if (this.watchDebounce) clearTimeout(this.watchDebounce);
        this.watchDebounce = setTimeout(() => {
          this.watchDebounce = null;
          this.reloadFromDisk();
          this.onChanged();
        }, 260);
      });
    } catch {
      // Directory watching is best-effort across platforms
    }
  }

  dispose(): void {
    if (this.watchDebounce) clearTimeout(this.watchDebounce);
    try {
      this.watcher?.close();
    } catch {
      // Ignore
    }
    this.watcher = null;
  }

  getGlobalPluginsDir(): string {
    return this.globalPluginsDir;
  }

  reloadFromDisk(): void {
    const next = new Map<string, DiscoveredPluginOnDisk>();
    const states = this.getPluginStates();

    const scanRoot = (rootDir: string, defaultSource: 'local-global' | 'local-workspace') => {
      if (!fs.existsSync(rootDir)) return;
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(rootDir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
        const dirPath = path.join(rootDir, entry.name);
        const manifestFile = path.join(dirPath, 'phasor-plugin.json');
        if (!fs.existsSync(manifestFile)) continue;
        try {
          const raw = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
          const manifest = PhasorPluginManifestSchema.parse(raw);
          let iconSvg: string | null = null;
          if (manifest.icon) {
            const iconPath = this.resolveSafeInside(dirPath, manifest.icon);
            if (iconPath && iconPath.toLowerCase().endsWith('.svg') && fs.existsSync(iconPath)) {
              iconSvg = sanitizeSvg(fs.readFileSync(iconPath, 'utf8'));
            }
          }
          const savedSource = states[manifest.id]?.source;
          const effectiveSource =
            defaultSource === 'local-workspace'
              ? 'local-workspace'
              : savedSource === 'marketplace' || savedSource === 'git-url'
                ? savedSource
                : 'local-global';
          next.set(manifest.id, {
            manifest,
            installDir: dirPath,
            source: effectiveSource,
            iconSvg
          });
          this.runtimeErrors.delete(manifest.id);
        } catch (err) {
          this.onLog(
            'warn',
            `Invalid phasor-plugin.json in ${dirPath}: ${err instanceof Error ? err.message : String(err)}`
          );
        }
      }
    };

    // Workspace plugins first so explicit global installations take precedence on ID collision
    for (const repoDir of this.getWorkspaceDirs()) {
      if (repoDir.trim()) {
        scanRoot(path.join(repoDir.trim(), '.phasor', 'plugins'), 'local-workspace');
      }
    }
    scanRoot(this.globalPluginsDir, 'local-global');
    this.discovered = next;
  }

  getBundledOrCachedRegistry(): MarketplaceRegistry {
    if (this.cachedRegistry) return this.cachedRegistry;
    if (fs.existsSync(this.registryCacheFile)) {
      try {
        const parsed = MarketplaceRegistrySchema.parse(
          JSON.parse(fs.readFileSync(this.registryCacheFile, 'utf8'))
        );
        this.cachedRegistry = parsed;
        return parsed;
      } catch {
        // Fall back to bundled registry
      }
    }
    if (this.bundledRegistryPath && fs.existsSync(this.bundledRegistryPath)) {
      try {
        const parsed = MarketplaceRegistrySchema.parse(
          JSON.parse(fs.readFileSync(this.bundledRegistryPath, 'utf8'))
        );
        this.cachedRegistry = parsed;
        return parsed;
      } catch {
        // Ignore
      }
    }
    return EMBEDDED_FALLBACK_REGISTRY;
  }

  async fetchMarketplaceRegistry(refreshRemote = false): Promise<MarketplaceRegistry> {
    if (!refreshRemote) {
      return this.getBundledOrCachedRegistry();
    }
    try {
      const res = await fetch(REMOTE_REGISTRY_URL, {
        headers: { Accept: 'application/json', 'User-Agent': 'Phasor-Plugin-Marketplace' },
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) {
        const raw = await res.json();
        const validated = MarketplaceRegistrySchema.parse(raw);
        this.cachedRegistry = validated;
        fs.writeFileSync(this.registryCacheFile, JSON.stringify(validated, null, 2), 'utf8');
        return validated;
      }
    } catch {
      // Offline or GitHub unreachable — gracefully return bundled/cached catalog
    }
    return this.getBundledOrCachedRegistry();
  }

  listInstalledPlugins(sanitizeSecrets = true): RuntimePluginInfo[] {
    const states = this.getPluginStates();
    const registry = this.getBundledOrCachedRegistry();
    const registryMap = new Map(registry.plugins.map((p) => [p.id, p]));
    const list: RuntimePluginInfo[] = [];

    for (const [id, item] of this.discovered.entries()) {
      const st = states[id];
      const regEntry = registryMap.get(id);
      // Local global plugins authored by the user are trusted by default; workspace plugins inside cloned repos require explicit trust
      const defaultTrusted = item.source !== 'local-workspace';
      const trusted = st?.trusted ?? defaultTrusted;
      const enabled = st?.enabled ?? true;
      const rawCfg = st?.config ?? {};
      const secretKeys = new Set(
        item.manifest.configSchema.filter((f) => f.type === 'secret').map((f) => f.key)
      );
      const outCfg: Record<string, string> = {};
      const secretKeysConfigured: string[] = [];

      for (const field of item.manifest.configSchema) {
        const val = rawCfg[field.key] ?? field.defaultValue ?? '';
        if (secretKeys.has(field.key) || /token|key|secret|password/i.test(field.key)) {
          if (val) secretKeysConfigured.push(field.key);
          outCfg[field.key] = sanitizeSecrets ? (val ? '••••••••' : '') : val;
        } else {
          outCfg[field.key] = val;
        }
      }
      for (const [k, v] of Object.entries(rawCfg)) {
        if (k in outCfg) continue;
        if (/token|key|secret|password/i.test(k)) {
          if (v) secretKeysConfigured.push(k);
          outCfg[k] = sanitizeSecrets ? (v ? '••••••••' : '') : v;
        } else {
          outCfg[k] = v;
        }
      }

      const lastErr = this.runtimeErrors.get(id) ?? null;
      const status: RuntimePluginInfo['status'] = !trusted
        ? 'untrusted'
        : !enabled
          ? 'disabled'
          : lastErr
            ? 'error'
            : 'active';

      const updateAvailableVersion =
        regEntry && compareSemVer(regEntry.version, item.manifest.version) > 0
          ? regEntry.version
          : null;

      list.push({
        id,
        manifest: item.manifest,
        source: item.source,
        installDir: item.installDir,
        enabled,
        trusted,
        verified: Boolean(regEntry?.verified),
        status,
        lastError: lastErr,
        config: outCfg,
        secretKeysConfigured,
        iconSvg: item.iconSvg ?? sanitizeSvg(regEntry?.iconSvg) ?? null,
        lastSyncedAt: st?.lastSyncedAt ?? null,
        syncedCount: st?.syncedCount ?? 0,
        updateAvailableVersion
      });
    }

    return list.sort((a, b) => a.id.localeCompare(b.id));
  }

  private isPluginActive(id: string): boolean {
    const disk = this.discovered.get(id);
    if (!disk) return false;
    const st = this.getPluginStates()[id];
    const trusted = st?.trusted ?? (disk.source !== 'local-workspace');
    const enabled = st?.enabled ?? true;
    return trusted && enabled;
  }

  private getResolvedConfig(id: string): Record<string, string> {
    const disk = this.discovered.get(id);
    const saved = this.getPluginStates()[id]?.config ?? {};
    const merged: Record<string, string> = {};
    for (const field of disk?.manifest.configSchema ?? []) {
      if (field.defaultValue) merged[field.key] = field.defaultValue;
    }
    for (const [k, v] of Object.entries(saved)) {
      if (v !== undefined) merged[k] = v;
    }
    return merged;
  }

  updatePluginState(id: string, patch: UpdatePluginStateInput): RuntimePluginInfo {
    const disk = this.discovered.get(id);
    if (!disk) {
      throw new Error(`Plugin "${id}" is not installed`);
    }
    const all = { ...this.getPluginStates() };
    const prev = all[id] ?? {
      id,
      enabled: true,
      trusted: disk.source !== 'local-workspace',
      source: disk.source,
      installedVersion: disk.manifest.version,
      repoUrl: disk.manifest.repository ?? '',
      commitSha: null,
      sha256: null,
      config: {},
      lastSyncedAt: null,
      syncedCount: 0
    };

    let nextConfig = { ...prev.config };
    if (patch.config) {
      nextConfig = {};
      for (const [k, v] of Object.entries(patch.config)) {
        nextConfig[k] = v === '••••••••' ? (prev.config[k] ?? '') : v;
      }
    }

    all[id] = {
      ...prev,
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.trusted !== undefined ? { trusted: patch.trusted } : {}),
      config: nextConfig
    };
    this.savePluginStates(all);
    this.runtimeErrors.delete(id);
    this.onChanged(id);
    const updated = this.listInstalledPlugins(true).find((p) => p.id === id);
    if (!updated) throw new Error(`Failed to reload plugin "${id}"`);
    return updated;
  }

  uninstallPlugin(id: string): boolean {
    const disk = this.discovered.get(id);
    if (!disk) return false;
    // Only delete files inside ~/.phasor/plugins; for workspace plugins just disable & remove state
    const rel = path.relative(this.globalPluginsDir, disk.installDir);
    if (rel && !rel.startsWith('..') && !path.isAbsolute(rel) && fs.existsSync(disk.installDir)) {
      fs.rmSync(disk.installDir, { recursive: true, force: true });
    }
    const all = { ...this.getPluginStates() };
    delete all[id];
    this.savePluginStates(all);
    this.reloadFromDisk();
    this.onChanged(id);
    return true;
  }

  scaffoldLocalPlugin(input: ScaffoldPluginInput): RuntimePluginInfo {
    const baseRoot =
      input.scope === 'workspace' && input.workspacePath?.trim()
        ? path.join(path.resolve(input.workspacePath.trim()), '.phasor', 'plugins')
        : this.globalPluginsDir;

    const targetDir = path.join(baseRoot, input.id);
    if (fs.existsSync(targetDir)) {
      throw new Error(`Plugin directory already exists: ${targetDir}`);
    }
    fs.mkdirSync(targetDir, { recursive: true });

    const shortSlug = input.id.split('.').pop()!.replace(/[^a-z0-9_-]/g, '-');
    const toolName = `${shortSlug.replace(/-/g, '_')}_hello`;
    const desc = input.description.trim() || `${input.name.trim()} custom Phasor plugin`;

    const manifest: PhasorPluginManifest = {
      id: input.id,
      name: { zh: input.name.trim(), en: input.name.trim() },
      version: '0.1.0',
      description: { zh: desc, en: desc },
      author: { name: input.authorName.trim() || 'Local Developer' },
      license: 'MIT',
      categories:
        input.template === 'task-source'
          ? ['task-source']
          : input.template === 'skill-pack'
            ? ['skills']
            : input.template === 'ui-inspector'
              ? ['ui-panel']
              : input.template === 'full-featured'
                ? ['task-source', 'mcp-tools', 'skills', 'ui-panel']
                : ['mcp-tools'],
      minPhasorVersion: '4.1.0',
      permissions:
        input.template === 'task-source' || input.template === 'full-featured'
          ? ['tasks:read', 'tasks:write', 'secrets:plugin', 'ui:panel']
          : input.template === 'ui-inspector'
            ? ['tasks:read', 'ui:panel']
            : ['tasks:read'],
      configSchema: [
        {
          key: 'endpoint',
          type: 'string',
          label: { zh: '服务地址（可选）', en: 'Endpoint URL (optional)' },
          placeholder: 'https://api.example.com',
          required: false,
          defaultValue: '',
          options: []
        },
        {
          key: 'apiKey',
          type: 'secret',
          label: { zh: 'API 密钥（加密存储）', en: 'API Key (encrypted)' },
          placeholder: 'sk-...',
          required: false,
          defaultValue: '',
          options: []
        }
      ],
      ...(input.template !== 'skill-pack' ? { main: './index.mjs' } : {}),
      contributes: {
        taskSources:
          input.template === 'task-source' || input.template === 'full-featured'
            ? [{ id: shortSlug, supportsTwoWaySync: false }]
            : [],
        mcpTools:
          input.template === 'mcp-tools' || input.template === 'full-featured'
            ? [
                {
                  name: toolName,
                  description: `Custom MCP tool contributed by ${input.name.trim()}`,
                  inputSchema: {
                    type: 'object',
                    properties: {
                      query: { type: 'string', description: 'Input parameter' }
                    }
                  }
                }
              ]
            : [],
        mcpServers: [],
        skills:
          input.template === 'skill-pack' || input.template === 'full-featured'
            ? [`./skills/${shortSlug}/SKILL.md`]
            : [],
        specialists:
          input.template === 'skill-pack' || input.template === 'full-featured'
            ? [
                {
                  handle: shortSlug,
                  name: { zh: input.name.trim(), en: input.name.trim() },
                  description: { zh: desc, en: desc },
                  systemPrompt: `You are @${shortSlug}, a domain specialist provided by plugin ${input.id}.`,
                  preferredAgentId: null
                }
              ]
            : [],
        slashCommands: [],
        acpAgents: [],
        workflowNodes: [],
        browserRecipes: [],
        uiPanels:
          input.template === 'ui-inspector' || input.template === 'full-featured'
            ? [
                {
                  id: `${shortSlug}-panel`,
                  slot: 'inspector.tab',
                  title: { zh: input.name.trim().slice(0, 12), en: input.name.trim().slice(0, 14) },
                  entry: './ui/index.html'
                }
              ]
            : [],
        themes: []
      }
    };

    fs.writeFileSync(
      path.join(targetDir, 'phasor-plugin.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
      'utf8'
    );

    if (manifest.main) {
      const code = `// ${input.name.trim()} (${input.id}) — Edit and save to hot-reload automatically!
export default {
  async onActivate(ctx) {
    ctx.logger.info('Plugin activated: ' + ctx.pluginId);
  },
  taskSources: {
    '${shortSlug}': {
      async pullTasks(ctx) {
        return [
          {
            externalId: 'demo-1',
            title: '[${input.name.trim()}] 示例导入任务',
            description: '编辑 ' + ctx.pluginDir + '/index.mjs 中的 pullTasks 以对接你的真实系统 API。'
          }
        ];
      }
    }
  },
  mcpTools: {
    async ${toolName}(args, ctx) {
      return {
        ok: true,
        pluginId: ctx.pluginId,
        echo: args.query ?? null,
        activeTask: ctx.task?.title ?? null
      };
    }
  }
};
`;
      fs.writeFileSync(path.join(targetDir, 'index.mjs'), code, 'utf8');
    }

    if (manifest.contributes.skills.length > 0) {
      const skillDir = path.join(targetDir, 'skills', shortSlug);
      fs.mkdirSync(skillDir, { recursive: true });
      fs.writeFileSync(
        path.join(skillDir, 'SKILL.md'),
        `---\nname: ${shortSlug}\ndescription: ${desc}\n---\n\n# ${input.name.trim()}\n\nWrite domain instructions and workflows for coding agents here.\n`,
        'utf8'
      );
    }

    if (manifest.contributes.uiPanels.length > 0) {
      const uiDir = path.join(targetDir, 'ui');
      fs.mkdirSync(uiDir, { recursive: true });
      fs.writeFileSync(
        path.join(uiDir, 'index.html'),
        `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { margin: 0; padding: 16px; font-family: system-ui, sans-serif; background: #F5F6F8; color: #0F172A; }
    .box { background: #FFF; border: 1px solid #E2E8F0; border-radius: 14px; padding: 14px; }
    button { margin-top: 8px; background: #0F172A; color: #FFF; border: 0; border-radius: 8px; padding: 6px 12px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="box">
    <h4 style="margin:0 0 6px">${input.name.trim()}</h4>
    <div id="ctx" style="font-size:12px;color:#475569">本地插件面板已挂载（编辑 ui/index.html 实时生效）</div>
    <button onclick="window.parent.postMessage({ type: 'phasor-plugin:insert-prompt', prompt: '请调用 ${toolName} 工具协助当前任务' }, '*')">插入测试指令</button>
  </div>
  <script>
    window.addEventListener('message', (e) => {
      if (e.data?.type === 'phasor:context' && e.data.task) {
        document.getElementById('ctx').textContent = '当前任务：' + e.data.task.title;
      }
    });
    window.parent.postMessage({ type: 'phasor-plugin:ready' }, '*');
  </script>
</body>
</html>`,
        'utf8'
      );
    }

    fs.writeFileSync(
      path.join(targetDir, 'README.md'),
      `# ${input.name.trim()} (\`${input.id}\`)\n\nLocal Phasor plugin located at \`${targetDir}\`.\n\n- Edit \`phasor-plugin.json\` or \`index.mjs\` and save — Phasor hot-reloads automatically.\n- To publish to the official store later, see \`marketplace/CONTRIBUTING.md\`.\n`,
      'utf8'
    );

    const all = { ...this.getPluginStates() };
    all[input.id] = {
      id: input.id,
      enabled: true,
      trusted: true,
      source: input.scope === 'workspace' ? 'local-workspace' : 'local-global',
      installedVersion: '0.1.0',
      repoUrl: '',
      commitSha: null,
      sha256: null,
      config: {},
      lastSyncedAt: null,
      syncedCount: 0
    };
    this.savePluginStates(all);
    this.reloadFromDisk();
    this.onChanged(input.id);

    const created = this.listInstalledPlugins(true).find((p) => p.id === input.id);
    if (!created) throw new Error('Scaffolded plugin failed discovery check');
    return created;
  }

  async installPlugin(input: InstallPluginInput): Promise<RuntimePluginInfo> {
    if (input.marketplaceId) {
      const registry = this.getBundledOrCachedRegistry();
      const entry = registry.plugins.find((p) => p.id === input.marketplaceId);
      if (!entry) {
        throw new Error(`Plugin "${input.marketplaceId}" not found in Marketplace registry`);
      }

      const targetDir = path.join(this.globalPluginsDir, entry.id);
      if (entry.builtinBundled) {
        const bundled = buildBundledPluginSource(entry);
        fs.rmSync(targetDir, { recursive: true, force: true });
        fs.mkdirSync(targetDir, { recursive: true });
        fs.writeFileSync(
          path.join(targetDir, 'phasor-plugin.json'),
          `${JSON.stringify(bundled.manifest, null, 2)}\n`,
          'utf8'
        );
        if (bundled.mainJs) {
          fs.writeFileSync(path.join(targetDir, 'index.mjs'), bundled.mainJs, 'utf8');
        }
        if (bundled.skillMd) {
          const sDir = path.join(targetDir, 'skills', bundled.skillMd.slug);
          fs.mkdirSync(sDir, { recursive: true });
          fs.writeFileSync(path.join(sDir, 'SKILL.md'), bundled.skillMd.content, 'utf8');
        }
        if (bundled.uiHtml) {
          const uDir = path.join(targetDir, 'ui');
          fs.mkdirSync(uDir, { recursive: true });
          fs.writeFileSync(path.join(uDir, 'index.html'), bundled.uiHtml, 'utf8');
        }
      } else {
        if (!entry.archiveUrl || !entry.sha256) {
          throw new Error(`Marketplace entry "${entry.id}" is missing archiveUrl or sha256 digest`);
        }
        await this.downloadAndExtractArchive(entry.archiveUrl, entry.sha256, targetDir, entry.id);
      }

      const all = { ...this.getPluginStates() };
      const prev = all[entry.id];
      all[entry.id] = {
        id: entry.id,
        enabled: true,
        trusted: input.trustPermissions,
        source: 'marketplace',
        installedVersion: entry.version,
        repoUrl: entry.repo,
        commitSha: entry.commitSha,
        sha256: entry.sha256 ?? null,
        config: prev?.config ?? {},
        lastSyncedAt: prev?.lastSyncedAt ?? null,
        syncedCount: prev?.syncedCount ?? 0
      };
      this.savePluginStates(all);
      this.reloadFromDisk();
      this.onChanged(entry.id);
      const installed = this.listInstalledPlugins(true).find((p) => p.id === entry.id);
      if (!installed) throw new Error(`Failed to activate Marketplace plugin "${entry.id}"`);
      return installed;
    }

    if (input.localPath?.trim()) {
      const srcDir = path.resolve(input.localPath.trim());
      const manifestFile = path.join(srcDir, 'phasor-plugin.json');
      if (!fs.existsSync(manifestFile)) {
        throw new Error(`phasor-plugin.json not found in directory: ${srcDir}`);
      }
      const manifest = PhasorPluginManifestSchema.parse(
        JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
      );
      const targetDir = path.join(this.globalPluginsDir, manifest.id);
      if (path.resolve(srcDir) !== path.resolve(targetDir)) {
        fs.rmSync(targetDir, { recursive: true, force: true });
        fs.cpSync(srcDir, targetDir, { recursive: true });
      }
      const all = { ...this.getPluginStates() };
      all[manifest.id] = {
        id: manifest.id,
        enabled: true,
        trusted: input.trustPermissions,
        source: 'local-global',
        installedVersion: manifest.version,
        repoUrl: srcDir,
        commitSha: null,
        sha256: null,
        config: all[manifest.id]?.config ?? {},
        lastSyncedAt: all[manifest.id]?.lastSyncedAt ?? null,
        syncedCount: all[manifest.id]?.syncedCount ?? 0
      };
      this.savePluginStates(all);
      this.reloadFromDisk();
      this.onChanged(manifest.id);
      const installed = this.listInstalledPlugins(true).find((p) => p.id === manifest.id);
      if (!installed) throw new Error(`Failed to load plugin from ${srcDir}`);
      return installed;
    }

    if (input.archiveUrl?.trim()) {
      const tmpTarget = path.join(os.tmpdir(), `phasor-plugin-import-${Date.now()}`);
      try {
        await this.downloadAndExtractArchive(
          input.archiveUrl.trim(),
          input.expectedSha256?.trim() || null,
          tmpTarget
        );
        const manifestFile = path.join(tmpTarget, 'phasor-plugin.json');
        if (!fs.existsSync(manifestFile)) {
          throw new Error('Archive root does not contain phasor-plugin.json');
        }
        const manifest = PhasorPluginManifestSchema.parse(
          JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
        );
        const finalDir = path.join(this.globalPluginsDir, manifest.id);
        fs.rmSync(finalDir, { recursive: true, force: true });
        fs.cpSync(tmpTarget, finalDir, { recursive: true });

        const all = { ...this.getPluginStates() };
        all[manifest.id] = {
          id: manifest.id,
          enabled: true,
          trusted: input.trustPermissions,
          source: 'git-url',
          installedVersion: manifest.version,
          repoUrl: input.archiveUrl.trim(),
          commitSha: null,
          sha256: input.expectedSha256?.trim() || null,
          config: all[manifest.id]?.config ?? {},
          lastSyncedAt: null,
          syncedCount: 0
        };
        this.savePluginStates(all);
        this.reloadFromDisk();
        this.onChanged(manifest.id);
        const installed = this.listInstalledPlugins(true).find((p) => p.id === manifest.id);
        if (!installed) throw new Error(`Failed to activate downloaded plugin "${manifest.id}"`);
        return installed;
      } finally {
        fs.rmSync(tmpTarget, { recursive: true, force: true });
      }
    }

    throw new Error('Provide marketplaceId, localPath, or archiveUrl to install a plugin');
  }

  private async downloadAndExtractArchive(
    url: string,
    expectedSha256: string | null,
    targetDir: string,
    expectedPluginId?: string
  ): Promise<void> {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Phasor-Plugin-Installer' },
      signal: AbortSignal.timeout(25_000)
    });
    if (!res.ok) {
      throw new Error(`Failed to download plugin archive (HTTP ${res.status})`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > 25 * 1024 * 1024) {
      throw new Error('Plugin archive exceeds 25 MB safety limit');
    }
    if (expectedSha256) {
      const actualSha = crypto.createHash('sha256').update(buf).digest('hex');
      if (actualSha.toLowerCase() !== expectedSha256.toLowerCase()) {
        throw new Error(
          `SHA-256 integrity verification failed (expected ${expectedSha256}, got ${actualSha})`
        );
      }
    }

    const tmpZip = path.join(os.tmpdir(), `phasor-pkg-${Date.now()}.zip`);
    const tmpExtract = path.join(os.tmpdir(), `phasor-pkg-ext-${Date.now()}`);
    fs.mkdirSync(tmpExtract, { recursive: true });
    fs.writeFileSync(tmpZip, buf);

    try {
      if (process.platform === 'win32') {
        execFileSync(
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            `Expand-Archive -LiteralPath '${tmpZip.replace(/'/g, "''")}' -DestinationPath '${tmpExtract.replace(/'/g, "''")}' -Force`
          ],
          { windowsHide: true, timeout: 15_000 }
        );
      } else {
        execFileSync('unzip', ['-oq', tmpZip, '-d', tmpExtract], { timeout: 15_000 });
      }

      let rootDir = tmpExtract;
      if (!fs.existsSync(path.join(rootDir, 'phasor-plugin.json'))) {
        const sub = fs
          .readdirSync(tmpExtract, { withFileTypes: true })
          .filter((d) => d.isDirectory());
        if (sub.length === 1 && fs.existsSync(path.join(tmpExtract, sub[0]!.name, 'phasor-plugin.json'))) {
          rootDir = path.join(tmpExtract, sub[0]!.name);
        }
      }

      const manifestFile = path.join(rootDir, 'phasor-plugin.json');
      const manifest = PhasorPluginManifestSchema.parse(
        JSON.parse(fs.readFileSync(manifestFile, 'utf8'))
      );
      if (expectedPluginId && manifest.id !== expectedPluginId) {
        throw new Error(
          `Archive manifest ID "${manifest.id}" does not match Marketplace ID "${expectedPluginId}"`
        );
      }

      fs.rmSync(targetDir, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(targetDir), { recursive: true });
      fs.cpSync(rootDir, targetDir, { recursive: true });
    } finally {
      fs.rmSync(tmpZip, { force: true });
      fs.rmSync(tmpExtract, { recursive: true, force: true });
    }
  }

  private resolveSafeInside(baseDir: string, relPath: string): string | null {
    const cleanRel = relPath.replace(/^\/+/, '');
    const resolvedBase = path.resolve(baseDir);
    const resolvedTarget = path.resolve(resolvedBase, cleanRel);
    const rel = path.relative(resolvedBase, resolvedTarget);
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
    return resolvedTarget;
  }

  private async runIsolatedWorker<T = unknown>(params: {
    pluginId: string;
    hookKind: 'activate' | 'pullTasks' | 'taskStatusChanged' | 'mcpTool' | 'workflowNode';
    targetKey: string;
    payload?: unknown;
    taskId?: string;
  }): Promise<T> {
    const disk = this.discovered.get(params.pluginId);
    if (!disk) throw new Error(`Plugin "${params.pluginId}" not found`);
    if (!this.isPluginActive(params.pluginId)) {
      throw new Error(`Plugin "${params.pluginId}" is disabled or not trusted`);
    }
    if (!disk.manifest.main) {
      throw new Error(`Plugin "${params.pluginId}" has no executable "main" entry`);
    }
    const entryPath = this.resolveSafeInside(disk.installDir, disk.manifest.main);
    if (!entryPath || !fs.existsSync(entryPath)) {
      throw new Error(`Plugin main file not found: ${disk.manifest.main}`);
    }

    const permissions: PluginPermission[] = disk.manifest.permissions;
    const hasTaskRead = permissions.includes('tasks:read');
    const taskSummary = hasTaskRead ? this.getTaskSummary(params.taskId) : null;

    return new Promise<T>((resolve, reject) => {
      const worker = new Worker(ISOLATED_WORKER_SCRIPT, {
        eval: true,
        workerData: {
          entryFileUrl: pathToFileURL(entryPath).href,
          hookKind: params.hookKind,
          targetKey: params.targetKey,
          payload: params.payload ?? null,
          contextData: {
            pluginId: params.pluginId,
            pluginDir: disk.installDir,
            permissions,
            config: this.getResolvedConfig(params.pluginId),
            task: taskSummary
          }
        }
      });

      let settled = false;
      const finish = (err: Error | null, value?: T) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        void worker.terminate().catch(() => {});
        if (err) {
          this.runtimeErrors.set(params.pluginId, err.message);
          reject(err);
        } else {
          this.runtimeErrors.delete(params.pluginId);
          resolve(value as T);
        }
      };

      const timer = setTimeout(() => {
        finish(new Error(`Plugin "${params.pluginId}" timed out after ${WORKER_TIMEOUT_MS}ms`));
      }, WORKER_TIMEOUT_MS);

      worker.on('message', (msg: {
        ok: boolean;
        result?: T;
        error?: string;
        logs?: Array<{ level: 'info' | 'warn' | 'error'; msg: string }>;
      }) => {
        for (const l of msg.logs ?? []) {
          this.onLog(l.level, `[plugin:${params.pluginId}] ${l.msg}`);
        }
        if (msg.ok) {
          finish(null, msg.result);
        } else {
          finish(new Error(msg.error || 'Plugin execution failed'));
        }
      });
      worker.on('error', (err) => finish(err instanceof Error ? err : new Error(String(err))));
      worker.on('exit', (code) => {
        if (!settled && code !== 0) {
          finish(new Error(`Plugin worker exited unexpectedly with code ${code}`));
        }
      });
    });
  }

  async pullTasksFromPlugin(pluginId: string): Promise<SyncedPluginTaskDraft[]> {
    const disk = this.discovered.get(pluginId);
    if (!disk) throw new Error(`Plugin "${pluginId}" is not installed`);
    if (!disk.manifest.permissions.includes('tasks:write')) {
      throw new Error(`Plugin "${pluginId}" lacks "tasks:write" permission in phasor-plugin.json`);
    }
    const sourceSpec = disk.manifest.contributes.taskSources[0];
    if (!sourceSpec) {
      throw new Error(`Plugin "${pluginId}" does not contribute any taskSources`);
    }
    const items = await this.runIsolatedWorker<SyncedPluginTaskDraft[]>({
      pluginId,
      hookKind: 'pullTasks',
      targetKey: sourceSpec.id
    });
    return (Array.isArray(items) ? items : [])
      .filter((it) => it && typeof it.title === 'string' && it.title.trim().length > 0)
      .map((it) => ({
        externalId: it.externalId,
        title: it.title.trim(),
        description: typeof it.description === 'string' ? it.description : '',
        priority: it.priority,
        preferredAgentId: it.preferredAgentId
      }));
  }

  recordPluginTaskSync(pluginId: string, createdCount: number): void {
    const all = { ...this.getPluginStates() };
    const cur = all[pluginId];
    if (!cur) return;
    all[pluginId] = {
      ...cur,
      lastSyncedAt: new Date().toISOString(),
      syncedCount: (cur.syncedCount ?? 0) + createdCount
    };
    this.savePluginStates(all);
    this.onChanged(pluginId);
  }

  // --- Slot 2: Dynamic MCP Tools & MCP Servers ---

  listDynamicMcpTools(): McpToolDefinition[] {
    const out: McpToolDefinition[] = [];
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      for (const tool of disk.manifest.contributes.mcpTools) {
        out.push({
          name: tool.name,
          description: `[Plugin: ${resolveLocalizedText(disk.manifest.name, 'en')}] ${tool.description}`,
          inputSchema: {
            type: 'object',
            properties: tool.inputSchema.properties ?? {},
            ...(tool.inputSchema.required ? { required: tool.inputSchema.required } : {})
          }
        });
      }
    }
    return out;
  }

  async invokeDynamicMcpTool(
    toolName: string,
    args: Record<string, unknown>,
    taskId?: string
  ): Promise<{ handled: false } | { handled: true; data?: unknown; error?: string }> {
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      const found = disk.manifest.contributes.mcpTools.find((t) => t.name === toolName);
      if (!found) continue;
      try {
        const data = await this.runIsolatedWorker({
          pluginId,
          hookKind: 'mcpTool',
          targetKey: found.name,
          payload: args,
          taskId
        });
        return { handled: true, data };
      } catch (err) {
        return {
          handled: true,
          error: err instanceof Error ? err.message : String(err)
        };
      }
    }
    return { handled: false };
  }

  getActivePluginMcpServers(): CustomMcpServer[] {
    const servers: CustomMcpServer[] = [];
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      for (const srv of disk.manifest.contributes.mcpServers) {
        servers.push({
          id: `plugin:${pluginId}:${srv.name}`,
          name: srv.name,
          transport: srv.transport,
          command: srv.command,
          args: srv.args,
          url: srv.url,
          enabled: true
        });
      }
    }
    return servers;
  }

  // --- Slot 3: Skills, Specialists & Slash Snippets ---

  getActivePluginSkillDirs(): string[] {
    const dirs = new Set<string>();
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      const defaultSkillsRoot = path.join(disk.installDir, 'skills');
      if (fs.existsSync(defaultSkillsRoot)) {
        dirs.add(defaultSkillsRoot);
      }
      for (const rel of disk.manifest.contributes.skills) {
        const target = this.resolveSafeInside(disk.installDir, rel);
        if (!target || !fs.existsSync(target)) continue;
        // discoverLocalSkills expects a parent folder containing <skill-slug>/SKILL.md
        if (path.basename(target).toLowerCase() === 'skill.md') {
          dirs.add(path.dirname(path.dirname(target)));
        } else {
          dirs.add(target);
        }
      }
    }
    return [...dirs];
  }

  getActivePluginSpecialists(): SpecialistPreset[] {
    const list: SpecialistPreset[] = [];
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      for (const sp of disk.manifest.contributes.specialists) {
        let prompt = sp.systemPrompt;
        if (!prompt && sp.promptFile) {
          const file = this.resolveSafeInside(disk.installDir, sp.promptFile);
          if (file && fs.existsSync(file)) {
            prompt = fs.readFileSync(file, 'utf8');
          }
        }
        if (!prompt.trim()) continue;
        list.push({
          id: `plugin:${pluginId}:${sp.handle}`,
          handle: sp.handle,
          nameZh: resolveLocalizedText(sp.name, 'zh'),
          nameEn: resolveLocalizedText(sp.name, 'en'),
          descZh: resolveLocalizedText(sp.description, 'zh') || `Plugin ${pluginId}`,
          descEn: resolveLocalizedText(sp.description, 'en') || `Plugin ${pluginId}`,
          preferredAgentId: sp.preferredAgentId ?? 'antigravity',
          preferredModel: null,
          systemInstruction: prompt.trim()
        });
      }
    }
    return list;
  }

  getActivePluginSnippets(): PromptSnippet[] {
    const out: PromptSnippet[] = [];
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      for (const cmd of disk.manifest.contributes.slashCommands) {
        out.push({
          id: `plugin:${pluginId}:${cmd.name}`,
          trigger: cmd.name,
          title: resolveLocalizedText(cmd.title, 'zh'),
          content: cmd.promptTemplate
        });
      }
    }
    return out;
  }

  // --- Slot 4: Declarative ACP Agent Packs ---

  getActivePluginAcpAgents(): Array<{
    config: CustomAcpAgentConfig;
    iconSvg: string | null;
    accentColor: string | null;
  }> {
    const out: Array<{
      config: CustomAcpAgentConfig;
      iconSvg: string | null;
      accentColor: string | null;
    }> = [];
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      if (!disk.manifest.permissions.includes('process:acp')) continue;
      const cfg = this.getResolvedConfig(pluginId);
      for (const agent of disk.manifest.contributes.acpAgents) {
        const env: Record<string, string> = {};
        for (const [envName, cfgKey] of Object.entries(agent.envFromConfig ?? {})) {
          if (cfg[cfgKey]) env[envName] = cfg[cfgKey]!;
        }
        out.push({
          config: {
            id: agent.id,
            label: agent.label,
            command: agent.command,
            args: agent.args,
            env,
            defaultModel: agent.defaultModel,
            models: [],
            description: resolveLocalizedText(agent.description, 'zh'),
            installCommand: agent.installCommand,
            presetId: `plugin:${pluginId}`,
            enabled: true,
            showInStatusBar: false
          },
          iconSvg: sanitizeSvg(agent.iconSvg) ?? disk.iconSvg,
          accentColor: agent.accentColor ?? null
        });
      }
    }
    return out;
  }

  // --- Slot 6: Sandboxed UI Panels & Theme Tokens ---

  listActiveUiPanels(slot?: PluginUiSlot): ActivePluginUiPanel[] {
    const panels: ActivePluginUiPanel[] = [];
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      if (!disk.manifest.permissions.includes('ui:panel')) continue;
      for (const panel of disk.manifest.contributes.uiPanels) {
        if (slot && panel.slot !== slot) continue;
        const cleanEntry = panel.entry.replace(/^\.?\//, '').replace(/^ui\//, '');
        panels.push({
          pluginId,
          pluginName: toBilingual(disk.manifest.name, pluginId),
          panelId: panel.id,
          slot: panel.slot,
          title: toBilingual(panel.title, panel.id),
          url: `/api/plugins/${encodeURIComponent(pluginId)}/ui/${cleanEntry}`,
          icon: disk.iconSvg
        });
      }
    }
    return panels;
  }

  readPluginUiAsset(
    pluginId: string,
    relAssetPath: string
  ): { content: Buffer; contentType: string } | null {
    const disk = this.discovered.get(pluginId);
    if (!disk || !this.isPluginActive(pluginId)) return null;
    if (!disk.manifest.permissions.includes('ui:panel')) return null;

    const uiRoot = path.join(disk.installDir, 'ui');
    const cleanRel = relAssetPath.replace(/^\/+/, '').replace(/^ui\//, '');
    const target = this.resolveSafeInside(uiRoot, cleanRel);
    if (!target || !fs.existsSync(target) || !fs.statSync(target).isFile()) return null;

    const ext = path.extname(target).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.html': 'text/html; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.mjs': 'application/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.json': 'application/json; charset=utf-8'
    };
    return {
      content: fs.readFileSync(target),
      contentType: mimeMap[ext] ?? 'application/octet-stream'
    };
  }
}
