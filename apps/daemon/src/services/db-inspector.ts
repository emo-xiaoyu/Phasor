import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface DatabaseColumnInfo {
  name: string;
  type: string;
  notNull?: boolean;
  primaryKey?: boolean;
}

export interface DatabaseTableInfo {
  name: string;
  type: 'table' | 'view';
  rowCount: number | null;
  columns: DatabaseColumnInfo[];
}

export interface DatabaseInspectResult {
  engine: 'sqlite' | 'duckdb';
  fileName: string;
  sizeBytes: number;
  tables: DatabaseTableInfo[];
  activeTable: string | null;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  truncated: boolean;
  error?: string;
}

function quoteIdent(ident: string): string {
  return `"${ident.replace(/"/g, '""')}"`;
}

function normalizeCellValue(val: unknown): unknown {
  if (val === null || val === undefined) return null;
  if (typeof val === 'bigint') return val.toString();
  if (val instanceof Uint8Array || Buffer.isBuffer(val)) {
    const preview = Buffer.from(val.subarray(0, 16)).toString('hex');
    return `<BLOB ${val.byteLength}B 0x${preview}${val.byteLength > 16 ? '…' : ''}>`;
  }
  return val;
}

function normalizeRows(rawRows: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  return rawRows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      out[k] = normalizeCellValue(v);
    }
    return out;
  });
}

function isNodeVersionWithSqlite(versionStr: string): boolean {
  const clean = versionStr.trim().replace(/^v/i, '');
  const [majStr = '0', minStr = '0'] = clean.split('.');
  const major = Number.parseInt(majStr, 10);
  const minor = Number.parseInt(minStr, 10);
  if (!Number.isFinite(major) || !Number.isFinite(minor)) return false;
  return major > 22 || (major === 22 && minor >= 5);
}

let cachedExternalNodeBin: string | null | undefined;

export async function findExternalNodeWithSqlite(): Promise<string | null> {
  if (cachedExternalNodeBin !== undefined) {
    return cachedExternalNodeBin;
  }

  const isWin = process.platform === 'win32';
  const binName = isWin ? 'node.exe' : 'node';
  const skipExecPath = process.versions.electron ? path.resolve(process.execPath) : null;
  const candidates: string[] = [];
  const seen = new Set<string>();

  const addCandidate = (rawPath: string | undefined | null) => {
    if (!rawPath?.trim()) return;
    const resolved = path.resolve(rawPath.trim());
    const key = isWin ? resolved.toLowerCase() : resolved;
    if (skipExecPath && (isWin ? skipExecPath.toLowerCase() : skipExecPath) === key) {
      return;
    }
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(resolved);
  };

  if (!process.versions.electron && isNodeVersionWithSqlite(process.versions.node)) {
    addCandidate(process.execPath);
  }

  const pathEnv = process.env.PATH || process.env.Path || '';
  for (const entry of pathEnv.split(path.delimiter)) {
    if (entry.trim()) {
      addCandidate(path.join(entry.trim(), binName));
    }
  }

  if (isWin) {
    addCandidate('C:\\Program Files\\nodejs\\node.exe');
    if (process.env.ProgramFiles) {
      addCandidate(path.join(process.env.ProgramFiles, 'nodejs', 'node.exe'));
    }
    if (process.env.NVM_SYMLINK) {
      addCandidate(path.join(process.env.NVM_SYMLINK, 'node.exe'));
    }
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
        cachedExternalNodeBin = candidate;
        return candidate;
      }
    } catch {
      // Try next candidate
    }
  }

  cachedExternalNodeBin = null;
  return null;
}

const EXTERNAL_NODE_SQLITE_SCRIPT = `
const { DatabaseSync } = require('node:sqlite');
const cfg = JSON.parse(process.argv[1]);
const quote = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const norm = (v) => {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Uint8Array || Buffer.isBuffer(v)) {
    const preview = Buffer.from(v.subarray(0, 16)).toString('hex');
    return '<BLOB ' + v.byteLength + 'B 0x' + preview + (v.byteLength > 16 ? '…' : '') + '>';
  }
  return v;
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
  const active = (cfg.requestedTable ? tables.find((t) => t.name === cfg.requestedTable) : null) || tables[0] || null;
  if (!active) {
    process.stdout.write(JSON.stringify({ tables: [], activeTable: null, columns: [], rows: [], truncated: false }));
    process.exit(0);
  }
  const stmt = db.prepare('SELECT * FROM ' + quote(active.name) + ' LIMIT ' + (cfg.safeLimit + 1));
  const rawRows = [];
  if (typeof stmt.iterate === 'function') {
    for (const r of stmt.iterate()) {
      rawRows.push(r);
      if (rawRows.length > cfg.safeLimit) break;
    }
  } else {
    rawRows.push(...stmt.all().slice(0, cfg.safeLimit + 1));
  }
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

const PYTHON_SQLITE_SCRIPT = `
import json, pathlib, sqlite3, sys

cfg = json.loads(sys.argv[1])
uri = pathlib.Path(cfg["filePath"]).resolve().as_uri() + "?mode=ro"

def quote(s):
    return '"' + str(s).replace('"', '""') + '"'

def norm(v):
    if v is None:
        return None
    if isinstance(v, (bytes, bytearray, memoryview)):
        b = bytes(v)
        preview = b[:16].hex()
        return f"<BLOB {len(b)}B 0x{preview}{'…' if len(b) > 16 else ''}>"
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

    req = cfg.get("requestedTable")
    active = next((t for t in tables if req and t["name"] == req), None) or (tables[0] if tables else None)
    if active is None:
        out = {"tables": [], "activeTable": None, "columns": [], "rows": [], "truncated": False}
    else:
        limit = int(cfg["safeLimit"])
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

async function inspectSqliteViaExternalFallback(
  filePath: string,
  statSize: number,
  requestedTable: string | null | undefined,
  safeLimit: number
): Promise<DatabaseInspectResult> {
  const payload = JSON.stringify({
    filePath,
    requestedTable: requestedTable ?? null,
    safeLimit
  });

  // (a) External system Node >= 22.5 with built-in node:sqlite
  const nodeBin = await findExternalNodeWithSqlite();
  if (nodeBin) {
    try {
      const { stdout } = await execFileAsync(
        nodeBin,
        ['--no-warnings', '-e', EXTERNAL_NODE_SQLITE_SCRIPT, payload],
        {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 8000,
          maxBuffer: 8 * 1024 * 1024
        }
      );
      const parsed = JSON.parse(stdout) as Omit<
        DatabaseInspectResult,
        'engine' | 'fileName' | 'sizeBytes'
      >;
      return {
        engine: 'sqlite',
        fileName: path.basename(filePath),
        sizeBytes: statSize,
        ...parsed
      };
    } catch {
      // Fall through to Python / sqlite3 CLI fallbacks
    }
  }

  // (b) Python stdlib sqlite3 in strict read-only URI mode
  const pyBins = process.platform === 'win32' ? ['python', 'python3', 'py'] : ['python3', 'python'];
  for (const pyBin of pyBins) {
    try {
      const pyArgs =
        pyBin === 'py'
          ? ['-3', '-c', PYTHON_SQLITE_SCRIPT, payload]
          : ['-c', PYTHON_SQLITE_SCRIPT, payload];
      const { stdout } = await execFileAsync(pyBin, pyArgs, {
        encoding: 'utf8',
        windowsHide: true,
        timeout: 8000,
        maxBuffer: 8 * 1024 * 1024
      });
      if (stdout.trim()) {
        const parsed = JSON.parse(stdout) as Omit<
          DatabaseInspectResult,
          'engine' | 'fileName' | 'sizeBytes'
        >;
        return {
          engine: 'sqlite',
          fileName: path.basename(filePath),
          sizeBytes: statSize,
          ...parsed
        };
      }
    } catch {
      // Try next Python candidate
    }
  }

  // (c) sqlite3 CLI (-readonly -json)
  const runSqliteCliJson = async (sql: string): Promise<Array<Record<string, unknown>>> => {
    const { stdout } = await execFileAsync('sqlite3', ['-readonly', '-json', filePath, sql], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 8000,
      maxBuffer: 8 * 1024 * 1024
    });
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
  };

  const rawTables = await runSqliteCliJson(
    `SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type ASC, name ASC`
  );
  const tables: DatabaseTableInfo[] = [];
  for (const t of rawTables) {
    const name = String(t.name ?? '');
    const type = t.type === 'view' ? 'view' : 'table';
    let rowCount: number | null = null;
    let columns: DatabaseColumnInfo[] = [];
    try {
      const cntRows = await runSqliteCliJson(`SELECT COUNT(*) AS cnt FROM ${quoteIdent(name)}`);
      if (cntRows[0] && cntRows[0].cnt !== undefined) {
        rowCount = Number(cntRows[0].cnt);
      }
    } catch {
      rowCount = null;
    }
    try {
      const pragmaRows = await runSqliteCliJson(`PRAGMA table_info(${quoteIdent(name)})`);
      columns = pragmaRows.map((c) => ({
        name: String(c.name ?? ''),
        type: String(c.type || 'ANY'),
        notNull: Boolean(c.notnull),
        primaryKey: Boolean(c.pk)
      }));
    } catch {
      columns = [];
    }
    tables.push({ name, type, rowCount, columns });
  }

  const activeMeta =
    (requestedTable ? tables.find((t) => t.name === requestedTable) : null) ?? tables[0] ?? null;
  if (!activeMeta) {
    return {
      engine: 'sqlite',
      fileName: path.basename(filePath),
      sizeBytes: statSize,
      tables: [],
      activeTable: null,
      columns: [],
      rows: [],
      truncated: false
    };
  }

  const rawRows = await runSqliteCliJson(
    `SELECT * FROM ${quoteIdent(activeMeta.name)} LIMIT ${safeLimit + 1}`
  );
  const truncated = rawRows.length > safeLimit;
  const sliced = normalizeRows(truncated ? rawRows.slice(0, safeLimit) : rawRows);
  const columns =
    activeMeta.columns.length > 0
      ? activeMeta.columns.map((c) => c.name)
      : sliced[0]
        ? Object.keys(sliced[0])
        : [];

  return {
    engine: 'sqlite',
    fileName: path.basename(filePath),
    sizeBytes: statSize,
    tables,
    activeTable: activeMeta.name,
    columns,
    rows: sliced,
    truncated
  };
}

function isMissingBuiltinSqliteError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  if (code === 'ERR_UNKNOWN_BUILTIN_MODULE' || code === 'MODULE_NOT_FOUND') {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /node:sqlite/i.test(msg);
}

async function inspectSqliteWithBuiltin(
  filePath: string,
  requestedTable?: string | null,
  limit = 100
): Promise<DatabaseInspectResult> {
  const stat = fs.statSync(filePath);
  const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));

  type BuiltinSqliteModule = {
    DatabaseSync: new (
      filename: string,
      opts?: { readOnly?: boolean }
    ) => {
      prepare: (sql: string) => {
        all: (...args: unknown[]) => unknown[];
        get: (...args: unknown[]) => unknown;
        iterate?: (...args: unknown[]) => IterableIterator<Record<string, unknown>>;
      };
      close: () => void;
    };
  };

  let sqliteMod: BuiltinSqliteModule | null = null;

  if (process.env.PHASOR_DISABLE_BUILTIN_SQLITE !== '1') {
    try {
      sqliteMod = (await import('node:sqlite')) as unknown as BuiltinSqliteModule;
    } catch (err) {
      if (!isMissingBuiltinSqliteError(err)) {
        throw err;
      }
      sqliteMod = null;
    }
  }

  if (!sqliteMod?.DatabaseSync) {
    return inspectSqliteViaExternalFallback(filePath, stat.size, requestedTable, safeLimit);
  }

  const db = new sqliteMod.DatabaseSync(filePath, { readOnly: true });
  try {
    const rawTables = db
      .prepare(
        `SELECT name, type FROM sqlite_master WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%' ORDER BY type ASC, name ASC`
      )
      .all() as Array<{ name: string; type: string }>;

    const tables: DatabaseTableInfo[] = rawTables.map((t) => {
      let rowCount: number | null = null;
      let columns: DatabaseColumnInfo[] = [];
      try {
        const cntRow = db.prepare(`SELECT COUNT(*) AS cnt FROM ${quoteIdent(t.name)}`).get() as
          | { cnt?: number | bigint }
          | undefined;
        if (cntRow && cntRow.cnt !== undefined) {
          rowCount = Number(cntRow.cnt);
        }
      } catch {
        rowCount = null;
      }
      try {
        const pragmaRows = db.prepare(`PRAGMA table_info(${quoteIdent(t.name)})`).all() as Array<{
          name: string;
          type?: string;
          notnull?: number;
          pk?: number;
        }>;
        columns = pragmaRows.map((c) => ({
          name: c.name,
          type: c.type || 'ANY',
          notNull: Boolean(c.notnull),
          primaryKey: Boolean(c.pk)
        }));
      } catch {
        columns = [];
      }
      return {
        name: t.name,
        type: t.type === 'view' ? 'view' : 'table',
        rowCount,
        columns
      };
    });

    const activeMeta =
      (requestedTable ? tables.find((t) => t.name === requestedTable) : null) ?? tables[0] ?? null;

    if (!activeMeta) {
      return {
        engine: 'sqlite',
        fileName: path.basename(filePath),
        sizeBytes: stat.size,
        tables: [],
        activeTable: null,
        columns: [],
        rows: [],
        truncated: false
      };
    }

    const stmt = db.prepare(`SELECT * FROM ${quoteIdent(activeMeta.name)} LIMIT ${safeLimit + 1}`);
    const rawRows: Array<Record<string, unknown>> = [];
    if (typeof stmt.iterate === 'function') {
      for (const row of stmt.iterate()) {
        rawRows.push(row);
        if (rawRows.length > safeLimit) break;
      }
    } else {
      const allRows = stmt.all() as Array<Record<string, unknown>>;
      rawRows.push(...allRows.slice(0, safeLimit + 1));
    }
    const truncated = rawRows.length > safeLimit;
    const sliced = normalizeRows(truncated ? rawRows.slice(0, safeLimit) : rawRows);
    const columns =
      activeMeta.columns.length > 0
        ? activeMeta.columns.map((c) => c.name)
        : sliced[0]
          ? Object.keys(sliced[0])
          : [];

    return {
      engine: 'sqlite',
      fileName: path.basename(filePath),
      sizeBytes: stat.size,
      tables,
      activeTable: activeMeta.name,
      columns,
      rows: sliced,
      truncated
    };
  } finally {
    db.close();
  }
}

async function inspectDuckDbWithCli(
  filePath: string,
  requestedTable?: string | null,
  limit = 100
): Promise<DatabaseInspectResult> {
  const stat = fs.statSync(filePath);
  const runDuckJson = async (sql: string): Promise<Array<Record<string, unknown>>> => {
    const { stdout } = await execFileAsync('duckdb', ['-readonly', '-json', filePath, sql], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 8000,
      maxBuffer: 8 * 1024 * 1024
    });
    const trimmed = stdout.trim();
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
  };

  try {
    const rawTables = await runDuckJson(
      `SELECT table_name AS name, table_type AS type FROM information_schema.tables WHERE table_schema = 'main' ORDER BY table_name`
    );
    const tables: DatabaseTableInfo[] = rawTables.map((t) => ({
      name: String(t.name ?? ''),
      type: String(t.type ?? '')
        .toUpperCase()
        .includes('VIEW')
        ? 'view'
        : 'table',
      rowCount: null,
      columns: []
    }));
    const activeMeta =
      (requestedTable ? tables.find((t) => t.name === requestedTable) : null) ?? tables[0] ?? null;

    if (!activeMeta) {
      return {
        engine: 'duckdb',
        fileName: path.basename(filePath),
        sizeBytes: stat.size,
        tables: [],
        activeTable: null,
        columns: [],
        rows: [],
        truncated: false
      };
    }

    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    const rawRows = await runDuckJson(
      `SELECT * FROM ${quoteIdent(activeMeta.name)} LIMIT ${safeLimit + 1}`
    );
    const truncated = rawRows.length > safeLimit;
    const sliced = normalizeRows(truncated ? rawRows.slice(0, safeLimit) : rawRows);
    const columns = sliced[0] ? Object.keys(sliced[0]) : [];
    return {
      engine: 'duckdb',
      fileName: path.basename(filePath),
      sizeBytes: stat.size,
      tables,
      activeTable: activeMeta.name,
      columns,
      rows: sliced,
      truncated
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      engine: 'duckdb',
      fileName: path.basename(filePath),
      sizeBytes: stat.size,
      tables: [],
      activeTable: null,
      columns: [],
      rows: [],
      truncated: false,
      error: /ENOENT/i.test(msg)
        ? 'DuckDB CLI (`duckdb`) is not installed on PATH. Install DuckDB CLI to inspect .duckdb files.'
        : msg
    };
  }
}

export async function inspectDatabaseFile(params: {
  filePath: string;
  table?: string | null;
  limit?: number;
}): Promise<DatabaseInspectResult> {
  const ext = path.extname(params.filePath).toLowerCase();
  if (ext === '.duckdb') {
    return inspectDuckDbWithCli(params.filePath, params.table, params.limit ?? 100);
  }
  return inspectSqliteWithBuiltin(params.filePath, params.table, params.limit ?? 100);
}
