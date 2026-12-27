import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import {
  type ActivePluginTheme,
  type CustomAcpAgentConfig,
  type CustomMcpServer,
  type InstallPluginInput,
  type MarketplacePluginEntry,
  type MarketplaceRegistry,
  MarketplaceRegistrySchema,
  type PhasorPluginManifest,
  PhasorPluginManifestSchema,
  type PluginPackageResult,
  type PluginPermission,
  type PluginRegistrySource,
  type PluginUiSlot,
  type PromptSnippet,
  type RuntimePluginInfo,
  resolveLocalizedText,
  type ScaffoldPluginInput,
  type SpecialistPreset,
  type StoredPluginState,
  type UpdatePluginStateInput
} from '@phasor/protocol';
import { buildBundledPluginSource } from './builtin-plugins.js';
import type { McpToolDefinition } from './mcp-server.js';
import { packageLocalPluginForMarketplace } from './plugin-packager.js';

export interface SyncedPluginTaskDraft {
  externalId?: string;
  title: string;
  description: string;
  priority?: 'low' | 'normal' | 'medium' | 'high' | 'urgent';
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

function toBilingual(
  val: string | { zh: string; en: string } | undefined,
  fallback = ''
): { zh: string; en: string } {
  if (!val) return { zh: fallback, en: fallback };
  if (typeof val === 'string') return { zh: val, en: val };
  return { zh: val.zh || val.en || fallback, en: val.en || val.zh || fallback };
}

function compareSemVer(candidate: string, current: string): number {
  const a = candidate
    .replace(/^v/i, '')
    .split('-')[0]!
    .split('.')
    .map((n) => Number(n) || 0);
  const b = current
    .replace(/^v/i, '')
    .split('-')[0]!
    .split('.')
    .map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i += 1) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

function resolveRealPathOrNearest(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    return fs.realpathSync(resolved);
  } catch {
    const missingParts: string[] = [];
    let current = resolved;
    while (true) {
      const parent = path.dirname(current);
      if (parent === current) return resolved;
      missingParts.unshift(path.basename(current));
      current = parent;
      try {
        const realParent = fs.realpathSync(current);
        return path.join(realParent, ...missingParts);
      } catch {
        // Walk up until an existing ancestor is found
      }
    }
  }
}

function isRelativePathOutside(rel: string): boolean {
  return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
}

const WORKER_EXTERNAL_NODE_SQLITE_SCRIPT = `
const { DatabaseSync } = require('node:sqlite');
const cfg = JSON.parse(process.argv[1]);
const quote = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const norm = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Uint8Array || Buffer.isBuffer(v)) {
    return '<BLOB ' + v.byteLength + 'B>';
  }
  return v;
};
const readCapped = (stmt, limit) => {
  const out = [];
  if (typeof stmt.iterate === 'function') {
    for (const row of stmt.iterate()) {
      out.push(row);
      if (out.length > limit) break;
    }
  } else {
    out.push(...stmt.all().slice(0, limit + 1));
  }
  return out;
};
const db = new DatabaseSync(cfg.filePath, { readOnly: true });
try {
  const rawTables = db
    .prepare("SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type ASC, name ASC")
    .all();
  const tables = rawTables.map((t) => {
    let rowCount = null;
    let columns = [];
    try {
      const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM ' + quote(t.name)).get();
      if (cnt && cnt.cnt !== undefined) rowCount = Number(cnt.cnt);
    } catch {}
    try {
      columns = db.prepare('PRAGMA table_info(' + quote(t.name) + ')').all().map((c) => ({
        name: String(c.name || ''),
        type: String(c.type || 'ANY'),
        notNull: Boolean(c.notnull),
        primaryKey: Boolean(c.pk)
      }));
    } catch {}
    return { name: String(t.name), type: t.type === 'view' ? 'view' : 'table', rowCount, columns };
  });
  if (cfg.customSql) {
    const rawRows = readCapped(db.prepare(cfg.customSql), cfg.safeLimit);
    const truncated = rawRows.length > cfg.safeLimit;
    const rows = (truncated ? rawRows.slice(0, cfg.safeLimit) : rawRows).map((r) => {
      const out = {};
      for (const [k, v] of Object.entries(r || {})) out[k] = norm(v);
      return out;
    });
    const columns = rows[0] ? Object.keys(rows[0]) : [];
    process.stdout.write(JSON.stringify({
      tables,
      activeTable: cfg.requestedTable || null,
      executedQuery: cfg.customSql,
      columns,
      rows,
      truncated
    }));
    process.exit(0);
  }
  const active = (cfg.requestedTable ? tables.find((t) => t.name === cfg.requestedTable) : null) || tables[0] || null;
  if (!active) {
    process.stdout.write(JSON.stringify({ tables: [], activeTable: null, columns: [], rows: [], truncated: false }));
    process.exit(0);
  }
  const rawRows = readCapped(db.prepare('SELECT * FROM ' + quote(active.name) + ' LIMIT ' + (cfg.safeLimit + 1)), cfg.safeLimit);
  const truncated = rawRows.length > cfg.safeLimit;
  const rows = (truncated ? rawRows.slice(0, cfg.safeLimit) : rawRows).map((r) => {
    const out = {};
    for (const [k, v] of Object.entries(r || {})) out[k] = norm(v);
    return out;
  });
  const columns = active.columns.length > 0
    ? active.columns.map((c) => c.name)
    : (rows[0] ? Object.keys(rows[0]) : []);
  process.stdout.write(JSON.stringify({ tables, activeTable: active.name, columns, rows, truncated }));
} finally {
  db.close();
}
`;

const WORKER_PYTHON_SQLITE_SCRIPT = `
import json, pathlib, sqlite3, sys

cfg = json.loads(sys.argv[1])
uri = pathlib.Path(cfg["filePath"]).resolve().as_uri() + "?mode=ro"

def quote(s):
    return '"' + str(s).replace('"', '""') + '"'

def norm(v):
    if v is None:
        return None
    if isinstance(v, (bytes, bytearray, memoryview)):
        return f"<BLOB {len(bytes(v))}B>"
    return v

conn = sqlite3.connect(uri, uri=True)
conn.row_factory = sqlite3.Row
try:
    cur = conn.cursor()
    cur.execute("SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type ASC, name ASC")
    raw_tables = cur.fetchall()
    tables = []
    for t in raw_tables:
        t_name = str(t["name"])
        t_type = "view" if t["type"] == "view" else "table"
        row_count = None
        cols = []
        try:
            c2 = conn.execute("SELECT COUNT(*) AS cnt FROM " + quote(t_name)).fetchone()
            if c2 is not None:
                row_count = int(c2["cnt"])
        except Exception:
            row_count = None
        try:
            for c in conn.execute("PRAGMA table_info(" + quote(t_name) + ")").fetchall():
                cols.append({
                    "name": str(c["name"] or ""),
                    "type": str(c["type"] or "ANY"),
                    "notNull": bool(c["notnull"]),
                    "primaryKey": bool(c["pk"])
                })
        except Exception:
            cols = []
        tables.append({"name": t_name, "type": t_type, "rowCount": row_count, "columns": cols})

    limit = int(cfg["safeLimit"])
    custom_sql = cfg.get("customSql") or ""
    if custom_sql:
        rcur = conn.execute(custom_sql)
        fetched = rcur.fetchmany(limit + 1)
        truncated = len(fetched) > limit
        sliced = fetched[:limit] if truncated else fetched
        rows = [{k: norm(r[k]) for k in r.keys()} for r in sliced]
        columns = [d[0] for d in (rcur.description or [])] if rcur.description else (list(rows[0].keys()) if rows else [])
        out = {
            "tables": tables,
            "activeTable": cfg.get("requestedTable"),
            "executedQuery": custom_sql,
            "columns": columns,
            "rows": rows,
            "truncated": truncated
        }
    else:
        req = cfg.get("requestedTable")
        active = next((t for t in tables if req and t["name"] == req), None) or (tables[0] if tables else None)
        if active is None:
            out = {"tables": [], "activeTable": None, "columns": [], "rows": [], "truncated": False}
        else:
            rcur = conn.execute(f"SELECT * FROM {quote(active['name'])} LIMIT {limit + 1}")
            fetched = rcur.fetchmany(limit + 1)
            truncated = len(fetched) > limit
            sliced = fetched[:limit] if truncated else fetched
            rows = [{k: norm(r[k]) for k in r.keys()} for r in sliced]
            columns = [c["name"] for c in active["columns"]] if active["columns"] else ([d[0] for d in (rcur.description or [])])
            out = {"tables": tables, "activeTable": active["name"], "columns": columns, "rows": rows, "truncated": truncated}
    sys.stdout.buffer.write(json.dumps(out).encode("utf-8"))
finally:
    conn.close()
`;

const ISOLATED_WORKER_SCRIPT = `
import { execFile, execFileSync } from 'node:child_process';
import dns from 'node:dns';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { parentPort, workerData } from 'node:worker_threads';

const execFileAsync = promisify(execFile);
const EXTERNAL_NODE_SQLITE_SCRIPT = ${JSON.stringify(WORKER_EXTERNAL_NODE_SQLITE_SCRIPT)};
const PYTHON_SQLITE_SCRIPT = ${JSON.stringify(WORKER_PYTHON_SQLITE_SCRIPT)};

const IGNORED_DIRS = new Set([
  '.git', 'node_modules', 'dist', 'build', '.next', '.nuxt', '.turbo',
  'coverage', 'target', 'vendor', '.venv', '__pycache__', '.gradle', 'out', 'Pods', '.cache'
]);

function normalizeHostToken(hostname) {
  return String(hostname || '').trim().toLowerCase().replace(/^\\[|\\]$/g, '').replace(/\\.+$/, '');
}

function isAllowedNetworkHost(hostname, permissions) {
  const host = normalizeHostToken(hostname);
  if (!host) return false;
  for (const perm of permissions) {
    if (perm === 'network:*') return true;
    if (perm.startsWith('network:')) {
      const allowed = normalizeHostToken(perm.slice('network:'.length));
      if (host === allowed || host.endsWith('.' + allowed)) {
        return true;
      }
    }
  }
  return false;
}

function hasExplicitHostPermission(hostname, permissions) {
  const host = normalizeHostToken(hostname);
  if (!host) return false;
  for (const perm of permissions) {
    if (!perm.startsWith('network:') || perm === 'network:*') continue;
    if (normalizeHostToken(perm.slice('network:'.length)) === host) {
      return true;
    }
  }
  return false;
}

function isLoopbackHost(hostname) {
  const raw = String(hostname || '').trim().toLowerCase();
  if (!raw) return true;
  const stripped = raw.startsWith('[') && raw.endsWith(']') ? raw.slice(1, -1) : raw;
  const noDot = stripped.replace(/\\.+$/, '');
  if (noDot === 'localhost' || noDot.endsWith('.localhost')) return true;
  if (noDot === '::1' || noDot === '::' || noDot === '0:0:0:0:0:0:0:1' || noDot === '0:0:0:0:0:0:0:0') return true;
  if (/^127\\./.test(noDot)) return true;
  if (/^0\\./.test(noDot) || noDot === '0.0.0.0') return true;
  if (/^169\\.254\\./.test(noDot)) return true;
  if (/^fe[89ab][0-9a-f]:/i.test(noDot)) return true;
  if (/^::ffff:(?:127\\.|0\\.|169\\.254\\.|7f[0-9a-f]{2}:|0{1,4}:|a9fe:)/i.test(noDot)) return true;
  return false;
}

async function validateRequestUrl(rawUrl, permissions) {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only HTTP/HTTPS URLs are supported in plugin http client');
  }
  if (!isAllowedNetworkHost(parsed.hostname, permissions)) {
    throw new Error(\`Network access to "\${parsed.hostname}" is not declared in phasor-plugin.json permissions\`);
  }
  if (!hasExplicitHostPermission(parsed.hostname, permissions)) {
    if (isLoopbackHost(parsed.hostname)) {
      throw new Error('Loopback and link-local requests require explicit hostname permission in phasor-plugin.json');
    }
    const hostToken = normalizeHostToken(parsed.hostname);
    if (hostToken && !net.isIP(hostToken)) {
      const records = await dns.promises.lookup(hostToken, { all: true }).catch(() => []);
      for (const rec of records) {
        if (rec && isLoopbackHost(rec.address)) {
          throw new Error(\`DNS resolution for "\${parsed.hostname}" points to restricted address "\${rec.address}"\`);
        }
      }
    }
  }
  return parsed;
}

async function checkedRequest(url, options = {}, permissions = []) {
  const timeoutMs = Math.min(Math.max(Number(options.timeoutMs || 12000), 500), 14000);
  const MAX_REDIRECTS = 5;
  let currentUrl = String(url);
  let currentMethod = String(options.method || 'GET').toUpperCase();
  let currentHeaders = { ...(options.headers || {}) };
  let currentBody = undefined;
  if (options.body !== undefined) {
    if (typeof options.body === 'string') {
      currentBody = options.body;
    } else {
      currentBody = JSON.stringify(options.body);
      if (!currentHeaders['Content-Type'] && !currentHeaders['content-type']) {
        currentHeaders['Content-Type'] = 'application/json';
      }
    }
  }

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const parsed = await validateRequestUrl(currentUrl, permissions);
    const res = await fetch(parsed.href, {
      method: currentMethod,
      headers: currentHeaders,
      body: currentBody,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) {
        const text = await res.text();
        return { ok: res.ok, status: res.status, text };
      }
      if (hop >= MAX_REDIRECTS) {
        throw new Error('Too many HTTP redirects in plugin http client (max 5)');
      }
      try { await res.arrayBuffer(); } catch {}
      const nextParsed = new URL(loc, parsed.href);
      if (nextParsed.origin !== parsed.origin) {
        const cleaned = {};
        for (const [k, v] of Object.entries(currentHeaders)) {
          const lk = k.toLowerCase();
          if (lk !== 'authorization' && lk !== 'cookie') cleaned[k] = v;
        }
        currentHeaders = cleaned;
      }
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && currentMethod === 'POST')) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      currentUrl = nextParsed.href;
      continue;
    }
    const text = await res.text();
    return { ok: res.ok, status: res.status, text };
  }
  throw new Error('Too many HTTP redirects in plugin http client (max 5)');
}

function resolveRealOrNearest(targetPath) {
  const resolved = path.resolve(targetPath);
  try {
    return fs.realpathSync(resolved);
  } catch {
    const missing = [];
    let current = resolved;
    while (true) {
      const parent = path.dirname(current);
      if (parent === current) return resolved;
      missing.unshift(path.basename(current));
      current = parent;
      try {
        const realParent = fs.realpathSync(current);
        return path.join(realParent, ...missing);
      } catch {}
    }
  }
}

function isRelOutside(rel) {
  return rel === '..' || rel.startsWith('..' + path.sep) || path.isAbsolute(rel);
}

function stripSqlLiteralsAndComments(sql) {
  let out = '';
  const s = String(sql || '');
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    const next = s[i + 1];
    if (ch === '-' && next === '-') {
      i += 2;
      while (i < s.length && s[i] !== '\\n') i += 1;
      out += ' ';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i += 1;
      i += 2;
      out += ' ';
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '\`') {
      const q = ch;
      i += 1;
      while (i < s.length) {
        if (s[i] === q) {
          if (s[i + 1] === q) {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      out += ' ';
      continue;
    }
    if (ch === '[') {
      i += 1;
      while (i < s.length && s[i] !== ']') i += 1;
      if (i < s.length && s[i] === ']') i += 1;
      out += ' ';
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function isNodeVersionWithSqlite(versionStr) {
  const clean = String(versionStr || '').trim().replace(/^v/i, '');
  const parts = clean.split('.');
  const major = Number.parseInt(parts[0] || '0', 10);
  const minor = Number.parseInt(parts[1] || '0', 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return false;
  return major > 22 || (major === 22 && minor >= 5);
}

let cachedWorkerNodeBin = undefined;
async function findExternalNodeWithSqlite() {
  if (cachedWorkerNodeBin !== undefined) return cachedWorkerNodeBin;
  const isWin = process.platform === 'win32';
  const binName = isWin ? 'node.exe' : 'node';
  const skipExecPath = Boolean(process.versions.electron) ? path.resolve(process.execPath) : null;
  const candidates = [];
  const seen = new Set();
  const addCandidate = (rawPath) => {
    if (!rawPath || !String(rawPath).trim()) return;
    const resolved = path.resolve(String(rawPath).trim());
    const key = isWin ? resolved.toLowerCase() : resolved;
    if (skipExecPath && (isWin ? skipExecPath.toLowerCase() : skipExecPath) === key) return;
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(resolved);
  };
  if (!process.versions.electron && isNodeVersionWithSqlite(process.versions.node)) {
    addCandidate(process.execPath);
  }
  const pathEnv = process.env.PATH || process.env.Path || '';
  for (const entry of pathEnv.split(path.delimiter)) {
    if (entry.trim()) addCandidate(path.join(entry.trim(), binName));
  }
  if (isWin) {
    addCandidate('C:\\\\Program Files\\\\nodejs\\\\node.exe');
    if (process.env.ProgramFiles) addCandidate(path.join(process.env.ProgramFiles, 'nodejs', 'node.exe'));
    if (process.env.NVM_SYMLINK) addCandidate(path.join(process.env.NVM_SYMLINK, 'node.exe'));
  } else {
    addCandidate('/opt/homebrew/bin/node');
    addCandidate('/usr/local/bin/node');
    addCandidate('/usr/bin/node');
  }
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const { stdout } = await execFileAsync(candidate, ['-p', 'process.versions.node'], {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 3000
      });
      if (isNodeVersionWithSqlite(stdout)) {
        cachedWorkerNodeBin = candidate;
        return candidate;
      }
    } catch {}
  }
  cachedWorkerNodeBin = null;
  return null;
}

function isMissingBuiltinSqliteError(err) {
  const code = err && typeof err === 'object' ? err.code : undefined;
  if (code === 'ERR_UNKNOWN_BUILTIN_MODULE' || code === 'MODULE_NOT_FOUND') return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /node:sqlite/i.test(msg);
}

async function inspectSqliteViaExternalFallback(filePath, safeRel, sizeBytes, requestedTable, customSql, safeLimit) {
  const payload = JSON.stringify({
    filePath,
    requestedTable: requestedTable || null,
    customSql: customSql || '',
    safeLimit
  });

  const nodeBin = await findExternalNodeWithSqlite();
  if (nodeBin) {
    try {
      const { stdout } = await execFileAsync(
        nodeBin,
        ['--no-warnings', '-e', EXTERNAL_NODE_SQLITE_SCRIPT, payload],
        { encoding: 'utf8', windowsHide: true, timeout: 8000, maxBuffer: 8 * 1024 * 1024 }
      );
      if (stdout.trim()) {
        return { path: safeRel, sizeBytes, ...JSON.parse(stdout) };
      }
    } catch (err) {
      if (customSql && err && typeof err === 'object' && String(err.stderr || '').includes('SQLITE')) {
        throw new Error(String(err.stderr || err.message).trim());
      }
    }
  }

  const pyBins = process.platform === 'win32' ? ['python', 'python3', 'py'] : ['python3', 'python'];
  for (const pyBin of pyBins) {
    try {
      const pyArgs = pyBin === 'py'
        ? ['-3', '-c', PYTHON_SQLITE_SCRIPT, payload]
        : ['-c', PYTHON_SQLITE_SCRIPT, payload];
      const { stdout } = await execFileAsync(pyBin, pyArgs, {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 8000,
        maxBuffer: 8 * 1024 * 1024
      });
      if (stdout.trim()) {
        return { path: safeRel, sizeBytes, ...JSON.parse(stdout) };
      }
    } catch (err) {
      if (customSql && err && typeof err === 'object' && /OperationalError|DatabaseError/i.test(String(err.stderr || ''))) {
        throw new Error(String(err.stderr || err.message).trim());
      }
    }
  }

  const quoteIdent = (ident) => '"' + String(ident).replace(/"/g, '""') + '"';
  const runSqliteCliJson = async (sql) => {
    const { stdout } = await execFileAsync('sqlite3', ['-readonly', '-json', filePath, sql], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 8000,
      maxBuffer: 8 * 1024 * 1024
    });
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [];
  };

  const rawTables = await runSqliteCliJson(
    "SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type ASC, name ASC"
  );
  const tables = [];
  for (const t of rawTables) {
    const name = String(t.name || '');
    const type = t.type === 'view' ? 'view' : 'table';
    let rowCount = null;
    let columns = [];
    try {
      const cntRows = await runSqliteCliJson('SELECT COUNT(*) AS cnt FROM ' + quoteIdent(name));
      if (cntRows[0] && cntRows[0].cnt !== undefined) rowCount = Number(cntRows[0].cnt);
    } catch {}
    try {
      const pragmaRows = await runSqliteCliJson('PRAGMA table_info(' + quoteIdent(name) + ')');
      columns = pragmaRows.map((c) => ({
        name: String(c.name || ''),
        type: String(c.type || 'ANY'),
        notNull: Boolean(c.notnull),
        primaryKey: Boolean(c.pk)
      }));
    } catch {}
    tables.push({ name, type, rowCount, columns });
  }

  if (customSql) {
    const rawRows = await runSqliteCliJson(customSql);
    const truncated = rawRows.length > safeLimit;
    const rows = truncated ? rawRows.slice(0, safeLimit) : rawRows;
    const columns = rows[0] ? Object.keys(rows[0]) : [];
    return {
      path: safeRel,
      sizeBytes,
      tables,
      activeTable: requestedTable || null,
      executedQuery: customSql,
      columns,
      rows,
      truncated
    };
  }

  const active = (requestedTable ? tables.find((t) => t.name === requestedTable) : null) || tables[0] || null;
  if (!active) {
    return { path: safeRel, sizeBytes, tables: [], activeTable: null, columns: [], rows: [], truncated: false };
  }
  const rawRows = await runSqliteCliJson('SELECT * FROM ' + quoteIdent(active.name) + ' LIMIT ' + (safeLimit + 1));
  const truncated = rawRows.length > safeLimit;
  const rows = truncated ? rawRows.slice(0, safeLimit) : rawRows;
  const columns = active.columns.length > 0
    ? active.columns.map((c) => c.name)
    : (rows[0] ? Object.keys(rows[0]) : []);
  return { path: safeRel, sizeBytes, tables, activeTable: active.name, columns, rows, truncated };
}

function createWorkspaceApi(rootDir, permissions) {
  const requirePerm = () => {
    if (!permissions.includes('filesystem:worktree-read')) {
      throw new Error('Workspace read access requires "filesystem:worktree-read" permission in phasor-plugin.json');
    }
    if (!rootDir || !fs.existsSync(rootDir)) {
      throw new Error('No active workspace directory is available for this task');
    }
    return resolveRealOrNearest(rootDir);
  };

  const resolveInside = (base, relPath) => {
    const realBase = resolveRealOrNearest(base);
    const clean = String(relPath || '').replace(/^[/\\\\]+/, '');
    const candidate = path.resolve(realBase, clean);
    const realTarget = resolveRealOrNearest(candidate);
    const rel = path.relative(realBase, realTarget);
    if (!rel || isRelOutside(rel)) {
      throw new Error('Access outside workspace root is denied');
    }
    return realTarget;
  };

  const runGit = (base, args) => {
    try {
      return execFileSync('git', ['-c', 'core.quotepath=false', ...args], {
        cwd: base,
        encoding: 'utf8',
        windowsHide: true,
        timeout: 5000,
        maxBuffer: 2 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe']
      });
    } catch {
      return '';
    }
  };

  return {
    root: rootDir || null,
    listFiles(opts = {}) {
      const base = requirePerm();
      const maxFiles = Math.min(Math.max(Number(opts.maxFiles || 400), 1), 1500);
      const extSet = Array.isArray(opts.extensions) && opts.extensions.length > 0
        ? new Set(opts.extensions.map((e) => String(e).toLowerCase()))
        : null;
      const includeLineCount = Boolean(opts.includeLineCount);
      const files = [];
      let truncated = false;

      const walk = (dir, depth) => {
        if (depth > 8 || truncated) return;
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const ent of entries) {
          if (truncated) return;
          if (ent.isSymbolicLink()) continue;
          if (ent.isDirectory()) {
            if (IGNORED_DIRS.has(ent.name)) continue;
            walk(path.join(dir, ent.name), depth + 1);
          } else if (ent.isFile()) {
            const full = path.join(dir, ent.name);
            const ext = path.extname(ent.name).toLowerCase();
            if (extSet && !extSet.has(ext)) continue;
            let st;
            try { st = fs.statSync(full); } catch { continue; }
            const rel = path.relative(base, full).replace(/\\\\/g, '/');
            const rec = { path: rel, size: st.size, ext };
            if (includeLineCount && st.size <= 512 * 1024) {
              try {
                const raw = fs.readFileSync(full, 'utf8');
                rec.lines = raw ? raw.split(/\\r?\\n/).length : 0;
              } catch {
                rec.lines = 0;
              }
            }
            files.push(rec);
            if (files.length >= maxFiles) {
              truncated = true;
              return;
            }
          }
        }
      };

      walk(base, 0);
      return { root: base, truncated, files };
    },
    readText(relPath, maxBytes = 262144) {
      const base = requirePerm();
      const target = resolveInside(base, relPath);
      const limit = Math.min(Math.max(Number(maxBytes || 262144), 1024), 524288);
      const fd = fs.openSync(target, 'r');
      try {
        const buf = Buffer.alloc(limit);
        const bytesRead = fs.readSync(fd, buf, 0, limit, 0);
        return buf.subarray(0, bytesRead).toString('utf8');
      } finally {
        fs.closeSync(fd);
      }
    },
    isGitIgnored(relPaths) {
      const base = requirePerm();
      const list = Array.isArray(relPaths) ? relPaths : [relPaths];
      const safeRels = [];
      for (const item of list.slice(0, 64)) {
        try {
          const target = resolveInside(base, String(item || ''));
          safeRels.push(path.relative(base, target).replace(/\\\\/g, '/'));
        } catch {
          // Skip invalid or out-of-workspace paths
        }
      }
      if (safeRels.length === 0) return [];
      const raw = runGit(base, ['check-ignore', '--', ...safeRels]);
      return raw
        .split(/\\r?\\n/)
        .map((line) => line.trim().replace(/\\\\/g, '/'))
        .filter(Boolean);
    },
    gitStatus() {
      const base = requirePerm();
      const branch = runGit(base, ['rev-parse', '--abbrev-ref', 'HEAD']).trim() || 'HEAD';
      const raw = runGit(base, ['status', '--porcelain=v1']);
      const entries = raw
        .split(/\\r?\\n/)
        .filter((l) => l.length >= 4)
        .map((l) => ({ status: l.slice(0, 2).trim() || 'M', path: l.slice(3).trim() }));
      return { branch, entries };
    },
    gitDiff(maxChars = 120000) {
      const base = requirePerm();
      const cap = Math.min(Math.max(Number(maxChars || 120000), 4000), 200000);
      const headDiff = runGit(base, ['diff', 'HEAD', '--unified=3']);
      const combined = headDiff || (runGit(base, ['diff', '--unified=3']) + '\\n' + runGit(base, ['diff', '--cached', '--unified=3']));
      return combined.slice(0, cap);
    },
    gitLog(limit = 25) {
      const base = requirePerm();
      const n = Math.min(Math.max(Number(limit || 25), 1), 80);
      const raw = runGit(base, ['log', '-n', String(n), '--pretty=format:%h%x1f%s%x1f%an%x1f%ad', '--date=short']);
      return raw
        .split(/\\r?\\n/)
        .filter(Boolean)
        .map((line) => {
          const [sha, subject, author, date] = line.split('\\x1f');
          return { sha: sha || '', subject: subject || '', author: author || '', date: date || '' };
        });
    },
    gitCommitCount(limitCommits = 120) {
      const base = requirePerm();
      const n = Math.min(Math.max(Number(limitCommits || 120), 10), 300);
      const raw = runGit(base, ['rev-list', '--count', '-n', String(n), 'HEAD']).trim();
      const parsed = Number.parseInt(raw, 10);
      return Number.isFinite(parsed) ? parsed : 0;
    },
    gitHotspots(limitCommits = 120) {
      const base = requirePerm();
      const n = Math.min(Math.max(Number(limitCommits || 120), 10), 300);
      const raw = runGit(base, ['log', '-n', String(n), '--name-only', '--pretty=format:__COMMIT__%h%x1f%ad', '--date=short']);
      const counts = new Map();
      let curSha = '';
      let curDate = '';
      for (const line of raw.split(/\\r?\\n/)) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        if (trimmed.startsWith('__COMMIT__')) {
          const [sha, date] = trimmed.slice('__COMMIT__'.length).split('\\x1f');
          curSha = sha || '';
          curDate = date || '';
          continue;
        }
        const rec = counts.get(trimmed) || { path: trimmed, commits: 0, lastSha: curSha, lastDate: curDate };
        rec.commits += 1;
        counts.set(trimmed, rec);
      }
      return [...counts.values()]
        .filter((item) => {
          try {
            const full = resolveInside(base, item.path);
            return fs.existsSync(full) && fs.statSync(full).isFile();
          } catch {
            return false;
          }
        })
        .sort((a, b) => b.commits - a.commits)
        .slice(0, 20);
    },
    gitFileStory(relPath, limit = 30) {
      const base = requirePerm();
      const target = resolveInside(base, relPath);
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        throw new Error(\`File not found in workspace: \${relPath}\`);
      }
      const safeRel = path.relative(base, target).replace(/\\\\/g, '/');
      const n = Math.min(Math.max(Number(limit || 30), 1), 80);
      const logRaw = runGit(base, [
        'log', '--follow', '-n', String(n), '--numstat',
        '--pretty=format:__COMMIT__%h%x1f%H%x1f%an%x1f%ad%x1f%s',
        '--date=short', '--', safeRel
      ]);
      const timeline = [];
      let current = null;
      let totalAdditions = 0;
      let totalDeletions = 0;
      for (const line of logRaw.split(/\\r?\\n/)) {
        if (line.startsWith('__COMMIT__')) {
          if (current) timeline.push(current);
          const [shortSha, sha, author, date, subject] = line.slice('__COMMIT__'.length).split('\\x1f');
          current = {
            shortSha: shortSha || '',
            sha: sha || '',
            author: author || '',
            date: date || '',
            subject: subject || '',
            additions: 0,
            deletions: 0
          };
        } else if (current && /^\\d+\\t\\d+\\t/.test(line)) {
          const [addStr, delStr] = line.split('\\t');
          const add = Number(addStr) || 0;
          const del = Number(delStr) || 0;
          current.additions += add;
          current.deletions += del;
          totalAdditions += add;
          totalDeletions += del;
        }
      }
      if (current) timeline.push(current);

      const blameRaw = runGit(base, ['blame', '--line-porcelain', '-L', '1,400', '--', safeRel]);
      const authorLines = new Map();
      let blamedTotal = 0;
      for (const line of blameRaw.split(/\\r?\\n/)) {
        if (line.startsWith('author ')) {
          const author = line.slice('author '.length).trim() || 'Unknown';
          authorLines.set(author, (authorLines.get(author) || 0) + 1);
          blamedTotal += 1;
        }
      }
      const ownership = [...authorLines.entries()]
        .map(([author, lines]) => ({
          author,
          lines,
          percent: blamedTotal > 0 ? Math.round((lines / blamedTotal) * 100) : 0
        }))
        .sort((a, b) => b.lines - a.lines)
        .slice(0, 6);

      let createdBy = null;
      let createdDate = null;
      const addedRaw = runGit(base, [
        'log', '--follow', '--diff-filter=A', '--find-renames', '-1',
        '--pretty=format:%an%x1f%ad', '--date=short', '--', safeRel
      ]).trim();
      if (addedRaw) {
        const firstLine = addedRaw.split(/\\r?\\n/).find(Boolean) || '';
        const [a, d] = firstLine.split('\\x1f');
        if (a || d) {
          createdBy = a || null;
          createdDate = d || null;
        }
      }
      if (!createdBy && !createdDate) {
        const reverseRaw = runGit(base, [
          'log', '--follow', '--reverse',
          '--pretty=format:%an%x1f%ad', '--date=short', '--', safeRel
        ]).trim();
        const firstLine = reverseRaw.split(/\\r?\\n/).find(Boolean) || '';
        if (firstLine) {
          const [a, d] = firstLine.split('\\x1f');
          createdBy = a || null;
          createdDate = d || null;
        }
      }
      const oldest = timeline.length > 0 ? timeline[timeline.length - 1] : null;
      if (!createdBy && oldest) createdBy = oldest.author;
      if (!createdDate && oldest) createdDate = oldest.date;

      return {
        path: safeRel,
        totalCommitsShown: timeline.length,
        totalAdditions,
        totalDeletions,
        createdBy,
        createdDate,
        ownership,
        timeline
      };
    },
    async inspectSqlite(relPath, opts = {}) {
      const base = requirePerm();
      const target = resolveInside(base, relPath);
      if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
        throw new Error(\`Database file not found: \${relPath}\`);
      }
      const safeRel = path.relative(base, target).replace(/\\\\/g, '/');
      const stat = fs.statSync(target);
      const safeLimit = Math.min(Math.max(Number(opts.limit || 50), 1), 150);
      const rawCustomSql = typeof opts.query === 'string' ? opts.query.trim() : '';
      let validatedCustomSql = '';
      if (rawCustomSql) {
        const sanitizedForCheck = stripSqlLiteralsAndComments(rawCustomSql).replace(/;\\s*$/, '');
        if (sanitizedForCheck.includes(';')) {
          throw new Error('Only single read-only SELECT/WITH/EXPLAIN statements are permitted');
        }
        if (
          !/^\\s*(SELECT|WITH|EXPLAIN)\\b/i.test(sanitizedForCheck) ||
          /\\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|ATTACH|DETACH|VACUUM|REINDEX|PRAGMA)\\b/i.test(sanitizedForCheck)
        ) {
          throw new Error('Only read-only SELECT / WITH / EXPLAIN queries are permitted in DB Lens');
        }
        validatedCustomSql = rawCustomSql.replace(/;\\s*$/, '');
      }

      let sqliteMod = null;
      if (process.env.PHASOR_DISABLE_BUILTIN_SQLITE !== '1') {
        try {
          sqliteMod = await import('node:sqlite');
        } catch (err) {
          if (!isMissingBuiltinSqliteError(err)) throw err;
          sqliteMod = null;
        }
      }

      if (!sqliteMod || !sqliteMod.DatabaseSync) {
        return await inspectSqliteViaExternalFallback(
          target,
          safeRel,
          stat.size,
          opts.table || null,
          validatedCustomSql,
          safeLimit
        );
      }

      const quoteIdent = (ident) => '"' + String(ident).replace(/"/g, '""') + '"';
      const normVal = (v) => {
        if (v === null || v === undefined) return null;
        if (typeof v === 'bigint') return v.toString();
        if (v instanceof Uint8Array || Buffer.isBuffer(v)) {
          return '<BLOB ' + v.byteLength + 'B>';
        }
        return v;
      };
      const readCappedRows = (stmt) => {
        const collected = [];
        if (typeof stmt.iterate === 'function') {
          for (const row of stmt.iterate()) {
            collected.push(row);
            if (collected.length > safeLimit) break;
          }
        } else {
          collected.push(...stmt.all().slice(0, safeLimit + 1));
        }
        return collected;
      };

      const db = new sqliteMod.DatabaseSync(target, { readOnly: true });
      try {
        const rawTables = db
          .prepare("SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type ASC, name ASC")
          .all();
        const tables = rawTables.map((t) => {
          let rowCount = null;
          let columns = [];
          try {
            const cnt = db.prepare('SELECT COUNT(*) AS cnt FROM ' + quoteIdent(t.name)).get();
            if (cnt && cnt.cnt !== undefined) rowCount = Number(cnt.cnt);
          } catch {}
          try {
            columns = db.prepare('PRAGMA table_info(' + quoteIdent(t.name) + ')').all().map((c) => ({
              name: String(c.name || ''),
              type: String(c.type || 'ANY'),
              notNull: Boolean(c.notnull),
              primaryKey: Boolean(c.pk)
            }));
          } catch {}
          return { name: String(t.name), type: t.type === 'view' ? 'view' : 'table', rowCount, columns };
        });

        if (validatedCustomSql) {
          const rawRows = readCappedRows(db.prepare(validatedCustomSql));
          const truncated = rawRows.length > safeLimit;
          const rows = (truncated ? rawRows.slice(0, safeLimit) : rawRows).map((r) => {
            const out = {};
            for (const [k, v] of Object.entries(r || {})) out[k] = normVal(v);
            return out;
          });
          const columns = rows[0] ? Object.keys(rows[0]) : [];
          return {
            path: safeRel,
            sizeBytes: stat.size,
            tables,
            activeTable: opts.table || null,
            executedQuery: validatedCustomSql,
            columns,
            rows,
            truncated
          };
        }

        const active = (opts.table ? tables.find((t) => t.name === opts.table) : null) || tables[0] || null;
        if (!active) {
          return { path: safeRel, sizeBytes: stat.size, tables: [], activeTable: null, columns: [], rows: [], truncated: false };
        }
        const rawRows = readCappedRows(
          db.prepare('SELECT * FROM ' + quoteIdent(active.name) + ' LIMIT ' + (safeLimit + 1))
        );
        const truncated = rawRows.length > safeLimit;
        const rows = (truncated ? rawRows.slice(0, safeLimit) : rawRows).map((r) => {
          const out = {};
          for (const [k, v] of Object.entries(r || {})) out[k] = normVal(v);
          return out;
        });
        const columns = active.columns.length > 0
          ? active.columns.map((c) => c.name)
          : (rows[0] ? Object.keys(rows[0]) : []);
        return {
          path: safeRel,
          sizeBytes: stat.size,
          tables,
          activeTable: active.name,
          columns,
          rows,
          truncated
        };
      } finally {
        db.close();
      }
    }
  };
}

async function main() {
  const { entryFileUrl, hookKind, targetKey, payload, contextData } = workerData;
  const logs = [];
  const workspaceRoot = contextData.task?.worktreePath || contextData.task?.repoPath || contextData.fallbackWorkspaceRoot || null;
  const ctx = {
    pluginId: contextData.pluginId,
    pluginDir: contextData.pluginDir,
    permissions: Object.freeze([...(contextData.permissions || [])]),
    config: Object.freeze({ ...(contextData.config || {}) }),
    task: contextData.task || null,
    workspace: createWorkspaceApi(workspaceRoot, contextData.permissions || []),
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

export class PluginManager {
  private readonly dataDir: string;
  private readonly globalPluginsDir: string;
  private readonly registryCacheFile: string;
  private readonly bundledRegistryPath: string | null;
  private readonly getPluginStates: () => Record<string, StoredPluginState>;
  private readonly savePluginStates: (next: Record<string, StoredPluginState>) => void;
  private readonly getRegistrySources: () => PluginRegistrySource[];
  private readonly saveRegistrySources: (next: PluginRegistrySource[]) => void;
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
  private customRegistryPlugins = new Map<string, MarketplacePluginEntry[]>();
  private watcher: fs.FSWatcher | null = null;
  private watchDebounce: ReturnType<typeof setTimeout> | null = null;

  constructor(opts: {
    dataDir: string;
    getPluginStates: () => Record<string, StoredPluginState>;
    savePluginStates: (next: Record<string, StoredPluginState>) => void;
    getRegistrySources?: () => PluginRegistrySource[];
    saveRegistrySources?: (next: PluginRegistrySource[]) => void;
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
    this.getRegistrySources = opts.getRegistrySources ?? (() => []);
    this.saveRegistrySources = opts.saveRegistrySources ?? (() => {});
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
            if (iconPath?.toLowerCase().endsWith('.svg') && fs.existsSync(iconPath)) {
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

  private mergeRegistries(
    primary: MarketplaceRegistry | null,
    secondary: MarketplaceRegistry | null
  ): MarketplaceRegistry {
    if (!primary && !secondary) return EMBEDDED_FALLBACK_REGISTRY;
    if (!primary) return secondary!;
    if (!secondary) return primary;
    const byId = new Map<string, MarketplacePluginEntry>();
    for (const p of primary.plugins) {
      byId.set(p.id, p);
    }
    for (const p of secondary.plugins) {
      const existing = byId.get(p.id);
      if (!existing || compareSemVer(p.version, existing.version) > 0) {
        byId.set(p.id, p);
      }
    }
    return {
      registryVersion: 1,
      updatedAt:
        primary.updatedAt.localeCompare(secondary.updatedAt) >= 0
          ? primary.updatedAt
          : secondary.updatedAt,
      plugins: [...byId.values()]
    };
  }

  private readBundledRegistry(): MarketplaceRegistry | null {
    if (!this.bundledRegistryPath || !fs.existsSync(this.bundledRegistryPath)) return null;
    try {
      return MarketplaceRegistrySchema.parse(
        JSON.parse(fs.readFileSync(this.bundledRegistryPath, 'utf8'))
      );
    } catch {
      return null;
    }
  }

  private composeFullRegistry(official: MarketplaceRegistry): MarketplaceRegistry {
    const byId = new Map<string, MarketplacePluginEntry>();
    const officialIds = new Set<string>();
    for (const p of official.plugins) {
      officialIds.add(p.id);
      byId.set(p.id, {
        ...p,
        registrySource: { id: 'official', name: 'Phasor Official', official: true }
      });
    }
    for (const src of this.getRegistrySources()) {
      if (!src.enabled) continue;
      const items = this.customRegistryPlugins.get(src.id) ?? [];
      for (const p of items) {
        // Third-party registries can never shadow official verified plugin IDs
        if (officialIds.has(p.id) || p.id.startsWith('com.phasor.')) continue;
        if (!byId.has(p.id)) {
          byId.set(p.id, {
            ...p,
            verified: false,
            builtinBundled: false,
            registrySource: { id: src.id, name: src.name, official: false }
          });
        }
      }
    }
    return {
      registryVersion: 1,
      updatedAt: official.updatedAt,
      plugins: [...byId.values()]
    };
  }

  private async refreshSingleCustomRegistry(
    source: PluginRegistrySource
  ): Promise<{ plugins: MarketplacePluginEntry[]; error: string | null }> {
    try {
      const res = await fetch(source.url, {
        headers: { Accept: 'application/json', 'User-Agent': 'Phasor-Plugin-Marketplace' },
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) {
        return { plugins: [], error: `HTTP ${res.status}` };
      }
      const raw = await res.json();
      const validated = MarketplaceRegistrySchema.parse(raw);
      return { plugins: validated.plugins, error: null };
    } catch (err) {
      return {
        plugins: [],
        error: err instanceof Error ? err.message : String(err)
      };
    }
  }

  listRegistrySources(): PluginRegistrySource[] {
    return this.getRegistrySources();
  }

  async addRegistrySource(input: { name: string; url: string }): Promise<PluginRegistrySource> {
    const cleanUrl = input.url.trim();
    const parsedUrl = new URL(cleanUrl);
    if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
      throw new Error('Registry URL must use http:// or https://');
    }
    const existing = this.getRegistrySources();
    if (existing.some((s) => s.url.toLowerCase() === cleanUrl.toLowerCase())) {
      throw new Error('This registry URL is already subscribed');
    }
    const id = `reg-${crypto.randomBytes(4).toString('hex')}`;
    const draft: PluginRegistrySource = {
      id,
      name: input.name.trim() || parsedUrl.hostname,
      url: cleanUrl,
      enabled: true,
      addedAt: new Date().toISOString(),
      lastSyncedAt: null,
      lastPluginCount: 0,
      lastError: null
    };
    const probe = await this.refreshSingleCustomRegistry(draft);
    if (probe.error) {
      throw new Error(`Failed to validate registry URL: ${probe.error}`);
    }
    this.customRegistryPlugins.set(id, probe.plugins);
    const saved: PluginRegistrySource = {
      ...draft,
      lastSyncedAt: new Date().toISOString(),
      lastPluginCount: probe.plugins.length,
      lastError: null
    };
    this.saveRegistrySources([...existing, saved]);
    this.onChanged();
    return saved;
  }

  updateRegistrySource(
    id: string,
    patch: { enabled?: boolean; name?: string }
  ): PluginRegistrySource {
    const list = this.getRegistrySources();
    const idx = list.findIndex((s) => s.id === id);
    if (idx < 0) throw new Error(`Registry source "${id}" not found`);
    const updated: PluginRegistrySource = {
      ...list[idx]!,
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.name?.trim() ? { name: patch.name.trim() } : {})
    };
    const next = [...list];
    next[idx] = updated;
    this.saveRegistrySources(next);
    this.onChanged();
    return updated;
  }

  removeRegistrySource(id: string): boolean {
    const list = this.getRegistrySources();
    const next = list.filter((s) => s.id !== id);
    if (next.length === list.length) return false;
    this.customRegistryPlugins.delete(id);
    this.saveRegistrySources(next);
    this.onChanged();
    return true;
  }

  getBundledOrCachedRegistry(): MarketplaceRegistry {
    if (!this.cachedRegistry) {
      const bundled = this.readBundledRegistry();
      let cached: MarketplaceRegistry | null = null;
      if (fs.existsSync(this.registryCacheFile)) {
        try {
          cached = MarketplaceRegistrySchema.parse(
            JSON.parse(fs.readFileSync(this.registryCacheFile, 'utf8'))
          );
        } catch {
          // Ignore stale cache
        }
      }
      this.cachedRegistry = this.mergeRegistries(bundled, cached);
    }
    return this.composeFullRegistry(this.cachedRegistry);
  }

  async fetchMarketplaceRegistry(refreshRemote = false): Promise<MarketplaceRegistry> {
    const sources = this.getRegistrySources();
    const needsCustomRefresh =
      refreshRemote || sources.some((s) => s.enabled && !this.customRegistryPlugins.has(s.id));

    if (needsCustomRefresh && sources.length > 0) {
      let changedMeta = false;
      const updatedSources = await Promise.all(
        sources.map(async (src) => {
          if (!src.enabled) return src;
          const res = await this.refreshSingleCustomRegistry(src);
          if (!res.error) {
            this.customRegistryPlugins.set(src.id, res.plugins);
          }
          changedMeta = true;
          return {
            ...src,
            lastSyncedAt: new Date().toISOString(),
            lastPluginCount: res.error ? src.lastPluginCount : res.plugins.length,
            lastError: res.error
          };
        })
      );
      if (changedMeta) {
        this.saveRegistrySources(updatedSources);
      }
    }

    if (!refreshRemote) {
      return this.getBundledOrCachedRegistry();
    }
    const bundled = this.readBundledRegistry();
    try {
      const res = await fetch(REMOTE_REGISTRY_URL, {
        headers: { Accept: 'application/json', 'User-Agent': 'Phasor-Plugin-Marketplace' },
        signal: AbortSignal.timeout(8000)
      });
      if (res.ok) {
        const raw = await res.json();
        const validated = MarketplaceRegistrySchema.parse(raw);
        const merged = this.mergeRegistries(bundled, validated);
        this.cachedRegistry = merged;
        fs.writeFileSync(this.registryCacheFile, JSON.stringify(merged, null, 2), 'utf8');
        return this.composeFullRegistry(merged);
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
    const trusted = st?.trusted ?? disk.source !== 'local-workspace';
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
    const realGlobal = resolveRealPathOrNearest(this.globalPluginsDir);
    const rel = path.relative(realGlobal, path.resolve(disk.installDir));
    if (rel && !isRelativePathOutside(rel) && fs.existsSync(disk.installDir)) {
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

    const shortSlug = input.id
      .split('.')
      .pop()!
      .replace(/[^a-z0-9_-]/g, '-');
    const toolName = `${shortSlug.replace(/-/g, '_')}_hello`;
    const desc = input.description.trim() || `${input.name.trim()} custom Phasor plugin`;
    const isZeroCode = input.template === 'skill-pack' || input.template === 'theme-pack';
    const customHandle =
      (input.specialistHandle?.trim() || shortSlug)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '-')
        .replace(/^[^a-z0-9]+/, '') || shortSlug;
    const customCmd = (input.slashCommand?.trim() || '')
      .toLowerCase()
      .replace(/^\//, '')
      .replace(/[^a-z0-9_-]/g, '-');

    const defaultThemeTokens = {
      '--surface-bg': '#eef5fb',
      '--surface-panel': 'rgba(252, 254, 255, 0.92)',
      '--surface-card': '#ffffff',
      '--border-subtle': 'rgba(2, 132, 199, 0.11)',
      '--border-strong': 'rgba(2, 132, 199, 0.22)',
      '--phasor-accent': '#0284c7',
      ...(input.themeTokens ?? {})
    };

    const accentColor = defaultThemeTokens['--phasor-accent'] || '#0284c7';
    const generatedIconSvg =
      input.template === 'theme-pack'
        ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9.2" fill="${defaultThemeTokens['--surface-bg'] || '#eef5fb'}" stroke="${accentColor}" stroke-width="1.6"/><circle cx="9.2" cy="9.5" r="2.1" fill="${accentColor}"/><circle cx="14.8" cy="9.8" r="1.9" fill="#38BDF8"/><circle cx="12" cy="15.2" r="2" fill="#818CF8"/></svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><rect x="3" y="3" width="18" height="18" rx="5" fill="#E0F2FE" stroke="#0284C7" stroke-width="1.5"/><path d="M8.5 12h7M12 8.5v7" stroke="#0284C7" stroke-width="2" stroke-linecap="round"/></svg>`;

    const manifest: PhasorPluginManifest = {
      id: input.id,
      name: { zh: input.name.trim(), en: input.name.trim() },
      version: '0.1.0',
      description: { zh: desc, en: desc },
      author: { name: input.authorName.trim() || 'Local Developer' },
      license: 'MIT',
      icon: './icon.svg',
      categories:
        input.template === 'task-source'
          ? ['task-source']
          : input.template === 'skill-pack'
            ? ['skills']
            : input.template === 'theme-pack'
              ? ['theme']
              : input.template === 'ui-inspector'
                ? ['ui-panel']
                : input.template === 'full-featured'
                  ? ['task-source', 'mcp-tools', 'skills', 'ui-panel']
                  : ['mcp-tools'],
      minPhasorVersion: '4.2.0',
      permissions:
        input.template === 'theme-pack'
          ? ['theme:tokens']
          : input.template === 'skill-pack'
            ? ['tasks:read']
            : input.template === 'task-source' || input.template === 'full-featured'
              ? ['tasks:read', 'tasks:write', 'secrets:plugin', 'ui:panel']
              : input.template === 'ui-inspector'
                ? ['tasks:read', 'filesystem:worktree-read', 'ui:panel']
                : ['tasks:read'],
      configSchema: isZeroCode
        ? []
        : [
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
      ...(!isZeroCode ? { main: './index.mjs' } : {}),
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
                  handle: customHandle,
                  name: { zh: input.name.trim(), en: input.name.trim() },
                  description: { zh: desc, en: desc },
                  systemPrompt:
                    input.specialistPrompt?.trim() ||
                    `You are @${customHandle}, a domain specialist provided by plugin ${input.id}.`,
                  preferredAgentId: null
                }
              ]
            : [],
        slashCommands:
          input.template === 'skill-pack' && customCmd
            ? [
                {
                  name: customCmd,
                  title: { zh: input.name.trim(), en: input.name.trim() },
                  description: { zh: desc, en: desc },
                  promptTemplate: `@${customHandle} ${desc}`
                }
              ]
            : [],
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
        themes:
          input.template === 'theme-pack'
            ? [
                {
                  id: shortSlug,
                  name: { zh: input.name.trim(), en: input.name.trim() },
                  mode: 'light',
                  tokens: defaultThemeTokens
                }
              ]
            : []
      }
    };

    fs.writeFileSync(path.join(targetDir, 'icon.svg'), generatedIconSvg, 'utf8');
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
    button { margin-top: 8px; background: #0284C7; color: #FFF; border: 0; border-radius: 8px; padding: 6px 12px; cursor: pointer; }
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

      const verifyNoEscapingSymlinks = (extractRoot: string) => {
        const realRoot = fs.realpathSync(extractRoot);
        const scan = (dir: string) => {
          for (const name of fs.readdirSync(dir)) {
            const full = path.join(dir, name);
            const lst = fs.lstatSync(full);
            if (lst.isSymbolicLink()) {
              let realLinkTarget: string;
              try {
                realLinkTarget = fs.realpathSync(full);
              } catch {
                fs.rmSync(full, { force: true });
                throw new Error(`Plugin archive contains broken symlink: ${name}`);
              }
              const rel = path.relative(realRoot, realLinkTarget);
              if (!rel || isRelativePathOutside(rel)) {
                fs.rmSync(full, { force: true });
                throw new Error(
                  `Plugin archive contains symlink escaping extraction directory: ${name}`
                );
              }
            } else if (lst.isDirectory()) {
              scan(full);
            }
          }
        };
        scan(realRoot);
      };
      verifyNoEscapingSymlinks(tmpExtract);

      let rootDir = tmpExtract;
      if (!fs.existsSync(path.join(rootDir, 'phasor-plugin.json'))) {
        const sub = fs
          .readdirSync(tmpExtract, { withFileTypes: true })
          .filter((d) => d.isDirectory());
        if (
          sub.length === 1 &&
          fs.existsSync(path.join(tmpExtract, sub[0]!.name, 'phasor-plugin.json'))
        ) {
          rootDir = path.join(tmpExtract, sub[0]!.name);
          verifyNoEscapingSymlinks(rootDir);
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
    const cleanRel = relPath.replace(/^[/\\]+/, '');
    const realBase = resolveRealPathOrNearest(baseDir);
    const candidate = path.resolve(realBase, cleanRel);
    const realTarget = resolveRealPathOrNearest(candidate);
    const rel = path.relative(realBase, realTarget);
    if (!rel || isRelativePathOutside(rel)) return null;
    return realTarget;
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
    const hasWorkspaceRead = permissions.includes('filesystem:worktree-read');
    const taskSummary = hasTaskRead ? this.getTaskSummary(params.taskId) : null;
    const fallbackWorkspaceRoot = hasWorkspaceRead
      ? (this.getWorkspaceDirs()[0] ?? process.cwd())
      : null;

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
            task: taskSummary,
            fallbackWorkspaceRoot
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

      worker.on(
        'message',
        (msg: {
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
        }
      );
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

  async invokePluginTool(
    pluginId: string,
    toolName: string,
    args: Record<string, unknown> = {},
    taskId?: string
  ): Promise<unknown> {
    const disk = this.discovered.get(pluginId);
    if (!disk) throw new Error(`Plugin "${pluginId}" is not installed`);
    if (!this.isPluginActive(pluginId)) {
      throw new Error(`Plugin "${pluginId}" is disabled or not trusted`);
    }
    const found = disk.manifest.contributes.mcpTools.find((t) => t.name === toolName);
    if (!found) {
      throw new Error(`Plugin "${pluginId}" does not declare tool "${toolName}"`);
    }
    return this.runIsolatedWorker({
      pluginId,
      hookKind: 'mcpTool',
      targetKey: found.name,
      payload: args,
      taskId
    });
  }

  getActivePluginMcpServers(): CustomMcpServer[] {
    const servers: CustomMcpServer[] = [];
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      const rawCfg = this.getResolvedConfig(pluginId);
      for (const srv of disk.manifest.contributes.mcpServers) {
        const env: Record<string, string> = {};
        for (const [envName, cfgKey] of Object.entries(srv.envFromConfig ?? {})) {
          if (rawCfg[cfgKey]) env[envName] = rawCfg[cfgKey]!;
        }
        servers.push({
          id: `plugin:${pluginId}:${srv.name}`,
          name: srv.name,
          transport: srv.transport,
          command: srv.command,
          args: srv.args,
          url: srv.url,
          ...(Object.keys(env).length > 0 ? { env } : {}),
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

  // --- Slot 6: Sandboxed UI Panels, Themes & One-Click Community Packager ---

  listActiveThemes(): ActivePluginTheme[] {
    const out: ActivePluginTheme[] = [];
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      if (!disk.manifest.permissions.includes('theme:tokens')) continue;
      for (const th of disk.manifest.contributes.themes) {
        out.push({
          key: `${pluginId}:${th.id}`,
          pluginId,
          pluginName: toBilingual(disk.manifest.name, pluginId),
          themeId: th.id,
          name: toBilingual(th.name, th.id),
          mode: th.mode,
          tokens: th.tokens
        });
      }
    }
    return out;
  }

  packagePluginForMarketplace(pluginId: string): PluginPackageResult {
    this.reloadFromDisk();
    const disk = this.discovered.get(pluginId);
    if (!disk) {
      throw new Error(`Plugin "${pluginId}" is not installed`);
    }
    const exportRootDir = path.join(this.dataDir, 'plugin-exports');
    return packageLocalPluginForMarketplace({
      manifest: disk.manifest,
      installDir: disk.installDir,
      exportRootDir,
      iconSvg: disk.iconSvg
    });
  }

  listActiveUiPanels(slot?: PluginUiSlot): ActivePluginUiPanel[] {
    const panels: ActivePluginUiPanel[] = [];
    const registry = this.getBundledOrCachedRegistry();
    const registryMap = new Map(registry.plugins.map((p) => [p.id, p]));
    for (const [pluginId, disk] of this.discovered.entries()) {
      if (!this.isPluginActive(pluginId)) continue;
      if (!disk.manifest.permissions.includes('ui:panel')) continue;
      const fallbackIcon = sanitizeSvg(registryMap.get(pluginId)?.iconSvg);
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
          icon: disk.iconSvg ?? fallbackIcon ?? null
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
    const cleanRel = relAssetPath.replace(/^[/\\]+/, '').replace(/^ui[/\\]/, '');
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
