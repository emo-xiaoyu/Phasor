import type { Artifact, Task } from '@phasor/protocol';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileCode2,
  FileDiff,
  FileJson,
  FilePlus2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  FolderPlus,
  GitBranch,
  History,
  Image,
  ListCollapse,
  Maximize2,
  MessageSquarePlus,
  MoreHorizontal,
  Music,
  PackageOpen,
  Pencil,
  Pin,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Table2,
  Target,
  Trash2,
  WrapText,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api, buildRawMediaUrl } from '../api';
import { useI18n } from '../i18n';
import {
  buildMergedInlineFileDiff,
  type FileDiffSummary,
  lookupParsedFileDiff,
  parseUnifiedDiffFiles
} from '../lib/diff-utils';
import { FOLDER_COLLAPSE_MAX_ITEMS, popoverDownVariants } from '../lib/motion';
import {
  classifyPreviewFileKind,
  isBinaryPreviewKind,
  supportsRichPreviewTab
} from '../lib/previewUtils';
import { useHighlightedCode } from '../lib/syntaxHighlight';
import {
  extractWordFromCellSelection,
  findWordOccurrencesInLines,
  splitSegmentByWordMatches,
  type WordOccurrenceAnchor
} from '../lib/wordHighlight';
import { usePhasorStore } from '../store';
import { ContextMenu, type ContextMenuEntry, type ContextMenuState } from './ContextMenu';
import { GitFileHistoryModal } from './GitFileHistoryModal';
import { LatentMatrixLoader, LatentRevealShock } from './LatentMatrixLoader';
import { MarkdownView } from './MarkdownView';
import {
  ArchivePreview,
  DatabasePreview,
  ExcelPreview,
  FontPreview,
  Model3DPreview,
  PptxPreview,
  WordDocxPreview
} from './previews/BinaryFilePreviews';
import { JsxWidgetPreview } from './previews/JsxWidgetPreview';
import { StructuredDataPreview } from './previews/StructuredDataPreview';
import {
  CsvTablePreview,
  HtmlWidgetPreviewBlock,
  InlineAudioCard,
  InlineImageCard,
  InlineVideoCard,
  PdfEmbedPreview,
  SvgPreviewBlock
} from './RichMediaBlocks';
import { SmoothCollapse } from './ui/SmoothCollapse';

interface WorkspaceFilesPaneProps {
  task: Task | undefined;
  workspaceFiles: string[];
  changedFiles: string[];
  rawDiff?: string;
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
  if (lower === 'apps') return 'text-indigo-500';
  if (lower === 'packages') return 'text-blue-500';
  if (lower === 'docs') return 'text-sky-500';
  if (lower === 'scripts') return 'text-slate-500';
  if (lower === 'src') return 'text-emerald-600';
  if (lower.startsWith('.')) return 'text-violet-500';
  return 'text-sky-500/80';
}

function renderFileBadge(fileName: string) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) {
    return <FileCode2 className="h-4 w-4 shrink-0 text-sky-600" />;
  }
  if (
    lower.endsWith('.js') ||
    lower.endsWith('.cjs') ||
    lower.endsWith('.mjs') ||
    lower.endsWith('.jsx')
  ) {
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
  if (
    lower.endsWith('.svg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.ico') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif')
  ) {
    return <Image className="h-4 w-4 shrink-0 text-violet-500" />;
  }
  if (lower.endsWith('.mp4') || lower.endsWith('.webm') || lower.endsWith('.mov')) {
    return <Film className="h-4 w-4 shrink-0 text-indigo-500" />;
  }
  if (
    lower.endsWith('.mp3') ||
    lower.endsWith('.wav') ||
    lower.endsWith('.m4a') ||
    lower.endsWith('.ogg')
  ) {
    return <Music className="h-4 w-4 shrink-0 text-pink-500" />;
  }
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) {
    return <Table2 className="h-4 w-4 shrink-0 text-emerald-600" />;
  }
  if (lower.endsWith('.pdf')) {
    return <FileText className="h-4 w-4 shrink-0 text-rose-500" />;
  }
  if (lower.startsWith('.git')) {
    return <GitBranch className="h-4 w-4 shrink-0 text-orange-500" />;
  }
  return <File className="h-4 w-4 shrink-0 text-slate-400" />;
}

const TOKEN_REGEX =
  /(\/\/.*$|\/\*[\s\S]*?\*\/|#.*$)|('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|\b(import|from|export|default|const|let|var|function|async|await|return|if|else|for|of|in|while|switch|case|break|continue|try|catch|finally|throw|new|class|interface|type|extends|implements|true|false|null|undefined|void|typeof|as)\b|\b(require|console|process|Buffer|Promise|Math|JSON|Object|Array|String|Number|Boolean|Map|Set|Error|app|document|window)\b|\b(\d+(?:\.\d+)?)\b/g;

async function copyTextReliable(text: string): Promise<boolean> {
  if (!text) return false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    ta.style.top = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

interface SearchHighlightSpec {
  query: string;
  activeLineNumber: number | null;
}

function findCaseInsensitiveRanges(
  lineText: string,
  query: string
): Array<{ start: number; end: number }> {
  if (!query || !lineText) return [];
  const lowerLine = lineText.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const ranges: Array<{ start: number; end: number }> = [];
  let pos = 0;
  while (pos <= lowerLine.length - lowerQuery.length) {
    const found = lowerLine.indexOf(lowerQuery, pos);
    if (found < 0) break;
    ranges.push({ start: found, end: found + lowerQuery.length });
    pos = found + lowerQuery.length;
  }
  return ranges;
}

function renderTextWithWordHighlight(
  segmentText: string,
  fullLineText: string,
  segmentStartOffset: number,
  lineIndex: number,
  wordAnchor: WordOccurrenceAnchor | null,
  keyPrefix: string,
  searchSpec: SearchHighlightSpec | null = null
): React.ReactNode {
  if (searchSpec?.query) {
    const lineRanges = findCaseInsensitiveRanges(fullLineText, searchSpec.query);
    if (lineRanges.length === 0) return segmentText;
    const segEnd = segmentStartOffset + segmentText.length;
    const overlaps: Array<{ start: number; end: number }> = [];
    for (const r of lineRanges) {
      const s = Math.max(r.start, segmentStartOffset);
      const e = Math.min(r.end, segEnd);
      if (s < e) {
        overlaps.push({ start: s - segmentStartOffset, end: e - segmentStartOffset });
      }
    }
    if (overlaps.length === 0) return segmentText;
    const isActiveLine = searchSpec.activeLineNumber === lineIndex + 1;
    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    overlaps.forEach((ov, idx) => {
      if (ov.start > cursor) {
        nodes.push(
          <span key={`${keyPrefix}-st-${idx}`}>{segmentText.slice(cursor, ov.start)}</span>
        );
      }
      nodes.push(
        <mark
          key={`${keyPrefix}-sm-${idx}`}
          className={
            isActiveLine
              ? 'rounded-[2px] bg-emerald-300/90 font-semibold text-emerald-950 ring-1 ring-inset ring-emerald-500/80'
              : 'rounded-[2px] bg-emerald-200/75 text-inherit ring-1 ring-inset ring-emerald-400/60'
          }
        >
          {segmentText.slice(ov.start, ov.end)}
        </mark>
      );
      cursor = ov.end;
    });
    if (cursor < segmentText.length) {
      nodes.push(<span key={`${keyPrefix}-st-tail`}>{segmentText.slice(cursor)}</span>);
    }
    return nodes;
  }

  if (!wordAnchor?.word || !segmentText.includes(wordAnchor.word)) {
    return segmentText;
  }
  const parts = splitSegmentByWordMatches(
    segmentText,
    wordAnchor.word,
    fullLineText,
    segmentStartOffset
  );
  if (parts.length === 1 && !parts[0].isMatch) {
    return segmentText;
  }
  return parts.map((part, idx) =>
    part.isMatch ? (
      <mark
        key={`${keyPrefix}-wm-${idx}`}
        className={
          lineIndex === wordAnchor.lineIndex && part.startOffset === wordAnchor.startOffset
            ? 'rounded-[2px] bg-emerald-300/85 text-emerald-950 ring-1 ring-inset ring-emerald-500/70'
            : 'rounded-[2px] bg-emerald-100/90 text-inherit ring-1 ring-inset ring-emerald-400/55'
        }
      >
        {part.text}
      </mark>
    ) : (
      <span key={`${keyPrefix}-wt-${idx}`}>{part.text}</span>
    )
  );
}

function renderHighlightedLine(
  line: string,
  filePath: string | null,
  lineIndex: number,
  wordAnchor: WordOccurrenceAnchor | null,
  searchSpec: SearchHighlightSpec | null = null
) {
  if (!line) return ' ';
  const lower = (filePath ?? '').toLowerCase();
  if (lower.endsWith('.md') || lower.endsWith('.txt')) {
    const content = renderTextWithWordHighlight(
      line,
      line,
      0,
      lineIndex,
      wordAnchor,
      `md-${lineIndex}`,
      searchSpec
    );
    if (/^#{1,6}\s/.test(line)) {
      return <span className="font-semibold text-sky-700">{content}</span>;
    }
    return <span className="text-slate-700">{content}</span>;
  }

  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null = TOKEN_REGEX.exec(line);
  let key = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      const plain = line.slice(lastIndex, match.index);
      parts.push(
        <span key={key++}>
          {renderTextWithWordHighlight(
            plain,
            line,
            lastIndex,
            lineIndex,
            wordAnchor,
            `p-${lineIndex}-${key}`,
            searchSpec
          )}
        </span>
      );
    }
    const [full, commentTok, stringTok, keywordTok, builtinTok, numberTok] = match;
    const tokOffset = match.index;
    const renderedTok = renderTextWithWordHighlight(
      full,
      line,
      tokOffset,
      lineIndex,
      wordAnchor,
      `t-${lineIndex}-${key}`,
      searchSpec
    );
    if (commentTok) {
      parts.push(
        <span key={key++} className="text-slate-400 italic">
          {renderedTok}
        </span>
      );
    } else if (stringTok) {
      parts.push(
        <span key={key++} className="text-emerald-700">
          {renderedTok}
        </span>
      );
    } else if (keywordTok) {
      parts.push(
        <span key={key++} className="font-medium text-fuchsia-700">
          {renderedTok}
        </span>
      );
    } else if (builtinTok) {
      parts.push(
        <span key={key++} className="text-sky-700">
          {renderedTok}
        </span>
      );
    } else if (numberTok) {
      parts.push(
        <span key={key++} className="text-amber-700">
          {renderedTok}
        </span>
      );
    } else {
      parts.push(<span key={key++}>{renderedTok}</span>);
    }
    lastIndex = match.index + full.length;
    match = TOKEN_REGEX.exec(line);
  }

  if (lastIndex < line.length) {
    const tail = line.slice(lastIndex);
    parts.push(
      <span key={key++}>
        {renderTextWithWordHighlight(
          tail,
          line,
          lastIndex,
          lineIndex,
          wordAnchor,
          `tail-${lineIndex}`,
          searchSpec
        )}
      </span>
    );
  }
  return parts;
}

const MAX_FILE_CACHE_ENTRIES = 20;
const MAX_FILE_CACHE_CHARS = 1_500_000;

function putBoundedContentCache(
  prev: Record<string, string>,
  key: string,
  value: string,
  keepKeys: string[] = []
): Record<string, string> {
  const next: Record<string, string> = {};
  for (const [k, v] of Object.entries(prev)) {
    if (k !== key) next[k] = v;
  }
  next[key] = value;

  const protectedKeys = new Set([key, ...keepKeys.filter(Boolean)]);
  let entries = Object.entries(next);
  let totalChars = entries.reduce((sum, [, v]) => sum + v.length, 0);

  if (entries.length <= MAX_FILE_CACHE_ENTRIES && totalChars <= MAX_FILE_CACHE_CHARS) {
    return next;
  }

  for (const [k, v] of entries) {
    if (entries.length <= MAX_FILE_CACHE_ENTRIES && totalChars <= MAX_FILE_CACHE_CHARS) break;
    if (protectedKeys.has(k)) continue;
    delete next[k];
    totalChars -= v.length;
    entries = Object.entries(next);
  }
  return next;
}

export function WorkspaceFilesPane({
  task,
  workspaceFiles,
  changedFiles,
  rawDiff = '',
  artifacts,
  onClose,
  onSolo,
  isStacked,
  onTraceNode
}: WorkspaceFilesPaneProps) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const {
    previewFile,
    setPreviewFile,
    openFileInInspector,
    refreshDiff,
    refreshTaskFiles,
    selectTask,
    insertTextIntoComposer,
    setViewMode: setMainViewMode,
    runsByTask
  } = usePhasorStore(
    useShallow((s) => ({
      previewFile: s.previewFile,
      setPreviewFile: s.setPreviewFile,
      openFileInInspector: s.openFileInInspector,
      refreshDiff: s.refreshDiff,
      refreshTaskFiles: s.refreshTaskFiles,
      selectTask: s.selectTask,
      insertTextIntoComposer: s.insertTextIntoComposer,
      setViewMode: s.setViewMode,
      runsByTask: s.runsByTask
    }))
  );

  const [viewMode, setViewMode] = useState<'explorer' | 'artifacts'>('explorer');
  const [treeFilter, setTreeFilter] = useState('');
  const [showDotfiles, setShowDotfiles] = useState(true);
  const [expandedDirs, setExpandedDirs] = useState<Record<string, boolean>>({});
  const [openTabs, setOpenTabs] = useState<string[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [contentCache, setContentCache] = useState<Record<string, string>>({});
  const [readErrorByPath, setReadErrorByPath] = useState<Record<string, string>>({});
  const [loadingPath, setLoadingPath] = useState<string | null>(null);
  const openFileReqSeqRef = useRef(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveToast, setSaveToast] = useState<{ text: string; tone?: 'ok' | 'error' } | null>(null);
  const [copied, setCopied] = useState(false);
  const [wordWrap, setWordWrap] = useState(false);
  const [showInFileSearch, setShowInFileSearch] = useState(false);
  const [inFileQuery, setInFileQuery] = useState('');
  const [inFileCursor, setInFileCursor] = useState(0);
  const [mdMatchCount, setMdMatchCount] = useState(0);
  const [openHeaderMenu, setOpenHeaderMenu] = useState<'open' | 'more' | 'tree' | null>(null);
  const [refreshingTree, setRefreshingTree] = useState(false);
  const [fileViewMode, setFileViewMode] = useState<'preview' | 'code' | 'diff'>('code');
  const [highlightRange, setHighlightRange] = useState<{ start: number; end: number } | null>(null);
  const [stepDiffByPath, setStepDiffByPath] = useState<Record<string, FileDiffSummary>>({});
  const [jumpSeq, setJumpSeq] = useState(0);
  const [activeHunkCursor, setActiveHunkCursor] = useState(0);
  const [wordAnchor, setWordAnchor] = useState<WordOccurrenceAnchor | null>(null);
  const [wordLineCursor, setWordLineCursor] = useState(0);
  const pinFileToCanvas = usePhasorStore((s) => s.pinFileToCanvas);
  const [historyFilePath, setHistoryFilePath] = useState<string | null>(null);
  const [fileCtxMenu, setFileCtxMenu] = useState<ContextMenuState<
    | { kind: 'file'; path: string; name: string }
    | { kind: 'folder'; path: string; name: string }
    | { kind: 'tab'; path: string }
    | { kind: 'code'; path: string; selection: string; lineNum?: number }
    | { kind: 'tree-root' }
  > | null>(null);

  const codeLineRefs = useRef<Record<number, HTMLTableRowElement | null>>({});
  const diffRowRefs = useRef<Record<number, HTMLTableRowElement | null>>({});
  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const inFileInputRef = useRef<HTMLInputElement | null>(null);
  const markdownPreviewRef = useRef<HTMLDivElement | null>(null);
  const mdMarksRef = useRef<HTMLElement[]>([]);

  const changedSet = useMemo(
    () => new Set(changedFiles.map((f) => f.replace(/\\/g, '/'))),
    [changedFiles]
  );
  const fileTreeHeatRadar = usePhasorStore((s) =>
    Boolean(s.settings.general?.experimentalLab?.fileTreeHeatRadar)
  );
  const taskNodes = usePhasorStore((s) => (task?.id ? s.nodesByTask[task.id] : undefined));
  const fileHeatByPath = useMemo(() => {
    const map: Record<string, { kind: 'read' | 'edit'; hits: number }> = {};
    if (!fileTreeHeatRadar) return map;
    for (const p of changedSet) {
      map[p] = { kind: 'edit', hits: 3 };
    }
    if (!taskNodes || taskNodes.length === 0) return map;
    for (const node of taskNodes.slice(-120)) {
      if (node.type !== 'tool_call') continue;
      const meta = (node.meta ?? {}) as Record<string, unknown>;
      const acpKind = String(meta.acpKind ?? '').toLowerCase();
      const rawTitle = `${node.title ?? ''} ${node.content ?? ''}`;
      for (const f of workspaceFiles) {
        const norm = f.replace(/\\/g, '/');
        const base = norm.split('/').pop() || norm;
        if (rawTitle.includes(norm) || (base.length > 4 && rawTitle.includes(base))) {
          const isEdit =
            acpKind === 'edit' ||
            acpKind === 'delete' ||
            /edit|write|patch|replace/i.test(node.title ?? '');
          const prev = map[norm];
          map[norm] = {
            kind: isEdit || prev?.kind === 'edit' ? 'edit' : 'read',
            hits: Math.min(6, (prev?.hits ?? 0) + 1)
          };
        }
      }
    }
    return map;
  }, [fileTreeHeatRadar, changedSet, taskNodes, workspaceFiles]);
  const parsedGitFiles = useMemo(() => parseUnifiedDiffFiles(rawDiff), [rawDiff]);
  const gitStatsByPath = useMemo(() => {
    const map: Record<string, { added: number; removed: number }> = {};
    for (const f of parsedGitFiles) {
      map[f.filePath.replace(/\\/g, '/')] = { added: f.added, removed: f.removed };
    }
    return map;
  }, [parsedGitFiles]);

  const repoName = useMemo(() => {
    const raw = task?.repoPath || task?.worktreePath || 'Workspace';
    return (
      raw
        .replace(/[\\/]+$/, '')
        .split(/[\\/]/)
        .pop() || 'Workspace'
    );
  }, [task?.repoPath, task?.worktreePath]);

  const filteredFiles = useMemo(() => {
    const q = treeFilter.trim().replace(/^\?/, '').trim().toLowerCase();
    return workspaceFiles.filter((f) => {
      if (!showDotfiles) {
        const segs = f.replace(/\\/g, '/').split('/');
        if (segs.some((s) => s.startsWith('.'))) return false;
      }
      if (!q) return true;
      return f.toLowerCase().includes(q);
    });
  }, [workspaceFiles, treeFilter, showDotfiles]);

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
    async (filePath: string, opts?: { preferDiff?: boolean }) => {
      if (!task) return;
      const normalized = filePath.replace(/\\/g, '/');
      setViewMode('explorer');
      setEditing(false);
      setSaveToast(null);
      setActivePath(normalized);
      setHighlightRange(null);
      setActiveHunkCursor(0);
      const hasGitDiff = Boolean(lookupParsedFileDiff(parsedGitFiles, normalized));
      const fileKind = classifyPreviewFileKind(normalized);
      const isBinary = isBinaryPreviewKind(fileKind);
      if (isBinary) {
        setFileViewMode('preview');
      } else if (opts?.preferDiff && hasGitDiff) {
        setFileViewMode('diff');
      } else if (fileKind === 'markdown' || fileKind === 'svg' || fileKind === 'csv') {
        setFileViewMode('preview');
      } else {
        setFileViewMode('code');
      }
      setOpenTabs((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
      expandAncestors(normalized);

      if (isBinary) {
        return;
      }

      if (contentCache[normalized] !== undefined) {
        setReadErrorByPath((prev) => {
          if (!(normalized in prev)) return prev;
          const next = { ...prev };
          delete next[normalized];
          return next;
        });
        setDraft(contentCache[normalized]);
        return;
      }

      const reqSeq = ++openFileReqSeqRef.current;
      setReadErrorByPath((prev) => {
        if (!(normalized in prev)) return prev;
        const next = { ...prev };
        delete next[normalized];
        return next;
      });
      setLoadingPath(normalized);
      try {
        const res = await api.readArtifact(task.id, normalized);
        if (openFileReqSeqRef.current !== reqSeq) return;
        setContentCache((prev) => putBoundedContentCache(prev, normalized, res.content));
        setDraft(res.content);
        setPreviewFile({ path: normalized, content: res.content });
      } catch (err) {
        if (openFileReqSeqRef.current !== reqSeq) return;
        const errDetail =
          err instanceof Error && err.message.trim() ? err.message.trim() : t.inspector.readFailed;
        setReadErrorByPath((prev) => ({ ...prev, [normalized]: errDetail }));
        setDraft('');
      } finally {
        setLoadingPath((curr) => (curr === normalized ? null : curr));
      }
    },
    [task, contentCache, expandAncestors, setPreviewFile, t.inspector.readFailed, parsedGitFiles]
  );

  // Reset tabs when task changes
  useEffect(() => {
    openFileReqSeqRef.current += 1;
    setOpenTabs([]);
    setActivePath(null);
    setContentCache({});
    setReadErrorByPath({});
    setEditing(false);
    setSaveToast(null);
    setExpandedDirs({});
    setHighlightRange(null);
    setWordAnchor(null);
    setWordLineCursor(0);
    setFileViewMode('code');
    setStepDiffByPath({});
  }, [task?.id]);

  // Close dropdown menus on outside click or Escape
  useEffect(() => {
    if (!openHeaderMenu) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenHeaderMenu(null);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenHeaderMenu(null);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openHeaderMenu]);

  // Clear active word highlight & in-file search cursor when switching files
  useEffect(() => {
    setWordAnchor(null);
    setWordLineCursor(0);
    setInFileCursor(0);
  }, [activePath]);

  const activeAbsolutePath = useMemo(() => {
    if (!task) return '';
    const base = task.worktreePath.replace(/[\\/]+$/, '');
    if (!activePath) return base;
    const sep = base.includes('\\') ? '\\' : '/';
    const rel = activePath.replace(/[\\/]+/g, sep);
    return `${base}${sep}${rel}`;
  }, [task, activePath]);

  const showQuickToast = useCallback((msg: string, tone: 'ok' | 'error' = 'ok') => {
    setSaveToast({ text: msg, tone });
    setTimeout(() => setSaveToast((cur) => (cur?.text === msg ? null : cur)), 2400);
  }, []);

  const handleOpenExternalTarget = useCallback(
    async (targetPath: string, app: 'explorer' | 'default' | 'vscode' | 'cursor' | 'notepad') => {
      setOpenHeaderMenu(null);
      if (!targetPath) return;
      try {
        await api.openLocalPath(targetPath, app);
        const okLabel =
          app === 'explorer'
            ? isZh
              ? '已在资源管理器中打开'
              : 'Revealed in Explorer'
            : app === 'vscode'
              ? isZh
                ? '已在 VS Code 中打开'
                : 'Opened in VS Code'
              : app === 'cursor'
                ? isZh
                  ? '已在 Cursor 中打开'
                  : 'Opened in Cursor'
                : app === 'notepad'
                  ? isZh
                    ? '已用记事本打开'
                    : 'Opened in Notepad'
                  : isZh
                    ? '已用系统默认应用打开'
                    : 'Opened with default app';
        showQuickToast(okLabel, 'ok');
      } catch (err) {
        const raw = err instanceof Error ? err.message : '';
        const friendly = /VS Code not found/i.test(raw)
          ? isZh
            ? '未检测到 VS Code，请确认已安装'
            : 'VS Code not found on this machine'
          : /Cursor not found/i.test(raw)
            ? isZh
              ? '未检测到 Cursor，请确认已安装'
              : 'Cursor not found on this machine'
            : raw || (isZh ? '打开失败' : 'Failed to open');
        showQuickToast(friendly, 'error');
      }
    },
    [isZh, showQuickToast]
  );

  const handleReloadActiveFile = useCallback(async () => {
    setOpenHeaderMenu(null);
    if (!task || !activePath) return;
    setLoadingPath(activePath);
    try {
      const res = await api.readArtifact(task.id, activePath);
      setContentCache((prev) => putBoundedContentCache(prev, activePath, res.content));
      setDraft(res.content);
      setPreviewFile({ path: activePath, content: res.content });
      showQuickToast(isZh ? '已从磁盘重新加载' : 'Reloaded from disk', 'ok');
    } catch {
      showQuickToast(isZh ? '重新加载失败' : 'Reload failed', 'error');
    } finally {
      setLoadingPath((curr) => (curr === activePath ? null : curr));
    }
  }, [activePath, isZh, setPreviewFile, showQuickToast, task]);

  const handleRefreshFileTree = useCallback(async () => {
    if (!task || refreshingTree) return;
    setRefreshingTree(true);
    try {
      await Promise.all([selectTask(task.id), refreshTaskFiles(task.id, true)]);
    } finally {
      setRefreshingTree(false);
    }
  }, [refreshingTree, refreshTaskFiles, selectTask, task]);

  const handleCopyPath = useCallback(
    async (text: string, label?: string) => {
      setOpenHeaderMenu(null);
      if (!text) return;
      const ok = await copyTextReliable(text);
      if (ok) {
        showQuickToast(label ?? (isZh ? '已复制路径' : 'Path copied'), 'ok');
      } else {
        showQuickToast(isZh ? '复制失败' : 'Copy failed', 'error');
      }
    },
    [isZh, showQuickToast]
  );

  const handleAddFileToChat = useCallback(() => {
    setOpenHeaderMenu(null);
    if (!task || !activePath) return;
    setMainViewMode('chat');
    insertTextIntoComposer(task.id, `@${activePath} `);
    showQuickToast(isZh ? '已加入会话输入框' : 'Added to chat composer', 'ok');
  }, [activePath, insertTextIntoComposer, isZh, setMainViewMode, showQuickToast, task]);

  useEffect(() => {
    if (!wordAnchor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWordAnchor(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wordAnchor]);

  const parsedGitFilesRef = useRef(parsedGitFiles);
  parsedGitFilesRef.current = parsedGitFiles;

  // Sync external file opens (e.g. clicking file:// link, #L line ref, or modified file pill in ChatView).
  // Intentionally reads parsedGitFiles via ref so background Git diff updates never clobber unsaved user edits.
  useEffect(() => {
    if (!previewFile?.path) return;
    const normalized = previewFile.path.replace(/\\/g, '/');
    setViewMode('explorer');
    setContentCache((prev) => putBoundedContentCache(prev, normalized, previewFile.content));
    setReadErrorByPath((prev) => {
      if (!(normalized in prev)) return prev;
      const next = { ...prev };
      delete next[normalized];
      return next;
    });
    setOpenTabs((prev) => (prev.includes(normalized) ? prev : [...prev, normalized]));
    setActivePath(normalized);
    setDraft(previewFile.content);
    setEditing(false);
    expandAncestors(normalized);
    if (previewFile.stepDiff) {
      setStepDiffByPath((prev) => ({ ...prev, [normalized]: previewFile.stepDiff! }));
    }
    setHighlightRange(previewFile.highlightRange ?? null);
    setActiveHunkCursor(0);
    const hasDiff =
      Boolean(lookupParsedFileDiff(parsedGitFilesRef.current, normalized)) ||
      Boolean(previewFile.stepDiff);
    const kind = classifyPreviewFileKind(normalized);
    if (isBinaryPreviewKind(kind)) {
      setFileViewMode('preview');
    } else if (previewFile.preferDiff && hasDiff) {
      setFileViewMode('diff');
    } else if (previewFile.highlightRange) {
      setFileViewMode('code');
    } else if (kind === 'markdown' || kind === 'svg' || kind === 'csv' || kind === 'structured') {
      setFileViewMode('preview');
    } else if (previewFile.preferDiff !== undefined) {
      setFileViewMode('code');
    }
    setJumpSeq((s) => s + 1);
  }, [previewFile, expandAncestors]);

  // Reset open file viewer tabs when switching to a different task unless an explicit previewFile was requested
  const prevTaskIdRef = useRef<string | null>(task?.id ?? null);
  useEffect(() => {
    const nextId = task?.id ?? null;
    if (prevTaskIdRef.current === nextId) return;
    prevTaskIdRef.current = nextId;
    if (!previewFile?.path) {
      setActivePath('');
      setOpenTabs([]);
      setDraft('');
      setEditing(false);
    }
  }, [task?.id, previewFile?.path]);

  const activeFileKind = useMemo(() => classifyPreviewFileKind(activePath), [activePath]);
  const activeIsBinary = isBinaryPreviewKind(activeFileKind);
  const activeSupportsPreview = supportsRichPreviewTab(activeFileKind);
  const mediaCacheVersion = useMemo(() => {
    const taskRuns = task ? runsByTask[task.id] : undefined;
    const lastEnded = taskRuns
      ? [...taskRuns].reverse().find((r) => Boolean(r.endedAt))?.endedAt
      : undefined;
    return `${workspaceFiles.length}:${changedFiles.length}:${rawDiff.length}:${lastEnded ?? task?.updatedAt ?? ''}`;
  }, [task, runsByTask, workspaceFiles.length, changedFiles.length, rawDiff.length]);
  const activeMediaUrl = useMemo(
    () => (activePath && task ? buildRawMediaUrl(activePath, task.id, mediaCacheVersion) : ''),
    [activePath, task, mediaCacheVersion]
  );

  const activeReadError = activePath ? (readErrorByPath[activePath] ?? null) : null;
  const activeContent = activePath ? (contentCache[activePath] ?? '') : '';
  const canEditActiveFile =
    Boolean(activePath) &&
    !activeIsBinary &&
    !activeReadError &&
    loadingPath !== activePath &&
    contentCache[activePath!] !== undefined;
  const activeLines = useMemo(() => activeContent.split(/\r?\n/), [activeContent]);
  const isMarkdownPreviewActive =
    !editing && fileViewMode === 'preview' && activeFileKind === 'markdown';
  const trimmedInFileQuery = showInFileSearch ? inFileQuery.trim() : '';

  const inFileMatchLines = useMemo(() => {
    const q = trimmedInFileQuery.toLowerCase();
    if (!q) return [];
    const hits: number[] = [];
    for (let i = 0; i < activeLines.length; i += 1) {
      if (activeLines[i].toLowerCase().includes(q)) {
        hits.push(i + 1);
      }
    }
    return hits;
  }, [activeLines, trimmedInFileQuery]);

  const activeSearchSpec = useMemo<SearchHighlightSpec | null>(() => {
    if (!trimmedInFileQuery) return null;
    const clampedIdx =
      inFileMatchLines.length > 0 ? Math.min(inFileCursor, inFileMatchLines.length - 1) : -1;
    return {
      query: trimmedInFileQuery,
      activeLineNumber: clampedIdx >= 0 ? inFileMatchLines[clampedIdx] : null
    };
  }, [trimmedInFileQuery, inFileMatchLines, inFileCursor]);

  const activeSearchMatchCount = isMarkdownPreviewActive ? mdMatchCount : inFileMatchLines.length;

  // Real-time green DOM highlighting for Markdown preview mode (cleans up before React reconciles)
  useLayoutEffect(() => {
    const root = markdownPreviewRef.current;
    const clearMarks = () => {
      if (!root) {
        mdMarksRef.current = [];
        return;
      }
      const existing = root.querySelectorAll('mark[data-phasor-md-hit="true"]');
      const touchedParents = new Set<Node>();
      existing.forEach((mark) => {
        const parent = mark.parentNode;
        if (!parent) return;
        const textNode = document.createTextNode(mark.textContent ?? '');
        parent.replaceChild(textNode, mark);
        touchedParents.add(parent);
      });
      for (const p of touchedParents) p.normalize();
      mdMarksRef.current = [];
    };

    clearMarks();

    if (!isMarkdownPreviewActive || !root || !trimmedInFileQuery) {
      setMdMatchCount(0);
      return clearMarks;
    }

    const qLower = trimmedInFileQuery.toLowerCase();
    const qLen = trimmedInFileQuery.length;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const matchingNodes: Text[] = [];
    let currentNode = walker.nextNode();
    while (currentNode) {
      const parentTag = currentNode.parentElement?.tagName;
      if (
        parentTag !== 'SCRIPT' &&
        parentTag !== 'STYLE' &&
        parentTag !== 'MARK' &&
        currentNode.nodeValue?.toLowerCase().includes(qLower)
      ) {
        matchingNodes.push(currentNode as Text);
      }
      currentNode = walker.nextNode();
    }

    const createdMarks: HTMLElement[] = [];
    for (const textNode of matchingNodes) {
      const val = textNode.nodeValue ?? '';
      const lowerVal = val.toLowerCase();
      const frag = document.createDocumentFragment();
      let pos = 0;
      while (pos <= lowerVal.length - qLen) {
        const found = lowerVal.indexOf(qLower, pos);
        if (found < 0) break;
        if (found > pos) {
          frag.appendChild(document.createTextNode(val.slice(pos, found)));
        }
        const mark = document.createElement('mark');
        mark.setAttribute('data-phasor-md-hit', 'true');
        mark.className =
          'rounded-[2px] bg-emerald-200/80 px-0.5 text-emerald-950 ring-1 ring-inset ring-emerald-400/60';
        mark.textContent = val.slice(found, found + qLen);
        frag.appendChild(mark);
        createdMarks.push(mark);
        pos = found + qLen;
      }
      if (pos < val.length) {
        frag.appendChild(document.createTextNode(val.slice(pos)));
      }
      textNode.parentNode?.replaceChild(frag, textNode);
    }

    mdMarksRef.current = createdMarks;
    setMdMatchCount(createdMarks.length);

    if (createdMarks.length > 0) {
      const activeIdx =
        ((inFileCursor % createdMarks.length) + createdMarks.length) % createdMarks.length;
      const activeEl = createdMarks[activeIdx];
      activeEl.className =
        'rounded-[2px] bg-emerald-300 px-0.5 font-semibold text-emerald-950 ring-1 ring-inset ring-emerald-500';
      activeEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }

    return clearMarks;
  }, [isMarkdownPreviewActive, activeContent, activePath, trimmedInFileQuery, inFileCursor]);

  const scrollToInFileMatch = useCallback(
    (nextIdx: number) => {
      if (isMarkdownPreviewActive) {
        const marks = mdMarksRef.current;
        if (marks.length === 0) return;
        const wrapped = ((nextIdx % marks.length) + marks.length) % marks.length;
        setInFileCursor(wrapped);
        return;
      }
      if (inFileMatchLines.length === 0) return;
      const wrapped =
        ((nextIdx % inFileMatchLines.length) + inFileMatchLines.length) % inFileMatchLines.length;
      setInFileCursor(wrapped);
    },
    [inFileMatchLines, isMarkdownPreviewActive]
  );

  const effectiveWordAnchor = useMemo<WordOccurrenceAnchor | null>(() => {
    if (trimmedInFileQuery.length > 0) {
      return null;
    }
    return wordAnchor;
  }, [trimmedInFileQuery, wordAnchor]);

  const wordOccurrences = useMemo(
    () =>
      wordAnchor
        ? findWordOccurrencesInLines(activeLines, wordAnchor.word)
        : { total: 0, lineNumbers: [] },
    [activeLines, wordAnchor]
  );

  const handleCodeCellMouseUp = useCallback(
    (cell: HTMLElement, lineText: string, lineIndex: number) => {
      const picked = extractWordFromCellSelection(cell, lineText, lineIndex);
      if (picked) {
        setWordAnchor(picked);
        const hitIdx = findWordOccurrencesInLines(activeLines, picked.word).lineNumbers.indexOf(
          lineIndex + 1
        );
        setWordLineCursor(Math.max(hitIdx, 0));
      } else {
        setWordAnchor(null);
      }
    },
    [activeLines]
  );

  const scrollToWordOccurrence = useCallback(
    (nextIdx: number) => {
      const list = wordOccurrences.lineNumbers;
      if (list.length === 0) return;
      const wrapped = ((nextIdx % list.length) + list.length) % list.length;
      setWordLineCursor(wrapped);
      const targetLineNum = list[wrapped];
      const rowEl = codeLineRefs.current[targetLineNum];
      if (rowEl) {
        rowEl.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    },
    [wordOccurrences.lineNumbers]
  );
  const highlightedLines = useHighlightedCode(editing ? '' : activeContent, activePath);
  const activeGitFileDiff = useMemo(
    () => lookupParsedFileDiff(parsedGitFiles, activePath),
    [parsedGitFiles, activePath]
  );
  const activeStepDiff = activePath ? (stepDiffByPath[activePath] ?? null) : null;
  const activeDiffStats = activeGitFileDiff
    ? { added: activeGitFileDiff.added, removed: activeGitFileDiff.removed }
    : activeStepDiff
      ? { added: activeStepDiff.added, removed: activeStepDiff.removed }
      : null;
  const hasAnyDiffForActiveFile = Boolean(activeGitFileDiff || activeStepDiff);

  const mergedDiffRows = useMemo(() => {
    if (!activeGitFileDiff) return null;
    return buildMergedInlineFileDiff(activeLines, activeGitFileDiff);
  }, [activeLines, activeGitFileDiff]);

  // Auto-scroll to matched line as the user types or navigates in Code / Diff mode
  useEffect(() => {
    if (isMarkdownPreviewActive || editing || !trimmedInFileQuery || inFileMatchLines.length === 0)
      return;
    const lineNum = inFileMatchLines[Math.min(inFileCursor, inFileMatchLines.length - 1)];
    const raf = requestAnimationFrame(() => {
      if (fileViewMode === 'diff' && mergedDiffRows) {
        const diffIdx = mergedDiffRows.findIndex((r) => r.newLine === lineNum);
        if (diffIdx >= 0) {
          diffRowRefs.current[diffIdx]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
          return;
        }
      }
      codeLineRefs.current[lineNum]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(raf);
  }, [
    isMarkdownPreviewActive,
    editing,
    fileViewMode,
    mergedDiffRows,
    trimmedInFileQuery,
    inFileMatchLines,
    inFileCursor
  ]);

  const addedLineNumbers = useMemo(() => {
    const set = new Set<number>();
    if (!activeGitFileDiff) return set;
    for (const h of activeGitFileDiff.hunks) {
      for (const l of h.lines) {
        if (l.kind === 'add' && l.newLine !== null) {
          set.add(l.newLine);
        }
      }
    }
    return set;
  }, [activeGitFileDiff]);

  const hunkStartRowIndices = useMemo(() => {
    if (!mergedDiffRows) return [];
    const seen = new Set<number>();
    const indices: number[] = [];
    mergedDiffRows.forEach((row, idx) => {
      if (row.hunkIndex !== null && !seen.has(row.hunkIndex)) {
        seen.add(row.hunkIndex);
        indices.push(idx);
      }
    });
    return indices;
  }, [mergedDiffRows]);

  const scrollToHunk = useCallback(
    (nextIndex: number) => {
      if (hunkStartRowIndices.length === 0) return;
      const wrapped =
        ((nextIndex % hunkStartRowIndices.length) + hunkStartRowIndices.length) %
        hunkStartRowIndices.length;
      setActiveHunkCursor(wrapped);
      const rowIdx = hunkStartRowIndices[wrapped];
      const el = diffRowRefs.current[rowIdx];
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
    [hunkStartRowIndices]
  );

  // Auto-scroll to highlighted line or first changed hunk after opening/jumping
  useEffect(() => {
    if (!activePath || editing || loadingPath === activePath) return;
    const raf = requestAnimationFrame(() => {
      if (fileViewMode === 'diff') {
        if (highlightRange && mergedDiffRows) {
          const targetIdx = mergedDiffRows.findIndex((r) => r.newLine === highlightRange.start);
          if (targetIdx >= 0) {
            diffRowRefs.current[targetIdx]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return;
          }
        }
        if (hunkStartRowIndices.length > 0) {
          diffRowRefs.current[hunkStartRowIndices[0]]?.scrollIntoView({
            block: 'center',
            behavior: 'smooth'
          });
        }
      } else if (highlightRange) {
        codeLineRefs.current[highlightRange.start]?.scrollIntoView({
          block: 'center',
          behavior: 'smooth'
        });
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [
    activePath,
    fileViewMode,
    highlightRange,
    jumpSeq,
    editing,
    loadingPath,
    mergedDiffRows,
    hunkStartRowIndices
  ]);

  const handleSave = async () => {
    if (!task || !activePath || saving) return;
    if (readErrorByPath[activePath] || contentCache[activePath] === undefined) return;
    setSaving(true);
    try {
      await api.writeTaskFile(task.id, activePath, draft);
      setContentCache((prev) => putBoundedContentCache(prev, activePath, draft));
      setPreviewFile({ path: activePath, content: draft });
      setEditing(false);
      showQuickToast(isZh ? '已保存' : 'Saved', 'ok');
      await refreshDiff(task.id);
    } catch (err) {
      showQuickToast(err instanceof Error ? err.message : String(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!activePath) return;
    const ok = await copyTextReliable(editing ? draft : activeContent);
    if (ok) {
      setCopied(true);
      showQuickToast(isZh ? '已复制文件内容' : 'File content copied', 'ok');
      setTimeout(() => setCopied(false), 1500);
    } else {
      showQuickToast(isZh ? '复制失败' : 'Copy failed', 'error');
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

  const resolveWorkspaceAbsPath = useCallback(
    (relPath: string) => {
      const root = (task?.worktreePath || task?.repoPath || '').replace(/[\\/]+$/, '');
      if (!root) return relPath;
      if (!relPath) return root;
      const sep = root.includes('\\') ? '\\' : '/';
      return `${root}${sep}${relPath.replace(/[\\/]+/g, sep)}`;
    },
    [task]
  );

  const handleCreateNewFile = useCallback(
    async (baseDir: string) => {
      if (!task) return;
      const prefix = baseDir ? `${baseDir}/` : '';
      const input = window.prompt(
        isZh ? `新建文件路径（基于工作区）：` : `New file path (relative to workspace):`,
        `${prefix}untitled.ts`
      );
      const cleaned = input?.trim().replace(/^[/\\]+/, '');
      if (!cleaned) return;
      try {
        await api.writeTaskFile(task.id, cleaned, '');
        await refreshDiff(task.id).catch(() => {});
        await openFile(cleaned);
        showQuickToast(isZh ? `已创建 ${cleaned}` : `Created ${cleaned}`);
      } catch (err) {
        showQuickToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [task, isZh, refreshDiff, openFile]
  );

  const handleCreateNewFolder = useCallback(
    async (baseDir: string) => {
      if (!task) return;
      const prefix = baseDir ? `${baseDir}/` : '';
      const input = window.prompt(
        isZh ? `新建文件夹路径（基于工作区）：` : `New folder path (relative to workspace):`,
        `${prefix}new-folder`
      );
      const cleaned = input?.trim().replace(/^[/\\]+/, '');
      if (!cleaned) return;
      try {
        await api.createTaskDir(task.id, cleaned);
        await refreshDiff(task.id).catch(() => {});
        setExpandedDirs((prev) => ({ ...prev, [cleaned]: true }));
        showQuickToast(isZh ? `已创建目录 ${cleaned}` : `Created folder ${cleaned}`);
      } catch (err) {
        showQuickToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [task, isZh, refreshDiff]
  );

  const handleRenameWorkspaceItem = useCallback(
    async (fromPath: string) => {
      if (!task) return;
      const input = window.prompt(
        isZh ? `重命名 "${fromPath}" 为：` : `Rename "${fromPath}" to:`,
        fromPath
      );
      const toPath = input?.trim().replace(/^[/\\]+/, '');
      if (!toPath || toPath === fromPath) return;
      try {
        await api.renameTaskPath(task.id, fromPath, toPath);
        setOpenTabs((prev) => prev.map((p) => (p === fromPath ? toPath : p)));
        if (activePath === fromPath) setActivePath(toPath);
        await refreshDiff(task.id).catch(() => {});
        showQuickToast(isZh ? `已重命名为 ${toPath}` : `Renamed to ${toPath}`);
      } catch (err) {
        showQuickToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [task, isZh, activePath, refreshDiff]
  );

  const handleDeleteWorkspaceItem = useCallback(
    async (targetPath: string, isDir: boolean) => {
      if (!task) return;
      const ok = window.confirm(
        isZh
          ? `确定永久删除${isDir ? '目录及其所有内容' : '文件'} "${targetPath}" 吗？`
          : `Permanently delete ${isDir ? 'folder and all contents' : 'file'} "${targetPath}"?`
      );
      if (!ok) return;
      try {
        await api.deleteTaskPath(task.id, targetPath);
        setOpenTabs((prev) =>
          prev.filter((p) => p !== targetPath && !p.startsWith(`${targetPath}/`))
        );
        if (activePath === targetPath || activePath?.startsWith(`${targetPath}/`)) {
          setActivePath(null);
        }
        await refreshDiff(task.id).catch(() => {});
        showQuickToast(isZh ? `已删除 ${targetPath}` : `Deleted ${targetPath}`);
      } catch (err) {
        showQuickToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [task, isZh, activePath, refreshDiff]
  );

  const buildFileContextMenuItems = useCallback((): ContextMenuEntry[] => {
    if (!fileCtxMenu || !task) return [];
    const { data } = fileCtxMenu;
    const copyVal = (val: string, label: string) => {
      void navigator.clipboard?.writeText(val);
      showQuickToast(isZh ? `已复制${label}` : `Copied ${label}`);
    };

    if (data.kind === 'tab') {
      const tabIdx = openTabs.indexOf(data.path);
      const absPath = resolveWorkspaceAbsPath(data.path);
      return [
        {
          id: 'tab-close',
          label: isZh ? '关闭标签页' : 'Close Tab',
          icon: <X className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => {
            const next = openTabs.filter((p) => p !== data.path);
            setOpenTabs(next);
            if (activePath === data.path) setActivePath(next[next.length - 1] ?? null);
          }
        },
        {
          id: 'tab-close-others',
          label: isZh ? '关闭其他标签页' : 'Close Others',
          disabled: openTabs.length <= 1,
          onSelect: () => {
            setOpenTabs([data.path]);
            setActivePath(data.path);
          }
        },
        {
          id: 'tab-close-right',
          label: isZh ? '关闭右侧标签页' : 'Close to the Right',
          disabled: tabIdx < 0 || tabIdx >= openTabs.length - 1,
          onSelect: () => {
            const next = openTabs.slice(0, tabIdx + 1);
            setOpenTabs(next);
            if (activePath && !next.includes(activePath)) setActivePath(data.path);
          }
        },
        {
          id: 'tab-close-all',
          label: isZh ? '关闭全部标签页' : 'Close All Tabs',
          danger: true,
          onSelect: () => {
            setOpenTabs([]);
            setActivePath(null);
          }
        },
        { kind: 'separator' },
        {
          id: 'tab-reveal-tree',
          label: isZh ? '在文件树中定位' : 'Reveal in File Tree',
          icon: <Target className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: () => expandAncestors(data.path)
        },
        {
          id: 'tab-quote',
          label: isZh ? '引用到聊天输入框 (@file)' : 'Reference in Chat (@file)',
          icon: <MessageSquarePlus className="h-3.5 w-3.5 text-violet-600" />,
          onSelect: () => insertTextIntoComposer(task.id, `@${data.path}`)
        },
        {
          id: 'tab-copy-rel',
          label: isZh ? '复制相对路径' : 'Copy Relative Path',
          icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => copyVal(data.path, isZh ? '相对路径' : 'relative path')
        },
        {
          id: 'tab-open-ext',
          label: isZh ? '外部打开' : 'Open With',
          icon: <ExternalLink className="h-3.5 w-3.5 text-slate-500" />,
          children: [
            {
              id: 't-vs',
              label: 'VS Code',
              onSelect: () => void api.openLocalPath(absPath, 'vscode')
            },
            {
              id: 't-cur',
              label: 'Cursor',
              onSelect: () => void api.openLocalPath(absPath, 'cursor')
            },
            {
              id: 't-exp',
              label: isZh ? '在资源管理器中显示' : 'Reveal in Explorer',
              onSelect: () => void api.openLocalPath(absPath, 'explorer')
            }
          ]
        }
      ];
    }

    if (data.kind === 'code') {
      const locRef = data.lineNum ? `${data.path}#L${data.lineNum}` : data.path;
      const absPath = resolveWorkspaceAbsPath(data.path);
      return [
        { kind: 'label', label: locRef },
        {
          id: 'code-ask-sel',
          label: data.selection
            ? isZh
              ? '将选中代码发送到聊天追问'
              : 'Send Selection to Chat'
            : isZh
              ? '将当前行引用发送到聊天'
              : 'Send Line Reference to Chat',
          icon: <MessageSquarePlus className="h-3.5 w-3.5 text-violet-600" />,
          accent: 'violet',
          onSelect: () => {
            if (data.selection) {
              insertTextIntoComposer(
                task.id,
                `@${locRef}\n\`\`\`\n${data.selection.slice(0, 2000)}\n\`\`\`\n`
              );
            } else {
              insertTextIntoComposer(task.id, `@${locRef} `);
            }
          }
        },
        {
          id: 'code-copy-sel',
          label: isZh ? '复制选中内容' : 'Copy Selection',
          icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
          disabled: !data.selection,
          onSelect: () => copyVal(data.selection, isZh ? '选中代码' : 'selection')
        },
        {
          id: 'code-copy-ref',
          label: isZh ? '复制带行号引用' : 'Copy File:Line Reference',
          hint: locRef,
          icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => copyVal(locRef, isZh ? '行号引用' : 'reference')
        },
        { kind: 'separator' },
        {
          id: 'code-open-vscode',
          label: isZh ? '在 VS Code 中打开' : 'Open in VS Code',
          icon: <FileCode2 className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: () => void api.openLocalPath(absPath, 'vscode')
        },
        {
          id: 'code-open-explorer',
          label: isZh ? '在资源管理器中显示' : 'Reveal in Explorer',
          icon: <FolderOpen className="h-3.5 w-3.5 text-amber-600" />,
          onSelect: () => void api.openLocalPath(absPath, 'explorer')
        }
      ];
    }

    if (data.kind === 'tree-root') {
      const rootAbs = resolveWorkspaceAbsPath('');
      return [
        {
          id: 'root-new-file',
          label: isZh ? '新建文件...' : 'New File...',
          icon: <FilePlus2 className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: () => void handleCreateNewFile('')
        },
        {
          id: 'root-new-folder',
          label: isZh ? '新建文件夹...' : 'New Folder...',
          icon: <FolderPlus className="h-3.5 w-3.5 text-amber-600" />,
          onSelect: () => void handleCreateNewFolder('')
        },
        { kind: 'separator' },
        {
          id: 'root-collapse',
          label: isZh ? '折叠全部文件夹' : 'Collapse All Folders',
          icon: <ListCollapse className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => setExpandedDirs({})
        },
        {
          id: 'root-open-explorer',
          label: isZh ? '在资源管理器中打开工作区' : 'Open Workspace in Explorer',
          icon: <FolderOpen className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => void api.openLocalPath(rootAbs, 'explorer')
        },
        {
          id: 'root-open-vscode',
          label: isZh ? '在 VS Code 中打开工作区' : 'Open Workspace in VS Code',
          icon: <FileCode2 className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: () => void api.openLocalPath(rootAbs, 'vscode')
        }
      ];
    }

    if (data.kind === 'folder') {
      const absPath = resolveWorkspaceAbsPath(data.path);
      return [
        { kind: 'label', label: `${data.path}/` },
        {
          id: 'dir-new-file',
          label: isZh ? '在此目录新建文件...' : 'New File Here...',
          icon: <FilePlus2 className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: () => void handleCreateNewFile(data.path)
        },
        {
          id: 'dir-new-folder',
          label: isZh ? '在此目录新建文件夹...' : 'New Folder Here...',
          icon: <FolderPlus className="h-3.5 w-3.5 text-amber-600" />,
          onSelect: () => void handleCreateNewFolder(data.path)
        },
        { kind: 'separator' },
        {
          id: 'dir-quote',
          label: isZh ? '引用目录到聊天 (@dir/)' : 'Reference Folder in Chat',
          icon: <MessageSquarePlus className="h-3.5 w-3.5 text-violet-600" />,
          onSelect: () => insertTextIntoComposer(task.id, `@${data.path}/`)
        },
        {
          id: 'dir-filter',
          label: isZh ? '在目录内筛选文件' : 'Filter Inside Folder',
          icon: <Search className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => setTreeFilter(`${data.path}/`)
        },
        { kind: 'separator' },
        {
          id: 'dir-open-ext',
          label: isZh ? '外部打开' : 'Open With',
          icon: <ExternalLink className="h-3.5 w-3.5 text-slate-500" />,
          children: [
            {
              id: 'd-exp',
              label: isZh ? '在资源管理器中打开' : 'Open in Explorer',
              onSelect: () => void api.openLocalPath(absPath, 'explorer')
            },
            {
              id: 'd-vs',
              label: 'VS Code',
              onSelect: () => void api.openLocalPath(absPath, 'vscode')
            },
            {
              id: 'd-cur',
              label: 'Cursor',
              onSelect: () => void api.openLocalPath(absPath, 'cursor')
            }
          ]
        },
        {
          id: 'dir-copy-rel',
          label: isZh ? '复制相对路径' : 'Copy Relative Path',
          icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => copyVal(data.path, isZh ? '目录路径' : 'folder path')
        },
        {
          id: 'dir-copy-abs',
          label: isZh ? '复制绝对路径' : 'Copy Absolute Path',
          icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => copyVal(absPath, isZh ? '绝对路径' : 'absolute path')
        },
        { kind: 'separator' },
        {
          id: 'dir-rename',
          label: isZh ? '重命名文件夹...' : 'Rename Folder...',
          icon: <Pencil className="h-3.5 w-3.5 text-slate-500" />,
          onSelect: () => void handleRenameWorkspaceItem(data.path)
        },
        {
          id: 'dir-delete',
          label: isZh ? '删除文件夹' : 'Delete Folder',
          icon: <Trash2 className="h-3.5 w-3.5 text-rose-500" />,
          danger: true,
          onSelect: () => void handleDeleteWorkspaceItem(data.path, true)
        }
      ];
    }

    // kind === 'file'
    const absPath = resolveWorkspaceAbsPath(data.path);
    const parentDir = data.path.includes('/') ? data.path.slice(0, data.path.lastIndexOf('/')) : '';
    const hasDiff = Boolean(gitStatsByPath[data.path] || changedSet.has(data.path));
    return [
      { kind: 'label', label: data.name },
      {
        id: 'f-open',
        label: isZh ? '打开文件' : 'Open File',
        icon: <FileCode2 className="h-3.5 w-3.5 text-sky-600" />,
        onSelect: () => void openFile(data.path)
      },
      ...(hasDiff
        ? [
            {
              id: 'f-diff',
              label: isZh ? '查看 Git Diff 对比' : 'Open Git Diff',
              icon: <FileDiff className="h-3.5 w-3.5 text-emerald-600" />,
              onSelect: () => void openFile(data.path, { preferDiff: true })
            } as ContextMenuEntry
          ]
        : []),
      {
        id: 'f-pin-canvas',
        label: isZh ? '钉到空间画布（实时文件/Diff 卡）' : 'Pin to Spatial Canvas',
        icon: <Pin className="h-3.5 w-3.5 text-emerald-600" />,
        onSelect: () => pinFileToCanvas({ taskId: task.id, filePath: data.path, diffMode: hasDiff })
      },
      {
        id: 'f-git-history',
        label: isZh ? '查看文件 Git 历史' : 'View File Git History',
        icon: <History className="h-3.5 w-3.5 text-sky-600" />,
        onSelect: () => setHistoryFilePath(data.path)
      },
      {
        id: 'f-quote',
        label: isZh ? '引用到聊天输入框 (@file)' : 'Reference in Chat (@file)',
        icon: <MessageSquarePlus className="h-3.5 w-3.5 text-violet-600" />,
        onSelect: () => insertTextIntoComposer(task.id, `@${data.path}`)
      },
      {
        id: 'f-ai-actions',
        label: isZh ? '交给 Agent 处理' : 'Ask Agent',
        icon: <Sparkles className="h-3.5 w-3.5 text-violet-600" />,
        children: [
          {
            id: 'f-ai-explain',
            label: isZh ? '解释代码逻辑' : 'Explain Code',
            onSelect: () =>
              insertTextIntoComposer(
                task.id,
                isZh
                  ? `请简要解释 @${data.path} 的核心职责与关键逻辑。`
                  : `Explain the core responsibilities and logic of @${data.path}.`
              )
          },
          {
            id: 'f-ai-review',
            label: isZh ? '审查 Bug 与边界风险' : 'Audit Bugs & Edge Cases',
            onSelect: () =>
              insertTextIntoComposer(
                task.id,
                isZh
                  ? `请只读审查 @${data.path} 中的潜在 bug、边界条件和性能问题。`
                  : `Review @${data.path} for bugs, edge cases, and performance risks.`
              )
          },
          {
            id: 'f-ai-tests',
            label: isZh ? '补充单元测试' : 'Write Unit Tests',
            onSelect: () =>
              insertTextIntoComposer(
                task.id,
                isZh
                  ? `请为 @${data.path} 的关键逻辑补充确定性单元测试。`
                  : `Add deterministic unit tests covering key logic in @${data.path}.`
              )
          }
        ]
      },
      { kind: 'separator' },
      {
        id: 'f-gitignore',
        label: isZh ? '加入 .gitignore' : 'Add to .gitignore',
        icon: <EyeOff className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: async () => {
          try {
            const res = await api.addToGitignore(task.id, data.path);
            showQuickToast(
              res.added
                ? isZh
                  ? `已将 ${res.pattern} 加入 .gitignore`
                  : `Added ${res.pattern} to .gitignore`
                : isZh
                  ? `${res.pattern} 已在 .gitignore 中`
                  : `${res.pattern} already in .gitignore`
            );
          } catch (err) {
            showQuickToast(err instanceof Error ? err.message : String(err));
          }
        }
      },
      {
        id: 'f-open-ext',
        label: isZh ? '外部工具打开' : 'Open With',
        icon: <ExternalLink className="h-3.5 w-3.5 text-slate-500" />,
        children: [
          {
            id: 'f-exp',
            label: isZh ? '在资源管理器中显示' : 'Reveal in Explorer',
            onSelect: () => void api.openLocalPath(absPath, 'explorer')
          },
          {
            id: 'f-vs',
            label: 'VS Code',
            onSelect: () => void api.openLocalPath(absPath, 'vscode')
          },
          {
            id: 'f-cur',
            label: 'Cursor',
            onSelect: () => void api.openLocalPath(absPath, 'cursor')
          },
          {
            id: 'f-np',
            label: isZh ? '记事本' : 'Notepad',
            onSelect: () => void api.openLocalPath(absPath, 'notepad')
          },
          {
            id: 'f-def',
            label: isZh ? '系统默认应用' : 'System Default',
            onSelect: () => void api.openLocalPath(absPath, 'default')
          }
        ]
      },
      {
        id: 'f-copy-rel',
        label: isZh ? '复制相对路径' : 'Copy Relative Path',
        icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => copyVal(data.path, isZh ? '相对路径' : 'relative path')
      },
      {
        id: 'f-copy-abs',
        label: isZh ? '复制绝对路径' : 'Copy Absolute Path',
        icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => copyVal(absPath, isZh ? '绝对路径' : 'absolute path')
      },
      {
        id: 'f-copy-name',
        label: isZh ? '复制文件名' : 'Copy File Name',
        icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => copyVal(data.name, isZh ? '文件名' : 'file name')
      },
      { kind: 'separator' },
      {
        id: 'f-new-sibling',
        label: isZh ? '同目录新建文件...' : 'New File in Folder...',
        icon: <FilePlus2 className="h-3.5 w-3.5 text-sky-600" />,
        onSelect: () => void handleCreateNewFile(parentDir)
      },
      {
        id: 'f-rename',
        label: isZh ? '重命名文件...' : 'Rename File...',
        icon: <Pencil className="h-3.5 w-3.5 text-slate-500" />,
        onSelect: () => void handleRenameWorkspaceItem(data.path)
      },
      {
        id: 'f-delete',
        label: isZh ? '删除文件' : 'Delete File',
        icon: <Trash2 className="h-3.5 w-3.5 text-rose-500" />,
        danger: true,
        onSelect: () => void handleDeleteWorkspaceItem(data.path, false)
      }
    ];
  }, [
    fileCtxMenu,
    task,
    isZh,
    openTabs,
    activePath,
    gitStatsByPath,
    changedSet,
    resolveWorkspaceAbsPath,
    openFile,
    expandAncestors,
    insertTextIntoComposer,
    handleCreateNewFile,
    handleCreateNewFolder,
    handleRenameWorkspaceItem,
    handleDeleteWorkspaceItem,
    pinFileToCanvas
  ]);

  const renderFolder = (folder: TreeFolder, depth: number) => {
    const forceExpand = Boolean(treeFilter.trim());
    const isExpanded = forceExpand || Boolean(expandedDirs[folder.path]);
    const directChildCount = folder.folders.length + folder.files.length;
    return (
      <div key={folder.path}>
        <button
          type="button"
          onClick={() =>
            setExpandedDirs((prev) => ({ ...prev, [folder.path]: !prev[folder.path] }))
          }
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setFileCtxMenu({
              x: e.clientX,
              y: e.clientY,
              data: { kind: 'folder', path: folder.path, name: folder.name }
            });
          }}
          style={{ paddingLeft: `${depth * 14 + 6}px` }}
          className="flex w-full items-center gap-2 rounded-md py-1.5 pr-2 text-left text-[13px] text-slate-700 transition hover:bg-slate-100/90"
        >
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 ${
              isExpanded ? 'rotate-90' : ''
            }`}
          />
          {isExpanded ? (
            <FolderOpen className={`h-4 w-4 shrink-0 ${getFolderTint(folder.name)}`} />
          ) : (
            <Folder className={`h-4 w-4 shrink-0 ${getFolderTint(folder.name)}`} />
          )}
          <span className="truncate font-medium">{folder.name}</span>
        </button>
        <SmoothCollapse
          open={isExpanded}
          instant={forceExpand || directChildCount > FOLDER_COLLAPSE_MAX_ITEMS}
          duration={0.16}
        >
          <div>
            {folder.folders.map((sub) => renderFolder(sub, depth + 1))}
            {folder.files.map((file) => renderFileRow(file, depth + 1))}
          </div>
        </SmoothCollapse>
      </div>
    );
  };

  const renderFileRow = (file: TreeFile, depth: number) => {
    const selected = activePath === file.path;
    const isChanged = changedSet.has(file.path);
    const stats = gitStatsByPath[file.path];
    const heat = fileTreeHeatRadar ? fileHeatByPath[file.path] : undefined;
    const heatBg =
      heat && !selected
        ? heat.kind === 'edit'
          ? 'bg-amber-50/75 ring-1 ring-inset ring-amber-200/70'
          : 'bg-cyan-50/70 ring-1 ring-inset ring-cyan-200/60'
        : '';
    return (
      <button
        key={file.path}
        type="button"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('application/phasor-file-path', file.path);
          e.dataTransfer.setData('text/plain', `@${file.path}`);
          e.dataTransfer.effectAllowed = 'copy';
        }}
        onClick={() => void openFile(file.path, { preferDiff: Boolean(stats) })}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setFileCtxMenu({
            x: e.clientX,
            y: e.clientY,
            data: { kind: 'file', path: file.path, name: file.name }
          });
        }}
        style={{ paddingLeft: `${depth * 14 + 22}px` }}
        className={`relative flex w-full items-center justify-between gap-2 rounded-md py-1.5 pr-2 text-left text-[13px] transition ${
          selected
            ? 'bg-sky-100/80 font-medium text-sky-950'
            : `${heatBg} text-slate-700 hover:bg-slate-100/80`
        }`}
      >
        {heat && (
          <span
            aria-hidden="true"
            className={`phasor-heat-bar absolute top-1 bottom-1 left-0.5 w-[2.5px] rounded-full ${
              heat.kind === 'edit' ? 'bg-amber-500' : 'bg-cyan-500'
            }`}
          />
        )}
        <span className="flex min-w-0 items-center gap-2">
          {renderFileBadge(file.name)}
          <span className="truncate">{file.name}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {stats && (stats.added > 0 || stats.removed > 0) && (
            <span className="inline-flex items-center gap-0.5 font-mono text-[10px] font-semibold">
              {stats.added > 0 && <span className="text-emerald-600">+{stats.added}</span>}
              {stats.removed > 0 && <span className="text-rose-600">-{stats.removed}</span>}
            </span>
          )}
          {isChanged && (
            <span className="rounded bg-emerald-100 px-1 py-0 text-[10px] font-semibold text-emerald-700">
              M
            </span>
          )}
        </span>
      </button>
    );
  };

  const breadcrumbs = activePath ? activePath.split('/') : [];

  return (
    <div
      ref={menuContainerRef}
      className="relative flex h-full min-h-0 flex-col overflow-hidden bg-white text-xs"
    >
      <AnimatePresence>
        {saveToast && (
          <motion.div
            key="workspace-save-toast"
            variants={popoverDownVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            style={{ transformOrigin: 'top right' }}
            className={`pointer-events-none absolute top-11 right-3 z-[60] flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium shadow-md ${
              saveToast.tone === 'error'
                ? 'border-rose-200 bg-rose-50/95 text-rose-700'
                : 'border-emerald-200 bg-emerald-50/95 text-emerald-800'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                saveToast.tone === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
            />
            <span>{saveToast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>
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
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setFileCtxMenu({
                      x: e.clientX,
                      y: e.clientY,
                      data: { kind: 'tab', path: tabPath }
                    });
                  }}
                  onClick={() => {
                    setActivePath(tabPath);
                    setEditing(false);
                    const nextKind = classifyPreviewFileKind(tabPath);
                    if (
                      isBinaryPreviewKind(nextKind) ||
                      nextKind === 'markdown' ||
                      nextKind === 'svg' ||
                      nextKind === 'csv'
                    ) {
                      setFileViewMode('preview');
                    } else {
                      setFileViewMode('code');
                    }
                    if (contentCache[tabPath] !== undefined) {
                      setDraft(contentCache[tabPath]);
                    } else if (!isBinaryPreviewKind(nextKind)) {
                      void openFile(tabPath);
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
          {task && viewMode === 'explorer' && (
            <>
              {/* External Open Menu (VS Code / Cursor / Notepad / Default / Explorer) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenHeaderMenu((m) => (m === 'open' ? null : 'open'))}
                  title={isZh ? '使用外部应用打开当前文件' : 'Open file in external app'}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
                    openHeaderMenu === 'open'
                      ? 'border-sky-300 bg-sky-50 text-sky-800'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100/80'
                  }`}
                >
                  <ExternalLink className="h-3 w-3 text-slate-500" />
                  <span>{isZh ? '打开' : 'Open'}</span>
                  <ChevronDown className="h-3 w-3 text-slate-400" />
                </button>
                {openHeaderMenu === 'open' && (
                  <div className="phasor-animate-in absolute top-full right-0 z-50 mt-1 w-52 rounded-xl border border-slate-200/95 bg-white p-1 text-[12px] text-slate-700 shadow-xl">
                    <button
                      type="button"
                      onClick={() => void handleOpenExternalTarget(activeAbsolutePath, 'vscode')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                    >
                      <FileCode2 className="h-3.5 w-3.5 text-sky-600" />
                      <span>{isZh ? '在 VS Code 中打开' : 'Open in VS Code'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenExternalTarget(activeAbsolutePath, 'cursor')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                    >
                      <FileCode2 className="h-3.5 w-3.5 text-violet-600" />
                      <span>{isZh ? '在 Cursor 中打开' : 'Open in Cursor'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenExternalTarget(activeAbsolutePath, 'notepad')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                    >
                      <FileText className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '用记事本打开' : 'Open in Notepad'}</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => void handleOpenExternalTarget(activeAbsolutePath, 'explorer')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '在文件资源管理器中显示' : 'Reveal in Explorer'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenExternalTarget(activeAbsolutePath, 'default')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '用系统默认应用打开' : 'Open with Default App'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* In-file Search Toggle */}
              <button
                type="button"
                disabled={!activePath}
                onClick={() => {
                  setOpenHeaderMenu(null);
                  setShowInFileSearch((prev) => {
                    const next = !prev;
                    if (next) {
                      requestAnimationFrame(() => inFileInputRef.current?.focus());
                    }
                    return next;
                  });
                }}
                title={isZh ? '在当前文件中搜索' : 'Find in file'}
                className={`rounded-lg p-1.5 transition disabled:opacity-40 ${
                  showInFileSearch
                    ? 'bg-emerald-100 text-emerald-700'
                    : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-800'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
              </button>

              {/* More Actions Menu (...) */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenHeaderMenu((m) => (m === 'more' ? null : 'more'))}
                  title={isZh ? '更多文件操作' : 'More file actions'}
                  className={`rounded-lg p-1.5 transition ${
                    openHeaderMenu === 'more'
                      ? 'bg-slate-200/90 text-slate-900'
                      : 'text-slate-500 hover:bg-slate-200/70 hover:text-slate-800'
                  }`}
                >
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
                {openHeaderMenu === 'more' && (
                  <div className="phasor-animate-in absolute top-full right-0 z-50 mt-1 w-56 rounded-xl border border-slate-200/95 bg-white p-1 text-[12px] text-slate-700 shadow-xl">
                    <button
                      type="button"
                      onClick={() => {
                        setWordWrap((v) => !v);
                        setOpenHeaderMenu(null);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                    >
                      <span className="inline-flex items-center gap-2">
                        <WrapText className="h-3.5 w-3.5 text-slate-500" />
                        <span>
                          {wordWrap
                            ? isZh
                              ? '关闭自动换行'
                              : 'Disable Word Wrap'
                            : isZh
                              ? '开启自动换行'
                              : 'Enable Word Wrap'}
                        </span>
                      </span>
                      {wordWrap && <Check className="h-3.5 w-3.5 text-sky-600" />}
                    </button>
                    <button
                      type="button"
                      disabled={!activePath}
                      onClick={() => void handleReloadActiveFile()}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100 disabled:opacity-40"
                    >
                      <RefreshCw className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '从磁盘重新加载' : 'Reload from Disk'}</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      disabled={!activePath}
                      onClick={handleAddFileToChat}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100 disabled:opacity-40"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5 text-sky-600" />
                      <span>{isZh ? '将文件加入会话' : 'Add File to Chat'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!activePath}
                      onClick={() =>
                        void handleCopyPath(
                          activeAbsolutePath,
                          isZh ? '已复制绝对路径' : 'Absolute path copied'
                        )
                      }
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100 disabled:opacity-40"
                    >
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '复制绝对路径' : 'Copy Absolute Path'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={!activePath}
                      onClick={() =>
                        void handleCopyPath(
                          activePath ?? '',
                          isZh ? '已复制相对路径' : 'Relative path copied'
                        )
                      }
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100 disabled:opacity-40"
                    >
                      <Copy className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '复制项目相对路径' : 'Copy Relative Path'}</span>
                    </button>
                    <div className="my-1 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => void handleOpenExternalTarget(activeAbsolutePath, 'explorer')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '在资源管理器中显示' : 'Reveal in Explorer'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenExternalTarget(activeAbsolutePath, 'default')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                    >
                      <ExternalLink className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '用系统默认应用打开' : 'Open with Default App'}</span>
                    </button>
                  </div>
                )}
              </div>
            </>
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
            <div
              key={art.id}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const norm = art.filePath.replace(/\\/g, '/').replace(/^\.\//, '');
                const name = norm.split('/').pop() || norm;
                setFileCtxMenu({
                  x: e.clientX,
                  y: e.clientY,
                  data: { kind: 'file', path: norm, name }
                });
              }}
              className="phasor-card phasor-card-hover rounded-xl p-3"
            >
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
          {/* Left Code Viewer / Editor Pane */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
            {activePath ? (
              <>
                {/* Breadcrumb & Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-3 py-1.5 text-[12.5px]">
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
                    {highlightRange && (
                      <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0 font-mono text-[10px] font-semibold text-emerald-800">
                        <button
                          type="button"
                          onClick={() => setJumpSeq((s) => s + 1)}
                          title={isZh ? '重新定位到高亮行' : 'Scroll to highlighted lines'}
                        >
                          {highlightRange.end > highlightRange.start
                            ? `L${highlightRange.start}-${highlightRange.end}`
                            : `L${highlightRange.start}`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setHighlightRange(null)}
                          className="text-emerald-500 hover:text-emerald-800"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    )}
                    {activeDiffStats &&
                      (activeDiffStats.added > 0 || activeDiffStats.removed > 0) && (
                        <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200/80 bg-slate-50 px-1.5 py-0 font-mono text-[10px] font-semibold">
                          <span className="text-emerald-600">+{activeDiffStats.added}</span>
                          <span className="text-rose-600">-{activeDiffStats.removed}</span>
                        </span>
                      )}
                    {!editing && wordAnchor && wordOccurrences.total > 0 && (
                      <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50/90 px-1.5 py-0 font-mono text-[10px] text-emerald-800">
                        <span className="max-w-[110px] truncate font-semibold">
                          {wordAnchor.word}
                        </span>
                        <span className="text-emerald-600/90">{wordOccurrences.total}</span>
                        {fileViewMode === 'code' && wordOccurrences.lineNumbers.length > 1 && (
                          <>
                            <button
                              type="button"
                              onClick={() => scrollToWordOccurrence(wordLineCursor - 1)}
                              title={isZh ? '上一处匹配' : 'Previous match'}
                              className="rounded p-0.5 text-emerald-600 hover:bg-emerald-200/60"
                            >
                              <ArrowUp className="h-2.5 w-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => scrollToWordOccurrence(wordLineCursor + 1)}
                              title={isZh ? '下一处匹配' : 'Next match'}
                              className="rounded p-0.5 text-emerald-600 hover:bg-emerald-200/60"
                            >
                              <ArrowDown className="h-2.5 w-2.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => setWordAnchor(null)}
                          title={isZh ? '清除高亮 (Esc)' : 'Clear highlight (Esc)'}
                          className="rounded p-0.5 text-emerald-500 hover:bg-emerald-200/60 hover:text-emerald-800"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!editing &&
                      !activeIsBinary &&
                      (activeSupportsPreview || hasAnyDiffForActiveFile) && (
                        <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
                          {activeSupportsPreview && (
                            <button
                              type="button"
                              onClick={() => setFileViewMode('preview')}
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                                fileViewMode === 'preview'
                                  ? 'bg-white text-indigo-700 shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              <Eye className="h-3 w-3" />
                              <span>{isZh ? '预览' : 'Preview'}</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setFileViewMode('code')}
                            className={`rounded-md px-2 py-0.5 font-medium transition ${
                              fileViewMode === 'code'
                                ? 'bg-white text-slate-900 shadow-2xs'
                                : 'text-slate-500 hover:text-slate-800'
                            }`}
                          >
                            {isZh ? '源码' : 'Code'}
                          </button>
                          {hasAnyDiffForActiveFile && (
                            <button
                              type="button"
                              onClick={() => {
                                setFileViewMode('diff');
                                setJumpSeq((s) => s + 1);
                              }}
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                                fileViewMode === 'diff'
                                  ? 'bg-white text-emerald-700 shadow-2xs'
                                  : 'text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              <FileDiff className="h-3 w-3" />
                              <span>{isZh ? '变动对照' : 'Diff'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    {!editing && fileViewMode === 'diff' && hunkStartRowIndices.length > 1 && (
                      <div className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-white px-1 py-0.5 text-[10px] text-slate-500">
                        <button
                          type="button"
                          onClick={() => scrollToHunk(activeHunkCursor - 1)}
                          title={isZh ? '上一处变动' : 'Previous change'}
                          className="rounded p-0.5 hover:bg-slate-100 hover:text-slate-800"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <span className="font-mono text-[9.5px]">
                          {activeHunkCursor + 1}/{hunkStartRowIndices.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => scrollToHunk(activeHunkCursor + 1)}
                          title={isZh ? '下一处变动' : 'Next change'}
                          className="rounded p-0.5 hover:bg-slate-100 hover:text-slate-800"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                    {!activeIsBinary && (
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
                    )}
                    {!activeIsBinary &&
                      (editing ? (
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
                            disabled={saving || !canEditActiveFile}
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
                          disabled={!canEditActiveFile}
                          onClick={() => {
                            if (!canEditActiveFile) return;
                            setDraft(activeContent);
                            setEditing(true);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <Edit3 className="h-3 w-3" />
                          {t.inspector.editFileBtn}
                        </button>
                      ))}
                  </div>
                </div>

                {/* In-file Find Bar */}
                {showInFileSearch && !editing && (
                  <div className="flex items-center gap-1.5 border-b border-slate-100 bg-slate-50/80 px-3 py-1.5">
                    <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <input
                      ref={inFileInputRef}
                      value={inFileQuery}
                      onChange={(e) => {
                        setInFileQuery(e.target.value);
                        setInFileCursor(0);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          scrollToInFileMatch(e.shiftKey ? inFileCursor - 1 : inFileCursor + 1);
                        } else if (e.key === 'Escape') {
                          setShowInFileSearch(false);
                          setInFileQuery('');
                        }
                      }}
                      placeholder={isZh ? '在当前文件中查找...' : 'Find in current file...'}
                      className="min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 py-1 font-mono text-[11.5px] text-slate-800 outline-none focus:border-emerald-400"
                    />
                    {inFileQuery.trim() && (
                      <span
                        className={`shrink-0 font-mono text-[10.5px] ${
                          activeSearchMatchCount > 0
                            ? 'font-medium text-emerald-700'
                            : 'text-slate-400'
                        }`}
                      >
                        {activeSearchMatchCount > 0
                          ? `${Math.min(inFileCursor + 1, activeSearchMatchCount)}/${activeSearchMatchCount}`
                          : isZh
                            ? '0 匹配'
                            : '0 matches'}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={activeSearchMatchCount === 0}
                      onClick={() => scrollToInFileMatch(inFileCursor - 1)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-35"
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={activeSearchMatchCount === 0}
                      onClick={() => scrollToInFileMatch(inFileCursor + 1)}
                      className="rounded p-1 text-slate-500 hover:bg-slate-200/70 disabled:opacity-35"
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowInFileSearch(false);
                        setInFileQuery('');
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                )}

                {/* Code / Rich Preview / Multimodal Media Body */}
                {activeFileKind === 'image' ? (
                  <div className="flex min-h-0 flex-1 overflow-hidden">
                    <InlineImageCard
                      src={activeMediaUrl}
                      alt={activePath.split('/').pop() ?? activePath}
                      rawPath={activePath}
                      fillPane
                      isZh={isZh}
                    />
                  </div>
                ) : activeFileKind === 'video' ? (
                  <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-50/70 p-6">
                    <InlineVideoCard
                      src={activeMediaUrl}
                      label={activePath.split('/').pop() ?? activePath}
                      isZh={isZh}
                    />
                  </div>
                ) : activeFileKind === 'audio' ? (
                  <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-50/70 p-6">
                    <InlineAudioCard
                      src={activeMediaUrl}
                      label={activePath.split('/').pop() ?? activePath}
                      isZh={isZh}
                    />
                  </div>
                ) : activeFileKind === 'pdf' ? (
                  <PdfEmbedPreview
                    src={activeMediaUrl}
                    fileName={activePath.split('/').pop() ?? activePath}
                    onOpenExternal={() =>
                      void handleOpenExternalTarget(activeAbsolutePath, 'default')
                    }
                    isZh={isZh}
                  />
                ) : activeFileKind === 'excel' ? (
                  <ExcelPreview
                    src={activeMediaUrl}
                    fileName={activePath.split('/').pop() ?? activePath}
                    isZh={isZh}
                  />
                ) : activeFileKind === 'word' ? (
                  <WordDocxPreview
                    src={activeMediaUrl}
                    fileName={activePath.split('/').pop() ?? activePath}
                    isZh={isZh}
                  />
                ) : activeFileKind === 'pptx' ? (
                  <PptxPreview
                    src={activeMediaUrl}
                    fileName={activePath.split('/').pop() ?? activePath}
                    isZh={isZh}
                  />
                ) : activeFileKind === 'database' ? (
                  <DatabasePreview taskId={task.id} filePath={activePath} isZh={isZh} />
                ) : activeFileKind === 'model3d' ? (
                  <Model3DPreview
                    src={activeMediaUrl}
                    fileName={activePath.split('/').pop() ?? activePath}
                    isZh={isZh}
                  />
                ) : activeFileKind === 'font' ? (
                  <FontPreview
                    src={activeMediaUrl}
                    fileName={activePath.split('/').pop() ?? activePath}
                    isZh={isZh}
                  />
                ) : activeFileKind === 'archive' ? (
                  <ArchivePreview
                    src={activeMediaUrl}
                    fileName={activePath.split('/').pop() ?? activePath}
                    isZh={isZh}
                  />
                ) : loadingPath === activePath ? (
                  activeFileKind === 'html' ||
                  activeFileKind === 'jsx' ||
                  activeFileKind === 'svg' ||
                  activeFileKind === 'csv' ? (
                    <LatentMatrixLoader
                      kind={
                        activeFileKind === 'svg'
                          ? 'svg'
                          : activeFileKind === 'csv'
                            ? 'excel'
                            : 'html'
                      }
                      subtitle={activePath.split('/').pop()}
                      isZh={isZh}
                      heightClass="flex-1"
                    />
                  ) : (
                    <div className="flex flex-1 items-center justify-center text-xs text-slate-400">
                      <Sparkles className="mr-1.5 h-3.5 w-3.5 animate-spin text-sky-500" />
                      {isZh ? '加载文件中...' : 'Loading file...'}
                    </div>
                  )
                ) : activeReadError ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2.5 bg-white px-6 text-center">
                    <div className="rounded-xl border border-rose-200/80 bg-rose-50/70 px-4 py-3 text-xs text-rose-700">
                      <div className="font-medium">{t.inspector.readFailed}</div>
                      {activeReadError !== t.inspector.readFailed && (
                        <div className="mt-1 max-w-md break-words font-mono text-[11px] text-rose-600/90">
                          {activeReadError}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void openFile(activePath)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-2xs transition hover:bg-slate-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      {t.inspector.refreshBtn}
                    </button>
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
                    className="flex-1 resize-none bg-[var(--surface-inspector)] p-3 font-mono text-[12px] leading-[1.6] text-slate-800 outline-none"
                  />
                ) : fileViewMode === 'preview' && activeFileKind === 'markdown' ? (
                  <div className="flex-1 overflow-y-auto bg-white px-6 py-4">
                    <div ref={markdownPreviewRef} className="mx-auto max-w-3xl">
                      <MarkdownView
                        content={activeContent}
                        taskId={task.id}
                        onOpenFile={(fileRef) => void openFileInInspector(task.id, fileRef)}
                      />
                    </div>
                  </div>
                ) : fileViewMode === 'preview' && activeFileKind === 'svg' ? (
                  <div className="flex min-h-0 flex-1 overflow-hidden bg-white">
                    <SvgPreviewBlock code={activeContent} fillHeight isZh={isZh} />
                  </div>
                ) : fileViewMode === 'preview' && activeFileKind === 'csv' ? (
                  <div className="phasor-latent-reveal relative flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
                    <CsvTablePreview content={activeContent} filePath={activePath} isZh={isZh} />
                    <LatentRevealShock kind="excel" />
                  </div>
                ) : fileViewMode === 'preview' && activeFileKind === 'html' ? (
                  <div className="flex min-h-0 flex-1 overflow-hidden bg-white">
                    <HtmlWidgetPreviewBlock
                      code={activeContent}
                      lang="html"
                      defaultPreview
                      fillHeight
                      isZh={isZh}
                    />
                  </div>
                ) : fileViewMode === 'preview' && activeFileKind === 'structured' ? (
                  <StructuredDataPreview
                    content={activeContent}
                    filePath={activePath}
                    isZh={isZh}
                  />
                ) : fileViewMode === 'preview' && activeFileKind === 'jsx' ? (
                  <div className="flex min-h-0 flex-1 overflow-hidden bg-white">
                    <JsxWidgetPreview
                      code={activeContent}
                      lang={activePath.toLowerCase().endsWith('.jsx') ? 'jsx' : 'tsx'}
                      fillHeight
                      isZh={isZh}
                    />
                  </div>
                ) : fileViewMode === 'diff' && mergedDiffRows ? (
                  <div className="flex-1 overflow-auto bg-white py-2 font-mono text-[12px] leading-[1.6]">
                    <table className="w-full border-collapse">
                      <tbody>
                        {mergedDiffRows.map((row, idx) => {
                          const shikiTokens =
                            row.fileLineIndex !== null
                              ? highlightedLines?.[row.fileLineIndex]
                              : undefined;
                          const isHighlighted =
                            highlightRange !== null &&
                            row.newLine !== null &&
                            row.newLine >= highlightRange.start &&
                            row.newLine <= highlightRange.end;
                          const rowCls =
                            row.kind === 'add'
                              ? 'bg-emerald-50/90 hover:bg-emerald-100/70'
                              : row.kind === 'del'
                                ? 'bg-rose-50/90 hover:bg-rose-100/70'
                                : isHighlighted
                                  ? 'bg-emerald-100/75 ring-1 ring-inset ring-emerald-300/80'
                                  : 'hover:bg-slate-50/90';
                          const gutterBorder =
                            row.kind === 'add'
                              ? 'border-l-2 border-emerald-500'
                              : row.kind === 'del'
                                ? 'border-l-2 border-rose-400'
                                : isHighlighted
                                  ? 'border-l-2 border-emerald-500'
                                  : 'border-l-2 border-transparent';
                          return (
                            <tr
                              key={idx}
                              ref={(el) => {
                                diffRowRefs.current[idx] = el;
                              }}
                              className={rowCls}
                            >
                              <td
                                className={`w-10 select-none pr-1.5 pl-2 text-right align-top text-[10.5px] ${gutterBorder} ${
                                  row.kind === 'del' ? 'text-rose-500' : 'text-slate-400'
                                }`}
                              >
                                {row.oldLine ?? ''}
                              </td>
                              <td
                                className={`w-10 select-none pr-2 text-right align-top text-[10.5px] ${
                                  row.kind === 'add'
                                    ? 'text-emerald-600 font-semibold'
                                    : 'text-slate-400'
                                }`}
                              >
                                {row.newLine ?? ''}
                              </td>
                              <td
                                className={`w-5 select-none text-center align-top font-bold ${
                                  row.kind === 'add'
                                    ? 'text-emerald-600'
                                    : row.kind === 'del'
                                      ? 'text-rose-500'
                                      : 'text-slate-300'
                                }`}
                              >
                                {row.kind === 'add' ? '+' : row.kind === 'del' ? '-' : ''}
                              </td>
                              <td
                                onMouseUp={(e) =>
                                  handleCodeCellMouseUp(
                                    e.currentTarget,
                                    row.text,
                                    row.fileLineIndex ?? idx
                                  )
                                }
                                className={`pr-4 ${wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'} ${
                                  row.kind === 'del'
                                    ? 'text-rose-900'
                                    : row.kind === 'add'
                                      ? 'text-emerald-950'
                                      : 'text-slate-800'
                                }`}
                              >
                                {row.kind !== 'del' && shikiTokens && shikiTokens.length > 0
                                  ? (() => {
                                      let tokOffset = 0;
                                      const lineIdx = row.fileLineIndex ?? idx;
                                      return shikiTokens.map((tok, ti) => {
                                        const start = tokOffset;
                                        tokOffset += tok.content.length;
                                        return (
                                          <span
                                            key={ti}
                                            style={{
                                              color: tok.color,
                                              fontStyle:
                                                tok.fontStyle && tok.fontStyle & 1
                                                  ? 'italic'
                                                  : undefined,
                                              fontWeight:
                                                tok.fontStyle && tok.fontStyle & 2 ? 600 : undefined
                                            }}
                                          >
                                            {renderTextWithWordHighlight(
                                              tok.content,
                                              row.text,
                                              start,
                                              lineIdx,
                                              effectiveWordAnchor,
                                              `ds-${idx}-${ti}`,
                                              activeSearchSpec
                                            )}
                                          </span>
                                        );
                                      });
                                    })()
                                  : row.kind === 'del'
                                    ? row.text
                                      ? renderTextWithWordHighlight(
                                          row.text,
                                          row.text,
                                          0,
                                          row.fileLineIndex ?? idx,
                                          effectiveWordAnchor,
                                          `dd-${idx}`,
                                          activeSearchSpec
                                        )
                                      : ' '
                                    : renderHighlightedLine(
                                        row.text,
                                        activePath,
                                        row.fileLineIndex ?? idx,
                                        effectiveWordAnchor,
                                        activeSearchSpec
                                      )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                ) : fileViewMode === 'diff' && activeStepDiff ? (
                  <div className="flex-1 overflow-auto bg-white py-2 font-mono text-[12px] leading-[1.6]">
                    <div className="mb-2 mx-3 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-500">
                      {isZh
                        ? '当前工作区已干净，以下展示该步骤记录的修改对比（可切换「源码」查看完整文件）'
                        : 'Working tree is clean; showing recorded edit diff for this step.'}
                    </div>
                    <table className="w-full border-collapse">
                      <tbody>
                        {activeStepDiff.lines.map((line, idx) => (
                          <tr
                            key={idx}
                            className={
                              line.kind === 'add'
                                ? 'bg-emerald-50/90 text-emerald-950'
                                : line.kind === 'del'
                                  ? 'bg-rose-50/90 text-rose-900'
                                  : line.kind === 'hunk'
                                    ? 'bg-sky-50/70 text-sky-700 font-semibold'
                                    : 'text-slate-700'
                            }
                          >
                            <td
                              className={`w-6 select-none pl-2 text-center align-top font-bold ${
                                line.kind === 'add'
                                  ? 'border-l-2 border-emerald-500 text-emerald-600'
                                  : line.kind === 'del'
                                    ? 'border-l-2 border-rose-400 text-rose-500'
                                    : 'border-l-2 border-transparent text-slate-300'
                              }`}
                            >
                              {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ''}
                            </td>
                            <td className="pr-4 whitespace-pre">{line.text || ' '}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div
                    onContextMenu={(e) => {
                      if (!activePath) return;
                      e.preventDefault();
                      const selection = window.getSelection()?.toString().trim() ?? '';
                      setFileCtxMenu({
                        x: e.clientX,
                        y: e.clientY,
                        data: { kind: 'code', path: activePath, selection }
                      });
                    }}
                    className="flex-1 overflow-auto bg-white py-2 font-mono text-[12px] leading-[1.6]"
                  >
                    <table className="w-full border-collapse">
                      <tbody>
                        {activeLines.map((line, idx) => {
                          const lineNum = idx + 1;
                          const shikiTokens = highlightedLines?.[idx];
                          const isHighlighted =
                            highlightRange !== null &&
                            lineNum >= highlightRange.start &&
                            lineNum <= highlightRange.end;
                          const isAddedInGit = addedLineNumbers.has(lineNum);
                          return (
                            <tr
                              key={idx}
                              ref={(el) => {
                                codeLineRefs.current[lineNum] = el;
                              }}
                              className={
                                isHighlighted
                                  ? 'bg-emerald-100/75 ring-1 ring-inset ring-emerald-300/80'
                                  : isAddedInGit
                                    ? 'bg-emerald-50/55 hover:bg-emerald-50/90'
                                    : 'hover:bg-slate-50/90'
                              }
                            >
                              <td
                                className={`w-11 select-none pr-3 pl-2 text-right align-top text-[11px] ${
                                  isHighlighted
                                    ? 'border-l-2 border-emerald-500 font-semibold text-emerald-800'
                                    : isAddedInGit
                                      ? 'border-l-2 border-emerald-500 font-medium text-emerald-700'
                                      : 'border-l-2 border-transparent text-slate-400'
                                }`}
                              >
                                {lineNum}
                              </td>
                              <td
                                onMouseUp={(e) => handleCodeCellMouseUp(e.currentTarget, line, idx)}
                                className={`pr-4 ${wordWrap ? 'whitespace-pre-wrap break-all' : 'whitespace-pre'} text-slate-800`}
                              >
                                {shikiTokens && shikiTokens.length > 0
                                  ? (() => {
                                      let tokOffset = 0;
                                      return shikiTokens.map((tok, ti) => {
                                        const start = tokOffset;
                                        tokOffset += tok.content.length;
                                        return (
                                          <span
                                            key={ti}
                                            style={{
                                              color: tok.color,
                                              fontStyle:
                                                tok.fontStyle && tok.fontStyle & 1
                                                  ? 'italic'
                                                  : undefined,
                                              fontWeight:
                                                tok.fontStyle && tok.fontStyle & 2 ? 600 : undefined
                                            }}
                                          >
                                            {renderTextWithWordHighlight(
                                              tok.content,
                                              line,
                                              start,
                                              idx,
                                              effectiveWordAnchor,
                                              `cs-${idx}-${ti}`,
                                              activeSearchSpec
                                            )}
                                          </span>
                                        );
                                      });
                                    })()
                                  : renderHighlightedLine(
                                      line,
                                      activePath,
                                      idx,
                                      effectiveWordAnchor,
                                      activeSearchSpec
                                    )}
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

          {/* Rightmost File Tree Pane */}
          <div className="flex w-60 shrink-0 flex-col border-l border-slate-200/80 bg-[var(--surface-inspector)]">
            <div className="flex items-center justify-between gap-1.5 px-2.5 pt-2 pb-1">
              <span className="truncate text-[13px] font-semibold text-slate-800">{repoName}</span>
              <div className="flex shrink-0 items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => setExpandedDirs({})}
                  title={isZh ? '折叠全部文件夹' : 'Collapse all folders'}
                  className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <ListCollapse className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={refreshingTree}
                  onClick={() => void handleRefreshFileTree()}
                  title={isZh ? '刷新目录树' : 'Refresh file tree'}
                  className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200/70 hover:text-slate-700 disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${refreshingTree ? 'animate-spin' : ''}`} />
                </button>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setOpenHeaderMenu((m) => (m === 'tree' ? null : 'tree'))}
                    title={isZh ? '目录选项' : 'Directory options'}
                    className={`rounded-md p-1 transition ${
                      openHeaderMenu === 'tree'
                        ? 'bg-slate-200/90 text-slate-900'
                        : 'text-slate-400 hover:bg-slate-200/70 hover:text-slate-700'
                    }`}
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>
                  {openHeaderMenu === 'tree' && (
                    <div className="phasor-animate-in absolute top-full right-0 z-50 mt-1 w-52 rounded-xl border border-slate-200/95 bg-white p-1 text-[12px] text-slate-700 shadow-xl">
                      <button
                        type="button"
                        onClick={() => {
                          setShowDotfiles((v) => !v);
                          setOpenHeaderMenu(null);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                      >
                        <span>{isZh ? '显示点文件' : 'Show Dotfiles'}</span>
                        {showDotfiles && <Check className="h-3.5 w-3.5 text-sky-600" />}
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        onClick={() => void handleOpenExternalTarget(task.worktreePath, 'vscode')}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                      >
                        <FileCode2 className="h-3.5 w-3.5 text-sky-600" />
                        <span>{isZh ? '在 VS Code 中打开' : 'Open in VS Code'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleOpenExternalTarget(task.worktreePath, 'explorer')}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition hover:bg-slate-100"
                      >
                        <FolderOpen className="h-3.5 w-3.5 text-slate-500" />
                        <span>{isZh ? '在文件资源管理器中打开' : 'Open in Explorer'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="border-b border-slate-200/70 px-2 pb-2 pt-1">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={treeFilter}
                  onChange={(e) => setTreeFilter(e.target.value)}
                  placeholder={isZh ? '搜索' : 'Search'}
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-2 pl-8 text-[12.5px] text-slate-800 outline-none placeholder:text-slate-400 focus:border-sky-400"
                />
              </div>
            </div>

            <div
              onContextMenu={(e) => {
                if (e.target !== e.currentTarget) return;
                e.preventDefault();
                setFileCtxMenu({ x: e.clientX, y: e.clientY, data: { kind: 'tree-root' } });
              }}
              className="flex-1 overflow-y-auto px-1.5 py-1.5"
            >
              {treeRoot.folders.map((folder) => renderFolder(folder, 0))}
              {treeRoot.files.map((file) => renderFileRow(file, 0))}
              {treeRoot.folders.length === 0 && treeRoot.files.length === 0 && (
                <div className="px-3 py-6 text-center text-[11px] text-slate-400">
                  {isZh ? '没有匹配的文件' : 'No matching files'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
      <ContextMenu
        open={Boolean(fileCtxMenu)}
        x={fileCtxMenu?.x ?? 0}
        y={fileCtxMenu?.y ?? 0}
        items={buildFileContextMenuItems()}
        onClose={() => setFileCtxMenu(null)}
        minWidth={216}
      />
      {historyFilePath && task && (
        <GitFileHistoryModal
          taskId={task.id}
          filePath={historyFilePath}
          onClose={() => setHistoryFilePath(null)}
        />
      )}
    </div>
  );
}
