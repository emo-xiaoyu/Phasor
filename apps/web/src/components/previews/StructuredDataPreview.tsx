import {
  Braces,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  FileJson,
  Globe,
  Search
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { isOpenApiDocument } from '../../lib/previewUtils';

interface StructuredDataPreviewProps {
  content: string;
  filePath?: string | null;
  format?: 'json' | 'yaml' | 'toml';
  isZh?: boolean;
}

function stripJsonComments(raw: string): string {
  // Strip // and /* */ comments outside string literals for .jsonc support
  let out = '';
  let inStr = false;
  let escaped = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    const next = raw[i + 1];
    if (inStr) {
      out += ch;
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inStr = false;
      }
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < raw.length && raw[i] !== '\n') i += 1;
      out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < raw.length && !(raw[i] === '*' && raw[i + 1] === '/')) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  return out;
}

function detectFormat(
  filePath?: string | null,
  explicit?: 'json' | 'yaml' | 'toml'
): 'json' | 'yaml' | 'toml' {
  if (explicit) return explicit;
  const lower = (filePath ?? '').toLowerCase();
  if (lower.endsWith('.yaml') || lower.endsWith('.yml')) return 'yaml';
  if (lower.endsWith('.toml')) return 'toml';
  return 'json';
}

function formatJsonPath(segments: Array<string | number>): string {
  let out = '$';
  for (const seg of segments) {
    if (typeof seg === 'number') {
      out += `[${seg}]`;
    } else if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(seg)) {
      out += `.${seg}`;
    } else {
      out += `[${JSON.stringify(seg)}]`;
    }
  }
  return out;
}

function valueMatchesQuery(key: string | number | null, value: unknown, q: string): boolean {
  if (!q) return true;
  if (key !== null && String(key).toLowerCase().includes(q)) return true;
  if (value === null) return 'null'.includes(q);
  if (typeof value !== 'object') return String(value).toLowerCase().includes(q);
  if (Array.isArray(value)) {
    return value.some((item, idx) => valueMatchesQuery(idx, item, q));
  }
  return Object.entries(value as Record<string, unknown>).some(([k, v]) =>
    valueMatchesQuery(k, v, q)
  );
}

interface TreeNodeProps {
  name: string | number | null;
  value: unknown;
  pathSegments: Array<string | number>;
  depth: number;
  expandEpoch: number;
  defaultExpanded: boolean;
  query: string;
  copiedPath: string | null;
  onCopyPath: (jsonPath: string) => void;
  onCopyValue: (val: unknown, jsonPath: string) => void;
  isZh: boolean;
}

function JsonTreeNode({
  name,
  value,
  pathSegments,
  depth,
  expandEpoch,
  defaultExpanded,
  query,
  copiedPath,
  onCopyPath,
  onCopyValue,
  isZh
}: TreeNodeProps) {
  const isArray = Array.isArray(value);
  const isObject = value !== null && typeof value === 'object' && !isArray;
  const isExpandable = isArray || isObject;
  const entries: Array<[string | number, unknown]> = useMemo(() => {
    if (isArray) return (value as unknown[]).map((v, i) => [i, v]);
    if (isObject) return Object.entries(value as Record<string, unknown>);
    return [];
  }, [isArray, isObject, value]);

  const [expanded, setExpanded] = useState(defaultExpanded || depth < 2);
  useEffect(() => {
    setExpanded(defaultExpanded);
  }, [expandEpoch, defaultExpanded]);

  const isOpen = Boolean(query) || expanded;
  const jsonPath = formatJsonPath(pathSegments);
  const isCopied = copiedPath === jsonPath;

  if (query && !valueMatchesQuery(name, value, query)) {
    return null;
  }

  const renderPrimitive = (v: unknown) => {
    if (v === null) return <span className="font-mono text-rose-500">null</span>;
    if (typeof v === 'boolean')
      return <span className="font-mono text-amber-600">{String(v)}</span>;
    if (typeof v === 'number') return <span className="font-mono text-sky-600">{String(v)}</span>;
    const str = String(v);
    return (
      <span className="break-all font-mono text-emerald-700" title={str}>
        &quot;{str.length > 220 ? `${str.slice(0, 220)}…` : str}&quot;
      </span>
    );
  };

  return (
    <div className="select-text">
      <div
        className="group flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11.5px] leading-5 hover:bg-slate-100/80"
        style={{ paddingLeft: `${depth * 14 + 6}px` }}
      >
        {isExpandable ? (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
          </button>
        ) : (
          <span className="inline-block h-4 w-4 shrink-0" />
        )}

        {name !== null && (
          <span className="shrink-0 font-mono font-medium text-indigo-700">
            {typeof name === 'number' ? `[${name}]` : name}
            <span className="text-slate-400">:</span>
          </span>
        )}

        {isExpandable ? (
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            className="inline-flex items-center gap-1.5 text-left font-mono text-[11px] text-slate-500"
          >
            <span className="rounded bg-slate-100 px-1.5 py-0.2 text-[10px] text-slate-600">
              {isArray ? `Array(${entries.length})` : `Object{${entries.length}}`}
            </span>
          </button>
        ) : (
          renderPrimitive(value)
        )}

        <div className="ml-auto hidden shrink-0 items-center gap-1 group-hover:flex">
          <button
            type="button"
            onClick={() => onCopyPath(jsonPath)}
            title={isZh ? `复制路径: ${jsonPath}` : `Copy JSONPath: ${jsonPath}`}
            className="inline-flex items-center gap-0.5 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200 hover:text-sky-600"
          >
            {isCopied ? (
              <Check className="h-2.5 w-2.5 text-emerald-600" />
            ) : (
              <Copy className="h-2.5 w-2.5" />
            )}
            <span>Path</span>
          </button>
          <button
            type="button"
            onClick={() => onCopyValue(value, `${jsonPath}:val`)}
            title={isZh ? '复制值' : 'Copy Value'}
            className="inline-flex items-center gap-0.5 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500 ring-1 ring-slate-200 hover:text-indigo-600"
          >
            {copiedPath === `${jsonPath}:val` ? (
              <Check className="h-2.5 w-2.5 text-emerald-600" />
            ) : (
              <Braces className="h-2.5 w-2.5" />
            )}
            <span>{isZh ? '值' : 'Val'}</span>
          </button>
        </div>
      </div>

      {isExpandable && isOpen && entries.length > 0 && (
        <div>
          {entries.slice(0, 500).map(([k, v]) => (
            <JsonTreeNode
              key={String(k)}
              name={k}
              value={v}
              pathSegments={[...pathSegments, k]}
              depth={depth + 1}
              expandEpoch={expandEpoch}
              defaultExpanded={defaultExpanded}
              query={query}
              copiedPath={copiedPath}
              onCopyPath={onCopyPath}
              onCopyValue={onCopyValue}
              isZh={isZh}
            />
          ))}
          {entries.length > 500 && (
            <div
              className="py-1 font-mono text-[10px] text-slate-400"
              style={{ paddingLeft: `${(depth + 1) * 14 + 26}px` }}
            >
              {isZh
                ? `… 仅展示前 500 项（共 ${entries.length} 项）`
                : `… showing first 500 of ${entries.length} items`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'head', 'options'] as const;

function methodBadgeClass(method: string): string {
  switch (method.toLowerCase()) {
    case 'get':
      return 'bg-sky-50 text-sky-700 ring-sky-200';
    case 'post':
      return 'bg-emerald-50 text-emerald-700 ring-emerald-200';
    case 'put':
      return 'bg-amber-50 text-amber-700 ring-amber-200';
    case 'patch':
      return 'bg-violet-50 text-violet-700 ring-violet-200';
    case 'delete':
      return 'bg-rose-50 text-rose-700 ring-rose-200';
    default:
      return 'bg-slate-100 text-slate-600 ring-slate-200';
  }
}

function OpenApiInteractiveView({
  spec,
  query,
  isZh
}: {
  spec: Record<string, unknown>;
  query: string;
  isZh: boolean;
}) {
  const info = (spec.info as Record<string, unknown> | undefined) ?? {};
  const title = String(info.title ?? 'OpenAPI Specification');
  const version = String(info.version ?? '');
  const description = typeof info.description === 'string' ? info.description : '';
  const servers = Array.isArray(spec.servers)
    ? (spec.servers as Array<{ url?: string }>).map((s) => s.url).filter(Boolean)
    : [];

  const endpoints = useMemo(() => {
    const paths = (spec.paths as Record<string, Record<string, unknown>> | undefined) ?? {};
    const list: Array<{
      id: string;
      method: string;
      path: string;
      tag: string;
      summary: string;
      description: string;
      parameters: Array<Record<string, unknown>>;
      requestBody?: unknown;
      responses?: Record<string, unknown>;
    }> = [];
    for (const [p, ops] of Object.entries(paths)) {
      if (!ops || typeof ops !== 'object') continue;
      for (const method of HTTP_METHODS) {
        const op = ops[method] as Record<string, unknown> | undefined;
        if (!op || typeof op !== 'object') continue;
        const tags = Array.isArray(op.tags) && op.tags.length > 0 ? String(op.tags[0]) : 'Default';
        list.push({
          id: `${method}:${p}`,
          method: method.toUpperCase(),
          path: p,
          tag: tags,
          summary: String(op.summary ?? ''),
          description: String(op.description ?? ''),
          parameters: Array.isArray(op.parameters)
            ? (op.parameters as Array<Record<string, unknown>>)
            : [],
          requestBody: op.requestBody,
          responses: (op.responses as Record<string, unknown> | undefined) ?? undefined
        });
      }
    }
    return list;
  }, [spec]);

  const [openIds, setOpenIds] = useState<Set<string>>(
    () => new Set(endpoints.slice(0, 2).map((e) => e.id))
  );

  const filtered = useMemo(() => {
    if (!query) return endpoints;
    return endpoints.filter(
      (e) =>
        e.path.toLowerCase().includes(query) ||
        e.method.toLowerCase().includes(query) ||
        e.summary.toLowerCase().includes(query) ||
        e.tag.toLowerCase().includes(query)
    );
  }, [endpoints, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, typeof filtered>();
    for (const ep of filtered) {
      const arr = map.get(ep.tag) ?? [];
      arr.push(ep);
      map.set(ep.tag, arr);
    }
    return [...map.entries()];
  }, [filtered]);

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4 p-4">
      <div className="rounded-xl border border-slate-200/90 bg-slate-50/70 p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Globe className="h-4 w-4 text-sky-600" />
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {version && (
            <span className="rounded-full bg-sky-100 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-700">
              v{version}
            </span>
          )}
          <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono text-[10px] text-slate-600">
            {String(spec.openapi ?? spec.swagger ?? 'OpenAPI')}
          </span>
          <span className="ml-auto text-[11px] text-slate-500">
            {isZh ? `${filtered.length} 个接口` : `${filtered.length} endpoints`}
          </span>
        </div>
        {description && <p className="mt-1.5 text-xs text-slate-600">{description}</p>}
        {servers.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {servers.map((s) => (
              <span
                key={s}
                className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] text-slate-600 ring-1 ring-slate-200"
              >
                {s}
              </span>
            ))}
          </div>
        )}
      </div>

      {grouped.map(([tag, items]) => (
        <div key={tag} className="space-y-1.5">
          <div className="px-1 text-[11px] font-semibold tracking-wide text-slate-500 uppercase">
            {tag} ({items.length})
          </div>
          {items.map((ep) => {
            const open = openIds.has(ep.id);
            return (
              <div
                key={ep.id}
                className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => toggle(ep.id)}
                  className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition hover:bg-slate-50"
                >
                  {open ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  )}
                  <span
                    className={`w-14 shrink-0 rounded-md px-1.5 py-0.5 text-center font-mono text-[10px] font-bold ring-1 ${methodBadgeClass(ep.method)}`}
                  >
                    {ep.method}
                  </span>
                  <span className="font-mono text-xs font-medium text-slate-800">{ep.path}</span>
                  {ep.summary && (
                    <span className="truncate text-[11px] text-slate-500">— {ep.summary}</span>
                  )}
                </button>
                {open && (
                  <div className="space-y-3 border-t border-slate-100 bg-slate-50/40 px-3.5 py-3 text-xs">
                    {ep.description && <p className="text-slate-600">{ep.description}</p>}
                    {ep.parameters.length > 0 && (
                      <div>
                        <div className="mb-1 text-[10px] font-semibold text-slate-500 uppercase">
                          {isZh ? '请求参数 (Parameters)' : 'Parameters'}
                        </div>
                        <div className="overflow-x-auto rounded-lg border border-slate-200/80 bg-white">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-slate-50 text-slate-500">
                              <tr>
                                <th className="px-2.5 py-1.5">Name</th>
                                <th className="px-2.5 py-1.5">In</th>
                                <th className="px-2.5 py-1.5">Required</th>
                                <th className="px-2.5 py-1.5">Description</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {ep.parameters.map((param, i) => (
                                <tr key={i}>
                                  <td className="px-2.5 py-1 font-mono font-medium text-indigo-700">
                                    {String(param.name ?? '')}
                                  </td>
                                  <td className="px-2.5 py-1 font-mono text-slate-500">
                                    {String(param.in ?? '')}
                                  </td>
                                  <td className="px-2.5 py-1">
                                    {param.required ? (
                                      <span className="text-rose-600">required</span>
                                    ) : (
                                      <span className="text-slate-400">optional</span>
                                    )}
                                  </td>
                                  <td className="px-2.5 py-1 text-slate-600">
                                    {String(param.description ?? '')}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                    {ep.requestBody !== undefined && (
                      <div>
                        <div className="mb-1 text-[10px] font-semibold text-slate-500 uppercase">
                          {isZh ? '请求体 (Request Body)' : 'Request Body'}
                        </div>
                        <pre className="max-h-56 overflow-auto rounded-lg border border-slate-200/80 bg-white p-2.5 font-mono text-[11px] text-slate-700">
                          {JSON.stringify(ep.requestBody, null, 2)}
                        </pre>
                      </div>
                    )}
                    {ep.responses && (
                      <div>
                        <div className="mb-1 text-[10px] font-semibold text-slate-500 uppercase">
                          {isZh ? '响应定义 (Responses)' : 'Responses'}
                        </div>
                        <div className="space-y-1.5">
                          {Object.entries(ep.responses).map(([code, resp]) => {
                            const rObj = (resp as Record<string, unknown> | undefined) ?? {};
                            return (
                              <div
                                key={code}
                                className="rounded-lg border border-slate-200/80 bg-white p-2"
                              >
                                <div className="flex items-center gap-2">
                                  <span
                                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                                      code.startsWith('2')
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : code.startsWith('4') || code.startsWith('5')
                                          ? 'bg-rose-50 text-rose-700'
                                          : 'bg-slate-100 text-slate-600'
                                    }`}
                                  >
                                    {code}
                                  </span>
                                  <span className="text-[11px] text-slate-700">
                                    {String(rObj.description ?? '')}
                                  </span>
                                </div>
                                {Boolean(rObj.content || rObj.schema) && (
                                  <pre className="mt-1.5 max-h-44 overflow-auto rounded bg-slate-50 p-2 font-mono text-[10.5px] text-slate-600">
                                    {JSON.stringify(rObj.content ?? rObj.schema, null, 2)}
                                  </pre>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

export function StructuredDataPreview({
  content,
  filePath,
  format: explicitFormat,
  isZh = true
}: StructuredDataPreviewProps) {
  const format = detectFormat(filePath, explicitFormat);
  const [parsed, setParsed] = useState<{ data: unknown; error: string | null }>({
    data: null,
    error: null
  });
  const [query, setQuery] = useState('');
  const [expandEpoch, setExpandEpoch] = useState(0);
  const [defaultExpanded, setDefaultExpanded] = useState(true);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'auto' | 'tree' | 'openapi' | 'formatted'>('auto');

  useEffect(() => {
    let cancelled = false;
    const parseAsync = async () => {
      try {
        if (format === 'json') {
          const clean = (filePath ?? '').toLowerCase().endsWith('.jsonc')
            ? stripJsonComments(content)
            : content;
          const data = JSON.parse(clean);
          if (!cancelled) setParsed({ data, error: null });
          return;
        }
        if (format === 'yaml') {
          const yaml = await import('js-yaml');
          const data = yaml.load(content);
          if (!cancelled) setParsed({ data, error: null });
          return;
        }
        if (format === 'toml') {
          const toml = await import('smol-toml');
          const data = toml.parse(content);
          if (!cancelled) setParsed({ data, error: null });
        }
      } catch (err) {
        if (!cancelled) {
          setParsed({
            data: null,
            error: err instanceof Error ? err.message : String(err)
          });
        }
      }
    };
    void parseAsync();
    return () => {
      cancelled = true;
    };
  }, [content, filePath, format]);

  const openApi = useMemo(() => isOpenApiDocument(parsed.data), [parsed.data]);
  const effectiveView = viewMode === 'auto' ? (openApi ? 'openapi' : 'tree') : viewMode;
  const normalizedQuery = query.trim().toLowerCase();

  const handleCopyPath = (jsonPath: string) => {
    void navigator.clipboard?.writeText(jsonPath);
    setCopiedPath(jsonPath);
    setTimeout(() => setCopiedPath((cur) => (cur === jsonPath ? null : cur)), 1400);
  };

  const handleCopyValue = (val: unknown, token: string) => {
    const text = typeof val === 'string' ? val : JSON.stringify(val, null, 2);
    void navigator.clipboard?.writeText(text);
    setCopiedPath(token);
    setTimeout(() => setCopiedPath((cur) => (cur === token ? null : cur)), 1400);
  };

  if (parsed.error) {
    return (
      <div className="m-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700">
        <div className="font-semibold">
          {isZh ? `${format.toUpperCase()} 解析失败` : `Failed to parse ${format.toUpperCase()}`}
        </div>
        <div className="mt-1 font-mono text-[11px]">{parsed.error}</div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200/80 bg-slate-50/80 px-3 py-2">
        <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-indigo-700 uppercase">
          <FileJson className="h-3 w-3" />
          {openApi ? 'OpenAPI' : format.toUpperCase()}
        </span>

        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-[10.5px]">
          {openApi && (
            <button
              type="button"
              onClick={() => setViewMode('openapi')}
              className={`rounded-md px-2 py-0.5 font-medium transition ${
                effectiveView === 'openapi'
                  ? 'bg-sky-50 text-sky-700'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              {isZh ? 'API 文档' : 'API Docs'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setViewMode('tree')}
            className={`rounded-md px-2 py-0.5 font-medium transition ${
              effectiveView === 'tree'
                ? 'bg-indigo-50 text-indigo-700'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {isZh ? '树形视图' : 'Tree'}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('formatted')}
            className={`rounded-md px-2 py-0.5 font-medium transition ${
              effectiveView === 'formatted'
                ? 'bg-slate-100 text-slate-900'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {isZh ? '格式化 JSON' : 'Pretty JSON'}
          </button>
        </div>

        <div className="relative ml-auto flex min-w-[160px] flex-1 max-w-xs items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isZh ? '搜索键名 / 值 / 接口…' : 'Search keys, values, paths…'}
            className="w-full rounded-lg border border-slate-200 bg-white py-1 pl-7 pr-2.5 text-[11px] text-slate-700 outline-none focus:border-sky-400"
          />
        </div>

        {effectiveView === 'tree' && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setDefaultExpanded(true);
                setExpandEpoch((n) => n + 1);
              }}
              title={isZh ? '全部展开' : 'Expand All'}
              className="rounded-md border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-800"
            >
              <ChevronsUpDown className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setDefaultExpanded(false);
                setExpandEpoch((n) => n + 1);
              }}
              title={isZh ? '全部折叠' : 'Collapse All'}
              className="rounded-md border border-slate-200 bg-white p-1 text-slate-500 hover:text-slate-800"
            >
              <ChevronsDownUp className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {effectiveView === 'openapi' && openApi ? (
          <OpenApiInteractiveView
            spec={parsed.data as Record<string, unknown>}
            query={normalizedQuery}
            isZh={isZh}
          />
        ) : effectiveView === 'formatted' ? (
          <pre className="p-4 font-mono text-[11.5px] leading-5 text-slate-700">
            {JSON.stringify(parsed.data, null, 2)}
          </pre>
        ) : (
          <div className="p-2.5">
            <JsonTreeNode
              name={null}
              value={parsed.data}
              pathSegments={[]}
              depth={0}
              expandEpoch={expandEpoch}
              defaultExpanded={defaultExpanded}
              query={normalizedQuery}
              copiedPath={copiedPath}
              onCopyPath={handleCopyPath}
              onCopyValue={handleCopyValue}
              isZh={isZh}
            />
          </div>
        )}
      </div>
    </div>
  );
}
