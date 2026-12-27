import type { MarketplacePluginEntry, PhasorPluginManifest } from '@phasor/protocol';
import type { BundledPluginSource } from './builtin-plugins.js';

export function buildDevtoolBundledPluginSource(
  entry: MarketplacePluginEntry,
  baseManifest: PhasorPluginManifest,
  sharedPanelCss: string,
  sharedRpcHelper: string
): BundledPluginSource | null {
  switch (entry.id) {
    case 'com.phasor.db-lens': {
      baseManifest.contributes.skills = ['./skills/db-lens/SKILL.md'];
      baseManifest.contributes.slashCommands = [
        {
          name: 'db-schema',
          title: { zh: '数据库表结构透视', en: 'Database Schema Lens' },
          description: {
            zh: '扫描本地 SQLite 与数据库配置并汇总表结构',
            en: 'Discover workspace databases and summarize table schemas'
          },
          promptTemplate:
            '@db-architect 请先调用 `db_lens_discover` 与 `db_lens_inspect` 获取当前工作区数据库文件、表结构与字段约束，梳理核心实体关系并回答或执行：'
        }
      ];
      baseManifest.contributes.specialists = [
        {
          name: { zh: '数据库透视专家', en: 'DB Architect' },
          handle: 'db-architect',
          description: {
            zh: '依托 DB Lens 只读探测 SQLite / Schema 配置，审查索引、外键关系与安全查询',
            en: 'Inspects SQLite & ORM schemas read-only via DB Lens to audit indexes, keys, and queries'
          },
          systemPrompt:
            '你是数据库架构与查询优化专家。请优先调用 `db_lens_discover` 与 `db_lens_inspect` 读取真实表结构与样本行，严禁凭空猜测列名；输出 SQL 时注意索引命中与迁移兼容。',
          preferredAgentId: null
        }
      ];
      baseManifest.contributes.mcpTools = [
        {
          name: 'db_lens_discover',
          description:
            'Discover SQLite (.sqlite / .sqlite3 / .db) database files, Prisma/Drizzle schemas, and masked .env database connection keys in the active workspace.',
          inputSchema: { type: 'object', properties: {} }
        },
        {
          name: 'db_lens_inspect',
          description:
            'Inspect table/view schemas, primary keys, row counts, sample rows, or run a read-only SELECT/WITH/EXPLAIN SQL query against a workspace SQLite database.',
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'Workspace-relative path to the SQLite database file'
              },
              table: {
                type: 'string',
                description: 'Optional table or view name to preview rows from'
              },
              query: {
                type: 'string',
                description: 'Optional read-only SELECT / WITH / EXPLAIN SQL statement'
              },
              limit: {
                type: 'number',
                description: 'Maximum rows to return (1-150, default 40)'
              }
            },
            required: ['path']
          }
        }
      ];
      baseManifest.contributes.uiPanels = [
        {
          id: 'db-lens',
          slot: 'inspector.tab',
          title: { zh: '数据库透视', en: 'DB Lens' },
          entry: './ui/index.html'
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `const DB_EXTS = new Set(['.sqlite', '.sqlite3', '.db']);

function maskConnectionUrl(raw) {
  const val = String(raw || '').trim().replace(/^['"]|['"]$/g, '');
  if (!val) return '<empty>';
  if (/^file:/i.test(val)) {
    return val.replace(/\\?.*$/, '');
  }
  try {
    const parsed = new URL(val);
    const proto = parsed.protocol.replace(':', '');
    const host = parsed.hostname || 'local';
    const port = parsed.port ? ':' + parsed.port : '';
    const dbName = parsed.pathname ? parsed.pathname.replace(/^\\/+/, '') : '';
    let authPart = '';
    if (parsed.username && parsed.password) {
      authPart = parsed.username + ':***@';
    } else if (parsed.username || parsed.password) {
      authPart = '***@';
    }
    return proto + '://' + authPart + host + port + (dbName ? '/' + dbName : '');
  } catch {
    return '<configured:' + val.length + ' chars>';
  }
}

export default {
  mcpTools: {
    async db_lens_discover(_args, ctx) {
      const listed = ctx.workspace.listFiles({ maxFiles: 1200 });
      const sqliteFiles = listed.files
        .filter((f) => DB_EXTS.has(f.ext))
        .map((f) => ({ path: f.path, sizeBytes: f.size }));

      const schemaFiles = listed.files
        .filter((f) =>
          f.path.endsWith('schema.prisma') ||
          /drizzle\\.config\\.(ts|js|mjs|cjs)$/.test(f.path) ||
          /migrations?\\/.*\\.sql$/i.test(f.path)
        )
        .slice(0, 20)
        .map((f) => f.path);

      const envConnections = [];
      const envFiles = listed.files.filter((f) => /^\\.env(\\.|$)/i.test(f.path.split('/').pop() || ''));
      for (const ef of envFiles.slice(0, 8)) {
        try {
          const txt = ctx.workspace.readText(ef.path, 64 * 1024);
          for (const line of txt.split(/\\r?\\n/)) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;
            const m = trimmed.match(/^(?:export\\s+)?([A-Z0-9_]+)\\s*=\\s*(.*)$/);
            if (!m) continue;
            const key = m[1];
            if (/(DATABASE|DB_|POSTGRES|MYSQL|SQLITE|REDIS|MONGO)/i.test(key)) {
              envConnections.push({
                file: ef.path,
                key,
                maskedTarget: maskConnectionUrl(m[2])
              });
            }
          }
        } catch {}
      }

      return {
        root: listed.root,
        sqliteFiles,
        schemaFiles,
        envConnections
      };
    },
    async db_lens_inspect(args, ctx) {
      const relPath = String(args?.path || '').trim();
      if (!relPath) {
        throw new Error('Parameter "path" (workspace-relative SQLite file path) is required');
      }
      return await ctx.workspace.inspectSqlite(relPath, {
        table: typeof args?.table === 'string' ? args.table : undefined,
        query: typeof args?.query === 'string' ? args.query : undefined,
        limit: Number(args?.limit || 40)
      });
    }
  }
};\n`,
        skillMd: {
          slug: 'db-lens',
          content: `---
name: db-lens
description: Read-only workspace database discovery, SQLite schema inspection, and safe SELECT verification.
---

# DB Lens Guidelines
1. Call \`db_lens_discover\` first to locate workspace \`.sqlite\`/\`.db\` files, ORM schemas, and masked \`.env\` database endpoints.
2. Call \`db_lens_inspect\` to inspect exact table columns, primary keys, and sample rows or execute read-only \`SELECT\` queries before writing migrations or queries.
`
        },
        uiHtml: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>DB Lens</title>
  <style>
    ${sharedPanelCss}
    .sql-box { display: flex; gap: 6px; margin-top: 8px; }
    .sql-input { flex: 1; border: 1px solid #CBD5E1; border-radius: 9px; padding: 6px 9px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; outline: none; background: #F8FAFC; }
    .sql-input:focus { border-color: #0284C7; background: #FFFFFF; }
    .table-wrap { overflow-x: auto; border: 1px solid #E2E8F0; border-radius: 10px; margin-top: 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; }
    th, td { padding: 5px 8px; border-bottom: 1px solid #F1F5F9; text-align: left; white-space: nowrap; max-width: 220px; overflow: hidden; text-overflow: ellipsis; }
    th { background: #F8FAFC; font-weight: 700; color: #334155; }
    .tab-btn { border: 1px solid #E2E8F0; background: #F8FAFC; color: #334155; border-radius: 8px; padding: 3px 8px; font-size: 11px; cursor: pointer; margin: 0 5px 5px 0; }
    .tab-btn.active { background: #0284C7; border-color: #0284C7; color: #FFFFFF; font-weight: 600; }
  </style>
</head>
<body>
  <div class="header">
    <div class="title-wrap">
      <span class="badge">只读数据库透视窗 · DB Lens</span>
      <h3>本地 SQLite 表结构与安全查询</h3>
      <p id="sub" class="sub">准备嗅探当前工作区数据库与配置...</p>
    </div>
    <button id="refresh-btn" class="btn btn-primary">重新嗅探</button>
  </div>
  <div id="err" class="err-box" style="display:none"></div>
  <div id="content"><div class="empty">正在嗅探工作区 .sqlite / .db 与环境变量数据库端点...</div></div>
  <script>
    ${sharedRpcHelper}
    const refreshBtn = document.getElementById('refresh-btn');
    const subEl = document.getElementById('sub');
    const errEl = document.getElementById('err');
    const contentEl = document.getElementById('content');
    let discovered = null;
    let activeDbPath = '';
    let activeTable = '';
    let customQuery = '';

    async function loadDiscovery() {
      refreshBtn.disabled = true;
      errEl.style.display = 'none';
      customQuery = '';
      try {
        discovered = await callPluginTool('db_lens_discover', {});
        const dbs = discovered.sqliteFiles || [];
        subEl.textContent = (discovered.root || 'workspace') + ' · 发现 ' + dbs.length + ' 个本地库';
        if (dbs.length > 0 && (!activeDbPath || !dbs.some((d) => d.path === activeDbPath))) {
          activeDbPath = dbs[0].path;
          activeTable = '';
        }
        await renderAll();
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = 'block';
      } finally {
        refreshBtn.disabled = false;
      }
    }

    async function renderAll() {
      const dbs = (discovered && discovered.sqliteFiles) || [];
      const envs = (discovered && discovered.envConnections) || [];
      const schemas = (discovered && discovered.schemaFiles) || [];
      let inspectData = null;
      if (activeDbPath) {
        try {
          inspectData = await callPluginTool('db_lens_inspect', {
            path: activeDbPath,
            table: activeTable || undefined,
            query: customQuery || undefined,
            limit: 30
          });
          if (!activeTable && inspectData.activeTable) activeTable = inspectData.activeTable;
        } catch (err) {
          errEl.textContent = err instanceof Error ? err.message : String(err);
          errEl.style.display = 'block';
          if (customQuery) {
            try {
              inspectData = await callPluginTool('db_lens_inspect', {
                path: activeDbPath,
                table: activeTable || undefined,
                limit: 30
              });
              if (!activeTable && inspectData.activeTable) activeTable = inspectData.activeTable;
            } catch {}
          }
        }
      }

      const kpiHtml =
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">本地 SQLite</div><div class="kpi-val">' + dbs.length + '</div></div>' +
          '<div class="kpi"><div class="kpi-label">数据表 / 视图</div><div class="kpi-val">' + (inspectData ? inspectData.tables.length : 0) + '</div></div>' +
          '<div class="kpi"><div class="kpi-label">.env 连接项</div><div class="kpi-val">' + envs.length + '</div></div>' +
          '<div class="kpi"><div class="kpi-label">ORM Schema</div><div class="kpi-val">' + schemas.length + '</div></div>' +
        '</div>';

      const dbSelectorHtml = dbs.length === 0
        ? '<div class="card"><div class="card-title"><span>本地 SQLite 数据库</span><button id="ask-db" class="btn btn-xs">@db-architect 建模咨询</button></div><div class="empty" style="padding:8px 0">当前工作区暂无 .sqlite / .db 文件</div></div>'
        : '<div class="card">' +
            '<div class="card-title"><span>本地 SQLite 数据库</span><button id="ask-db" class="btn btn-xs">@db-architect 分析表结构</button></div>' +
            '<div>' + dbs.map((d) => '<button class="tab-btn ' + (d.path === activeDbPath ? 'active' : '') + '" data-db="' + esc(d.path) + '">' + esc(d.path) + ' (' + Math.max(1, Math.round((d.sizeBytes || 0) / 1024)) + ' KB)</button>').join('') + '</div>' +
            (inspectData ? renderInspectHtml(inspectData) : '') +
          '</div>';

      const envHtml = envs.length === 0 && schemas.length === 0 ? '' :
        '<div class="card"><div class="card-title"><span>配置端点与 Schema 文件（已自动脱敏）</span></div>' +
          envs.map((e) => '<div class="row"><span class="mono" style="font-weight:600">' + esc(e.key) + ' <span class="pill pill-slate">' + esc(e.file) + '</span></span><span class="mono sub">' + esc(e.maskedTarget) + '</span></div>').join('') +
          schemas.map((s) => '<div class="row"><span class="mono">' + esc(s) + '</span><span class="pill pill-sky">Schema</span></div>').join('') +
        '</div>';

      contentEl.innerHTML = kpiHtml + dbSelectorHtml + envHtml;

      contentEl.querySelectorAll('[data-db]').forEach((b) => {
        b.addEventListener('click', () => {
          activeDbPath = b.getAttribute('data-db') || '';
          activeTable = '';
          customQuery = '';
          errEl.style.display = 'none';
          renderAll();
        });
      });
      contentEl.querySelectorAll('[data-tbl]').forEach((b) => {
        b.addEventListener('click', () => {
          activeTable = b.getAttribute('data-tbl') || '';
          customQuery = '';
          errEl.style.display = 'none';
          renderAll();
        });
      });
      const runSqlBtn = document.getElementById('run-sql-btn');
      const sqlInput = document.getElementById('sql-input');
      if (runSqlBtn && sqlInput) {
        runSqlBtn.addEventListener('click', () => {
          customQuery = sqlInput.value.trim();
          errEl.style.display = 'none';
          renderAll();
        });
      }
      const askBtn = document.getElementById('ask-db');
      if (askBtn) {
        askBtn.addEventListener('click', () => {
          insertPrompt('@db-architect 请调用 db_lens_discover 与 db_lens_inspect 审阅当前工作区的数据库表结构、主键索引与实体关系，并指出潜在优化点。');
        });
      }
    }

    function renderInspectHtml(data) {
      const tables = data.tables || [];
      if (tables.length === 0) return '<div class="empty" style="padding:10px 0">该数据库暂无用户表</div>';
      const tblBtns = '<div style="margin-top:6px">' + tables.map((t) =>
        '<button class="tab-btn ' + (!data.executedQuery && t.name === data.activeTable ? 'active' : '') + '" data-tbl="' + esc(t.name) + '">' +
          esc(t.name) + ' (' + (t.rowCount ?? '?') + ')' +
        '</button>'
      ).join('') + '</div>';

      const curMeta = tables.find((t) => t.name === data.activeTable) || tables[0];
      const colsHtml = curMeta && curMeta.columns ? '<div style="margin-top:6px;display:flex;flex-wrap:wrap;gap:4px">' +
        curMeta.columns.map((c) => '<span class="pill ' + (c.primaryKey ? 'pill-amber' : 'pill-slate') + ' mono">' + esc(c.name) + ':' + esc(c.type) + (c.primaryKey ? ' PK' : '') + '</span>').join('') +
      '</div>' : '';

      const sqlBar = '<div class="sql-box"><input id="sql-input" class="sql-input" placeholder="只读查询，例如 SELECT * FROM ' + esc(curMeta.name) + ' LIMIT 20" value="' + esc(customQuery || data.executedQuery || '') + '" /><button id="run-sql-btn" class="btn btn-xs btn-primary">执行 SELECT</button></div>';

      const cols = data.columns || [];
      const rows = data.rows || [];
      const grid = rows.length === 0
        ? '<div class="empty" style="padding:10px 0">查询结果为空</div>'
        : '<div class="table-wrap"><table class="mono"><thead><tr>' + cols.map((c) => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
            rows.map((r) => '<tr>' + cols.map((c) => '<td>' + esc(r[c] === null ? 'NULL' : r[c]) + '</td>').join('') + '</tr>').join('') +
          '</tbody></table></div>';

      return tblBtns + colsHtml + sqlBar + grid;
    }

    refreshBtn.addEventListener('click', loadDiscovery);
    window.__onPhasorContext = (_task, changed) => { if (changed || !discovered) loadDiscovery(); };
  </script>
</body>
</html>`
      };
    }

    case 'com.phasor.env-guard': {
      baseManifest.contributes.skills = ['./skills/env-guard/SKILL.md'];
      baseManifest.contributes.slashCommands = [
        {
          name: 'env-check',
          title: { zh: '环境变量一致性与安全体检', en: 'Environment Config Audit' },
          description: {
            zh: '比对 .env 与 .env.example 缺失变量并检查密钥泄露风险',
            en: 'Audit .env vs .env.example parity, code references, and gitignore safety'
          },
          promptTemplate:
            '@env-steward 请调用 `env_guard_audit` 与 `env_guard_template` 检查当前工作区的环境变量缺失项、`.env.example` 漏记项与 `.gitignore` 安全护栏，给出补齐建议：'
        }
      ];
      baseManifest.contributes.specialists = [
        {
          name: { zh: '环境配置管家', en: 'Env Steward' },
          handle: 'env-steward',
          description: {
            zh: '校验 .env / .env.example / 源码引用一致性，生成零明文泄露模板与 Zod 启动校验',
            en: 'Audits .env, .env.example, and source code references without exposing raw secrets'
          },
          systemPrompt:
            '你是环境变量与配置安全专家。请调用 `env_guard_audit` 与 `env_guard_template` 核查缺失变量与未登记变量，严禁在任何回复或文件中写入真实密钥明文。',
          preferredAgentId: null
        }
      ];
      baseManifest.contributes.mcpTools = [
        {
          name: 'env_guard_audit',
          description:
            'Compare .env* files against .env.example/.env.sample, scan codebase process.env / import.meta.env usage, and verify .gitignore protection without exposing raw secret values.',
          inputSchema: { type: 'object', properties: {} }
        },
        {
          name: 'env_guard_template',
          description:
            'Generate a sanitized .env.example template covering all discovered environment keys with safe placeholder hints.',
          inputSchema: { type: 'object', properties: {} }
        }
      ];
      baseManifest.contributes.uiPanels = [
        {
          id: 'env-guard',
          slot: 'inspector.tab',
          title: { zh: '环境体检', en: 'Env Guard' },
          entry: './ui/index.html'
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `const CODE_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.go', '.rs', '.vue', '.svelte'];
const BUILTIN_ENV_KEYS = new Set(['NODE_ENV', 'PATH', 'HOME', 'PWD', 'CI', 'PORT', 'HOST', 'TZ', 'USER', 'SHELL', 'MODE', 'BASE_URL', 'PROD', 'DEV', 'SSR']);

function parseEnvKeys(text) {
  const map = new Map();
  for (const line of String(text || '').split(/\\r?\\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = trimmed.match(/^(?:export\\s+)?([A-Z][A-Z0-9_]*)\\s*=\\s*(.*)$/);
    if (!m) continue;
    const key = m[1];
    const rawVal = (m[2] || '').trim().replace(/^['"]|['"]$/g, '');
    const isPlaceholder = !rawVal || /^(your_|change_me|xxx|<|todo|example|placeholder)/i.test(rawVal);
    let shape = '<empty>';
    if (rawVal) {
      if (/^https?:\\/\\//i.test(rawVal)) shape = 'url';
      else if (/^(true|false|0|1)$/i.test(rawVal)) shape = 'boolean';
      else if (/^\\d+$/.test(rawVal)) shape = 'number';
      else if (isPlaceholder) shape = 'placeholder';
      else shape = 'set (' + rawVal.length + ' chars)';
    }
    map.set(key, { hasValue: Boolean(rawVal) && !isPlaceholder, shape });
  }
  return map;
}

function buildPlaceholder(key) {
  if (/PORT$/i.test(key)) return '3000';
  if (/(URL|URI|ENDPOINT|ORIGIN|HOST)$/i.test(key)) return 'http://localhost:3000';
  if (/^(ENABLE_|USE_|DEBUG|IS_)/i.test(key)) return 'false';
  if (/(SECRET|TOKEN|KEY|PASSWORD|PASS|CREDENTIAL)/i.test(key)) return 'your_' + key.toLowerCase() + '_here';
  return '';
}

function globToRegExp(pattern) {
  let re = '';
  for (let i = 0; i < pattern.length; i += 1) {
    const ch = pattern[i];
    if (ch === '*') {
      if (pattern[i + 1] === '*') {
        if (pattern[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else if (/[.+^\${}()|[\\]\\\\]/.test(ch)) {
      re += '\\\\' + ch;
    } else {
      re += ch;
    }
  }
  return new RegExp('^' + re + '$');
}

function isPathCoveredByGitignore(gitignoreText, relPath) {
  const normPath = String(relPath || '').replace(/^\\/+/, '').replace(/\\\\/g, '/');
  const baseName = normPath.split('/').pop() || normPath;
  let ignored = false;
  for (const rawLine of String(gitignoreText || '').split(/\\r?\\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const negated = line.startsWith('!');
    let rule = negated ? line.slice(1).trim() : line;
    if (!rule || rule.endsWith('/')) continue;
    const anchored = rule.startsWith('/');
    if (anchored) rule = rule.slice(1);
    const hasSlash = rule.includes('/');
    const matcher = globToRegExp(rule);
    const matched = anchored || hasSlash ? matcher.test(normPath) : matcher.test(baseName);
    if (matched) ignored = !negated;
  }
  return ignored;
}

function collectAudit(ctx) {
  const listed = ctx.workspace.listFiles({ maxFiles: 1200 });
  const envFiles = [];
  const templateFiles = [];
  let gitignoreText = '';

  for (const f of listed.files) {
    const base = f.path.split('/').pop() || '';
    if (base === '.gitignore') {
      try { gitignoreText += '\\n' + ctx.workspace.readText(f.path, 32 * 1024); } catch {}
    } else if (/^\\.env(?:\\.[a-z0-9_-]+)*\\.(?:example|sample|template)$/i.test(base)) {
      templateFiles.push(f.path);
    } else if (base === '.env' || /^\\.env(?:\\.[a-z0-9_-]+)+$/i.test(base)) {
      envFiles.push(f.path);
    }
  }

  const activeMap = new Map();
  for (const ef of envFiles) {
    try {
      const parsed = parseEnvKeys(ctx.workspace.readText(ef, 64 * 1024));
      for (const [k, info] of parsed.entries()) {
        const prev = activeMap.get(k);
        if (!prev || (!prev.hasValue && info.hasValue)) {
          activeMap.set(k, { ...info, file: ef });
        }
      }
    } catch {}
  }

  const templateKeys = new Set();
  for (const tf of templateFiles) {
    try {
      const parsed = parseEnvKeys(ctx.workspace.readText(tf, 64 * 1024));
      for (const k of parsed.keys()) templateKeys.add(k);
    } catch {}
  }

  const codeRefs = new Map();
  const codeFiles = listed.files.filter((f) => CODE_EXTS.includes(f.ext)).slice(0, 260);
  for (const cf of codeFiles) {
    try {
      const txt = ctx.workspace.readText(cf.path, 96 * 1024);
      const re = /(?:process\\.env|import\\.meta\\.env|os\\.environ\\.get)\\s*(?:\\.([A-Z][A-Z0-9_]{2,})|\\[\\s*['"]([A-Z][A-Z0-9_]{2,})['"]\\s*\\]|\\(\\s*['"]([A-Z][A-Z0-9_]{2,})['"])/g;
      let m = re.exec(txt);
      while (m !== null) {
        const k = m[1] || m[2] || m[3];
        if (k && !BUILTIN_ENV_KEYS.has(k)) {
          if (!codeRefs.has(k)) codeRefs.set(k, cf.path);
        }
        m = re.exec(txt);
      }
    } catch {}
  }

  const allKeys = new Set([...activeMap.keys(), ...templateKeys, ...codeRefs.keys()]);
  const items = [...allKeys].sort().map((key) => {
    const active = activeMap.get(key);
    const inTemplate = templateKeys.has(key);
    const refFile = codeRefs.get(key) || null;
    let status = 'ok';
    if ((inTemplate || refFile) && (!active || !active.hasValue)) {
      status = 'missing_in_env';
    } else if (active && templateFiles.length > 0 && !inTemplate) {
      status = 'missing_in_example';
    }
    return {
      key,
      status,
      inEnv: Boolean(active && active.hasValue),
      valueShape: active ? active.shape : '<missing>',
      inExample: inTemplate,
      referencedIn: refFile
    };
  });

  let gitignoreProtectsEnv = false;
  if (envFiles.length > 0) {
    const ignoredByGit =
      typeof ctx.workspace.isGitIgnored === 'function' ? ctx.workspace.isGitIgnored(envFiles) : [];
    const ignoredSet = new Set(Array.isArray(ignoredByGit) ? ignoredByGit : []);
    if (ignoredSet.size > 0) {
      gitignoreProtectsEnv = envFiles.every((f) => ignoredSet.has(f));
    } else {
      const hasGitHistory =
        typeof ctx.workspace.gitLog === 'function' && ctx.workspace.gitLog(1).length > 0;
      gitignoreProtectsEnv = hasGitHistory
        ? false
        : envFiles.every((f) => isPathCoveredByGitignore(gitignoreText, f));
    }
  } else {
    gitignoreProtectsEnv =
      isPathCoveredByGitignore(gitignoreText, '.env') ||
      /(?:^|\\n)\\s*(?:\\/|\\*\\*\\/)?\\.env\\.\\*\\s*(?:$|\\n)/m.test(gitignoreText);
  }

  return {
    root: listed.root,
    envFiles,
    templateFiles,
    gitignoreProtectsEnv,
    totalKeys: items.length,
    missingInEnvCount: items.filter((i) => i.status === 'missing_in_env').length,
    missingInExampleCount: items.filter((i) => i.status === 'missing_in_example').length,
    items
  };
}

export default {
  mcpTools: {
    async env_guard_audit(_args, ctx) {
      return collectAudit(ctx);
    },
    async env_guard_template(_args, ctx) {
      const audit = collectAudit(ctx);
      const lines = [
        '# Auto-generated sanitized .env.example by Phasor Env Guard',
        '# Never commit real secrets to version control.',
        ''
      ];
      for (const item of audit.items) {
        lines.push(item.key + '=' + buildPlaceholder(item.key));
      }
      return {
        keyCount: audit.items.length,
        template: lines.join('\\n') + '\\n'
      };
    }
  }
};\n`,
        skillMd: {
          slug: 'env-guard',
          content: `---
name: env-guard
description: Zero-leakage .env vs .env.example parity audit, codebase reference scanner, and sanitized template generator.
---

# Env Guard Guidelines
1. Run \`env_guard_audit\` to find missing environment variables required by \`.env.example\` or source code without ever reading raw secret values.
2. Run \`env_guard_template\` when updating \`.env.example\` so newly introduced environment keys stay documented safely.
`
        },
        uiHtml: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Env Guard</title>
  <style>
    ${sharedPanelCss}
    .tpl-pre { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 8px 10px; font-size: 11px; overflow-x: auto; margin: 8px 0 0; max-height: 180px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="title-wrap">
      <span class="badge">零明文泄露 · Env Guard</span>
      <h3>.env 环境变量一致性与安全体检</h3>
      <p id="sub" class="sub">准备比对 .env、.env.example 与源码引用...</p>
    </div>
    <button id="scan-btn" class="btn btn-primary">重新体检</button>
  </div>
  <div id="err" class="err-box" style="display:none"></div>
  <div id="content"><div class="empty">正在扫描环境变量与 .gitignore 护栏...</div></div>
  <script>
    ${sharedRpcHelper}
    const scanBtn = document.getElementById('scan-btn');
    const subEl = document.getElementById('sub');
    const errEl = document.getElementById('err');
    const contentEl = document.getElementById('content');

    async function runAudit() {
      scanBtn.disabled = true;
      errEl.style.display = 'none';
      try {
        const [res, tpl] = await Promise.all([
          callPluginTool('env_guard_audit', {}),
          callPluginTool('env_guard_template', {})
        ]);
        subEl.textContent = (res.envFiles.length ? res.envFiles.join(', ') : '未检测到 .env') + ' · 共 ' + res.totalKeys + ' 项变量';

        const rowsHtml = (res.items || []).length === 0
          ? '<div class="empty" style="padding:10px 0">未检测到 .env 文件或 process.env 变量引用</div>'
          : res.items.map((item) => {
              const pill = item.status === 'missing_in_env'
                ? '<span class="pill pill-rose">.env 缺失</span>'
                : item.status === 'missing_in_example'
                  ? '<span class="pill pill-amber">模板漏记</span>'
                  : '<span class="pill pill-emerald">已对齐</span>';
              return '<div class="row">' +
                '<div style="min-width:0;flex:1">' +
                  '<div style="display:flex;align-items:center;gap:6px"><span class="mono" style="font-weight:700">' + esc(item.key) + '</span>' + pill + '</div>' +
                  '<div class="sub">值状态: ' + esc(item.valueShape) + (item.referencedIn ? ' · 引用: ' + esc(item.referencedIn) : '') + '</div>' +
                '</div>' +
              '</div>';
            }).join('');

        contentEl.innerHTML =
          '<div class="kpi-grid">' +
            '<div class="kpi"><div class="kpi-label">识别变量</div><div class="kpi-val">' + res.totalKeys + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">.env 缺失</div><div class="kpi-val ' + (res.missingInEnvCount ? 'danger' : 'ok') + '">' + res.missingInEnvCount + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">模板漏记</div><div class="kpi-val ' + (res.missingInExampleCount ? 'warn' : 'ok') + '">' + res.missingInExampleCount + '</div></div>' +
            '<div class="kpi"><div class="kpi-label">.gitignore</div><div class="kpi-val ' + (res.gitignoreProtectsEnv ? 'ok' : 'danger') + '">' + (res.gitignoreProtectsEnv ? '已保护' : '高危') + '</div></div>' +
          '</div>' +
          '<div class="card">' +
            '<div class="card-title"><span>变量矩阵（密钥已自动脱敏）</span><button id="fix-env" class="btn btn-xs">@env-steward 补齐校验</button></div>' +
            rowsHtml +
          '</div>' +
          '<div class="card">' +
            '<div class="card-title"><span>脱敏 .env.example 模板预览</span><button id="copy-tpl" class="btn btn-xs">复制模板</button></div>' +
            '<pre class="tpl-pre mono">' + esc(tpl.template || '') + '</pre>' +
          '</div>';

        const copyBtn = document.getElementById('copy-tpl');
        if (copyBtn) {
          copyBtn.addEventListener('click', async () => {
            await copyPluginText(tpl.template || '');
            copyBtn.textContent = '已复制 ✓';
            setTimeout(() => { copyBtn.textContent = '复制模板'; }, 1500);
          });
        }
        const fixBtn = document.getElementById('fix-env');
        if (fixBtn) {
          fixBtn.addEventListener('click', () => {
            insertPrompt('@env-steward 请调用 env_guard_audit 与 env_guard_template 检查缺失环境变量、更新脱敏 .env.example，并核查 .gitignore 安全规则。');
          });
        }
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = 'block';
      } finally {
        scanBtn.disabled = false;
      }
    }

    scanBtn.addEventListener('click', runAudit);
    window.__onPhasorContext = (_task, changed) => { if (changed || !contentEl.querySelector('.kpi-grid')) runAudit(); };
  </script>
</body>
</html>`
      };
    }

    case 'com.phasor.git-storyteller': {
      baseManifest.contributes.skills = ['./skills/git-storyteller/SKILL.md'];
      baseManifest.contributes.slashCommands = [
        {
          name: 'git-story',
          title: { zh: '代码演进历史与热点考古', en: 'Git Evolution Storyteller' },
          description: {
            zh: '回溯核心文件的 Git 演进脉络、高频变更热点与责任分布',
            en: 'Trace Git evolution timeline, churn hotspots, and blame ownership'
          },
          promptTemplate:
            '@code-historian 请调用 `git_storyteller_hotspots` 与 `git_storyteller_file` 梳理目标模块的演进历史、高频修改原因与潜在回归风险：'
        }
      ];
      baseManifest.contributes.specialists = [
        {
          name: { zh: '代码考古专家', en: 'Code Historian' },
          handle: 'code-historian',
          description: {
            zh: '结合 git log --follow 与 git blame 解读祖传代码演进原因、边界约束与脆弱热点',
            en: 'Interprets file evolution history, churn hotspots, and historical constraints via Git log & blame'
          },
          systemPrompt:
            '你是代码考古与演进分析专家。在重构或排障前，请调用 `git_storyteller_hotspots` 和 `git_storyteller_file` 查明文件的历次关键变更与引入背景，避免破坏历史边界修复。',
          preferredAgentId: null
        }
      ];
      baseManifest.contributes.mcpTools = [
        {
          name: 'git_storyteller_hotspots',
          description:
            'Rank the most frequently modified hotspot files across recent Git commits in the active workspace.',
          inputSchema: {
            type: 'object',
            properties: {
              limitCommits: {
                type: 'number',
                description: 'Number of recent commits to analyze (default 120, max 300)'
              }
            }
          }
        },
        {
          name: 'git_storyteller_file',
          description:
            'Build a chronological evolution story (git log --follow + numstat + git blame ownership breakdown) for a workspace file.',
          inputSchema: {
            type: 'object',
            properties: {
              path: {
                type: 'string',
                description: 'Workspace-relative file path to inspect'
              },
              limit: {
                type: 'number',
                description: 'Maximum commits to include in the timeline (default 30)'
              }
            },
            required: ['path']
          }
        }
      ];
      baseManifest.contributes.uiPanels = [
        {
          id: 'git-storyteller',
          slot: 'inspector.tab',
          title: { zh: '代码考古', en: 'Git Story' },
          entry: './ui/index.html'
        }
      ];
      return {
        manifest: baseManifest,
        mainJs: `export default {
  mcpTools: {
    async git_storyteller_hotspots(args, ctx) {
      const limitCommits = Math.min(Math.max(Number(args?.limitCommits || 120), 10), 300);
      const hotspots = ctx.workspace.gitHotspots(limitCommits);
      const analyzedCommits =
        typeof ctx.workspace.gitCommitCount === 'function'
          ? ctx.workspace.gitCommitCount(limitCommits)
          : limitCommits;
      return {
        analyzedCommits,
        hotspots
      };
    },
    async git_storyteller_file(args, ctx) {
      const relPath = String(args?.path || '').trim();
      if (!relPath) {
        throw new Error('Parameter "path" (workspace-relative file path) is required');
      }
      return ctx.workspace.gitFileStory(relPath, Number(args?.limit || 30));
    }
  }
};\n`,
        skillMd: {
          slug: 'git-storyteller',
          content: `---
name: git-storyteller
description: Trace file evolution timelines, high-churn Git hotspots, and contributor blame ownership before refactoring legacy modules.
---

# Git Storyteller Guidelines
1. Call \`git_storyteller_hotspots\` to spot high-churn files where regressions frequently cluster.
2. Call \`git_storyteller_file\` on any unfamiliar file before major edits to understand why past fixes and architectural constraints were introduced.
`
        },
        uiHtml: `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>Git Storyteller</title>
  <style>
    ${sharedPanelCss}
    .search-bar { display: flex; gap: 6px; margin-bottom: 10px; }
    .path-input { flex: 1; border: 1px solid #CBD5E1; border-radius: 9px; padding: 6px 9px; font-size: 11.5px; background: #FFFFFF; outline: none; }
    .path-input:focus { border-color: #0284C7; }
    .chip { display: inline-flex; align-items: center; gap: 4px; border: 1px solid #E2E8F0; background: #F8FAFC; color: #334155; border-radius: 8px; padding: 3px 8px; font-size: 10.5px; cursor: pointer; margin: 0 5px 5px 0; }
    .chip.active { background: #0284C7; border-color: #0284C7; color: #FFFFFF; font-weight: 600; }
    .tl-item { position: relative; padding: 7px 0 7px 14px; border-left: 2px solid #BAE6FD; margin-left: 4px; }
    .tl-dot { position: absolute; left: -5px; top: 12px; width: 8px; height: 8px; border-radius: 999px; background: #0284C7; }
  </style>
</head>
<body>
  <div class="header">
    <div class="title-wrap">
      <span class="badge">代码演进时光机 · Git Storyteller</span>
      <h3>文件前世今生与热点考古</h3>
      <p id="sub" class="sub">准备扫描近期高频演进热点文件...</p>
    </div>
    <button id="reload-btn" class="btn btn-primary">刷新热点</button>
  </div>
  <div id="err" class="err-box" style="display:none"></div>
  <div class="search-bar">
    <input id="path-input" class="path-input mono" placeholder="输入工作区相对路径，如 packages/protocol/src/index.ts" />
    <button id="trace-btn" class="btn">追溯文件</button>
  </div>
  <div id="content"><div class="empty">正在分析 Git 历史演进热点...</div></div>
  <script>
    ${sharedRpcHelper}
    const reloadBtn = document.getElementById('reload-btn');
    const traceBtn = document.getElementById('trace-btn');
    const pathInput = document.getElementById('path-input');
    const subEl = document.getElementById('sub');
    const errEl = document.getElementById('err');
    const contentEl = document.getElementById('content');
    let hotspots = [];
    let activePath = '';

    async function loadHotspots() {
      reloadBtn.disabled = true;
      errEl.style.display = 'none';
      try {
        const res = await callPluginTool('git_storyteller_hotspots', { limitCommits: 120 });
        hotspots = res.hotspots || [];
        subEl.textContent = '近 ' + res.analyzedCommits + ' 次提交识别出 ' + hotspots.length + ' 个高频演进文件';
        if (!activePath && hotspots[0]) {
          activePath = hotspots[0].path;
          pathInput.value = activePath;
        }
        await renderStory();
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = 'block';
      } finally {
        reloadBtn.disabled = false;
      }
    }

    async function renderStory() {
      let story = null;
      if (activePath) {
        try {
          story = await callPluginTool('git_storyteller_file', { path: activePath, limit: 25 });
        } catch (err) {
          errEl.textContent = err instanceof Error ? err.message : String(err);
          errEl.style.display = 'block';
        }
      }

      const chipsHtml = hotspots.length === 0
        ? '<div class="empty" style="padding:6px 0">暂无 Git 提交热点</div>'
        : hotspots.slice(0, 10).map((h) =>
            '<button class="chip mono ' + (h.path === activePath ? 'active' : '') + '" data-file="' + esc(h.path) + '">' +
              esc(h.path.split('/').slice(-2).join('/')) + ' (' + h.commits + ')' +
            '</button>'
          ).join('');

      const storyHtml = !story ? '' :
        '<div class="kpi-grid">' +
          '<div class="kpi"><div class="kpi-label">回溯提交</div><div class="kpi-val">' + story.totalCommitsShown + '</div></div>' +
          '<div class="kpi"><div class="kpi-label">累计新增</div><div class="kpi-val ok">+' + story.totalAdditions + '</div></div>' +
          '<div class="kpi"><div class="kpi-label">累计删改</div><div class="kpi-val warn">-' + story.totalDeletions + '</div></div>' +
          '<div class="kpi"><div class="kpi-label">最早记录</div><div class="kpi-val" style="font-size:12px">' + esc(story.createdDate || '-') + '</div></div>' +
        '</div>' +
        '<div class="card">' +
          '<div class="card-title"><span>Blame 行级责任分布</span><button id="ask-story" class="btn btn-xs">@code-historian 解读脉络</button></div>' +
          ((story.ownership || []).length === 0
            ? '<div class="sub">暂无 Blame 统计</div>'
            : story.ownership.map((o) =>
                '<div class="row"><div style="flex:1"><div style="display:flex;justify-content:space-between"><span>' + esc(o.author) + '</span><span class="mono sub">' + o.lines + ' 行 (' + o.percent + '%)</span></div><div class="bar-track"><div class="bar-fill" style="width:' + Math.max(4, o.percent) + '%"></div></div></div></div>'
              ).join('')) +
        '</div>' +
        '<div class="card">' +
          '<div class="card-title"><span class="mono">' + esc(story.path) + ' 演进时间轴</span></div>' +
          ((story.timeline || []).map((c) =>
            '<div class="tl-item">' +
              '<span class="tl-dot"></span>' +
              '<div style="display:flex;justify-content:space-between;gap:6px">' +
                '<span style="font-weight:600">' + esc(c.subject) + '</span>' +
                '<span class="mono pill pill-sky">' + esc(c.shortSha) + '</span>' +
              '</div>' +
              '<div class="sub">' + esc(c.date) + ' · ' + esc(c.author) + ' · <span style="color:#059669">+' + c.additions + '</span> / <span style="color:#E11D48">-' + c.deletions + '</span></div>' +
            '</div>'
          ).join('') || '<div class="empty">暂无提交历史</div>') +
        '</div>';

      contentEl.innerHTML =
        '<div class="card"><div class="card-title"><span>高频变更热点文件 Top 10</span></div><div>' + chipsHtml + '</div></div>' +
        storyHtml;

      contentEl.querySelectorAll('[data-file]').forEach((b) => {
        b.addEventListener('click', () => {
          activePath = b.getAttribute('data-file') || '';
          pathInput.value = activePath;
          errEl.style.display = 'none';
          renderStory();
        });
      });
      const askBtn = document.getElementById('ask-story');
      if (askBtn && story) {
        askBtn.addEventListener('click', () => {
          insertPrompt('@code-historian 请调用 git_storyteller_file 深入解读文件 ' + story.path + ' 的历史演进脉络、历次重构动机以及修改时需要小心保留的边界逻辑。');
        });
      }
    }

    traceBtn.addEventListener('click', () => {
      const val = pathInput.value.trim();
      if (!val) return;
      activePath = val;
      errEl.style.display = 'none';
      renderStory();
    });
    pathInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') traceBtn.click(); });
    reloadBtn.addEventListener('click', loadHotspots);
    window.__onPhasorContext = (_task, changed) => { if (changed || hotspots.length === 0) loadHotspots(); };
  </script>
</body>
</html>`
      };
    }

    default:
      return null;
  }
}
