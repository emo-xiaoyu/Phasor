import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen } from 'lucide-react';
import { useMemo, useState } from 'react';

export interface GitDiffLineItem {
  kind: 'hunk' | 'add' | 'del' | 'ctx';
  text: string;
}

export interface GitTreeFileEntry {
  path: string;
  status?: string;
  added?: number;
  removed?: number;
  lines?: GitDiffLineItem[];
}

interface TreeDirNode {
  kind: 'dir';
  id: string;
  label: string;
  fileCount: number;
  children: TreeNode[];
}

interface TreeFileNode {
  kind: 'file';
  id: string;
  name: string;
  entry: GitTreeFileEntry;
}

type TreeNode = TreeDirNode | TreeFileNode;

function statusColor(status?: string): { letter: string; cls: string; nameCls: string } {
  const s = (status ?? 'M').trim().toUpperCase();
  if (s.startsWith('A') || s === '??' || s === '?') {
    return {
      letter: s === '??' || s === '?' ? 'U' : 'A',
      cls: 'text-emerald-700 bg-emerald-50 ring-emerald-200/80',
      nameCls: 'text-emerald-700'
    };
  }
  if (s.startsWith('D')) {
    return {
      letter: 'D',
      cls: 'text-rose-700 bg-rose-50 ring-rose-200/80',
      nameCls: 'text-rose-600 line-through'
    };
  }
  if (s.startsWith('R')) {
    return {
      letter: 'R',
      cls: 'text-violet-700 bg-violet-50 ring-violet-200/80',
      nameCls: 'text-violet-700'
    };
  }
  return {
    letter: 'M',
    cls: 'text-sky-700 bg-sky-50 ring-sky-200/80',
    nameCls: 'text-sky-700'
  };
}

interface RawDir {
  name: string;
  fullPath: string;
  dirs: Map<string, RawDir>;
  files: GitTreeFileEntry[];
}

function countFiles(dir: RawDir): number {
  let total = dir.files.length;
  for (const child of dir.dirs.values()) {
    total += countFiles(child);
  }
  return total;
}

function buildCompactNode(dir: RawDir): TreeDirNode {
  // Compact single-child directory chains (IntelliJ IDEA "Compact Middle Packages" behavior)
  let cur = dir;
  const labelParts = [cur.name];
  while (cur.files.length === 0 && cur.dirs.size === 1) {
    const onlyChild = [...cur.dirs.values()][0];
    labelParts.push(onlyChild.name);
    cur = onlyChild;
  }

  const childDirs = [...cur.dirs.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(buildCompactNode);

  const childFiles: TreeFileNode[] = [...cur.files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((entry) => {
      const norm = entry.path.replace(/\\/g, '/');
      const slash = norm.lastIndexOf('/');
      return {
        kind: 'file',
        id: `file:${norm}`,
        name: slash >= 0 ? norm.slice(slash + 1) : norm,
        entry
      };
    });

  return {
    kind: 'dir',
    id: `dir:${cur.fullPath}`,
    label: labelParts.join('/'),
    fileCount: countFiles(cur),
    children: [...childDirs, ...childFiles]
  };
}

export function buildGitFileTree(entries: GitTreeFileEntry[]): TreeNode[] {
  const root: RawDir = { name: '', fullPath: '', dirs: new Map(), files: [] };

  for (const entry of entries) {
    const norm = entry.path.replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = norm.split('/').filter(Boolean);
    if (parts.length <= 1) {
      root.files.push(entry);
      continue;
    }
    let cur = root;
    let accum = '';
    for (let i = 0; i < parts.length - 1; i += 1) {
      const seg = parts[i];
      accum = accum ? `${accum}/${seg}` : seg;
      let next = cur.dirs.get(seg);
      if (!next) {
        next = { name: seg, fullPath: accum, dirs: new Map(), files: [] };
        cur.dirs.set(seg, next);
      }
      cur = next;
    }
    cur.files.push(entry);
  }

  const topDirs = [...root.dirs.values()]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(buildCompactNode);

  const topFiles: TreeFileNode[] = [...root.files]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((entry) => ({
      kind: 'file',
      id: `file:${entry.path}`,
      name: entry.path,
      entry
    }));

  return [...topDirs, ...topFiles];
}

function collectAllDirIds(nodes: TreeNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.kind === 'dir') {
      out.push(n.id);
      collectAllDirIds(n.children, out);
    }
  }
  return out;
}

export function GitFileTree({
  entries,
  selectedFile,
  onSelectFile,
  onOpenFile,
  onFileContextMenu,
  isZh,
  showToolbar = true
}: {
  entries: GitTreeFileEntry[];
  selectedFile?: string | null;
  onSelectFile?: (path: string) => void;
  onOpenFile?: (path: string) => void;
  onFileContextMenu?: (e: React.MouseEvent, entry: GitTreeFileEntry) => void;
  isZh: boolean;
  showToolbar?: boolean;
}) {
  const tree = useMemo(() => buildGitFileTree(entries), [entries]);
  const allDirIds = useMemo(() => collectAllDirIds(tree), [tree]);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleDir = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAll = () => setCollapsed({});
  const collapseAll = () => {
    const next: Record<string, boolean> = {};
    for (const id of allDirIds) next[id] = true;
    setCollapsed(next);
  };

  const renderNode = (node: TreeNode, depth: number) => {
    if (node.kind === 'dir') {
      const isClosed = Boolean(collapsed[node.id]);
      return (
        <div key={node.id}>
          <button
            type="button"
            onClick={() => toggleDir(node.id)}
            style={{ paddingLeft: `${depth * 14 + 6}px` }}
            className="flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-[11.5px] transition hover:bg-slate-100/80"
          >
            {isClosed ? (
              <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
            ) : (
              <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
            )}
            {isClosed ? (
              <Folder className="h-3.5 w-3.5 shrink-0 fill-sky-50 text-sky-600/80" />
            ) : (
              <FolderOpen className="h-3.5 w-3.5 shrink-0 fill-sky-50 text-sky-600/80" />
            )}
            <span className="truncate font-mono text-[11px] font-medium text-slate-700">
              {node.label}
            </span>
            <span className="shrink-0 text-[10px] text-slate-400">
              {node.fileCount} {isZh ? '个文件' : node.fileCount === 1 ? 'file' : 'files'}
            </span>
          </button>
          {!isClosed && (
            <div className="relative">
              <div
                style={{ left: `${depth * 14 + 12}px` }}
                className="pointer-events-none absolute top-0 bottom-1 w-px bg-slate-200/75"
              />
              {node.children.map((child) => renderNode(child, depth + 1))}
            </div>
          )}
        </div>
      );
    }

    const { entry } = node;
    const isSelected = selectedFile === entry.path;
    const st = statusColor(entry.status);
    const hasDiffStats = typeof entry.added === 'number' || typeof entry.removed === 'number';
    return (
      <div key={node.id}>
        <div
          onClick={() => onSelectFile?.(entry.path)}
          onContextMenu={(e) => {
            if (!onFileContextMenu) return;
            e.preventDefault();
            e.stopPropagation();
            onFileContextMenu(e, entry);
          }}
          style={{ paddingLeft: `${depth * 14 + 10}px` }}
          className={`group flex items-center justify-between gap-2 rounded-md py-1 pr-2 text-[11.5px] transition ${
            onSelectFile ? 'cursor-pointer' : ''
          } ${isSelected ? 'bg-sky-50/95 text-sky-950' : 'hover:bg-slate-50'}`}
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded font-mono text-[9.5px] font-bold ring-1 ${st.cls}`}
            >
              {st.letter}
            </span>
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span
              className={`truncate font-medium ${st.nameCls} ${onSelectFile ? 'group-hover:underline' : ''}`}
            >
              {node.name}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px]">
            {hasDiffStats && (
              <>
                <span className="text-emerald-600">+{entry.added ?? 0}</span>
                <span className="text-rose-600">-{entry.removed ?? 0}</span>
              </>
            )}
            {onOpenFile && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenFile(entry.path);
                }}
                title={isZh ? '在文件树打开' : 'Open file'}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                <FileCode2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {isSelected && entry.lines && entry.lines.length > 0 && (
          <div
            style={{ marginLeft: `${depth * 14 + 12}px` }}
            className="mt-1 mb-1.5 mr-2 max-h-72 overflow-auto rounded-lg border border-slate-200/80 bg-white font-mono text-[10.5px] leading-[1.55]"
          >
            {entry.lines.slice(0, 200).map((line, i) => (
              <div
                key={i}
                className={`whitespace-pre-wrap break-all px-2.5 py-0 ${
                  line.kind === 'add'
                    ? 'bg-emerald-50/85 text-emerald-900'
                    : line.kind === 'del'
                      ? 'bg-rose-50/85 text-rose-900'
                      : line.kind === 'hunk'
                        ? 'bg-slate-100/80 text-slate-500'
                        : 'text-slate-600'
                }`}
              >
                <span className="mr-2 inline-block w-2.5 select-none opacity-65">
                  {line.kind === 'add'
                    ? '+'
                    : line.kind === 'del'
                      ? '-'
                      : line.kind === 'hunk'
                        ? ''
                        : ' '}
                </span>
                {line.text}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="py-1.5">
      {showToolbar && allDirIds.length > 0 && (
        <div className="mb-1 flex items-center justify-between px-3 text-[10px] text-slate-400">
          <span>
            {entries.length} {isZh ? '个变更文件' : 'changed files'}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={expandAll} className="hover:text-slate-700">
              {isZh ? '全部展开' : 'Expand all'}
            </button>
            <button type="button" onClick={collapseAll} className="hover:text-slate-700">
              {isZh ? '全部折叠' : 'Collapse all'}
            </button>
          </div>
        </div>
      )}
      <div className="px-1">{tree.map((node) => renderNode(node, 0))}</div>
    </div>
  );
}
