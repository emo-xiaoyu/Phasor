import type { MarketplacePluginEntry, PhasorPluginManifest } from '@phasor/protocol';
import { buildDevtoolBundledPluginSource } from './builtin-plugins-devtools.js';

export interface BundledPluginSource {
  manifest: PhasorPluginManifest;
  mainJs?: string;
  skillMd?: { slug: string; content: string };
  uiHtml?: string;
}

const SHARED_PANEL_CSS = `
  * { box-sizing: border-box; }
  body { margin: 0; padding: 14px; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", sans-serif; background: #F5F6F8; color: #0F172A; font-size: 12px; line-height: 1.5; }
  .header { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
  .title-wrap { min-width: 0; }
  .badge { display: inline-flex; align-items: center; gap: 5px; background: #E0F2FE; color: #0369A1; font-size: 10.5px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
  h3 { margin: 4px 0 2px; font-size: 14px; font-weight: 700; color: #0F172A; }
  .sub { margin: 0; font-size: 11px; color: #64748B; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .btn { display: inline-flex; align-items: center; gap: 5px; border: 1px solid #BAE6FD; background: #F0F9FF; color: #0369A1; border-radius: 10px; padding: 6px 11px; font-size: 11.5px; font-weight: 600; cursor: pointer; transition: all 140ms ease; white-space: nowrap; }
  .btn:hover { background: #0284C7; border-color: #0284C7; color: #FFFFFF; }
  .btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .btn-primary { background: #0284C7; border-color: #0284C7; color: #FFFFFF; }
  .btn-primary:hover { background: #0369A1; border-color: #0369A1; }
  .btn-xs { padding: 3px 8px; font-size: 10.5px; border-radius: 7px; }
  .card { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 14px; padding: 12px 14px; margin-bottom: 10px; box-shadow: 0 1px 2px rgba(15,23,42,0.03); }
  .card-title { font-size: 12px; font-weight: 700; color: #1E293B; margin: 0 0 8px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px; }
  .kpi { background: #FFFFFF; border: 1px solid #E2E8F0; border-radius: 12px; padding: 9px 10px; }
  .kpi-label { font-size: 10px; color: #64748B; }
  .kpi-val { font-size: 17px; font-weight: 700; color: #0F172A; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; margin-top: 2px; }
  .kpi-val.warn { color: #D97706; }
  .kpi-val.danger { color: #E11D48; }
  .kpi-val.ok { color: #059669; }
  .row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 0; border-bottom: 1px solid #F1F5F9; }
  .row:last-child { border-bottom: 0; padding-bottom: 0; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; }
  .pill { display: inline-flex; align-items: center; padding: 1px 6px; border-radius: 6px; font-size: 10px; font-weight: 600; }
  .pill-sky { background: #E0F2FE; color: #0369A1; }
  .pill-emerald { background: #D1FAE5; color: #047857; }
  .pill-amber { background: #FEF3C7; color: #B45309; }
  .pill-rose { background: #FFE4E6; color: #BE123C; }
  .pill-slate { background: #F1F5F9; color: #475569; }
  .bar-track { height: 6px; border-radius: 999px; background: #F1F5F9; overflow: hidden; margin-top: 4px; }
  .bar-fill { height: 100%; border-radius: 999px; background: #0EA5E9; }
  .bar-fill.over { background: #F43F5E; }
  .empty { text-align: center; padding: 18px 10px; color: #94A3B8; font-size: 11.5px; }
  .err-box { background: #FFF1F2; border: 1px solid #FECDD3; color: #BE123C; border-radius: 10px; padding: 8px 10px; font-size: 11px; margin-bottom: 10px; }
  @media (max-width: 440px) { .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
`;

const SHARED_RPC_HELPER = `
  let rpcSeq = 0;
  const pendingRpc = new Map();
  let currentTask = null;

  function callPluginTool(toolName, args = {}) {
    return new Promise((resolve, reject) => {
      const requestId = 'rpc-' + (++rpcSeq) + '-' + Date.now();
      const timer = setTimeout(() => {
        pendingRpc.delete(requestId);
        reject(new Error('RPC timed out for ' + toolName));
      }, 20000);
      pendingRpc.set(requestId, { resolve, reject, timer });
      window.parent.postMessage({ type: 'phasor-plugin:rpc', requestId, toolName, args }, '*');
    });
  }

  function insertPrompt(prompt) {
    window.parent.postMessage({ type: 'phasor-plugin:insert-prompt', prompt }, '*');
  }

  async function copyPluginText(text) {
    const value = String(text ?? '');
    try {
      window.parent.postMessage({ type: 'phasor-plugin:copy-text', text: value }, '*');
    } catch {}
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = value;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      ta.style.pointerEvents = 'none';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      return true;
    } catch {}
    return true;
  }

  function esc(str) {
    return String(str ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  window.addEventListener('message', (e) => {
    const msg = e.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'phasor:rpc-result' && msg.requestId) {
      const waiter = pendingRpc.get(msg.requestId);
      if (!waiter) return;
      pendingRpc.delete(msg.requestId);
      clearTimeout(waiter.timer);
      if (msg.ok) waiter.resolve(msg.data);
      else waiter.reject(new Error(msg.error || 'Tool invocation failed'));
      return;
    }
    if (msg.type === 'phasor:context') {
      const prevId = currentTask && currentTask.id;
      currentTask = msg.task || null;
      if (typeof window.__onPhasorContext === 'function') {
        window.__onPhasorContext(currentTask, prevId !== (currentTask && currentTask.id));
      }
    }
  });
  window.parent.postMessage({ type: 'phasor-plugin:ready' }, '*');
`;

export function buildBundledPluginSource(entry: MarketplacePluginEntry): BundledPluginSource {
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

  const devtoolBundled = buildDevtoolBundledPluginSource(
    entry,
    baseManifest,
    SHARED_PANEL_CSS,
    SHARED_RPC_HELPER
  );
  if (devtoolBundled) return devtoolBundled;

  switch (entry.id) {
    case 'com.phasor.github-issues':
      baseManifest.contributes.taskSources = [{ id: 'github', supportsTwoWaySync: false }];
      baseManifest.contributes.mcpTools = [
        {
          name: 'github_list_repo_issues',
          description:
            'Fetch open GitHub issues from the repository configured in the GitHub Issues plugin.',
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
        mainJs: `function extractAdfText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (typeof node.text === 'string') return node.text;
  if (Array.isArray(node.content)) {
    return node.content.map(extractAdfText).filter(Boolean).join('\\n');
  }
  return '';
}

export default {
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
        const headers = { Authorization: auth, Accept: 'application/json' };

        let data = null;
        try {
          // Prefer Jira Cloud REST API v3 /search/jql endpoint
          data = await ctx.http.requestJson(\`\${base}/rest/api/3/search/jql\`, {
            method: 'POST',
            headers,
            body: { jql, maxResults: 15, fields: ['summary', 'description', 'status'] }
          });
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (!/HTTP (404|405|410)/.test(msg)) throw err;
          // Graceful fallback for self-hosted Jira Server / Data Center (REST v2)
          const qs = new URLSearchParams({ jql, maxResults: '15', fields: 'summary,description,status' });
          data = await ctx.http.requestJson(\`\${base}/rest/api/2/search?\${qs}\`, { headers });
        }

        return (data?.issues || []).map((it) => ({
          externalId: it.key,
          title: \`[Jira \${it.key}] \${it.fields?.summary || it.key}\`,
          description: extractAdfText(it.fields?.description).slice(0, 2000)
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
        const userKey = (ctx.config.userKey || '').trim();
        const typeKey = (ctx.config.workItemType || 'story').trim();
        if (!space || !token) throw new Error('请填写飞书项目空间 Key 与访问 Token');
        const headers = { 'X-Plugin-Token': token };
        if (userKey) headers['X-User-Key'] = userKey;
        const res = await ctx.http.requestJson(
          \`\${base}/open_api/\${encodeURIComponent(space)}/work_item/\${encodeURIComponent(typeKey)}/query\`,
          {
            method: 'POST',
            headers,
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
        const kind = (ctx.config.itemKind || 'tasks').trim();
        if (!base || !project || !token) throw new Error('请填写禅道地址、项目 ID 与 Token');
        const out = [];
        if (kind === 'tasks' || kind === 'both') {
          const res = await ctx.http.requestJson(
            \`\${base}/api.php/v1/projects/\${encodeURIComponent(project)}/tasks?limit=15\`,
            { headers: { Token: token } }
          );
          for (const t of Array.isArray(res?.tasks) ? res.tasks : []) {
            out.push({
              externalId: 'task-' + String(t.id),
              title: \`[禅道任务 #\${t.id}] \${t.name}\`,
              description: String(t.desc || '').replace(/<[^>]+>/g, '').slice(0, 2000)
            });
          }
        }
        if (kind === 'bugs' || kind === 'both') {
          const res = await ctx.http.requestJson(
            \`\${base}/api.php/v1/products/\${encodeURIComponent(project)}/bugs?limit=15\`,
            { headers: { Token: token } }
          );
          for (const b of Array.isArray(res?.bugs) ? res.bugs : []) {
            out.push({
              externalId: 'bug-' + String(b.id),
              title: \`[禅道 Bug #\${b.id}] \${b.title || b.name}\`,
              description: String(b.steps || b.desc || '').replace(/<[^>]+>/g, '').slice(0, 2000)
            });
          }
        }
        return out;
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
        const kind = (ctx.config.itemKind || 'stories').trim();
        if (!wsId || !token) throw new Error('请填写 TAPD Workspace ID 与访问令牌');
        const auth = ctx.config.apiUser
          ? 'Basic ' + Buffer.from(\`\${ctx.config.apiUser.trim()}:\${token}\`).toString('base64')
          : \`Bearer \${token}\`;
        const out = [];
        if (kind === 'stories' || kind === 'both') {
          const res = await ctx.http.requestJson(
            \`https://api.tapd.cn/stories?workspace_id=\${encodeURIComponent(wsId)}&limit=15\`,
            { headers: { Authorization: auth } }
          );
          for (const row of Array.isArray(res?.data) ? res.data : []) {
            const s = row.Story || row;
            out.push({
              externalId: 'story-' + String(s.id || ''),
              title: \`[TAPD 需求 #\${s.id}] \${s.name || 'Story'}\`,
              description: String(s.description || '').replace(/<[^>]+>/g, '').slice(0, 2000)
            });
          }
        }
        if (kind === 'bugs' || kind === 'both') {
          const res = await ctx.http.requestJson(
            \`https://api.tapd.cn/bugs?workspace_id=\${encodeURIComponent(wsId)}&limit=15\`,
            { headers: { Authorization: auth } }
          );
          for (const row of Array.isArray(res?.data) ? res.data : []) {
            const b = row.Bug || row;
            out.push({
              externalId: 'bug-' + String(b.id || ''),
              title: \`[TAPD 缺陷 #\${b.id}] \${b.title || b.name || 'Bug'}\`,
              description: String(b.description || '').replace(/<[^>]+>/g, '').slice(0, 2000)
            });
          }
        }
        return out;
      }
    }
  }
};\n`
      };

    case 'com.phasor.dep-audit':
      baseManifest.contributes.skills = ['./skills/dep-audit/SKILL.md'];
      baseManifest.contributes.specialists = [
        {
          handle: 'sec-auditor',
          name: { zh: '依赖安全审计师', en: 'Dependency Security Auditor' },
          description: {
            zh: '排查第三方依赖 CVE 漏洞、危险版本范围与安全升级方案',
            en: 'Audits third-party CVEs via OSV.dev, unpinned versions, and safe upgrade plans'
          },
          systemPrompt:
            'You are @sec-auditor, a security-focused dependency reviewer. Call `dep_audit_scan` first to inspect workspace manifests and OSV.dev CVE matches, then propose minimal, non-breaking upgrade steps.',
          preferredAgentId: null
        }
      ];
      baseManifest.contributes.slashCommands = [
        {
          name: 'dep-audit',
          title: { zh: '依赖与 CVE 安全体检', en: 'Dependency & CVE Audit' },
          description: {
            zh: '扫描工作区依赖清单并检查 OSV 漏洞告警',
            en: 'Scan workspace manifests against OSV.dev'
          },
          promptTemplate:
            '请调用 `dep_audit_scan` 工具扫描当前工作区的依赖清单与 OSV 漏洞状态，按风险级别列出需要升级的依赖与可执行修复建议。'
        }
      ];
      baseManifest.contributes.mcpTools = [
        {
          name: 'dep_audit_scan',
          description:
            'Scan workspace package manifests (npm, PyPI, crates.io, Go) and check known CVEs against OSV.dev.',
          inputSchema: {
            type: 'object',
            properties: {
              checkOsv: {
                type: 'boolean',
                description: 'Whether to query free OSV.dev batch API (default true)'
              }
            }
          }
        }
      ];
      baseManifest.contributes.uiPanels = [
        {
          id: 'dep-audit',
          slot: 'inspector.tab',
          title: { zh: '依赖安全', en: 'Dep Audit' },
          entry: './ui/index.html'
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `function cleanSemver(raw) {
  const s = String(raw || '').trim();
  if (!s || s === '*' || /^latest$/i.test(s) || /^workspace:/i.test(s) || /^file:/i.test(s) || /^git/i.test(s)) {
    return null;
  }
  const m = s.match(/(\\d+\\.\\d+(?:\\.\\d+)?(?:-[0-9A-Za-z.-]+)?)/);
  return m ? m[1] : null;
}

function parseManifestDeps(relPath, content) {
  const deps = [];
  const lower = relPath.toLowerCase();
  if (lower.endsWith('package.json')) {
    try {
      const pkg = JSON.parse(content);
      for (const [sec, isDev] of [['dependencies', false], ['devDependencies', true]]) {
        const obj = pkg[sec];
        if (!obj || typeof obj !== 'object') continue;
        for (const [name, rawVer] of Object.entries(obj)) {
          const ver = String(rawVer || '').trim();
          const clean = cleanSemver(ver);
          deps.push({
            name,
            rawVersion: ver,
            cleanVersion: clean,
            ecosystem: 'npm',
            sourceFile: relPath,
            isDev,
            isUnpinned: ver === '*' || /^latest$/i.test(ver) || ver === ''
          });
        }
      }
    } catch {}
  } else if (lower.endsWith('requirements.txt')) {
    for (const line of content.split(/\\r?\\n/)) {
      const trimmed = line.replace(/#.*$/, '').trim();
      if (!trimmed || trimmed.startsWith('-')) continue;
      const m = trimmed.match(/^([A-Za-z0-9_.-]+)(?:\\s*([=<>!~]+)\\s*([^\\s;]+))?/);
      if (!m) continue;
      const rawVer = m[3] ? \`\${m[2]}\${m[3]}\` : '*';
      deps.push({
        name: m[1],
        rawVersion: rawVer,
        cleanVersion: cleanSemver(m[3] || ''),
        ecosystem: 'PyPI',
        sourceFile: relPath,
        isDev: false,
        isUnpinned: !m[3]
      });
    }
  } else if (lower.endsWith('cargo.toml')) {
    let inDeps = false;
    for (const line of content.split(/\\r?\\n/)) {
      const trimmed = line.trim();
      if (trimmed.startsWith('[')) {
        inDeps = /^\\[(dev-)?dependencies\\]/.test(trimmed);
        continue;
      }
      if (!inDeps || !trimmed || trimmed.startsWith('#')) continue;
      const m = trimmed.match(/^([A-Za-z0-9_-]+)\\s*=\\s*(?:"([^"]+)"|\\{[^}]*version\\s*=\\s*"([^"]+)")/);
      if (!m) continue;
      const rawVer = m[2] || m[3] || '';
      deps.push({
        name: m[1],
        rawVersion: rawVer,
        cleanVersion: cleanSemver(rawVer),
        ecosystem: 'crates.io',
        sourceFile: relPath,
        isDev: false,
        isUnpinned: rawVer === '*'
      });
    }
  } else if (lower.endsWith('go.mod')) {
    for (const line of content.split(/\\r?\\n/)) {
      const m = line.trim().match(/^([a-zA-Z0-9.-]+\\/[\\w./-]+)\\s+v(\\d+\\.\\d+\\.\\d+[^\\s]*)/);
      if (!m) continue;
      deps.push({
        name: m[1],
        rawVersion: 'v' + m[2],
        cleanVersion: m[2],
        ecosystem: 'Go',
        sourceFile: relPath,
        isDev: false,
        isUnpinned: false
      });
    }
  }
  return deps;
}

export default {
  mcpTools: {
    async dep_audit_scan(args, ctx) {
      const listed = ctx.workspace.listFiles({ maxFiles: 1200 });
      const manifestNames = new Set(['package.json', 'requirements.txt', 'cargo.toml', 'go.mod']);
      const manifestFiles = listed.files
        .filter((f) => manifestNames.has(f.path.split('/').pop().toLowerCase()))
        .slice(0, 14);

      const allDeps = [];
      for (const f of manifestFiles) {
        try {
          const text = ctx.workspace.readText(f.path, 128 * 1024);
          allDeps.push(...parseManifestDeps(f.path, text));
        } catch {}
      }

      const uniqueMap = new Map();
      for (const d of allDeps) {
        const key = \`\${d.ecosystem}:\${d.name}@\${d.cleanVersion || d.rawVersion}\`;
        if (!uniqueMap.has(key)) uniqueMap.set(key, d);
      }
      const uniqueDeps = [...uniqueMap.values()];
      const ecosystems = {};
      for (const d of uniqueDeps) {
        ecosystems[d.ecosystem] = (ecosystems[d.ecosystem] || 0) + 1;
      }

      const unpinned = uniqueDeps.filter((d) => d.isUnpinned).slice(0, 20);
      const checkOsv = args?.checkOsv !== false;
      const queryable = uniqueDeps.filter((d) => d.cleanVersion).slice(0, 80);
      let osvStatus = checkOsv ? 'skipped' : 'disabled';
      const vulnerabilities = [];

      if (checkOsv && queryable.length > 0) {
        try {
          const queries = queryable.map((d) => ({
            version: d.cleanVersion,
            package: { name: d.name, ecosystem: d.ecosystem }
          }));
          const resp = await ctx.http.requestJson('https://api.osv.dev/v1/querybatch', {
            method: 'POST',
            body: { queries },
            timeoutMs: 9000
          });
          osvStatus = 'online';
          const results = Array.isArray(resp?.results) ? resp.results : [];
          results.forEach((entry, idx) => {
            const vulns = Array.isArray(entry?.vulns) ? entry.vulns : [];
            if (vulns.length === 0) return;
            const dep = queryable[idx];
            for (const v of vulns.slice(0, 3)) {
              vulnerabilities.push({
                id: v.id,
                packageName: dep.name,
                version: dep.rawVersion,
                ecosystem: dep.ecosystem,
                sourceFile: dep.sourceFile,
                modified: v.modified || null
              });
            }
          });
        } catch (err) {
          osvStatus = 'offline: ' + (err instanceof Error ? err.message : String(err));
        }
      }

      return {
        root: listed.root,
        manifests: manifestFiles.map((f) => f.path),
        ecosystems,
        totalDeps: uniqueDeps.length,
        checkedOsvCount: queryable.length,
        osvStatus,
        vulnerabilities,
        unpinned
      };
    }
  }
};\n`,
        skillMd: {
          slug: 'dep-audit',
          content: `---
name: dep-audit
description: Workspace dependency health & CVE vulnerability audit powered by OSV.dev.
---

# Dependency Security Audit Workflow
1. Call \`dep_audit_scan\` to collect all manifests and check known OSV.dev vulnerabilities.
2. Prioritize runtime vulnerabilities over dev-only tools, and check unpinned \`*\` / \`latest\` versions.
3. Recommend minimal safe version bumps and verify tests after upgrading.
`
        },
        uiHtml: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Dependency Security Audit</title>
  <style>${SHARED_PANEL_CSS}</style>
</head>
<body>
  <div class="header">
    <div class="title-wrap">
      <span class="badge">OSV.dev 实时 CVE 审计 · 免 API Key</span>
      <h3>依赖健康与安全审计</h3>
      <p id="sub" class="sub">正在准备扫描工作区依赖清单...</p>
    </div>
    <button id="scan-btn" class="btn btn-primary">重新扫描</button>
  </div>
  <div id="err" class="err-box" style="display:none"></div>
  <div id="content"><div class="empty">点击「重新扫描」或等待自动检测当前项目依赖...</div></div>
  <script>
    ${SHARED_RPC_HELPER}
    const scanBtn = document.getElementById('scan-btn');
    const subEl = document.getElementById('sub');
    const errEl = document.getElementById('err');
    const contentEl = document.getElementById('content');

    async function runScan() {
      scanBtn.disabled = true;
      scanBtn.textContent = '扫描中...';
      errEl.style.display = 'none';
      try {
        const res = await callPluginTool('dep_audit_scan', { checkOsv: true });
        subEl.textContent = (res.root || 'workspace') + ' · OSV: ' + res.osvStatus;
        const ecoHtml = Object.entries(res.ecosystems || {})
          .map(([k, v]) => '<span class="pill pill-sky">' + esc(k) + ' · ' + v + '</span>')
          .join(' ');
        const vulnHtml = (res.vulnerabilities || []).length === 0
          ? '<div class="empty" style="color:#059669;padding:12px 0">未在已检测的 ' + res.checkedOsvCount + ' 个锁定版本中发现已知 OSV 漏洞</div>'
          : res.vulnerabilities.map((v) =>
              '<div class="row">' +
                '<div style="min-width:0;flex:1">' +
                  '<div class="mono" style="font-weight:700;color:#BE123C">' + esc(v.id) + ' · ' + esc(v.packageName) + '@' + esc(v.version) + '</div>' +
                  '<div class="sub">' + esc(v.ecosystem) + ' · ' + esc(v.sourceFile) + '</div>' +
                '</div>' +
                '<button class="btn btn-xs" data-fix="' + esc(v.packageName + ' (' + v.id + ')') + '">修复</button>' +
              '</div>'
            ).join('');

        const unpinnedHtml = (res.unpinned || []).length === 0
          ? ''
          : '<div class="card"><div class="card-title"><span>未锁定版本风险 (* / latest)</span><span class="pill pill-amber">' + res.unpinned.length + '</span></div>' +
            res.unpinned.map((u) => '<div class="row"><span class="mono">' + esc(u.name) + ' (' + esc(u.rawVersion) + ')</span><span class="sub">' + esc(u.sourceFile) + '</span></div>').join('') +
            '</div>';

        contentEl.innerHTML =
          '<div class="kpi-grid">' +
            '<div class="kpi"><div class="kpi-label">依赖清单</div><div class="kpi-val">' + (res.manifests || []).length + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">独立依赖包</div><div class="kpi-val">' + res.totalDeps + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">已知漏洞</div><div class="kpi-val ' + (res.vulnerabilities.length ? 'danger' : 'ok') + '">' + res.vulnerabilities.length + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">未锁定版本</div><div class="kpi-val ' + (res.unpinned.length ? 'warn' : 'ok') + '">' + res.unpinned.length + '</div></div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-title"><span>漏洞告警 (OSV.dev)</span><div>' + ecoHtml + '</div></div>' +
            vulnHtml +
            (res.vulnerabilities.length ? '<div style="margin-top:10px;text-align:right"><button id="fix-all-btn" class="btn btn-primary btn-xs">派发 @sec-auditor 一键排查升级</button></div>' : '') +
          '</div>' +
          unpinnedHtml +
          '<div class="card"><div class="card-title"><span>已识别清单文件</span><span class="pill pill-slate">' + (res.manifests || []).length + '</span></div>' +
            ((res.manifests || []).length
              ? res.manifests.map((m) => '<div class="row"><span class="mono">' + esc(m) + '</span></div>').join('')
              : '<div class="empty">当前工作区未检测到 package.json / requirements.txt / Cargo.toml / go.mod</div>') +
          '</div>';

        contentEl.querySelectorAll('[data-fix]').forEach((btn) => {
          btn.addEventListener('click', () => {
            insertPrompt('@sec-auditor 请排查并安全升级存在漏洞的依赖：' + btn.getAttribute('data-fix') + '，确认无破坏性变更并跑通测试。');
          });
        });
        const fixAll = document.getElementById('fix-all-btn');
        if (fixAll) {
          fixAll.addEventListener('click', () => {
            const list = res.vulnerabilities.slice(0, 6).map((v) => v.packageName + '(' + v.id + ')').join(', ');
            insertPrompt('@sec-auditor 请针对 dep_audit_scan 发现的漏洞依赖 [' + list + '] 给出并执行安全升级方案。');
          });
        }
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = 'block';
      } finally {
        scanBtn.disabled = false;
        scanBtn.textContent = '重新扫描';
      }
    }

    scanBtn.addEventListener('click', runScan);
    window.__onPhasorContext = (_task, changed) => { if (changed || !contentEl.querySelector('.kpi-grid')) runScan(); };
  </script>
</body>
</html>`
      };

    case 'com.phasor.pr-guard':
      baseManifest.contributes.skills = ['./skills/pr-guard/SKILL.md'];
      baseManifest.contributes.specialists = [
        {
          handle: 'pr-review',
          name: { zh: 'PR 预检审查官', en: 'PR Pre-flight Reviewer' },
          description: {
            zh: '提交前审查 Diff 风险、密钥防泄露、遗留调试代码与测试覆盖',
            en: 'Audits pre-commit diffs for secret leaks, debug leftovers, regressions, and test coverage'
          },
          systemPrompt:
            'You are @pr-review, a strict senior PR reviewer. Call `pr_preflight_check` first to inspect live Git diff risks and secret alerts, then deliver actionable line-referenced review findings.',
          preferredAgentId: null
        }
      ];
      baseManifest.contributes.slashCommands = [
        {
          name: 'pr-check',
          title: { zh: 'PR 提交前风险与密钥体检', en: 'PR Pre-flight & Secret Check' },
          description: {
            zh: '扫描当前 Git Diff 密钥泄露、调试残留与大文件风险',
            en: 'Scan active Git diff for secret leaks and risks'
          },
          promptTemplate:
            '请先调用 `pr_preflight_check` 扫描当前分支改动，汇总密钥防泄露告警、潜在 Bug 与单测覆盖缺口，并给出清晰的 PR 标题与变更摘要。'
        },
        {
          name: 'release-notes',
          title: { zh: '自动生成版本 Changelog', en: 'Generate Release Changelog' },
          description: {
            zh: '按最近 Git 提交历史生成结构化发布日志',
            en: 'Group recent Git commits into release notes'
          },
          promptTemplate:
            '请调用 `pr_generate_changelog` 获取近期提交记录，整理成精炼、面向用户的中英双语 Release Notes。'
        }
      ];
      baseManifest.contributes.mcpTools = [
        {
          name: 'pr_preflight_check',
          description:
            'Run pre-flight checks on current Git Worktree diff: secret leak scan, debug leftover check, oversized files, and test coverage hint.',
          inputSchema: { type: 'object', properties: {} }
        },
        {
          name: 'pr_generate_changelog',
          description:
            'Generate structured Conventional Commit changelog from recent Git history in the active worktree.',
          inputSchema: {
            type: 'object',
            properties: {
              limit: {
                type: 'number',
                description: 'Number of commits to inspect (default 25, max 80)'
              }
            }
          }
        }
      ];
      baseManifest.contributes.uiPanels = [
        {
          id: 'pr-guard',
          slot: 'inspector.tab',
          title: { zh: 'PR 预检', en: 'PR Guard' },
          entry: './ui/index.html'
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `const SECRET_PATTERNS = [
  { name: 'OpenAI / Anthropic API Key', re: /\\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\\b/ },
  { name: 'GitHub PAT', re: /\\b(?:ghp|gho|ghu|ghs)_[A-Za-z0-9]{24,}\\b|\\bgithub_pat_[A-Za-z0-9_]{30,}\\b/ },
  { name: 'AWS Access Key ID', re: /\\bAKIA[0-9A-Z]{16}\\b/ },
  { name: 'Private Key Block', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/ },
  { name: 'Google API Key', re: /\\bAIza[0-9A-Za-z\\-_]{35}\\b/ },
  { name: 'Slack Token', re: /\\bxox[baprs]-[0-9A-Za-z-]{10,}\\b/ },
  { name: 'Stripe Live Secret', re: /\\bsk_live_[0-9A-Za-z]{20,}\\b/ },
  { name: 'Hardcoded Secret Assignment', re: /(?:api[_-]?key|access[_-]?token|secret[_-]?key|password)\\s*[:=]\\s*['"][A-Za-z0-9_\\-./+]{18,}['"]/i }
];

function maskSnippet(text) {
  return String(text || '').trim().replace(/[A-Za-z0-9_\\-/+]{16,}/g, (m) => m.slice(0, 5) + '••••' + m.slice(-3)).slice(0, 110);
}

export default {
  mcpTools: {
    async pr_preflight_check(_args, ctx) {
      const st = ctx.workspace.gitStatus();
      const diffText = ctx.workspace.gitDiff(140_000);
      const secretFindings = [];
      const debugFindings = [];
      let currentFile = '(diff)';
      let addedLines = 0;
      let removedLines = 0;

      for (const rawLine of diffText.split(/\\r?\\n/)) {
        if (rawLine.startsWith('+++ b/')) {
          currentFile = rawLine.slice(6).trim();
          continue;
        }
        if (rawLine.startsWith('+') && !rawLine.startsWith('+++')) {
          addedLines += 1;
          const body = rawLine.slice(1);
          for (const pat of SECRET_PATTERNS) {
            if (pat.re.test(body)) {
              secretFindings.push({
                file: currentFile,
                rule: pat.name,
                preview: maskSnippet(body)
              });
              break;
            }
          }
          if (/\\b(?:console\\.log|debugger)\\b/.test(body) && !/\\.(?:test|spec)\\./i.test(currentFile)) {
            debugFindings.push({
              file: currentFile,
              preview: body.trim().slice(0, 90)
            });
          }
        } else if (rawLine.startsWith('-') && !rawLine.startsWith('---')) {
          removedLines += 1;
        }
      }

      const changedFiles = st.entries.map((e) => ({ status: e.status, path: e.path }));
      const codeChanged = changedFiles.some((f) => /\\.(ts|tsx|js|jsx|py|go|rs|java)$/i.test(f.path) && !/\\.(test|spec)\\./i.test(f.path));
      const testChanged = changedFiles.some((f) => /(test|spec)/i.test(f.path));
      const warnings = [];
      if (codeChanged && !testChanged) {
        warnings.push('检测到业务源码改动但暂未发现对应测试文件更新');
      }
      if (changedFiles.some((f) => /\\.env(?:\\.|$)/i.test(f.path) && !f.path.endsWith('.example'))) {
        warnings.push('变更列表包含 .env 环境文件，请确认不要误提交敏感凭证');
      }
      if (addedLines > 600) {
        warnings.push(\`本次单次新增代码达 \${addedLines} 行，建议拆分为更小的原子 PR\`);
      }

      const verdict = secretFindings.length > 0 ? 'block' : debugFindings.length > 0 || warnings.length > 0 ? 'warn' : 'pass';
      return {
        branch: st.branch,
        changedFiles,
        addedLines,
        removedLines,
        verdict,
        secretFindings: secretFindings.slice(0, 20),
        debugFindings: debugFindings.slice(0, 20),
        warnings
      };
    },
    async pr_generate_changelog(args, ctx) {
      const limit = Math.min(Math.max(Number(args?.limit || 25), 1), 80);
      const commits = ctx.workspace.gitLog(limit);
      const buckets = { feat: [], fix: [], refactor: [], perf: [], docs: [], other: [] };
      for (const c of commits) {
        const m = c.subject.match(/^(feat|fix|refactor|perf|docs)(?:\\([^)]+\\))?!?:/i);
        const key = m ? m[1].toLowerCase() : 'other';
        buckets[key].push(c);
      }
      const sections = [
        ['feat', '### Features'],
        ['fix', '### Bug Fixes'],
        ['refactor', '### Refactoring'],
        ['perf', '### Performance'],
        ['docs', '### Documentation'],
        ['other', '### Other Changes']
      ];
      const mdLines = [];
      for (const [k, heading] of sections) {
        if (!buckets[k].length) continue;
        mdLines.push(heading);
        for (const c of buckets[k]) {
          mdLines.push(\`- \${c.subject} (\` + '\`' + c.sha + '\`' + \`, \${c.date})\`);
        }
        mdLines.push('');
      }
      return {
        commitCount: commits.length,
        markdown: mdLines.join('\\n').trim()
      };
    }
  }
};\n`,
        skillMd: {
          slug: 'pr-guard',
          content: `---
name: pr-guard
description: Pre-flight PR risk review, secret-leak guard, and Conventional Commit changelog generator.
---

# PR Pre-flight & Secret Guard
1. Run \`pr_preflight_check\` before opening a PR or committing sensitive edits.
2. Never echo raw secret strings back in chat; report masked snippets and remediation steps.
3. Use \`pr_generate_changelog\` to summarize recent commits into clean release notes.
`
        },
        uiHtml: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>PR Pre-flight Guard</title>
  <style>${SHARED_PANEL_CSS}</style>
</head>
<body>
  <div class="header">
    <div class="title-wrap">
      <span class="badge">Git Worktree 实时预检 · 密钥防泄露</span>
      <h3>PR 提交前风险守卫</h3>
      <p id="sub" class="sub">扫描当前分支未提交变更与密钥风险...</p>
    </div>
    <div style="display:flex;gap:6px">
      <button id="cl-btn" class="btn">Changelog</button>
      <button id="scan-btn" class="btn btn-primary">重新体检</button>
    </div>
  </div>
  <div id="err" class="err-box" style="display:none"></div>
  <div id="content"><div class="empty">正在检查当前分支变更...</div></div>
  <div id="cl-box" class="card" style="display:none">
    <div class="card-title">
      <span>近期提交 Changelog 草稿</span>
      <button id="send-cl" class="btn btn-xs">发给 Agent 润色</button>
    </div>
    <pre id="cl-pre" class="mono" style="white-space:pre-wrap;margin:0;color:#334155;max-height:180px;overflow:auto"></pre>
  </div>
  <script>
    ${SHARED_RPC_HELPER}
    const scanBtn = document.getElementById('scan-btn');
    const clBtn = document.getElementById('cl-btn');
    const subEl = document.getElementById('sub');
    const errEl = document.getElementById('err');
    const contentEl = document.getElementById('content');
    const clBox = document.getElementById('cl-box');
    const clPre = document.getElementById('cl-pre');

    async function runCheck() {
      scanBtn.disabled = true;
      scanBtn.textContent = '体检中...';
      errEl.style.display = 'none';
      try {
        const res = await callPluginTool('pr_preflight_check', {});
        subEl.textContent = '分支 ' + (res.branch || 'HEAD') + ' · +' + res.addedLines + ' / -' + res.removedLines + ' 行';
        const verdictMap = {
          pass: ['pill-emerald', '体检通过 · 可放心提交'],
          warn: ['pill-amber', '发现建议关注项'],
          block: ['pill-rose', '高危拦截 · 疑似密钥泄露']
        };
        const [vCls, vText] = verdictMap[res.verdict] || verdictMap.pass;

        const secHtml = (res.secretFindings || []).length
          ? '<div class="card" style="border-color:#FECDD3;background:#FFF1F2">' +
              '<div class="card-title" style="color:#BE123C"><span>疑似硬编码密钥 / 凭证告警</span><span class="pill pill-rose">' + res.secretFindings.length + '</span></div>' +
              res.secretFindings.map((s) => '<div class="row"><div><div class="mono" style="color:#9F1239;font-weight:700">' + esc(s.rule) + ' · ' + esc(s.file) + '</div><div class="mono sub">' + esc(s.preview) + '</div></div></div>').join('') +
            '</div>'
          : '';

        const warnHtml = (res.warnings || []).length
          ? '<div class="card"><div class="card-title"><span>风险与规范提醒</span><span class="pill pill-amber">' + res.warnings.length + '</span></div>' +
              res.warnings.map((w) => '<div class="row"><span>' + esc(w) + '</span></div>').join('') +
            '</div>'
          : '';

        const dbgHtml = (res.debugFindings || []).length
          ? '<div class="card"><div class="card-title"><span>新增调试语句残留 (console.log / debugger)</span><span class="pill pill-amber">' + res.debugFindings.length + '</span></div>' +
              res.debugFindings.slice(0, 8).map((d) => '<div class="row"><div style="min-width:0"><div class="mono" style="font-weight:600">' + esc(d.file) + '</div><div class="mono sub">' + esc(d.preview) + '</div></div></div>').join('') +
            '</div>'
          : '';

        contentEl.innerHTML =
          '<div class="card" style="display:flex;align-items:center;justify-content:space-between;gap:8px">' +
            '<span class="pill ' + vCls + '">' + vText + '</span>' +
            '<button id="review-btn" class="btn btn-xs">召唤 @pr-review 深度审查</button>' +
          '</div>' +
          '<div class="kpi-grid">' +
            '<div class="kpi"><div class="kpi-label">变更文件</div><div class="kpi-val">' + res.changedFiles.length + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">新增行数</div><div class="kpi-val">+' + res.addedLines + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">密钥告警</div><div class="kpi-val ' + (res.secretFindings.length ? 'danger' : 'ok') + '">' + res.secretFindings.length + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">调试残留</div><div class="kpi-val ' + (res.debugFindings.length ? 'warn' : 'ok') + '">' + res.debugFindings.length + '</div></div>' +
          '</div>' +
          secHtml + warnHtml + dbgHtml +
          '<div class="card"><div class="card-title"><span>工作区改动清单</span><span class="pill pill-slate">' + res.changedFiles.length + '</span></div>' +
            (res.changedFiles.length
              ? res.changedFiles.slice(0, 15).map((f) => '<div class="row"><span class="mono" style="overflow:hidden;text-overflow:ellipsis">' + esc(f.path) + '</span><span class="pill pill-sky mono">' + esc(f.status) + '</span></div>').join('')
              : '<div class="empty">当前工作区干净，暂无未提交改动</div>') +
          '</div>';

        document.getElementById('review-btn').addEventListener('click', () => {
          insertPrompt('@pr-review 请结合 pr_preflight_check 结果审查当前分支全部改动，重点核查潜在 Bug、密钥风险与测试覆盖，并输出 PR 变更说明。');
        });
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = 'block';
      } finally {
        scanBtn.disabled = false;
        scanBtn.textContent = '重新体检';
      }
    }

    clBtn.addEventListener('click', async () => {
      clBtn.disabled = true;
      try {
        const res = await callPluginTool('pr_generate_changelog', { limit: 25 });
        clPre.textContent = res.markdown || '(暂无提交记录)';
        clBox.style.display = 'block';
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = 'block';
      } finally {
        clBtn.disabled = false;
      }
    });

    document.getElementById('send-cl').addEventListener('click', () => {
      insertPrompt('请基于以下自动提取的 Git 提交记录，整理成专业的中英双语 Release Notes：\\n\\n' + clPre.textContent);
    });

    scanBtn.addEventListener('click', runCheck);
    window.__onPhasorContext = (_task, changed) => { if (changed || !contentEl.querySelector('.kpi-grid')) runCheck(); };
  </script>
</body>
</html>`
      };

    case 'com.phasor.api-studio':
      baseManifest.contributes.skills = ['./skills/api-studio/SKILL.md'];
      baseManifest.contributes.slashCommands = [
        {
          name: 'api-smoke',
          title: { zh: '本地接口冒烟回归', en: 'Local API Smoke Test' },
          description: {
            zh: '自动发现项目路由并对本地服务发起接口探活验证',
            en: 'Discover project routes and probe live endpoints'
          },
          promptTemplate:
            '请先调用 `api_discover_routes` 发现项目中的后端接口，并用 `api_probe_endpoint` 对核心 GET/健康检查接口执行冒烟验证，汇报状态码与耗时。'
        }
      ];
      baseManifest.contributes.mcpTools = [
        {
          name: 'api_discover_routes',
          description:
            'Scan the active workspace for OpenAPI/Swagger specs and Hono/Express/FastAPI HTTP route definitions.',
          inputSchema: { type: 'object', properties: {} }
        },
        {
          name: 'api_probe_endpoint',
          description:
            'Send a live HTTP request to a local or remote API endpoint and return status, latency, and JSON/text preview.',
          inputSchema: {
            type: 'object',
            properties: {
              method: {
                type: 'string',
                description: 'HTTP method (GET, POST, PUT, PATCH, DELETE)'
              },
              url: {
                type: 'string',
                description: 'Absolute URL or path relative to configured baseUrl'
              },
              headers: { type: 'object', description: 'Optional request headers map' },
              body: {
                type: 'string',
                description: 'Optional request body (JSON string or plain text)'
              }
            },
            required: ['url']
          }
        }
      ];
      baseManifest.contributes.uiPanels = [
        {
          id: 'api-studio',
          slot: 'inspector.tab',
          title: { zh: 'API 调试', en: 'API Studio' },
          entry: './ui/index.html'
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  mcpTools: {
    async api_discover_routes(_args, ctx) {
      const listed = ctx.workspace.listFiles({
        maxFiles: 500,
        extensions: ['.ts', '.js', '.mjs', '.py', '.go', '.json']
      });
      const routes = [];
      const seen = new Set();
      const pushRoute = (method, routePath, sourceFile) => {
        const m = String(method || 'GET').toUpperCase();
        const p = String(routePath || '').trim();
        if (!p.startsWith('/')) return;
        const key = m + ' ' + p;
        if (seen.has(key)) return;
        seen.add(key);
        routes.push({ method: m, path: p, sourceFile });
      };

      const routeRe = /\\b(?:app|router|r|api)\\.(get|post|put|patch|delete)\\s*\\(\\s*['"\`](\\/[^'"\`\\s)]+)['"\`]/gi;
      const pyRouteRe = /@(?:app|router)\\.(get|post|put|patch|delete)\\s*\\(\\s*['"](\\/[^'"\\s)]+)['"]/gi;

      for (const f of listed.files) {
        if (routes.length >= 45) break;
        const lower = f.path.toLowerCase();
        if (lower.endsWith('.json') && !/(openapi|swagger)/i.test(lower)) continue;
        if (/(?:\\.test\\.|\\.spec\\.|__tests__)/i.test(lower)) continue;
        try {
          const text = ctx.workspace.readText(f.path, 96 * 1024);
          if (lower.endsWith('.json')) {
            const spec = JSON.parse(text);
            if (spec && spec.paths && typeof spec.paths === 'object') {
              for (const [p, ops] of Object.entries(spec.paths)) {
                if (!ops || typeof ops !== 'object') continue;
                for (const m of Object.keys(ops)) {
                  if (/^(get|post|put|patch|delete)$/i.test(m)) pushRoute(m, p, f.path);
                }
              }
            }
            continue;
          }
          for (const match of text.matchAll(routeRe)) {
            pushRoute(match[1], match[2], f.path);
          }
          for (const match of text.matchAll(pyRouteRe)) {
            pushRoute(match[1], match[2], f.path);
          }
        } catch {}
      }

      return {
        baseUrl: (ctx.config.baseUrl || 'http://127.0.0.1:4318').trim().replace(/\\/+$/, ''),
        count: routes.length,
        routes: routes.slice(0, 45)
      };
    },
    async api_probe_endpoint(args, ctx) {
      const base = (ctx.config.baseUrl || 'http://127.0.0.1:4318').trim().replace(/\\/+$/, '');
      const rawUrl = String(args?.url || '').trim();
      if (!rawUrl) throw new Error('Missing url parameter');
      const url = /^https?:\\/\\//i.test(rawUrl) ? rawUrl : base + (rawUrl.startsWith('/') ? rawUrl : '/' + rawUrl);
      const method = String(args?.method || 'GET').toUpperCase();
      let defaultHeaders = {};
      if (ctx.config.defaultHeaders) {
        try { defaultHeaders = JSON.parse(ctx.config.defaultHeaders); } catch {}
      }
      const headers = { ...defaultHeaders, ...(args?.headers && typeof args.headers === 'object' ? args.headers : {}) };
      let body = undefined;
      if (args?.body !== undefined && args?.body !== '' && method !== 'GET' && method !== 'HEAD') {
        body = typeof args.body === 'string' ? args.body : JSON.stringify(args.body);
        if (!headers['Content-Type'] && !headers['content-type'] && body.trim().startsWith('{')) {
          headers['Content-Type'] = 'application/json';
        }
      }
      const t0 = Date.now();
      const res = await ctx.http.requestText(url, { method, headers, body, timeoutMs: 10000 });
      const durationMs = Date.now() - t0;
      let parsedJson = null;
      let isJson = false;
      try {
        parsedJson = JSON.parse(res.text);
        isJson = true;
      } catch {}
      return {
        ok: res.status >= 200 && res.status < 300,
        status: res.status,
        durationMs,
        method,
        url,
        isJson,
        bodyPreview: isJson ? JSON.stringify(parsedJson, null, 2).slice(0, 16000) : res.text.slice(0, 16000)
      };
    }
  }
};\n`,
        skillMd: {
          slug: 'api-studio',
          content: `---
name: api-studio
description: Local HTTP API route discovery and live endpoint probing for fast full-stack verification.
---

# Local API Studio Workflow
1. Call \`api_discover_routes\` to inspect backend endpoints defined in the current repository.
2. Use \`api_probe_endpoint\` to verify HTTP status codes, JSON response contracts, and latency after backend changes.
`
        },
        uiHtml: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>API Studio</title>
  <style>
    ${SHARED_PANEL_CSS}
    .req-row { display: flex; gap: 6px; margin-bottom: 8px; }
    select, input, textarea { border: 1px solid #CBD5E1; border-radius: 9px; background: #F8FAFC; color: #0F172A; font-size: 11.5px; padding: 6px 8px; outline: none; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    select:focus, input:focus, textarea:focus { border-color: #0EA5E9; background: #FFFFFF; }
    .chips { display: flex; flex-wrap: wrap; gap: 5px; max-height: 92px; overflow-y: auto; }
    .chip { display: inline-flex; align-items: center; gap: 4px; border: 1px solid #E2E8F0; background: #FFFFFF; border-radius: 8px; padding: 3px 7px; font-size: 10.5px; cursor: pointer; }
    .chip:hover { border-color: #38BDF8; background: #F0F9FF; }
    pre.resp { margin: 0; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 10px; max-height: 220px; overflow: auto; font-size: 11px; white-space: pre-wrap; word-break: break-word; }
  </style>
</head>
<body>
  <div class="header">
    <div class="title-wrap">
      <span class="badge">本地路由自动发现 · 实时联调</span>
      <h3>API 接口调试台</h3>
      <p id="sub" class="sub">自动识别项目路由，支持直接向本地服务发起 HTTP 探测</p>
    </div>
    <button id="discover-btn" class="btn">刷新路由</button>
  </div>

  <div class="card">
    <div class="card-title"><span>发现的路由</span><span id="route-count" class="pill pill-slate">0</span></div>
    <div id="routes" class="chips"><span class="sub">正在扫描工作区路由...</span></div>
  </div>

  <div class="card">
    <div class="req-row">
      <select id="method" style="width:82px;font-weight:700">
        <option>GET</option><option>POST</option><option>PUT</option><option>PATCH</option><option>DELETE</option>
      </select>
      <input id="url" style="flex:1;min-width:0" value="http://127.0.0.1:4318/api/health" placeholder="http://127.0.0.1:4318/api/..." />
      <button id="send-btn" class="btn btn-primary">发送</button>
    </div>
    <textarea id="body" rows="3" style="width:100%;display:none" placeholder='{"key": "value"}'></textarea>
  </div>

  <div id="err" class="err-box" style="display:none"></div>

  <div id="resp-card" class="card" style="display:none">
    <div class="card-title">
      <div style="display:flex;align-items:center;gap:6px">
        <span>响应结果</span>
        <span id="resp-status" class="pill pill-emerald">200</span>
        <span id="resp-time" class="pill pill-slate">12ms</span>
      </div>
      <button id="ask-agent" class="btn btn-xs">发给 Agent 分析</button>
    </div>
    <pre id="resp-pre" class="resp mono"></pre>
  </div>

  <script>
    ${SHARED_RPC_HELPER}
    const methodEl = document.getElementById('method');
    const urlEl = document.getElementById('url');
    const bodyEl = document.getElementById('body');
    const sendBtn = document.getElementById('send-btn');
    const discoverBtn = document.getElementById('discover-btn');
    const routesEl = document.getElementById('routes');
    const routeCountEl = document.getElementById('route-count');
    const errEl = document.getElementById('err');
    const respCard = document.getElementById('resp-card');
    const respStatus = document.getElementById('resp-status');
    const respTime = document.getElementById('resp-time');
    const respPre = document.getElementById('resp-pre');
    let baseUrl = 'http://127.0.0.1:4318';
    let lastResp = null;

    methodEl.addEventListener('change', () => {
      bodyEl.style.display = methodEl.value === 'GET' ? 'none' : 'block';
    });

    function methodPill(m) {
      if (m === 'GET') return 'pill-sky';
      if (m === 'POST') return 'pill-emerald';
      if (m === 'DELETE') return 'pill-rose';
      return 'pill-amber';
    }

    async function discover() {
      discoverBtn.disabled = true;
      try {
        const res = await callPluginTool('api_discover_routes', {});
        baseUrl = res.baseUrl || baseUrl;
        routeCountEl.textContent = String(res.count || 0);
        if (!res.routes || !res.routes.length) {
          routesEl.innerHTML = '<span class="sub">未检测到声明式路由，可直接在下方输入任意本地 URL 调试</span>';
        } else {
          routesEl.innerHTML = res.routes.map((r) =>
            '<button class="chip" data-m="' + esc(r.method) + '" data-p="' + esc(r.path) + '" title="' + esc(r.sourceFile) + '">' +
              '<span class="pill ' + methodPill(r.method) + '">' + esc(r.method) + '</span>' +
              '<span class="mono">' + esc(r.path) + '</span>' +
            '</button>'
          ).join('');
          routesEl.querySelectorAll('.chip').forEach((chip) => {
            chip.addEventListener('click', () => {
              methodEl.value = chip.getAttribute('data-m');
              bodyEl.style.display = methodEl.value === 'GET' ? 'none' : 'block';
              urlEl.value = baseUrl + chip.getAttribute('data-p');
            });
          });
        }
      } catch (err) {
        routesEl.innerHTML = '<span class="sub">' + esc(err instanceof Error ? err.message : String(err)) + '</span>';
      } finally {
        discoverBtn.disabled = false;
      }
    }

    async function sendReq() {
      sendBtn.disabled = true;
      sendBtn.textContent = '请求中...';
      errEl.style.display = 'none';
      try {
        const res = await callPluginTool('api_probe_endpoint', {
          method: methodEl.value,
          url: urlEl.value.trim(),
          body: methodEl.value === 'GET' ? '' : bodyEl.value
        });
        lastResp = res;
        respCard.style.display = 'block';
        respStatus.textContent = String(res.status);
        respStatus.className = 'pill ' + (res.ok ? 'pill-emerald' : res.status >= 500 ? 'pill-rose' : 'pill-amber');
        respTime.textContent = res.durationMs + 'ms';
        respPre.textContent = res.bodyPreview || '(empty body)';
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = 'block';
      } finally {
        sendBtn.disabled = false;
        sendBtn.textContent = '发送';
      }
    }

    discoverBtn.addEventListener('click', discover);
    sendBtn.addEventListener('click', sendReq);
    document.getElementById('ask-agent').addEventListener('click', () => {
      if (!lastResp) return;
      insertPrompt('请帮我分析该接口响应：' + lastResp.method + ' ' + lastResp.url + ' (HTTP ' + lastResp.status + ', ' + lastResp.durationMs + 'ms)\\n\\n\`\`\`json\\n' + String(lastResp.bodyPreview || '').slice(0, 1500) + '\\n\`\`\`');
    });
    window.__onPhasorContext = (_task, changed) => { if (changed || routeCountEl.textContent === '0') discover(); };
  </script>
</body>
</html>`
      };

    case 'com.phasor.porcelain-themes':
      delete baseManifest.main;
      baseManifest.contributes.themes = [
        {
          id: 'celadon-sky',
          name: { zh: '青瓷微蓝', en: 'Celadon Sky' },
          mode: 'light',
          tokens: {
            '--surface-bg': '#edf4fa',
            '--surface-rail': '#e4eef7',
            '--surface-inspector': '#f5f9fd',
            '--surface-panel': 'rgba(252, 254, 255, 0.92)',
            '--surface-card': '#ffffff',
            '--surface-subtle': '#e8f1f9',
            '--user-bubble-bg': '#e2eef8',
            '--border-subtle': 'rgba(2, 132, 199, 0.11)',
            '--border-strong': 'rgba(2, 132, 199, 0.22)',
            '--phasor-accent': '#0284c7'
          }
        },
        {
          id: 'warm-paper',
          name: { zh: '暖纸护眼', en: 'Warm Paper' },
          mode: 'light',
          tokens: {
            '--surface-bg': '#f6f1e7',
            '--surface-rail': '#eee7d9',
            '--surface-inspector': '#faf7f0',
            '--surface-panel': 'rgba(255, 253, 248, 0.93)',
            '--surface-card': '#fffdf9',
            '--surface-subtle': '#f1eadc',
            '--user-bubble-bg': '#ece3d2',
            '--border-subtle': 'rgba(146, 104, 62, 0.12)',
            '--border-strong': 'rgba(180, 83, 9, 0.22)',
            '--phasor-accent': '#b45309'
          }
        },
        {
          id: 'matcha-mist',
          name: { zh: '抹茶雾凇', en: 'Matcha Mist' },
          mode: 'light',
          tokens: {
            '--surface-bg': '#eef3ef',
            '--surface-rail': '#e4ece6',
            '--surface-inspector': '#f6f9f7',
            '--surface-panel': 'rgba(252, 255, 253, 0.92)',
            '--surface-card': '#fcfefd',
            '--surface-subtle': '#e8f0ea',
            '--user-bubble-bg': '#e1ece4',
            '--border-subtle': 'rgba(30, 86, 61, 0.10)',
            '--border-strong': 'rgba(46, 111, 94, 0.22)',
            '--phasor-accent': '#2e6f5e'
          }
        },
        {
          id: 'lavender-porcelain',
          name: { zh: '丁香浅瓷', en: 'Lavender Porcelain' },
          mode: 'light',
          tokens: {
            '--surface-bg': '#f3f1f8',
            '--surface-rail': '#eae6f3',
            '--surface-inspector': '#f9f8fc',
            '--surface-panel': 'rgba(253, 252, 255, 0.92)',
            '--surface-card': '#ffffff',
            '--surface-subtle': '#eeeaf6',
            '--user-bubble-bg': '#e8e2f4',
            '--border-subtle': 'rgba(91, 63, 148, 0.10)',
            '--border-strong': 'rgba(109, 76, 179, 0.22)',
            '--phasor-accent': '#6d4cb3'
          }
        }
      ];
      return { manifest: baseManifest };

    case 'com.phasor.studio-porcelain':
      delete baseManifest.main;
      baseManifest.contributes.themes = [
        {
          id: 'porcelain-refined',
          name: { zh: '极简曜瓷 Pro', en: 'Porcelain Refined' },
          mode: 'light',
          tokens: {
            '--surface-bg': '#f5f6f8',
            '--surface-rail': '#eceff3',
            '--surface-inspector': '#fafbfc',
            '--surface-panel': 'rgba(255, 255, 255, 0.90)',
            '--surface-card': '#ffffff',
            '--surface-subtle': '#eef1f5',
            '--user-bubble-bg': '#e8eef6',
            '--border-subtle': 'rgba(15, 23, 42, 0.065)',
            '--border-strong': 'rgba(15, 23, 42, 0.11)',
            '--phasor-accent': '#0284c7'
          }
        },
        {
          id: 'studio-precision',
          name: { zh: '精密工坊', en: 'Studio Precision' },
          mode: 'light',
          tokens: {
            '--surface-bg': '#f4f5f7',
            '--surface-rail': '#ebedf0',
            '--surface-inspector': '#f9fafb',
            '--surface-panel': '#ffffff',
            '--surface-card': '#ffffff',
            '--surface-subtle': '#eef0f3',
            '--user-bubble-bg': '#e7eaf2',
            '--border-subtle': '#e5e7eb',
            '--border-strong': '#d1d5db',
            '--phasor-accent': '#4338ca'
          }
        },
        {
          id: 'warm-ceramic',
          name: { zh: '柔光青瓷', en: 'Warm Celadon' },
          mode: 'light',
          tokens: {
            '--surface-bg': '#f4f2ec',
            '--surface-rail': '#ebe8df',
            '--surface-inspector': '#f9f8f4',
            '--surface-panel': 'rgba(252, 251, 248, 0.92)',
            '--surface-card': '#fcfbf8',
            '--surface-subtle': '#eeebe2',
            '--user-bubble-bg': '#e6ebe6',
            '--border-subtle': 'rgba(41, 37, 36, 0.08)',
            '--border-strong': 'rgba(41, 37, 36, 0.14)',
            '--phasor-accent': '#2e6f5e'
          }
        },
        {
          id: 'optical-glass',
          name: { zh: '液态光学玻璃', en: 'Optical Glass' },
          mode: 'light',
          tokens: {
            '--surface-bg': '#eef3fa',
            '--surface-rail': '#e4ecf7',
            '--surface-inspector': '#f6f9fd',
            '--surface-panel': 'rgba(255, 255, 255, 0.78)',
            '--surface-card': 'rgba(255, 255, 255, 0.92)',
            '--surface-subtle': '#e9f0f9',
            '--user-bubble-bg': '#e2ecf8',
            '--border-subtle': 'rgba(37, 99, 235, 0.11)',
            '--border-strong': 'rgba(37, 99, 235, 0.24)',
            '--phasor-accent': '#2563eb'
          }
        }
      ];
      return { manifest: baseManifest };

    case 'com.phasor.dev-digest':
      baseManifest.contributes.skills = ['./skills/dev-digest/SKILL.md'];
      baseManifest.contributes.specialists = [
        {
          handle: 'digest-writer',
          name: { zh: '研发日报整理官', en: 'Dev Digest Writer' },
          description: {
            zh: '自动汇总 Git 提交与改动产出可直接发送飞书/钉钉/Slack 的精炼日报与周报',
            en: 'Turns recent Git commits & worktree changes into polished daily/weekly reports'
          },
          systemPrompt:
            'You are @digest-writer. Call `digest_collect_today` first to inspect real Git commit history and uncommitted changes, then output a crisp, executive-ready daily or weekly standup report grouped by Completed / In Progress / Next.',
          preferredAgentId: null
        }
      ];
      baseManifest.contributes.slashCommands = [
        {
          name: 'daily-report',
          title: { zh: '10 秒生成今日工作日报', en: 'Generate Daily Standup Report' },
          description: {
            zh: '汇总今日 Git 提交与进行中改动，输出飞书/钉钉格式日报',
            en: 'Summarize today commits into a standup report'
          },
          promptTemplate:
            '请先调用 `digest_collect_today`（days: 1）获取今日提交与改动，帮我整理一份精炼、可直接发飞书/钉钉群的「今日工作日报」（已完成 / 进行中 / 明日计划）。'
        },
        {
          name: 'weekly-report',
          title: { zh: '自动生成本周研发周报', en: 'Generate Weekly Engineering Report' },
          description: {
            zh: '汇总近 7 天 Git 提交，提炼核心交付与亮点',
            en: 'Summarize past 7 days of commits into a weekly report'
          },
          promptTemplate:
            '请先调用 `digest_collect_today`（days: 7）获取近 7 天提交记录，帮我按核心交付模块、问题修复与下周重点整理一份结构化研发周报。'
        }
      ];
      baseManifest.contributes.mcpTools = [
        {
          name: 'digest_collect_today',
          description:
            'Collect Git commits within the past N days and current worktree status for daily/weekly standup reports.',
          inputSchema: {
            type: 'object',
            properties: {
              days: {
                type: 'number',
                description: 'Lookback window in days (1 for daily, 7 for weekly)'
              }
            }
          }
        }
      ];
      baseManifest.contributes.uiPanels = [
        {
          id: 'dev-digest',
          slot: 'inspector.tab',
          title: { zh: '今日日报', en: 'Dev Digest' },
          entry: './ui/index.html'
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  mcpTools: {
    async digest_collect_today(args, ctx) {
      const days = Math.min(Math.max(Number(args?.days || 1), 1), 30);
      const commits = ctx.workspace.gitLog(60);
      const st = ctx.workspace.gitStatus();
      const cutoff = new Date(Date.now() - (days - 1) * 86400_000);
      const cutoffStr = cutoff.toISOString().slice(0, 10);
      const recent = commits.filter((c) => !c.date || c.date >= cutoffStr);
      const list = recent.length > 0 ? recent : commits.slice(0, 8);

      const completed = list.map((c) => '- ' + c.subject + ' (' + c.sha + ')');
      const wip = st.entries.slice(0, 12).map((e) => '- [' + e.status + '] ' + e.path);
      const heading = days <= 1 ? '今日工作日报' : '近 ' + days + ' 天研发周报';
      const markdown = [
        '## ' + heading + '（' + new Date().toISOString().slice(0, 10) + '）',
        '',
        '### 已完成提交 (' + list.length + ')',
        ...(completed.length ? completed : ['- 暂无新提交']),
        '',
        '### 进行中改动 (' + st.entries.length + ')',
        ...(wip.length ? wip : ['- 工作区干净'])
      ].join('\\n');

      return {
        days,
        branch: st.branch,
        commitCount: list.length,
        wipCount: st.entries.length,
        commits: list.slice(0, 20),
        wipFiles: st.entries.slice(0, 12),
        markdown
      };
    }
  }
};\n`,
        skillMd: {
          slug: 'dev-digest',
          content: `---
name: dev-digest
description: Daily and weekly engineering standup digest generator from Git history and active workspace changes.
---

# Dev Digest Workflow
1. Call \`digest_collect_today\` with \`days: 1\` (daily) or \`days: 7\` (weekly).
2. Group raw commit messages into user-facing outcomes instead of repeating cryptic hashes.
3. Format cleanly for instant paste into Feishu, DingTalk, or Slack.
`
        },
        uiHtml: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Dev Digest</title>
  <style>${SHARED_PANEL_CSS}</style>
</head>
<body>
  <div class="header">
    <div class="title-wrap">
      <span class="badge">10 秒写日报 / 周报 · 零配置</span>
      <h3>研发日报生成器</h3>
      <p id="sub" class="sub">自动汇总 Git 提交与工作区进行中改动...</p>
    </div>
    <div style="display:flex;gap:5px">
      <button id="d1-btn" class="btn btn-primary btn-xs">今日日报</button>
      <button id="d7-btn" class="btn btn-xs">7 天周报</button>
    </div>
  </div>
  <div id="err" class="err-box" style="display:none"></div>
  <div id="content"><div class="empty">正在汇总提交记录...</div></div>
  <script>
    ${SHARED_RPC_HELPER}
    const subEl = document.getElementById('sub');
    const errEl = document.getElementById('err');
    const contentEl = document.getElementById('content');
    const d1Btn = document.getElementById('d1-btn');
    const d7Btn = document.getElementById('d7-btn');
    let lastMd = '';

    async function load(days) {
      d1Btn.className = days === 1 ? 'btn btn-primary btn-xs' : 'btn btn-xs';
      d7Btn.className = days === 7 ? 'btn btn-primary btn-xs' : 'btn btn-xs';
      errEl.style.display = 'none';
      try {
        const res = await callPluginTool('digest_collect_today', { days });
        lastMd = res.markdown || '';
        subEl.textContent = '分支 ' + (res.branch || 'HEAD') + ' · 提交 ' + res.commitCount + ' 条 · 进行中 ' + res.wipCount + ' 项';
        contentEl.innerHTML =
          '<div class="kpi-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">' +
            '<div class="kpi"><div class="kpi-label">统计周期提交</div><div class="kpi-val ok">' + res.commitCount + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">进行中改动</div><div class="kpi-val">' + res.wipCount + '</div></div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-title">' +
              '<span>Markdown 草稿</span>' +
              '<div style="display:flex;gap:5px">' +
                '<button id="copy-md" class="btn btn-xs">复制全文</button>' +
                '<button id="polish-btn" class="btn btn-primary btn-xs">@digest-writer 润色</button>' +
              '</div>' +
            '</div>' +
            '<pre class="mono" style="white-space:pre-wrap;margin:0;color:#334155;max-height:240px;overflow:auto">' + esc(lastMd) + '</pre>' +
          '</div>';
        document.getElementById('copy-md').addEventListener('click', async () => {
          await copyPluginText(lastMd);
          const btn = document.getElementById('copy-md');
          if (btn) {
            btn.textContent = '已复制 ✓';
            setTimeout(() => { btn.textContent = '复制全文'; }, 1500);
          }
        });
        document.getElementById('polish-btn').addEventListener('click', () => {
          insertPrompt('@digest-writer 请把下面这份草稿润色成适合直接发飞书/钉钉团队群的精炼' + (days === 1 ? '日报' : '周报') + '：\\n\\n' + lastMd);
        });
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = 'block';
      }
    }

    d1Btn.addEventListener('click', () => load(1));
    d7Btn.addEventListener('click', () => load(7));
    window.__onPhasorContext = (_task, changed) => { if (changed || !lastMd) load(1); };
  </script>
</body>
</html>`
      };

    default:
      // com.phasor.architecture-radar v2.0.0 — Live Real Codebase Scanner + Specialist Pack
      baseManifest.contributes.skills = ['./skills/arch-radar/SKILL.md'];
      baseManifest.contributes.specialists = [
        {
          handle: 'arch-guard',
          name: { zh: '架构解耦守卫', en: 'Architecture Guard' },
          description: {
            zh: '检查模块边界、超大巨石文件与技术债耦合',
            en: 'Audits module coupling, boundaries, oversized monoliths, and tech debt'
          },
          systemPrompt:
            'You are @arch-guard, a strict software architecture reviewer focusing on low coupling, clean domain boundaries, and modular file sizes (<800 lines). Call `arch_radar_scan` first to inspect real workspace hotspots.',
          preferredAgentId: null
        }
      ];
      baseManifest.contributes.slashCommands = [
        {
          name: 'arch-audit',
          title: { zh: '代码仓架构雷达扫描', en: 'Repo Architecture Radar Scan' },
          description: {
            zh: '扫描超大巨石文件与技术债分布并给出拆解计划',
            en: 'Scan oversized files and debt hotspots'
          },
          promptTemplate:
            '请调用 `arch_radar_scan` 扫描当前工作区，列出超出单文件行数预算的巨石文件、模块体量分布与高频 TODO/FIXME，并给出分阶段解耦拆解方案。'
        }
      ];
      baseManifest.contributes.mcpTools = [
        {
          name: 'arch_radar_scan',
          description:
            'Scan the active workspace to measure file line counts, detect oversized monoliths above budget, map directory sizes, and locate TODO/FIXME debt.',
          inputSchema: {
            type: 'object',
            properties: {
              maxLines: {
                type: 'number',
                description:
                  'Override max lines per file threshold (default from plugin config or 800)'
              }
            }
          }
        },
        {
          name: 'arch_radar_budget',
          description:
            'Return the active architectural file-size & coupling budget configured for this workspace.',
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
        mainJs: `const CODE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs', '.java', '.kt', '.swift', '.vue', '.svelte', '.css', '.scss'];

export default {
  mcpTools: {
    async arch_radar_budget(_args, ctx) {
      return {
        maxFileLinesBudget: Number(ctx.config.maxFileLinesBudget || 800),
        taskRepoPath: ctx.task?.worktreePath || ctx.task?.repoPath || null,
        recommendation: 'Split service/UI modules exceeding maxFileLinesBudget into cohesive domain slices.'
      };
    },
    async arch_radar_scan(args, ctx) {
      const budget = Math.max(100, Number(args?.maxLines || ctx.config.maxFileLinesBudget || 800));
      const listed = ctx.workspace.listFiles({
        maxFiles: 900,
        extensions: CODE_EXTS,
        includeLineCount: true
      });
      let totalLines = 0;
      const dirMap = new Map();
      const sorted = [...listed.files].sort((a, b) => (b.lines || 0) - (a.lines || 0));

      for (const f of sorted) {
        const lines = f.lines || 0;
        totalLines += lines;
        const parts = f.path.split('/');
        const bucket = parts.length >= 2 ? parts.slice(0, 2).join('/') : parts[0];
        const prev = dirMap.get(bucket) || { dir: bucket, files: 0, lines: 0 };
        prev.files += 1;
        prev.lines += lines;
        dirMap.set(bucket, prev);
      }

      const oversized = sorted.filter((f) => (f.lines || 0) > budget);
      const topFiles = sorted.slice(0, 12).map((f) => ({
        path: f.path,
        lines: f.lines || 0,
        overBudget: (f.lines || 0) > budget,
        ratio: Math.round(((f.lines || 0) / budget) * 100)
      }));

      const techDebt = [];
      for (const f of sorted.slice(0, 120)) {
        if (techDebt.length >= 20) break;
        try {
          const text = ctx.workspace.readText(f.path, 96 * 1024);
          const lines = text.split(/\\r?\\n/);
          for (let i = 0; i < lines.length && techDebt.length < 20; i += 1) {
            const m = lines[i].match(/\\b(TODO|FIXME|HACK|XXX)\\b[:\\s-]*(.*)$/);
            if (m) {
              techDebt.push({
                path: f.path,
                line: i + 1,
                tag: m[1],
                text: (m[2] || '').trim().slice(0, 90)
              });
            }
          }
        } catch {}
      }

      const moduleBreakdown = [...dirMap.values()]
        .sort((a, b) => b.lines - a.lines)
        .slice(0, 8);

      return {
        root: listed.root,
        budget,
        truncated: listed.truncated,
        totalFiles: sorted.length,
        totalLines,
        oversizedCount: oversized.length,
        topFiles,
        moduleBreakdown,
        techDebt
      };
    }
  }
};\n`,
        skillMd: {
          slug: 'arch-radar',
          content: `---
name: arch-radar
description: Real-time workspace architecture decoupling, monolith detection, and technical debt audit checklist.
---

# Architecture Radar Checklist
1. Call \`arch_radar_scan\` first to get exact file line counts, oversized monolith hotspots, and TODO/FIXME locations.
2. Keep domain contracts in protocol schemas without leaking CLI/UI specifics.
3. Split files exceeding \`maxFileLinesBudget\` into cohesive domain slices without breaking public exports.
`
        },
        uiHtml: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Architecture Radar Pro</title>
  <style>${SHARED_PANEL_CSS}</style>
</head>
<body>
  <div class="header">
    <div class="title-wrap">
      <span class="badge">工作区实时静态扫描 · 架构雷达 Pro</span>
      <h3>代码仓架构健康与巨石检测</h3>
      <p id="sub" class="sub">准备扫描当前工作区源码...</p>
    </div>
    <button id="scan-btn" class="btn btn-primary">重新扫描</button>
  </div>
  <div id="err" class="err-box" style="display:none"></div>
  <div id="content"><div class="empty">正在扫描当前代码仓文件行数与模块分布...</div></div>
  <script>
    ${SHARED_RPC_HELPER}
    const scanBtn = document.getElementById('scan-btn');
    const subEl = document.getElementById('sub');
    const errEl = document.getElementById('err');
    const contentEl = document.getElementById('content');

    async function runScan() {
      scanBtn.disabled = true;
      scanBtn.textContent = '扫描中...';
      errEl.style.display = 'none';
      try {
        const res = await callPluginTool('arch_radar_scan', {});
        subEl.textContent = (res.root || 'workspace') + ' · 单文件预算阈值 ' + res.budget + ' 行';
        const maxTop = Math.max(res.budget, ...(res.topFiles || []).map((f) => f.lines), 1);

        const filesHtml = (res.topFiles || []).length === 0
          ? '<div class="empty">当前工作区未检测到源码文件</div>'
          : res.topFiles.map((f) => {
              const pct = Math.min(100, Math.round((f.lines / maxTop) * 100));
              return (
                '<div class="row">' +
                  '<div style="min-width:0;flex:1">' +
                    '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">' +
                      '<span class="mono" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600">' + esc(f.path) + '</span>' +
                      '<span class="pill ' + (f.overBudget ? 'pill-rose' : 'pill-sky') + ' mono">' + f.lines + ' 行</span>' +
                    '</div>' +
                    '<div class="bar-track"><div class="bar-fill ' + (f.overBudget ? 'over' : '') + '" style="width:' + pct + '%"></div></div>' +
                  '</div>' +
                  '<button class="btn btn-xs" data-split="' + esc(f.path) + '" data-lines="' + f.lines + '">拆解</button>' +
                '</div>'
              );
            }).join('');

        const debtHtml = (res.techDebt || []).length === 0
          ? '<div class="empty" style="padding:10px 0">未检测到 TODO / FIXME 标记</div>'
          : res.techDebt.slice(0, 10).map((d) =>
              '<div class="row">' +
                '<div style="min-width:0;flex:1">' +
                  '<span class="pill ' + (d.tag === 'FIXME' || d.tag === 'HACK' ? 'pill-rose' : 'pill-amber') + '">' + esc(d.tag) + '</span> ' +
                  '<span class="mono" style="font-weight:600">' + esc(d.path) + ':' + d.line + '</span>' +
                  '<div class="sub">' + esc(d.text || '(无说明)') + '</div>' +
                '</div>' +
              '</div>'
            ).join('');

        const modMax = Math.max(...(res.moduleBreakdown || []).map((m) => m.lines), 1);
        const modHtml = (res.moduleBreakdown || []).map((m) =>
          '<div class="row">' +
            '<div style="min-width:0;flex:1">' +
              '<div style="display:flex;justify-content:space-between"><span class="mono">' + esc(m.dir) + '</span><span class="sub">' + m.files + ' 文件 · ' + m.lines + ' 行</span></div>' +
              '<div class="bar-track"><div class="bar-fill" style="width:' + Math.max(4, Math.round((m.lines / modMax) * 100)) + '%"></div></div>' +
            '</div>' +
          '</div>'
        ).join('');

        contentEl.innerHTML =
          '<div class="kpi-grid">' +
            '<div class="kpi"><div class="kpi-label">扫描源码</div><div class="kpi-val">' + res.totalFiles + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">代码总行数</div><div class="kpi-val">' + (res.totalLines >= 1000 ? (res.totalLines / 1000).toFixed(1) + 'k' : res.totalLines) + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">超阈值巨石</div><div class="kpi-val ' + (res.oversizedCount ? 'danger' : 'ok') + '">' + res.oversizedCount + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">技术债标记</div><div class="kpi-val ' + (res.techDebt.length ? 'warn' : 'ok') + '">' + res.techDebt.length + '</div></div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-title"><span>最大文件 Top 榜（阈值 ' + res.budget + ' 行）</span><button id="audit-all" class="btn btn-xs">@arch-guard 全局审查</button></div>' +
            filesHtml +
          '</div>' +
          '<div class="card"><div class="card-title"><span>模块代码量分布</span></div>' + modHtml + '</div>' +
          '<div class="card"><div class="card-title"><span>TODO / FIXME 技术债</span><span class="pill pill-amber">' + res.techDebt.length + '</span></div>' + debtHtml + '</div>';

        contentEl.querySelectorAll('[data-split]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const p = btn.getAttribute('data-split');
            const l = btn.getAttribute('data-lines');
            insertPrompt('@arch-guard 请分析文件 ' + p + '（当前 ' + l + ' 行）的职责边界，给出低耦合模块化拆解方案并协助安全重构。');
          });
        });
        const auditAll = document.getElementById('audit-all');
        if (auditAll) {
          auditAll.addEventListener('click', () => {
            insertPrompt('@arch-guard 请调用 arch_radar_scan 审视当前工作区的超阈值巨石文件与模块耦合情况，输出优先级拆解计划。');
          });
        }
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = 'block';
      } finally {
        scanBtn.disabled = false;
        scanBtn.textContent = '重新扫描';
      }
    }

    scanBtn.addEventListener('click', runScan);
    window.__onPhasorContext = (_task, changed) => { if (changed || !contentEl.querySelector('.kpi-grid')) runScan(); };
  </script>
</body>
</html>`
      };
  }
}
