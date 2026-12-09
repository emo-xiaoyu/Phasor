import type { Artifact, Task } from '@phasor/protocol';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  Eye,
  File,
  FileCode2,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  GitBranch,
  Image,
  Maximize2,
  PackageOpen,
  Save,
  Search,
  Sparkles,
  Target,
  X
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { useHighlightedCode } from '../lib/syntaxHighlight';
import { usePhasorStore } from '../store';

interface WorkspaceFilesPaneProps {
  task: Task | undefined;
  workspaceFiles: string[];
  changedFiles: string[];
  artifacts: Artifact[];
  onClose: () => void;
  onSolo: () => void;
  isStacked: boolean;
  onTraceNode: (nodeId: string) => void;
}

interface TreeFolder {
  kind: 'folder';
  name: string;
  path: string;
  folders: TreeFolder[];
  files: TreeFile[];
}

interface TreeFile {
  kind: 'file';
  name: string;
  path: string;
}

function buildFileTree(paths: string[]): TreeFolder {
  const root: TreeFolder = { kind: 'folder', name: '', path: '', folders: [], files: [] };
  const folderMap = new Map<string, TreeFolder>();
  folderMap.set('', root);

  const ensureFolder = (folderPath: string): TreeFolder => {
    const existing = folderMap.get(folderPath);
    if (existing) return existing;
    const parts = folderPath.split('/');
    const name = parts[parts.length - 1] ?? folderPath;
    const parentPath = parts.slice(0, -1).join('/');
    const parent = ensureFolder(parentPath);
    const created: TreeFolder = {
      kind: 'folder',
      name,
      path: folderPath,
      folders: [],
      files: []
    };
    parent.folders.push(created);
    folderMap.set(folderPath, created);
    return created;
  };

  for (const rawPath of paths) {
    const normalized = rawPath.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized) continue;
    const parts = normalized.split('/');
    const fileName = parts[parts.length - 1];
    if (!fileName) continue;
    const dirPath = parts.slice(0, -1).join('/');
    const parent = ensureFolder(dirPath);
    parent.files.push({ kind: 'file', name: fileName, path: normalized });
  }

  const sortFolder = (node: TreeFolder) => {
    node.folders.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    node.files.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
    for (const child of node.folders) {
      sortFolder(child);
    }
  };
  sortFolder(root);
  return root;
}

function getFolderTint(name: string): string {
  const lower = name.toLowerCase();
  if (lower === 'apps') return 'text-rose-500';
  if (lower === 'packages') return 'text-blue-500';
  if (lower === 'docs') return 'text-sky-500';
  if (lower === 'scripts') return 'text-slate-600';
  if (lower === 'src') return 'text-emerald-600';
  if (lower.startsWith('.')) return 'text-indigo-500';
  return 'text-amber-500';
}

function renderFileBadge(fileName: string) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) {
    return <FileCode2 className="h-4 w-4 shrink-0 text-sky-600" />;
  }
  if (lower.endsWith('.js') || lower.endsWith('.cjs') || lower.endsWith('.mjs') || lower.endsWith('.jsx')) {
    return <FileCode2 className="h-4 w-4 shrink-0 text-amber-500" />;
  }
  if (lower.endsWith('.json')) {
    return <FileJson className="h-4 w-4 shrink-0 text-amber-600" />;
  }
  if (lower.endsWith('.md') || lower.endsWith('.mdx')) {
    return <FileText className="h-4 w-4 shrink-0 text-sky-500" />;
  }
  if (lower.endsWith('.css') || lower.endsWith('.scss')) {
    return <FileCode2 className="h-4 w-4 shrink-0 text-fuchsia-500" />;
  }
  if (lower.endsWith('.svg') || lower.endsWith('.png') || lower.endsWith('.ico') || lower.endsWith('.jpg')) {
    return <Image className="h-4 w-4 shrink-0 text-violet-500" />;
  }
  if (lower.startsWith('.git')) {
    return <GitBranch className="h-4 w-4 shrink-0 text-orange-500" />;
  }
  return <File className="h-4 w-4 shrink-0 text-slate-400" />;
}

const TOKEN_REGEX =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|#.*$)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|\b(import|from|export|default|const|let|var|function|async|await|return|if|else|for|of|in|while|switch|case|break|continue|try|catch|finally|throw|new|class|interface|type|extends|implements|true|false|null|undefined|void|typeof|as)\b|\b(require|console|process|Buffer|Promise|Math|JSON|Object|Array|String|Number|Boolean|Map|Set|Error|app|document|window)\b|\b(\d+(?:\.\d+)?)\b/g;

function renderHighlightedLine(line: string, filePath: string | null) {
  if (!line) return ' ';
  const lower = (filePath ?? '').toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.txt')) {
    if (/^#{1,6}\s/.test(line)) {
      return <span className="font-semibold text-sky-700">{line}</span>;
    }
    return <span className="text-slate-700">{line}</span>;
  }

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const [full, commentTok, stringTok, keywordTok, builtinTok, numberTok] = match;
    if (commentTok) {
      parts.push(
        <span key={key++} className="text-slate-400 italic">
          {full}
        </span>
      );
    } else if (stringTok) {
      parts.push(
        <span key={key++} className="text-emerald-700">
          {full}
        </span>
      );
    } else if (keywordTok) {
      parts.push(
        <span key={key++} className="font-medium text-fuchsia-700">
          {full}
        </span>
      );
    } else if (builtinTok) {
      parts.push(
        <span key={key++} className="text-sky-700">
          {full}
        </span>
      );
    } else if (numberTok) {
      parts.push(
        <span key={key++} className="text-amber-700">
          {full}
        </span>
      );
    } else {
      parts.push(full);
    }
    lastIndex = match.index + full.length;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts;
}

export function WorkspaceFilesPane({
  task,
  workspaceFiles,
  changedFiles,
  artifacts,
  onClose,
  onSolo,
  isStacked,
  onTraceNode
}: WorkspaceFilesPaneProps) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const { previewFile, setPreviewFile, refreshDiff } = usePhasorStore();

  const [viewMode, setViewMode] = useState<'explorer' | 'artifacts'>('explorer');
  const [treeFilter, setTreeFilter] = useState('');
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [contentCache, setContentCache] = useState<Record<string, string>>({});
  const [loadingPath, setLoadingPath] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const changedSet = useMemo(() => new Set(changedFiles.map((f) => f.replace(/\\/g, '/'))), [changedFiles]);

  const repoName = useMemo(() => {
    const raw = task?.repoPath || task?.worktreePath || 'Workspace';
    return raw.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || 'Workspace';
  }, [task?.repoPath, task?.worktreePath]);

  const filteredFiles = useMemo(() => {
    const q = treeFilter.trim().replace(/^\?/, '').trim().toLowerCase();
    if (!q) return workspaceFiles;
    return workspaceFiles.filter((f) => f.toLowerCase().includes(q));
  }, [workspaceFiles, treeFilter]);

  const treeRoot = useMemo(() => buildFileTree(filteredFiles), [filteredFiles]);

  const expandAncestors = useCallback((filePath: string) => {
    const normalized = filePath.replace(/\\/g, '/');
    const parts = normalized.split('/');
    if (parts.length <= 1) return;
    setExpandedDirs((prev) => {
      const next = { ...prev };
      let acc = '';
      for (let i = 0; i < parts.length - 1; i++) {
        acc = acc ? `${acc}/${parts[i]}` : parts[i];
        next[acc] = true;
      }
      return next;
    });
  }, []);

  const openFile = useCallback(
    async (filePath: string) => {
      if (!task) return;
      const normalized = filePath.replace(/\\/g, '/');
      setViewMode('explorer');
      setEditing(false);
      setSaveToast(null);
      setActivePath(normalized);
      setOpenTabs((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
      expandAncestors(normalized);

      if (contentCache[normalized] !== undefined) {
        setDraft(contentCache[normalized]);
        return;
      }

      setLoadingPath(normalized);
      try {
        const res = await api.readArtifact(task.id, normalized);
        setContentCache((prev) => ({ ...prev, [normalized]: res.content }));
        setDraft(res.content);
        setPreviewFile(res);
      } catch {
        const fallback = t.inspector.readFailed;
        setContentCache((prev) => ({ ...prev, [normalized]: fallback }));
        setDraft('');
      } finally {
        setLoadingPath((curr) => (curr === normalized ? null : curr));
      }
    },
    [task, contentCache, expandAncestors, setPreviewFile, t.inspector.readFailed]
  );

  // Reset tabs when task changes
  useEffect(() => {
    setOpenTabs([]);
    setActivePath(null);
    setContentCache({});
    setEditing(false);
    setSaveToast(null);
    setExpandedDirs({});
  }, [task?.id]);

  // Sync external file opens (e.g. clicking file:// link in ChatView)
  useEffect(() => {
    if (!previewFile?.path) return;
    const normalized = previewFile.path.replace(/\\/g, '/');
    setViewMode('explorer');
    setContentCache((prev) => ({ ...prev, [normalized]: previewFile.content }));
    setOpenTabs((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
    setActivePath(normalized);
    setDraft(previewFile.content);
    setEditing(false);
    expandAncestors(normalized);
  }, [previewFile, expandAncestors]);

  // Auto-open an initial file when task files load
  useEffect(() => {
    if (!task || workspaceFiles.length === 0 || activePath) return;
    const preferred =
      workspaceFiles.find((f) => /^readme\.md$/i.test(f)) ??
      workspaceFiles.find((f) => /^agents\.md$/i.test(f)) ??
      workspaceFiles.find((f) => /^package\.json$/i.test(f)) ??
      workspaceFiles[0];
    if (preferred) {
      void openFile(preferred);
    }
  }, [task, workspaceFiles, activePath, openFile]);

  const activeContent = activePath ? (contentCache[activePath] ?? '') : '';
  const activeLines = useMemo(() => activeContent.split(/\r?\n/), [activeContent]);
  const highlightedLines = useHighlightedCode(editing ? '' : activeContent, activePath);

  const handleSave = async () => {
    if (!task || !activePath || saving) return;
    setSaving(true);
    try {
      await api.writeTaskFile(task.id, activePath, draft);
      setContentCache((prev) => ({ ...prev, [activePath]: draft }));
      setPreviewFile({ path: activePath, content: draft });
      setEditing(false);
      setSaveToast(isZh ? '已保存' : 'Saved');
      setTimeout(() => setSaveToast(null), 1800);
      await refreshDiff(task.id);
    } catch (err) {
      setSaveToast(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!activePath) return;
    try {
      await navigator.clipboard.writeText(editing ? draft : activeContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const closeTab = (tabPath: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== tabPath);
      if (activePath === tabPath) {
        const nextActive = next[next.length - 1] ?? null;
        setActivePath(nextActive);
        setEditing(false);
        if (nextActive && contentCache[nextActive] !== undefined) {
          setDraft(contentCache[nextActive]);
        }
      }
      return next;
    });
  };

  const renderFolder = (folder: TreeFolder, depth: number) => {
    const forceExpand = Boolean(treeFilter.trim());
    const isExpanded = forceExpand || Boolean(expandedDirs[folder.path]);
    return (
      <div key={folder.path}>
        <button
          type="button"
          onClick={() =>
            setExpandedDirs((prev) => ({ ...prev, [folder.path]: !prev[folder.path] }))
          }
          style={{ paddingLeft: `${depth * 14 + 6}px` }}
          className="flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-[13px] text-slate-700 transition hover:bg-slate-100/90"
        >
          {isExpanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          )}
          {isExpanded ? (
            <FolderOpen className={`h-4 w-4 shrink-0 ${getFolderTint(folder.name)}`} />
          ) : (
            <Folder className={`h-4 w-4 shrink-0 ${getFolderTint(folder.name)}`} />
          )}
          <span className="truncate font-medium">{folder.name}</span>
        </button>
        {isExpanded && (
          <div>
            {folder.folders.map((sub) => renderFolder(sub, depth + 1))}
            {folder.files.map((file) => renderFileRow(file, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const renderFileRow = (file: TreeFile, depth: number) => {
    const selected = activePath === file.path;
    const isChanged = changedSet.has(file.path);
    return (
      <button
        key={file.path}
        type="button"
        onClick={() => void openFile(file.path)}
        style={{ paddingLeft: `${depth * 14 + 22}px` }}
        className={`flex w-full items-center justify-between gap-2 rounded-md py-1.5 pr-2 text-left text-[13px] transition ${
          selected
            ? 'bg-sky-100/80 font-medium text-sky-950'
            : 'text-slate-700 hover:bg-slate-100/80'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          {renderFileBadge(file.name)}
          <span className="truncate">{file.name}</span>
        </span>
        {isChanged && (
          <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0 text-[10.5px] font-semibold text-amber-700">
            M
          </span>
        )}
      </button>
    );
  };

  const breadcrumbs = activePath ? activePath.split('/') : [];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white text-xs">
      {/* Top Tab & Action Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/70 px-2.5 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {viewMode === 'artifacts' ? (
            <button
              type="button"
              onClick={() => setViewMode('explorer')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <FileCode2 className="h-3.5 w-3.5 text-sky-600" />
              <span>{t.inspector.backToCodeBtn}</span>
            </button>
          ) : openTabs.length === 0 ? (
            <span className="px-1.5 text-[11px] font-medium text-slate-500">
              {repoName} · {workspaceFiles.length}
            </span>
          ) : (
            openTabs.map((tabPath) => {
              const name = tabPath.split('/').pop() ?? tabPath;
              const active = tabPath === activePath;
              return (
                <div
                  key={tabPath}
                  onClick={() => {
                    setActivePath(tabPath);
                    setEditing(false);
                    if (contentCache[tabPath] !== undefined) {
                      setDraft(contentCache[tabPath]);
                    }
                  }}
                  className={`group inline-flex max-w-[180px] shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12.5px] transition ${
                    active
                      ? 'border-slate-200 bg-white font-medium text-slate-900 shadow-2xs'
                      : 'border-transparent bg-transparent text-slate-500 hover:bg-white/70 hover:text-slate-800'
                  }`}
                >
                  {renderFileBadge(name)}
                  <span className="truncate">{name}</span>
                  <button
                    type="button"
                    onClick={(e) => closeTab(tabPath, e)}
                    className="rounded p-0.5 text-slate-400 opacity-60 hover:bg-slate-200/70 hover:text-slate-700 group-hover:opacity-100"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {artifacts.length > 0 && (
            <button
              type="button"
              onClick={() => setViewMode((m) => (m === 'artifacts' ? 'explorer' : 'artifacts'))}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-medium transition ${
                viewMode === 'artifacts'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              <PackageOpen className="h-3 w-3" />
              <span>
                {t.inspector.deliverablesBtn} ({artifacts.length})
              </span>
            </button>
          )}
          {task && (
            <button
              type="button"
              onClick={() => void api.openLocalPath(task.worktreePath)}
              title={t.inspector.openInSystem}
              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
            >
              {t.inspector.openInSystem}
            </button>
          )}
          {isStacked && (
            <button
              type="button"
              onClick={onSolo}
              title={t.inspector.soloSectionTip}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title={t.inspector.closeSectionTip}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {!task ? (
        <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
          {t.inspector.selectTask}
        </div>
      ) : viewMode === 'artifacts' ? (
        <div className="flex-1 space-y-2 overflow-y-auto p-3">
          {artifacts.map((art) => (
            <div key={art.id} className="phasor-card phasor-card-hover rounded-xl p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-[11px] font-medium text-emerald-700">
                  {art.filePath}
                </span>
                <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700">
                  {art.changeType}
                </span>
              </div>
              <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{art.summary}</p>
              <div className="mt-2.5 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void openFile(art.filePath)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="h-3 w-3" />
                  {t.inspector.readBtn}
                </button>
                <button
                  type="button"
                  onClick={() => onTraceNode(art.sourceNodeId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[10px] font-medium text-emerald-700 hover:bg-emerald-100"
                >
                  <Target className="h-3 w-3" />
                  {t.inspector.traceBtn}
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left File Tree Pane */}
          <div className="flex w-60 shrink-0 flex-col border-r border-slate-200/80 bg-[#F9FAFC]">
            <div className="border-b border-slate-200/70 p-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={treeFilter}
                  onChange={(e) => setTreeFilter(e.target.value)}
                  placeholder={t.inspector.filterProjectPlaceholder}
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-2 pl-8 text-[12.5px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-sky-400"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-1.5 py-1.5">
              <div className="mb-1 flex items-center gap-2 px-1.5 py-1.5 text-[13px] font-semibold text-slate-800">
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-sky-500" />
                <span className="truncate">{repoName}</span>
              </div>
              {treeRoot.folders.map((folder) => renderFolder(folder, 1))}
              {treeRoot.files.map((file) => renderFileRow(file, 1))}
              {treeRoot.folders.length === 0 && treeRoot.files.length === 0 && (
                <div className="px-3 py-6 text-center text-[11px] text-slate-400">
                  {isZh ? '没有匹配的文件' : 'No matching files'}
                </div>
              )}
            </div>
          </div>

          {/* Right Code Viewer / Editor Pane */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
            {activePath ? (
              <>
                {/* Breadcrumb & Actions */}
                <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-white px-3 py-1.5 text-[12.5px]">
                  <div className="flex min-w-0 items-center gap-1 overflow-hidden text-slate-500">
                    <span className="shrink-0 font-medium text-slate-700">{repoName}</span>
                    {breadcrumbs.map((seg, i) => (
                      <span key={`${seg}-${i}`} className="flex min-w-0 items-center gap-1">
                        <span className="text-slate-300">/</span>
                        <span
                          className={`truncate ${
                            i === breadcrumbs.length - 1 ? 'font-medium text-slate-900' : ''
                          }`}
                        >
                          {seg}
                        </span>
                      </span>
                    ))}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {saveToast && (
                      <span className="text-[10px] font-medium text-emerald-600">{saveToast}</span>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopy()}
                      title={t.inspector.copyCodeTip}
                      className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                    {editing ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditing(false)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
                        >
                          {t.inspector.cancelEditBtn}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleSave()}
                          className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                        >
                          <Save className="h-3 w-3" />
                          {t.inspector.saveFileBtn}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(activeContent);
                          setEditing(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <Edit3 className="h-3 w-3" />
                        {t.inspector.editFileBtn}
                      </button>
                    )}
                  </div>
                </div>

                {/* Code Body */}
                {loadingPath === activePath ? (
                  <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
                    <Sparkles className="mr-1.5 h-3.5 w-3.5 animate-spin text-sky-500" />
                    {isZh ? '加载文件中...' : 'Loading file...'}
                  </div>
                ) : editing ? (
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                        e.preventDefault();
                        void handleSave();
                      }
                    }}
                    className="flex-1 resize-none bg-[#FAFBFD] p-3 font-mono text-[12px] leading-[1.6] text-slate-800 outline-none"
                  />
                ) : (
                  <div className="flex-1 overflow-auto bg-white py-2 font-mono text-[12px] leading-[1.6]">
                    <table className="w-full border-collapse">
                      <tbody>
                        {activeLines.map((line, idx) => {
                          const shikiTokens = highlightedLines?.[idx];
                          return (
                            <tr key={idx} className="hover:bg-slate-50/90">
                              <td className="w-11 select-none pr-3 pl-2 text-right align-top text-[11px] text-slate-400">
                                {idx + 1}
                              </td>
                              <td className="pr-4 whitespace-pre text-slate-800">
                                {shikiTokens && shikiTokens.length > 0
                                  ? shikiTokens.map((tok, ti) => (
                                      <span
                                        key={ti}
                                        style={{
                                          color: tok.color,
                                          fontStyle:
                                            tok.fontStyle && tok.fontStyle & 1 ? 'italic' : undefined,
                                          fontWeight:
                                            tok.fontStyle && tok.fontStyle & 2 ? 600 : undefined
                                        }}
                                      >
                                        {tok.content}
                                      </span>
                                    ))
                                  : renderHighlightedLine(line, activePath)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-6 text-center text-xs text-slate-400">
                {t.inspector.noFileSelected}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
