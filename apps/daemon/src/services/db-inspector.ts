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

async function inspectSqliteWithBuiltin(
  filePath: string,
  requestedTable?: string | null,
  limit = 100
): Promise<DatabaseInspectResult> {
  const sqliteMod = (await import('node:sqlite')) as {
    DatabaseSync: new (
      filename: string,
      opts?: { readOnly?: boolean }
    ) => {
      prepare: (sql: string) => {
        all: (...args: unknown[]) => unknown[];
        get: (...args: unknown[]) => unknown;
      };
      close: () => void;
    };
  };
  const stat = fs.statSync(filePath);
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

    const safeLimit = Math.max(1, Math.min(500, Math.floor(limit)));
    const rawRows = db
      .prepare(`SELECT * FROM ${quoteIdent(activeMeta.name)} LIMIT ${safeLimit + 1}`)
      .all() as Array<Record<string, unknown>>;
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
