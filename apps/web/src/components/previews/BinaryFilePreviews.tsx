import {
  Archive,
  ArrowDown,
  ArrowUp,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  FileSpreadsheet,
  FileText,
  Folder,
  Grid3X3,
  Loader2,
  Presentation,
  RefreshCw,
  Search,
  StickyNote,
  Table2,
  Type
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../../api';
import { sanitizeGfmHtmlSnippet } from '../../lib/markdown-html';
import { LatentMatrixLoader, LatentRevealShock } from '../LatentMatrixLoader';
import {
  type ArchiveEntryItem,
  getFileExtension,
  type ParsedPptxSlide,
  parsePptxSlideXml,
  parseTarBuffer
} from '../../lib/previewUtils';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/* ============================================================================
 * 1. Excel (.xlsx / .xls) Multi-Sheet Preview
 * ========================================================================== */
export function ExcelPreview({
  src,
  fileName,
  embedded = false,
  isZh = true
}: {
  src: string;
  fileName: string;
  embedded?: boolean;
  isZh?: boolean;
}) {
  const [sheets, setSheets] = useState<
    Array<{ name: string; rows: string[][]; totalRawRows: number }>
  >([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [query, setQuery] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(500);
  const [copiedCellKey, setCopiedCellKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSortCol(null);
    setVisibleLimit(500);
    const load = async () => {
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const XLSX = await import('xlsx');
        const wb = XLSX.read(buf, { type: 'array' });
        const parsed = wb.SheetNames.map((name) => {
          const ws = wb.Sheets[name];
          const rawRows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
            header: 1,
            defval: '',
            blankrows: false
          });
          const rows = rawRows
            .slice(0, 10000)
            .map((r) =>
              Array.isArray(r)
                ? r.map((cell) => (cell === null || cell === undefined ? '' : String(cell)))
                : []
            );
          return { name, rows, totalRawRows: rawRows.length };
        });
        if (!cancelled) {
          setSheets(parsed);
          setActiveSheet(0);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [src]);

  const current = sheets[activeSheet];
  const headers = current?.rows[0] ?? [];
  const dataRows = current?.rows.slice(1) ?? [];
  const filteredAndSortedRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let rows = q
      ? dataRows.filter((r) => r.some((cell) => cell.toLowerCase().includes(q)))
      : dataRows;
    if (sortCol !== null) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortCol] ?? '';
        const bv = b[sortCol] ?? '';
        const an = Number(av.replace(/,/g, ''));
        const bn = Number(bv.replace(/,/g, ''));
        if (av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn)) {
          return sortAsc ? an - bn : bn - an;
        }
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    return rows;
  }, [dataRows, query, sortCol, sortAsc]);

  const visibleRows = filteredAndSortedRows.slice(0, visibleLimit);
  const totalDataRows = Math.max(dataRows.length, (current?.totalRawRows ?? 1) - 1);
  const hasMoreRows = filteredAndSortedRows.length > visibleLimit;

  const handleCopyCell = (cellKey: string, value: string) => {
    if (!value) return;
    void navigator.clipboard?.writeText(value).then(() => {
      setCopiedCellKey(cellKey);
      window.setTimeout(() => {
        setCopiedCellKey((prev) => (prev === cellKey ? null : prev));
      }, 1100);
    });
  };

  if (loading) {
    return (
      <LatentMatrixLoader
        kind="excel"
        isZh={isZh}
        subtitle={fileName}
        heightClass="h-full min-h-[220px]"
      />
    );
  }
  if (error) {
    return (
      <div className="m-4 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700">
        {isZh ? `Excel 预览失败：${error}` : `Excel preview failed: ${error}`}
      </div>
    );
  }

  return (
    <div className="phasor-latent-reveal relative flex h-full min-h-0 flex-col bg-white">
      <LatentRevealShock kind="excel" />
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3 py-1.5">
        {!embedded && (
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
            <FileSpreadsheet className="h-3 w-3" />
            EXCEL
          </span>
        )}
        <div className="flex items-center gap-1 overflow-x-auto">
          {sheets.map((s, idx) => (
            <button
              key={s.name}
              type="button"
              onClick={() => {
                setActiveSheet(idx);
                setSortCol(null);
                setVisibleLimit(500);
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                idx === activeSheet
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>
        <span className="hidden font-mono text-[10.5px] text-slate-400 sm:inline">
          {filteredAndSortedRows.length}
          {totalDataRows > dataRows.length ? ` / ${totalDataRows}` : ''} {isZh ? '行' : 'rows'} ×{' '}
          {headers.length} {isZh ? '列' : 'cols'}
        </span>
        <div className="relative ml-auto flex min-w-[130px] max-w-xs flex-1 items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isZh ? '筛选单元格…' : 'Filter rows…'}
            className="w-full rounded-lg border border-slate-200 bg-white py-1 pl-7 pr-2.5 text-[11px] outline-none focus:border-emerald-400"
          />
        </div>
        <a
          href={src}
          download={fileName}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900"
        >
          <Download className="h-3 w-3" />
          <span>{isZh ? '下载' : 'Download'}</span>
        </a>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {headers.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-400">
            {isZh ? '当前工作表为空' : 'Current sheet is empty'}
          </div>
        ) : (
          <>
            <table className="w-full border-collapse text-left text-[11.5px]">
              <thead className="sticky top-0 z-10 bg-slate-100/95 text-slate-700 backdrop-blur-xs">
                <tr>
                  <th className="w-10 border-b border-r border-slate-200 px-2 py-1.5 text-center font-mono text-[10px] text-slate-400">
                    #
                  </th>
                  {headers.map((h, i) => (
                    <th
                      key={i}
                      onClick={() => {
                        if (sortCol === i) {
                          setSortAsc((a) => !a);
                        } else {
                          setSortCol(i);
                          setSortAsc(true);
                        }
                      }}
                      title={isZh ? '点击按此列排序' : 'Click to sort'}
                      className="cursor-pointer whitespace-nowrap select-none border-b border-r border-slate-200 px-2.5 py-1.5 font-semibold transition hover:bg-slate-200/60"
                    >
                      <span className="inline-flex items-center gap-1">
                        <span>{h || `Col ${i + 1}`}</span>
                        {sortCol === i &&
                          (sortAsc ? (
                            <ArrowUp className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <ArrowDown className="h-3 w-3 text-emerald-600" />
                          ))}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleRows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-emerald-50/30">
                    <td className="border-r border-slate-100 bg-slate-50/60 px-2 py-1 text-center font-mono text-[10px] text-slate-400">
                      {rIdx + 1}
                    </td>
                    {headers.map((_, cIdx) => {
                      const val = row[cIdx] ?? '';
                      const cellKey = `${rIdx}-${cIdx}`;
                      const isCopied = copiedCellKey === cellKey;
                      return (
                        <td
                          key={cIdx}
                          onClick={() => handleCopyCell(cellKey, val)}
                          className="max-w-[320px] cursor-pointer truncate border-r border-slate-100 px-2.5 py-1 text-slate-700 transition hover:bg-emerald-50/70"
                          title={
                            isCopied
                              ? isZh
                                ? '已复制'
                                : 'Copied'
                              : val
                                ? `${val}${isZh ? '（点击复制）' : ' (Click to copy)'}`
                                : ''
                          }
                        >
                          {isCopied ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
                              <Check className="h-3 w-3 shrink-0" />
                              <span className="truncate">{val}</span>
                            </span>
                          ) : (
                            val
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {hasMoreRows && (
              <div className="flex items-center justify-center gap-2 border-t border-slate-100 bg-slate-50/60 px-3 py-2 text-[11px] text-slate-500">
                <span>
                  {isZh
                    ? `已显示前 ${visibleRows.length} 行（共 ${filteredAndSortedRows.length} 行）`
                    : `Showing ${visibleRows.length} of ${filteredAndSortedRows.length} rows`}
                </span>
                <button
                  type="button"
                  onClick={() => setVisibleLimit((prev) => prev + 500)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-0.5 font-medium text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                >
                  {isZh ? '加载更多 (+500)' : 'Load more (+500)'}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 2. Word (.docx) Offline Document Preview
 * ========================================================================== */
export function WordDocxPreview({
  src,
  fileName,
  embedded = false,
  isZh = true
}: {
  src: string;
  fileName: string;
  embedded?: boolean;
  isZh?: boolean;
}) {
  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const load = async () => {
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const arrayBuffer = await res.arrayBuffer();
        const mammoth = await import('mammoth');
        const converted = await mammoth.convertToHtml({ arrayBuffer });
        const safeHtml = sanitizeGfmHtmlSnippet(converted.value);
        if (!cancelled) setHtml(safeHtml);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{isZh ? '正在解析 Word 文档…' : 'Rendering Word document…'}</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="m-4 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700">
        {isZh ? `DOCX 预览失败：${error}` : `DOCX preview failed: ${error}`}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50/60">
      {!embedded && (
        <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-3.5 py-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700">
            <FileText className="h-3.5 w-3.5" />
            <span>{fileName}</span>
          </span>
          <a
            href={src}
            download={fileName}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900"
          >
            <Download className="h-3 w-3" />
            <span>{isZh ? '下载' : 'Download'}</span>
          </a>
        </div>
      )}
      <div className={`min-h-0 flex-1 overflow-auto ${embedded ? 'p-3.5' : 'p-5'}`}>
        <article
          className="mx-auto max-w-3xl rounded-2xl border border-slate-200/90 bg-white p-7 text-sm leading-7 text-slate-800 shadow-xs [&_h1]:mb-3 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-4 [&_h3]:mb-1.5 [&_h3]:text-base [&_h3]:font-semibold [&_p]:mb-3 [&_table]:my-3 [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-200 [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:border [&_th]:border-slate-200 [&_th]:bg-slate-50 [&_th]:px-2.5 [&_th]:py-1.5 [&_ul]:mb-3 [&_ul]:list-disc [&_ul]:pl-5"
          // Sanitized via DOMParser allowlist in sanitizeGfmHtmlSnippet
          dangerouslySetInnerHTML={{ __html: html }}
        />
      </div>
    </div>
  );
}

/* ============================================================================
 * 3. SQLite / DuckDB Read-Only Database Table Browser
 * ========================================================================== */
export function DatabasePreview({
  taskId,
  filePath,
  isZh = true
}: {
  taskId: string;
  filePath: string;
  isZh?: boolean;
}) {
  const [selectedTable, setSelectedTable] = useState<string | undefined>(undefined);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.inspectTaskDatabase>> | null>(
    null
  );
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedTable(undefined);
  }, [filePath]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void api
      .inspectTaskDatabase(taskId, filePath, selectedTable, 100)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [taskId, filePath, selectedTable]);

  const filteredRows = useMemo(() => {
    const rows = data?.rows ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) =>
      Object.values(row).some((v) =>
        String(v ?? '')
          .toLowerCase()
          .includes(q)
      )
    );
  }, [data?.rows, query]);

  const activeTableMeta = data?.tables.find((t) => t.name === data.activeTable);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3 py-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-violet-700 uppercase">
          <Database className="h-3 w-3" />
          {data?.engine ?? 'SQL'}
        </span>
        {data && (
          <span className="font-mono text-[11px] text-slate-500">
            {formatBytes(data.sizeBytes)} · {data.tables.length} {isZh ? '张表' : 'tables'}
          </span>
        )}
        <div className="relative ml-auto flex min-w-[140px] max-w-xs flex-1 items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isZh ? '筛选当前表前 100 行…' : 'Filter first 100 rows…'}
            className="w-full rounded-lg border border-slate-200 bg-white py-1 pl-7 pr-2.5 text-[11px] outline-none focus:border-violet-400"
          />
        </div>
      </div>

      {loading && !data ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{isZh ? '正在读取数据库结构…' : 'Inspecting database schema…'}</span>
        </div>
      ) : error || data?.error ? (
        <div className="m-4 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700">
          {error || data?.error}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1">
          <aside className="w-48 shrink-0 overflow-y-auto border-r border-slate-200/80 bg-slate-50/50 p-2">
            <div className="mb-1.5 px-1.5 text-[10px] font-semibold text-slate-400 uppercase">
              {isZh ? '数据表与视图' : 'Tables & Views'}
            </div>
            <div className="space-y-0.5">
              {(data?.tables ?? []).map((t) => {
                const active = t.name === data?.activeTable;
                return (
                  <button
                    key={t.name}
                    type="button"
                    onClick={() => setSelectedTable(t.name)}
                    className={`flex w-full items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-left text-[11.5px] transition ${
                      active
                        ? 'bg-violet-50 font-semibold text-violet-800 ring-1 ring-violet-200'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                      <Table2 className="h-3.5 w-3.5 shrink-0 opacity-70" />
                      <span className="truncate font-mono">{t.name}</span>
                    </span>
                    {t.rowCount !== null && (
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {t.rowCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            {activeTableMeta && activeTableMeta.columns.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-slate-50/40 px-3 py-1.5">
                {activeTableMeta.columns.map((col) => (
                  <span
                    key={col.name}
                    className="inline-flex items-center gap-1 rounded-md bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 ring-1 ring-slate-200/80"
                  >
                    <span className="font-semibold text-slate-800">{col.name}</span>
                    <span className="text-slate-400">{col.type}</span>
                    {col.primaryKey && <span className="text-amber-600">PK</span>}
                  </span>
                ))}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-auto">
              {(data?.columns.length ?? 0) === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  {isZh ? '该表暂无数据' : 'No rows in table'}
                </div>
              ) : (
                <table className="w-full border-collapse text-left text-[11.5px]">
                  <thead className="sticky top-0 bg-slate-100/95 text-slate-700">
                    <tr>
                      {data!.columns.map((col) => (
                        <th
                          key={col}
                          className="whitespace-nowrap border-b border-r border-slate-200 px-2.5 py-1.5 font-mono font-semibold"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-violet-50/30">
                        {data!.columns.map((col) => {
                          const v = row[col];
                          return (
                            <td
                              key={col}
                              className="max-w-[280px] truncate border-r border-slate-100 px-2.5 py-1 font-mono text-slate-700"
                              title={v === null ? 'NULL' : String(v)}
                            >
                              {v === null ? (
                                <span className="text-slate-300">NULL</span>
                              ) : (
                                String(v)
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            {data?.truncated && (
              <div className="border-t border-slate-100 bg-slate-50 px-3 py-1 text-[10.5px] text-slate-500">
                {isZh
                  ? '为保障性能，仅展示前 100 行只读预览。'
                  : 'Showing first 100 rows (read-only).'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function disposeThreeObject3D(root: import('three').Object3D | null | undefined): void {
  if (!root) return;
  const disposeMaterial = (mat: import('three').Material | null | undefined) => {
    if (!mat) return;
    for (const val of Object.values(mat as unknown as Record<string, unknown>)) {
      if (val && typeof val === 'object') {
        const tex = val as { isTexture?: unknown; dispose?: unknown };
        if (tex.isTexture === true && typeof tex.dispose === 'function') {
          tex.dispose();
        }
      }
    }
    mat.dispose();
  };

  root.traverse((obj) => {
    const mesh = obj as import('three').Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      if (Array.isArray(mesh.material)) {
        for (const mat of mesh.material) disposeMaterial(mat);
      } else {
        disposeMaterial(mesh.material);
      }
    }
  });
}

/* ============================================================================
 * 4. 3D Model (.glb / .gltf / .stl / .obj) Interactive WebGL Preview
 * ========================================================================== */
export function Model3DPreview({
  src,
  fileName,
  isZh = true
}: {
  src: string;
  fileName: string;
  isZh?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<{ meshes: number; triangles: number } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let rafId = 0;
    let disposed = false;
    let loadedObj: import('three').Object3D | null = null;
    let sceneRef: import('three').Scene | null = null;
    let rendererRef: import('three').WebGLRenderer | null = null;
    let controlsRef: { dispose: () => void; update: () => boolean } | null = null;
    let resizeObserverRef: ResizeObserver | null = null;

    const disposeSceneResources = () => {
      if (disposed) return;
      disposed = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      resizeObserverRef?.disconnect();
      resizeObserverRef = null;
      controlsRef?.dispose();
      controlsRef = null;
      if (sceneRef) {
        disposeThreeObject3D(sceneRef);
        sceneRef = null;
        loadedObj = null;
      } else if (loadedObj) {
        disposeThreeObject3D(loadedObj);
        loadedObj = null;
      }
      if (rendererRef) {
        rendererRef.dispose();
        if (rendererRef.domElement.parentNode === container) {
          container.removeChild(rendererRef.domElement);
        }
        rendererRef = null;
      }
    };

    setLoading(true);
    setError(null);

    const init = async () => {
      try {
        const THREE = await import('three');
        const { OrbitControls } = await import('three/examples/jsm/controls/OrbitControls.js');
        if (cancelled) return;

        // Load 3D geometry/scene BEFORE allocating WebGLRenderer so failed/cancelled loads never leak WebGL contexts
        const ext = getFileExtension(fileName);
        let rootObj: import('three').Object3D;

        if (ext === '.glb' || ext === '.gltf') {
          const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
          if (cancelled) return;
          const loader = new GLTFLoader();
          const gltf = await loader.loadAsync(src);
          rootObj = gltf.scene;
        } else if (ext === '.stl') {
          const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
          if (cancelled) return;
          const loader = new STLLoader();
          const geometry = await loader.loadAsync(src);
          geometry.computeVertexNormals();
          const material = new THREE.MeshStandardMaterial({
            color: 0x38bdf8,
            roughness: 0.35,
            metalness: 0.15
          });
          rootObj = new THREE.Mesh(geometry, material);
        } else {
          const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
          if (cancelled) return;
          const loader = new OBJLoader();
          rootObj = await loader.loadAsync(src);
        }

        loadedObj = rootObj;
        if (cancelled) {
          disposeSceneResources();
          return;
        }

        const width = container.clientWidth || 640;
        const height = container.clientHeight || 420;
        const scene = new THREE.Scene();
        sceneRef = scene;
        scene.background = new THREE.Color(0xf8fafc);

        const camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 2000);
        const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        rendererRef = renderer;
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height);
        container.innerHTML = '';
        container.appendChild(renderer.domElement);

        const controls = new OrbitControls(camera, renderer.domElement);
        controlsRef = controls;
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;

        const ambient = new THREE.AmbientLight(0xffffff, 0.9);
        scene.add(ambient);
        const dir1 = new THREE.DirectionalLight(0xffffff, 1.1);
        dir1.position.set(5, 10, 7);
        scene.add(dir1);
        const dir2 = new THREE.DirectionalLight(0xe0f2fe, 0.5);
        dir2.position.set(-6, -4, -5);
        scene.add(dir2);

        const grid = new THREE.GridHelper(10, 20, 0xcbd5e1, 0xe2e8f0);
        scene.add(grid);

        let meshes = 0;
        let triangles = 0;
        rootObj.traverse((child) => {
          const mesh = child as import('three').Mesh;
          if (mesh.isMesh) {
            meshes += 1;
            const geo = mesh.geometry;
            if (geo?.index) triangles += Math.floor(geo.index.count / 3);
            else if (geo?.attributes?.position)
              triangles += Math.floor(geo.attributes.position.count / 3);
            if (Array.isArray(mesh.material)) {
              for (const m of mesh.material) {
                if ('wireframe' in m) (m as { wireframe: boolean }).wireframe = wireframe;
              }
            } else if (mesh.material && 'wireframe' in mesh.material) {
              (mesh.material as { wireframe: boolean }).wireframe = wireframe;
            }
          }
        });

        // Auto-center and normalize model scale to fit viewport cleanly
        const box = new THREE.Box3().setFromObject(rootObj);
        const center = box.getCenter(new THREE.Vector3());
        const size = box.getSize(new THREE.Vector3());
        const maxDim = Math.max(size.x, size.y, size.z) || 1;
        const scale = 3.2 / maxDim;
        rootObj.scale.setScalar(scale);
        rootObj.position.sub(center.multiplyScalar(scale));
        const scaledBox = new THREE.Box3().setFromObject(rootObj);
        rootObj.position.y -= scaledBox.min.y;
        scene.add(rootObj);

        camera.position.set(4.2, 3.0, 4.2);
        controls.target.set(0, (scaledBox.max.y - scaledBox.min.y) * 0.45, 0);
        controls.update();

        setStats({ meshes, triangles });
        setLoading(false);

        const resizeObserver = new ResizeObserver(() => {
          const w = container.clientWidth || 640;
          const h = container.clientHeight || 420;
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
          renderer.setSize(w, h);
        });
        resizeObserverRef = resizeObserver;
        resizeObserver.observe(container);

        const animate = () => {
          rafId = requestAnimationFrame(animate);
          controls.update();
          renderer.render(scene, camera);
        };
        animate();
      } catch (err) {
        disposeSceneResources();
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      }
    };

    void init();
    return () => {
      cancelled = true;
      disposeSceneResources();
    };
  }, [src, fileName, wireframe, resetNonce]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-slate-50">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-700">
            <Box className="h-3 w-3" />
            3D VIEW
          </span>
          {stats && (
            <span className="font-mono text-[11px] text-slate-500">
              {stats.meshes} {isZh ? '网格' : 'meshes'} · {stats.triangles.toLocaleString()}{' '}
              {isZh ? '三角面' : 'tris'}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setWireframe((w) => !w)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition ${
              wireframe
                ? 'border-sky-300 bg-sky-50 text-sky-700'
                : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
            }`}
          >
            <Grid3X3 className="h-3 w-3" />
            <span>{isZh ? '线框' : 'Wireframe'}</span>
          </button>
          <button
            type="button"
            onClick={() => setResetNonce((n) => n + 1)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{isZh ? '重置视角' : 'Reset'}</span>
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <div ref={containerRef} className="h-full w-full" />
        {loading && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-slate-50/80 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{isZh ? '正在加载 3D 模型…' : 'Loading 3D model…'}</span>
          </div>
        )}
        {error && (
          <div className="absolute inset-4 rounded-xl border border-rose-200 bg-rose-50/95 p-3 text-xs text-rose-700">
            {isZh ? `3D 模型加载失败：${error}` : `3D model failed to load: ${error}`}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 5. Font (.ttf / .otf / .woff / .woff2) Specimen Preview
 * ========================================================================== */
export function FontPreview({
  src,
  fileName,
  isZh = true
}: {
  src: string;
  fileName: string;
  isZh?: boolean;
}) {
  const [family, setFamily] = useState<string>('');
  const [sampleText, setSampleText] = useState(
    'Phasor Workbench — The quick brown fox jumps over 0123456789 · 敏捷的棕色狐狸跃过懒狗'
  );
  const [fontSize, setFontSize] = useState(28);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadedFace: FontFace | null = null;
    const faceName = `PhasorFontPreview_${Math.random().toString(36).slice(2, 9)}`;
    setError(null);
    const load = async () => {
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const face = new FontFace(faceName, buf);
        loadedFace = await face.load();
        if (cancelled) return;
        document.fonts.add(loadedFace);
        setFamily(faceName);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    };
    void load();
    return () => {
      cancelled = true;
      if (loadedFace) {
        document.fonts.delete(loadedFace);
      }
    };
  }, [src]);

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200/80 bg-slate-50/80 px-3.5 py-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-700">
          <Type className="h-3 w-3" />
          FONT
        </span>
        <span className="font-mono text-xs font-medium text-slate-700">{fileName}</span>
        <label className="ml-auto flex items-center gap-2 text-[11px] text-slate-600">
          <span>{fontSize}px</span>
          <input
            type="range"
            min={12}
            max={72}
            value={fontSize}
            onChange={(e) => setFontSize(Number(e.target.value))}
            className="w-28 accent-sky-600"
          />
        </label>
      </div>

      {error ? (
        <div className="m-4 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700">
          {isZh ? `字体加载失败：${error}` : `Font failed to load: ${error}`}
        </div>
      ) : (
        <div className="min-h-0 flex-1 space-y-5 overflow-auto p-5">
          <input
            type="text"
            value={sampleText}
            onChange={(e) => setSampleText(e.target.value)}
            placeholder={isZh ? '输入自定义测试文本…' : 'Type custom specimen text…'}
            className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-700 outline-none focus:border-sky-400 focus:bg-white"
          />

          <div
            className="rounded-2xl border border-slate-200/80 bg-slate-50/40 p-5 text-slate-900"
            style={{
              fontFamily: family ? `"${family}", sans-serif` : undefined,
              fontSize: `${fontSize}px`,
              lineHeight: 1.35
            }}
          >
            {sampleText || 'Aa Bb Cc 0123456789'}
          </div>

          <div className="space-y-2.5 rounded-2xl border border-slate-200/80 bg-white p-4">
            <div className="text-[10.5px] font-semibold text-slate-400 uppercase">
              {isZh ? '字号瀑布流' : 'Size Waterfall'}
            </div>
            {[14, 18, 24, 32, 44].map((sz) => (
              <div
                key={sz}
                className="flex items-baseline gap-3 border-b border-slate-100 pb-2 last:border-0"
              >
                <span className="w-10 shrink-0 font-mono text-[10px] text-slate-400">{sz}px</span>
                <div
                  className="truncate text-slate-800"
                  style={{
                    fontFamily: family ? `"${family}", sans-serif` : undefined,
                    fontSize: `${sz}px`
                  }}
                >
                  ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789 你好世界
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * 6. Archive (.zip / .tar / .tar.gz / .tgz) Directory & Inline File Preview
 * ========================================================================== */
export function ArchivePreview({
  src,
  fileName,
  isZh = true
}: {
  src: string;
  fileName: string;
  isZh?: boolean;
}) {
  const [entries, setEntries] = useState<ArchiveEntryItem[]>([]);
  const [selectedEntry, setSelectedEntry] = useState<ArchiveEntryItem | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSelectedEntry(null);
    const load = async () => {
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = new Uint8Array(await res.arrayBuffer());
        const ext = getFileExtension(fileName);
        let parsed: ArchiveEntryItem[] = [];

        if (ext === '.zip') {
          const { unzipSync } = await import('fflate');
          const files = unzipSync(buf);
          parsed = Object.entries(files)
            .map(([p, bytes]) => ({
              path: p,
              size: bytes.byteLength,
              isDir: p.endsWith('/'),
              data: p.endsWith('/') ? undefined : bytes
            }))
            .sort((a, b) => a.path.localeCompare(b.path));
        } else if (ext === '.tar') {
          parsed = parseTarBuffer(buf).sort((a, b) => a.path.localeCompare(b.path));
        } else if (ext === '.tar.gz' || ext === '.tgz') {
          const { gunzipSync } = await import('fflate');
          const tarBytes = gunzipSync(buf);
          parsed = parseTarBuffer(tarBytes).sort((a, b) => a.path.localeCompare(b.path));
        } else if (ext === '.gz') {
          const { gunzipSync } = await import('fflate');
          const out = gunzipSync(buf);
          parsed = [
            {
              path: fileName.replace(/\.gz$/i, '') || 'decompressed',
              size: out.byteLength,
              isDir: false,
              data: out
            }
          ];
        }

        if (!cancelled) setEntries(parsed);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [src, fileName]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.path.toLowerCase().includes(q));
  }, [entries, query]);

  const totalSize = useMemo(() => entries.reduce((acc, e) => acc + e.size, 0), [entries]);
  const selectedText = useMemo(() => {
    if (!selectedEntry?.data) return null;
    if (selectedEntry.data.byteLength > 256 * 1024) {
      return isZh
        ? '文件大于 256 KB，暂不内联预览文本。'
        : 'File exceeds 256 KB inline text preview limit.';
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(selectedEntry.data);
  }, [selectedEntry, isZh]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{isZh ? '正在解析压缩包目录…' : 'Inspecting archive contents…'}</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="m-4 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700">
        {isZh ? `压缩包解析失败：${error}` : `Archive inspection failed: ${error}`}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3 py-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-slate-200/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
          <Archive className="h-3 w-3" />
          ARCHIVE
        </span>
        <span className="font-mono text-[11px] text-slate-500">
          {entries.length} {isZh ? '项' : 'entries'} · {formatBytes(totalSize)}
        </span>
        <div className="relative ml-auto flex min-w-[140px] max-w-xs flex-1 items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isZh ? '搜索压缩包内文件…' : 'Filter archive entries…'}
            className="w-full rounded-lg border border-slate-200 bg-white py-1 pl-7 pr-2.5 text-[11px] outline-none focus:border-sky-400"
          />
        </div>
        <a
          href={src}
          download={fileName}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900"
        >
          <Download className="h-3 w-3" />
          <span>{isZh ? '下载' : 'Download'}</span>
        </a>
      </div>

      <div className="flex min-h-0 flex-1">
        <div
          className={`${selectedEntry ? 'w-1/2 border-r border-slate-200/80' : 'w-full'} overflow-auto`}
        >
          <table className="w-full text-left text-[11.5px]">
            <thead className="sticky top-0 bg-slate-50 text-slate-500">
              <tr>
                <th className="border-b border-slate-200 px-3 py-1.5 font-medium">
                  {isZh ? '路径' : 'Path'}
                </th>
                <th className="w-24 border-b border-slate-200 px-3 py-1.5 text-right font-medium">
                  {isZh ? '大小' : 'Size'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.slice(0, 500).map((entry) => {
                const active = selectedEntry?.path === entry.path;
                return (
                  <tr
                    key={entry.path}
                    onClick={() => !entry.isDir && setSelectedEntry(entry)}
                    className={`${
                      entry.isDir ? 'text-slate-500' : 'cursor-pointer hover:bg-sky-50/50'
                    } ${active ? 'bg-sky-50 text-sky-800' : ''}`}
                  >
                    <td className="px-3 py-1.5 font-mono">
                      <span className="inline-flex items-center gap-1.5">
                        {entry.isDir ? (
                          <Folder className="h-3.5 w-3.5 text-amber-500" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 text-slate-400" />
                        )}
                        <span className="break-all">{entry.path}</span>
                      </span>
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono text-[10.5px] text-slate-400">
                      {entry.isDir ? '—' : formatBytes(entry.size)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {selectedEntry && (
          <div className="flex w-1/2 min-w-0 flex-col bg-slate-50/40">
            <div className="flex items-center justify-between border-b border-slate-200/80 bg-white px-3 py-1.5">
              <span className="truncate font-mono text-[11px] font-medium text-slate-700">
                {selectedEntry.path}
              </span>
              <button
                type="button"
                onClick={() => setSelectedEntry(null)}
                className="text-[11px] text-slate-400 hover:text-slate-700"
              >
                {isZh ? '关闭' : 'Close'}
              </button>
            </div>
            <pre className="min-h-0 flex-1 overflow-auto p-3 font-mono text-[11px] leading-5 text-slate-700">
              {selectedText}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. PowerPoint (.pptx) Offline Slide Deck Preview
 * ========================================================================== */
interface HydratedPptxSlide extends ParsedPptxSlide {
  imageUrls: string[];
}

function guessSlideImageMime(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

export function PptxPreview({
  src,
  fileName,
  embedded = false,
  isZh = true
}: {
  src: string;
  fileName: string;
  embedded?: boolean;
  isZh?: boolean;
}) {
  const [slides, setSlides] = useState<HydratedPptxSlide[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();
    const createdUrls: string[] = [];
    const revokeCreatedUrls = () => {
      while (createdUrls.length > 0) {
        const url = createdUrls.pop();
        if (url) URL.revokeObjectURL(url);
      }
    };

    setLoading(true);
    setError(null);
    setActiveIdx(0);
    const load = async () => {
      try {
        const res = await fetch(src, { signal: abortController.signal });
        if (cancelled) return;
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const rawBuffer = await res.arrayBuffer();
        if (cancelled) return;
        const buf = new Uint8Array(rawBuffer);
        const { unzipSync } = await import('fflate');
        if (cancelled) return;
        const entries = unzipSync(buf);
        const decoder = new TextDecoder('utf-8', { fatal: false });

        const slideEntries = Object.keys(entries)
          .map((p) => {
            const m = p.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
            return m ? { path: p, num: Number(m[1]) } : null;
          })
          .filter((item): item is { path: string; num: number } => item !== null)
          .sort((a, b) => a.num - b.num);

        const parsedSlides: HydratedPptxSlide[] = [];
        for (const { path: slidePath, num } of slideEntries) {
          if (cancelled) {
            revokeCreatedUrls();
            return;
          }
          const slideXml = decoder.decode(entries[slidePath]);
          const notesKey = `ppt/notesSlides/notesSlide${num}.xml`;
          const notesXml = entries[notesKey] ? decoder.decode(entries[notesKey]) : undefined;
          const base = parsePptxSlideXml(slideXml, num, notesXml);

          const relsKey = `ppt/slides/_rels/slide${num}.xml.rels`;
          const relsXml = entries[relsKey] ? decoder.decode(entries[relsKey]) : '';
          const targetById = new Map<string, string>();
          if (relsXml) {
            const relRe = /<Relationship\b[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/gi;
            for (const rm of relsXml.matchAll(relRe)) {
              if (rm[1] && rm[2]) targetById.set(rm[1], rm[2]);
            }
          }

          const imageUrls: string[] = [];
          for (const rid of base.imageRIds) {
            if (cancelled) {
              revokeCreatedUrls();
              return;
            }
            const target = targetById.get(rid);
            if (!target) continue;
            const normalized = target.replace(/^(\.\.\/)+/, 'ppt/').replace(/^\/+/, '');
            const mediaBytes = entries[normalized];
            if (!mediaBytes) continue;
            const copy = new Uint8Array(mediaBytes.byteLength);
            copy.set(mediaBytes);
            const url = URL.createObjectURL(
              new Blob([copy], { type: guessSlideImageMime(normalized) })
            );
            createdUrls.push(url);
            imageUrls.push(url);
          }

          parsedSlides.push({ ...base, imageUrls });
        }

        if (cancelled) {
          revokeCreatedUrls();
          return;
        }
        setSlides(parsedSlides);
        setActiveIdx(0);
      } catch (err) {
        revokeCreatedUrls();
        if (!cancelled) {
          setError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
      abortController.abort();
      revokeCreatedUrls();
    };
  }, [src]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>{isZh ? '正在解析幻灯片…' : 'Parsing slide deck…'}</span>
      </div>
    );
  }
  if (error) {
    return (
      <div className="m-4 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700">
        {isZh ? `PPTX 预览失败：${error}` : `PPTX preview failed: ${error}`}
      </div>
    );
  }
  if (slides.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-xs text-slate-400">
        {isZh ? '未在演示文稿中检测到幻灯片页面' : 'No slides found in presentation'}
      </div>
    );
  }

  const current = slides[Math.min(activeIdx, slides.length - 1)]!;

  return (
    <div
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') setActiveIdx((i) => Math.max(0, i - 1));
        if (e.key === 'ArrowRight') setActiveIdx((i) => Math.min(slides.length - 1, i + 1));
      }}
      className="flex h-full min-h-0 flex-col bg-slate-50/70 outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-2">
          {!embedded && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-amber-700">
              <Presentation className="h-3 w-3" />
              PPTX
            </span>
          )}
          <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200/90 bg-slate-50 p-0.5">
            <button
              type="button"
              disabled={activeIdx <= 0}
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
              className="rounded-md p-1 text-slate-600 transition hover:bg-white disabled:opacity-35"
              title={isZh ? '上一页' : 'Previous slide'}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 font-mono text-[11px] font-medium tabular-nums text-slate-700">
              {activeIdx + 1} / {slides.length}
            </span>
            <button
              type="button"
              disabled={activeIdx >= slides.length - 1}
              onClick={() => setActiveIdx((i) => Math.min(slides.length - 1, i + 1))}
              className="rounded-md p-1 text-slate-600 transition hover:bg-white disabled:opacity-35"
              title={isZh ? '下一页' : 'Next slide'}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="hidden max-w-[320px] items-center gap-1 overflow-x-auto sm:flex">
            {slides.map((s, idx) => (
              <button
                key={s.index}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`h-5 min-w-[22px] rounded-md px-1.5 font-mono text-[10px] font-medium transition ${
                  idx === activeIdx
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-500 hover:bg-slate-200/80'
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {current.notes && (
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                showNotes
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900'
              }`}
            >
              <StickyNote className="h-3 w-3" />
              <span>{isZh ? '演讲备注' : 'Notes'}</span>
            </button>
          )}
          <a
            href={src}
            download={fileName}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:text-slate-900"
          >
            <Download className="h-3 w-3" />
            <span>{isZh ? '下载' : 'Download'}</span>
          </a>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center justify-start overflow-auto p-4">
        <div className="flex w-full max-w-3xl flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_6px_24px_-12px_rgba(15,23,42,0.12)] sm:min-h-[260px]">
          <div className="space-y-3">
            {current.title && (
              <h3 className="border-b border-slate-100 pb-2.5 text-[16px] font-semibold tracking-tight text-slate-900">
                {current.title}
              </h3>
            )}
            {current.paragraphs.length > 0 && (
              <ul className="space-y-1.5 pl-4 text-[13px] leading-relaxed text-slate-700 list-disc">
                {current.paragraphs.map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            )}
            {current.tables.map((table, tIdx) => (
              <div key={tIdx} className="overflow-x-auto rounded-lg border border-slate-200/90">
                <table className="w-full border-collapse text-left text-[11.5px]">
                  <tbody>
                    {table.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={
                          rIdx === 0
                            ? 'bg-slate-50 font-semibold text-slate-800'
                            : 'border-t border-slate-100 text-slate-700'
                        }
                      >
                        {row.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className="border-r border-slate-100 px-2.5 py-1.5 last:border-r-0"
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
            {current.imageUrls.length > 0 && (
              <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
                {current.imageUrls.map((url, idx) => (
                  <img
                    key={idx}
                    src={url}
                    alt={`Slide ${current.index} image ${idx + 1}`}
                    className="max-h-56 w-full rounded-xl border border-slate-200/80 bg-slate-50 object-contain p-1"
                  />
                ))}
              </div>
            )}
            {!current.title &&
              current.paragraphs.length === 0 &&
              current.tables.length === 0 &&
              current.imageUrls.length === 0 && (
                <div className="py-10 text-center text-xs text-slate-400">
                  {isZh
                    ? '（此页无可读文本或图片内容）'
                    : '(No extractable text or images on this slide)'}
                </div>
              )}
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-2 font-mono text-[10.5px] text-slate-400">
            <span className="truncate">{fileName}</span>
            <span>Slide {current.index}</span>
          </div>
        </div>

        {showNotes && current.notes && (
          <div className="mt-3 w-full max-w-3xl rounded-xl border border-slate-200/90 bg-white px-4 py-3 text-xs leading-relaxed text-slate-600 shadow-2xs">
            <div className="mb-1 font-semibold text-slate-700">
              {isZh ? '演讲者备注' : 'Speaker Notes'}
            </div>
            <p className="whitespace-pre-wrap">{current.notes}</p>
          </div>
        )}
      </div>
    </div>
  );
}
