import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Monitor,
  Music,
  Pin,
  Presentation,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Smartphone,
  Sparkles,
  Table2,
  Tablet,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { lazy, type ReactNode, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import {
  buildSandboxedWidgetSrcDoc,
  type InlineDocumentUrlKind,
  parseCsvTable,
  sanitizeSvgMarkup
} from '../lib/previewUtils';
import { usePhasorStore } from '../store';
import { ContextMenu, type ContextMenuState } from './ContextMenu';
import { LatentMatrixLoader, LatentRevealShock } from './LatentMatrixLoader';
import { MultiCursorOverlay } from './MultiCursorOverlay';

export function InlinePreviewCursorLayer({
  isStreaming = false,
  code
}: {
  isStreaming?: boolean;
  code?: string;
}) {
  const selectedTaskId = usePhasorStore((s) => s.selectedTaskId);
  const taskRuns = usePhasorStore((s) =>
    selectedTaskId ? s.runsByTask[selectedTaskId] : undefined
  );
  const activeRun = taskRuns?.find((r) => r.status === 'running') ?? null;
  return (
    <MultiCursorOverlay
      surface="inline-preview"
      active={Boolean(isStreaming)}
      primaryAgentId={activeRun?.agentId}
      taskId={selectedTaskId}
      runId={activeRun?.id}
      streamingCode={code}
    />
  );
}

async function savePreviewToWorkspaceFile(
  taskId: string | null,
  defaultFileName: string,
  content: string,
  isZh: boolean
) {
  if (!taskId) return;
  const name = window.prompt(
    isZh ? '保存到当前工作区文件路径（相对路径）：' : 'Save preview source to workspace path:',
    defaultFileName
  );
  if (!name?.trim()) return;
  try {
    await api.writeTaskFile(taskId, name.trim(), content);
  } catch (err) {
    window.alert(err instanceof Error ? err.message : String(err));
  }
}

let mermaidInitialized = false;
let mermaidPromise: Promise<typeof import('mermaid')['default']> | null = null;

async function loadMermaid() {
  if (!mermaidPromise) {
    mermaidPromise = import('mermaid').then((mod) => {
      const m = mod.default;
      if (!mermaidInitialized) {
        m.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily:
            'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif',
          themeVariables: {
            primaryColor: '#eef2ff',
            primaryTextColor: '#1e293b',
            primaryBorderColor: '#818cf8',
            lineColor: '#64748b',
            secondaryColor: '#f8fafc',
            tertiaryColor: '#f1f5f9',
            noteBkgColor: '#fefce8',
            noteBorderColor: '#fde047',
            noteTextColor: '#713f12',
            actorBkg: '#ffffff',
            actorBorder: '#94a3b8',
            actorTextColor: '#0f172a',
            signalColor: '#475569',
            signalTextColor: '#1e293b'
          }
        });
        mermaidInitialized = true;
      }
      return m;
    });
  }
  return mermaidPromise;
}

let katexPromise: Promise<typeof import('katex')['default']> | null = null;
function loadKatex() {
  if (!katexPromise) {
    katexPromise = Promise.all([import('katex'), import('katex/dist/katex.min.css')]).then(
      ([mod]) => mod.default
    );
  }
  return katexPromise;
}

function downloadBlobText(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function FloatingPreviewCapsule({
  alwaysVisible = false,
  children
}: {
  alwaysVisible?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-0.5 rounded-full border border-slate-200/90 bg-white/85 p-[3px] shadow-[0_4px_14px_rgba(15,23,42,0.08)] backdrop-blur-md transition-opacity duration-150 ${
        alwaysVisible
          ? 'opacity-100'
          : 'opacity-45 group-hover/preview:opacity-100 focus-within:opacity-100'
      }`}
    >
      {children}
    </div>
  );
}

export function PreviewResizeHandle({
  currentHeight,
  onResize,
  onReset,
  onDragStateChange,
  isZh = true
}: {
  currentHeight: number;
  onResize: (nextHeight: number) => void;
  onReset: () => void;
  onDragStateChange?: (dragging: boolean) => void;
  isZh?: boolean;
}) {
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const startH = currentHeight;
    onDragStateChange?.(true);

    const onMove = (moveEvt: PointerEvent) => {
      const nextH = Math.max(140, Math.min(1100, Math.round(startH + (moveEvt.clientY - startY))));
      onResize(nextH);
    };
    const onUp = () => {
      onDragStateChange?.(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      onPointerDown={handlePointerDown}
      onDoubleClick={onReset}
      title={
        isZh
          ? '按住上下拖拽调整高度（双击恢复自适应）'
          : 'Drag vertically to resize (double-click to auto-fit)'
      }
      className="group/resize flex h-2.5 w-full cursor-ns-resize items-center justify-center border-t border-transparent bg-white transition-colors hover:border-slate-100 hover:bg-slate-50/80 select-none"
    >
      <span className="h-[3px] w-8 rounded-full bg-slate-200/90 transition-all group-hover/resize:w-12 group-hover/resize:bg-slate-400" />
    </div>
  );
}

export function PreviewModalPortal({
  open,
  onClose,
  title,
  toolbar,
  children,
  maxWidthClass = 'max-w-[94vw]'
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  toolbar?: ReactNode;
  children: ReactNode;
  maxWidthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className={`flex h-[90vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_70px_-15px_rgba(15,23,42,0.28)]`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-[var(--surface-inspector)] px-4 py-2.5 text-xs">
          <div className="flex min-w-0 items-center gap-2 font-semibold text-slate-800">
            {title}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {toolbar}
            <button
              type="button"
              onClick={onClose}
              title="Esc"
              className="ml-1 rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-200/70 hover:text-slate-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
      </div>
    </div>,
    document.body
  );
}

export function MermaidDiagramBlock({
  code,
  isStreaming = false,
  isZh = true
}: {
  code: string;
  isStreaming?: boolean;
  isZh?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const selectedTaskId = usePhasorStore((s) => s.selectedTaskId);
  const pinPreviewToCanvas = usePhasorStore((s) => s.pinPreviewToCanvas);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState<null> | null>(null);

  useEffect(() => {
    if (isStreaming || !code.trim()) return;
    let cancelled = false;
    void (async () => {
      try {
        const mermaid = await loadMermaid();
        const renderId = `phasor_mmd_${uid}_${Date.now()}`;
        const result = await mermaid.render(renderId, code.trim());
        if (!cancelled) {
          setSvg(result.svg);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setSvg(null);
          setError(err instanceof Error ? err.message : String(err));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [code, isStreaming, uid]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <>
      <div
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCtxMenu({ x: e.clientX, y: e.clientY, data: null });
        }}
        className="group/preview relative my-2.5 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-[0_2px_10px_-4px_rgba(31,29,26,0.05)]"
      >
        <FloatingPreviewCapsule alwaysVisible={tab === 'code' || isStreaming}>
          <button
            type="button"
            onClick={() => setTab('preview')}
            title={isZh ? '流程图' : 'Diagram'}
            className={`inline-flex items-center rounded-full p-1 transition ${
              tab === 'preview'
                ? 'bg-slate-100 text-slate-900'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Eye className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setTab('code')}
            title={isZh ? '源码' : 'Code'}
            className={`inline-flex items-center rounded-full p-1 transition ${
              tab === 'code'
                ? 'bg-slate-100 text-slate-900'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Code2 className="h-3 w-3" />
          </button>
          <span className="mx-0.5 h-3 w-px bg-slate-200/90" />
          {svg && tab === 'preview' && (
            <>
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setFullscreen(true);
                }}
                title={isZh ? '放大查看' : 'Zoom fullscreen'}
                className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <Maximize2 className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => downloadBlobText(svg, `diagram-${Date.now()}.svg`, 'image/svg+xml')}
                title={isZh ? '导出 SVG' : 'Export SVG'}
                className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <Download className="h-3 w-3" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void handleCopy()}
            title={copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制源码' : 'Copy'}
            className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
          </button>
        </FloatingPreviewCapsule>

        {tab === 'preview' && !isStreaming && svg ? (
          <div className="overflow-x-auto bg-white px-4 py-5">
            <div
              className="flex min-w-0 justify-center [&_svg]:h-auto [&_svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
        ) : (
          <div className="bg-slate-50/70">
            {tab === 'preview' && isStreaming && (
              <div className="flex items-center gap-1.5 border-b border-slate-200/70 bg-slate-50 px-3 py-1.5 text-[10.5px] text-slate-500">
                <Sparkles className="h-3 w-3 animate-pulse text-indigo-500" />
                <span>
                  {isZh
                    ? '图表生成中，完成后自动渲染...'
                    : 'Generating diagram, will render once complete...'}
                </span>
              </div>
            )}
            {tab === 'preview' && !isStreaming && error && (
              <div className="border-b border-amber-200 bg-amber-50/80 px-3 py-1.5 pr-28 text-[10.5px] text-amber-800">
                {isZh ? 'Mermaid 语法渲染失败，已回退显示源码：' : 'Mermaid render fallback: '}
                <span className="font-mono">{error.slice(0, 140)}</span>
              </div>
            )}
            <pre className="overflow-x-auto p-3 pt-10 font-mono text-[12px] leading-relaxed text-slate-800">
              <code>{code}</code>
            </pre>
          </div>
        )}
        <InlinePreviewCursorLayer isStreaming={isStreaming} code={code} />
      </div>

      <PreviewModalPortal
        open={Boolean(fullscreen && svg)}
        onClose={() => setFullscreen(false)}
        title={isZh ? 'Mermaid 流程图预览' : 'Mermaid Diagram Preview'}
        toolbar={
          <>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.2).toFixed(2)))}
              title={isZh ? '缩小' : 'Zoom out'}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title={isZh ? '重置 100%' : 'Reset 100%'}
              className="w-12 rounded-lg border border-slate-200 bg-white py-1 text-center font-mono text-[11px] text-slate-700 transition hover:bg-slate-100"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(2)))}
              title={isZh ? '放大' : 'Zoom in'}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            {svg && (
              <button
                type="button"
                onClick={() => downloadBlobText(svg, `diagram-${Date.now()}.svg`, 'image/svg+xml')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isZh ? '导出 SVG' : 'Export SVG'}</span>
              </button>
            )}
          </>
        }
      >
        <div
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              setZoom((z) =>
                Math.max(0.4, Math.min(3, +(z + (e.deltaY < 0 ? 0.15 : -0.15)).toFixed(2)))
              );
            }
          }}
          className="flex flex-1 items-start justify-center overflow-auto bg-[var(--surface-inspector)] bg-[radial-gradient(var(--color-slate-200)_1px,transparent_1px)] [background-size:18px_18px] p-8"
        >
          <div
            style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
            className="rounded-xl border border-slate-200/80 bg-white p-6 shadow-xs transition-transform duration-150 [&_svg]:max-w-none"
            dangerouslySetInnerHTML={{ __html: svg ?? '' }}
          />
        </div>
      </PreviewModalPortal>
      <ContextMenu
        open={Boolean(ctxMenu)}
        x={ctxMenu?.x ?? 0}
        y={ctxMenu?.y ?? 0}
        onClose={() => setCtxMenu(null)}
        items={[
          { kind: 'label', label: isZh ? 'Mermaid 图表预览' : 'Mermaid Diagram' },
          {
            id: 'mmd-pin-canvas',
            label: isZh ? '固定到空间画布' : 'Pin to Spatial Canvas',
            icon: <Pin className="h-3.5 w-3.5 text-violet-600" />,
            accent: 'violet',
            onSelect: () =>
              pinPreviewToCanvas({
                title: isZh ? 'Mermaid 图表' : 'Mermaid Diagram',
                content: code,
                previewLang: 'mermaid',
                sourceTaskId: selectedTaskId
              })
          },
          ...(svg
            ? [
                {
                  id: 'mmd-fullscreen',
                  label: isZh ? '全屏放大查看' : 'View Fullscreen',
                  icon: <Maximize2 className="h-3.5 w-3.5 text-sky-600" />,
                  onSelect: () => {
                    setZoom(1);
                    setFullscreen(true);
                  }
                }
              ]
            : []),
          {
            id: 'mmd-toggle-tab',
            label:
              tab === 'preview'
                ? isZh
                  ? '查看源码'
                  : 'View Source'
                : isZh
                  ? '切换预览'
                  : 'Show Preview',
            icon:
              tab === 'preview' ? (
                <Code2 className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-sky-600" />
              ),
            onSelect: () => setTab((cur) => (cur === 'preview' ? 'code' : 'preview'))
          },
          { kind: 'separator' },
          {
            id: 'mmd-copy',
            label: isZh ? '复制 Mermaid 源码' : 'Copy Mermaid Source',
            icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
            onSelect: () => void handleCopy()
          },
          ...(svg
            ? [
                {
                  id: 'mmd-download',
                  label: isZh ? '下载为 SVG' : 'Download SVG',
                  icon: <Download className="h-3.5 w-3.5 text-slate-500" />,
                  onSelect: () =>
                    downloadBlobText(svg, `diagram-${Date.now()}.svg`, 'image/svg+xml')
                }
              ]
            : []),
          ...(selectedTaskId
            ? [
                {
                  id: 'mmd-save-ws',
                  label: isZh ? '保存为工作区文件...' : 'Save to Workspace File...',
                  icon: <Save className="h-3.5 w-3.5 text-emerald-600" />,
                  onSelect: () =>
                    void savePreviewToWorkspaceFile(selectedTaskId, 'diagram.mmd', code, isZh)
                }
              ]
            : [])
        ]}
      />
    </>
  );
}

export function SvgPreviewBlock({
  code,
  fillHeight = false,
  isStreaming = false,
  isZh = true
}: {
  code: string;
  fillHeight?: boolean;
  isStreaming?: boolean;
  isZh?: boolean;
}) {
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const panDragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);
  const [bgMode, setBgMode] = useState<'dot' | 'light' | 'dark'>('dot');
  const safeSvg = useMemo(() => sanitizeSvgMarkup(code), [code]);
  const svgDataUri = useMemo(
    () => (safeSvg ? `data:image/svg+xml;utf8,${encodeURIComponent(safeSvg)}` : ''),
    [safeSvg]
  );
  const selectedTaskId = usePhasorStore((s) => s.selectedTaskId);
  const pinPreviewToCanvas = usePhasorStore((s) => s.pinPreviewToCanvas);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState<null> | null>(null);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const stageBgClass =
    bgMode === 'dark'
      ? 'bg-slate-900'
      : bgMode === 'light'
        ? 'bg-white'
        : 'bg-[var(--surface-inspector)] bg-[radial-gradient(var(--color-slate-300)_1px,transparent_1px)] [background-size:16px_16px]';

  return (
    <>
      <div
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCtxMenu({ x: e.clientX, y: e.clientY, data: null });
        }}
        className={
          fillHeight
            ? 'flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white'
            : 'group/preview relative my-2.5 overflow-hidden rounded-2xl border border-[#E6E9EF] bg-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.05)]'
        }
      >
        {fillHeight ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-3 py-1.5 text-[11px] text-slate-500">
            <div className="flex items-center gap-2">
              <span className="font-mono font-semibold text-slate-600 uppercase">SVG</span>
              <div className="inline-flex items-center rounded-lg border border-slate-200/90 bg-slate-50 p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setTab('preview')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                    tab === 'preview'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  <span>{isZh ? '预览' : 'Preview'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('code')}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                    tab === 'code'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Code2 className="h-3 w-3" />
                  <span>{isZh ? '源码' : 'Code'}</span>
                </button>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {tab === 'preview' && (
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                    setFullscreen(true);
                  }}
                  title={isZh ? '放大查看' : 'Expand fullscreen'}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>{isZh ? '放大' : 'Expand'}</span>
                </button>
              )}
              <button
                type="button"
                disabled={!safeSvg}
                onClick={() => {
                  if (safeSvg) {
                    downloadBlobText(safeSvg, `graphic-${Date.now()}.svg`, 'image/svg+xml');
                  }
                }}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 disabled:opacity-40"
              >
                <Download className="h-3 w-3" />
                <span>SVG</span>
              </button>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}</span>
              </button>
            </div>
          </div>
        ) : (
          <FloatingPreviewCapsule alwaysVisible={tab === 'code' || isStreaming}>
            <button
              type="button"
              onClick={() => setTab('preview')}
              title={isZh ? '预览' : 'Preview'}
              className={`inline-flex items-center rounded-full p-1 transition ${
                tab === 'preview'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Eye className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setTab('code')}
              title={isZh ? '源码' : 'Code'}
              className={`inline-flex items-center rounded-full p-1 transition ${
                tab === 'code'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Code2 className="h-3 w-3" />
            </button>
            <span className="mx-0.5 h-3 w-px bg-slate-200/90" />
            {tab === 'preview' && (
              <button
                type="button"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                  setFullscreen(true);
                }}
                title={isZh ? '放大查看' : 'Expand fullscreen'}
                className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
              >
                <Maximize2 className="h-3 w-3" />
              </button>
            )}
            <button
              type="button"
              disabled={!safeSvg}
              onClick={() => {
                if (safeSvg) {
                  downloadBlobText(safeSvg, `graphic-${Date.now()}.svg`, 'image/svg+xml');
                }
              }}
              title={isZh ? '导出 SVG' : 'Export SVG'}
              className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40"
            >
              <Download className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              title={copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制源码' : 'Copy'}
              className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              {copied ? (
                <Check className="h-3 w-3 text-emerald-600" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          </FloatingPreviewCapsule>
        )}

        {tab === 'preview' ? (
          isStreaming ? (
            <div
              className={
                fillHeight
                  ? 'relative flex min-h-0 flex-1 flex-col overflow-hidden'
                  : 'relative overflow-hidden'
              }
            >
              <LatentMatrixLoader
                kind="svg"
                isZh={isZh}
                heightClass={fillHeight ? 'min-h-0 flex-1' : 'h-[200px]'}
              />
            </div>
          ) : (
            <div
              onClick={() => {
                if (!fillHeight && svgDataUri) {
                  setZoom(1);
                  setPan({ x: 0, y: 0 });
                  setFullscreen(true);
                }
              }}
              className={`relative flex items-center justify-center overflow-hidden bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:14px_14px] p-5 ${
                fillHeight ? 'min-h-0 flex-1 overflow-auto' : svgDataUri ? 'cursor-zoom-in' : ''
              }`}
            >
              {svgDataUri ? (
                <>
                  <img
                    src={svgDataUri}
                    alt="SVG preview"
                    draggable={false}
                    className={`phasor-latent-reveal h-auto max-w-full object-contain select-none ${
                      fillHeight ? 'max-h-full' : 'max-h-[340px]'
                    }`}
                  />
                  <LatentRevealShock kind="svg" />
                </>
              ) : (
                <div className="px-3 py-6 text-center text-xs text-slate-400">
                  {isZh ? '无效或不受支持的 SVG 标记' : 'Invalid or unsupported SVG markup'}
                </div>
              )}
            </div>
          )
        ) : (
          <pre
            className={`overflow-auto bg-slate-50/70 p-3 font-mono text-[12px] leading-relaxed text-slate-800 ${
              fillHeight ? 'min-h-0 flex-1' : 'max-h-[460px] pt-10'
            }`}
          >
            <code>{code}</code>
          </pre>
        )}
        <InlinePreviewCursorLayer />
      </div>

      <PreviewModalPortal
        open={fullscreen}
        onClose={() => setFullscreen(false)}
        title={isZh ? 'SVG 图形预览' : 'SVG Graphic Preview'}
        toolbar={
          <>
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[10.5px]">
              {(['dot', 'light', 'dark'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setBgMode(mode)}
                  className={`rounded-md px-2 py-0.5 font-medium transition ${
                    bgMode === mode
                      ? 'bg-violet-50 text-violet-700'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {mode === 'dot'
                    ? isZh
                      ? '点阵'
                      : 'Grid'
                    : mode === 'light'
                      ? isZh
                        ? '浅白'
                        : 'Light'
                      : isZh
                        ? '深色'
                        : 'Dark'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              className="w-12 rounded-lg border border-slate-200 bg-white py-1 text-center font-mono text-[11px] text-slate-700 transition hover:bg-slate-100"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              disabled={!safeSvg}
              onClick={() => {
                if (safeSvg) {
                  downloadBlobText(safeSvg, `graphic-${Date.now()}.svg`, 'image/svg+xml');
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100 disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isZh ? '导出 SVG' : 'Export SVG'}</span>
            </button>
          </>
        }
      >
        <div
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              setZoom((z) =>
                Math.max(0.25, Math.min(4, +(z + (e.deltaY < 0 ? 0.15 : -0.15)).toFixed(2)))
              );
            }
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            panDragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              originX: pan.x,
              originY: pan.y
            };
          }}
          onPointerMove={(e) => {
            const drag = panDragRef.current;
            if (!drag) return;
            setPan({
              x: drag.originX + (e.clientX - drag.startX),
              y: drag.originY + (e.clientY - drag.startY)
            });
          }}
          onPointerUp={(e) => {
            if (panDragRef.current) {
              panDragRef.current = null;
              if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                e.currentTarget.releasePointerCapture(e.pointerId);
              }
            }
          }}
          onPointerCancel={() => {
            panDragRef.current = null;
          }}
          className={`flex flex-1 cursor-grab items-center justify-center overflow-hidden p-8 active:cursor-grabbing ${stageBgClass}`}
        >
          {svgDataUri ? (
            <div
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                transformOrigin: 'center center'
              }}
              className="flex max-h-full max-w-full items-center justify-center"
            >
              <img
                src={svgDataUri}
                alt="SVG fullscreen preview"
                draggable={false}
                className="h-auto max-h-[76vh] max-w-[82vw] object-contain select-none"
              />
            </div>
          ) : (
            <div className="text-xs text-slate-400">
              {isZh ? '无效或不受支持的 SVG 标记' : 'Invalid or unsupported SVG markup'}
            </div>
          )}
        </div>
      </PreviewModalPortal>

      <ContextMenu
        open={Boolean(ctxMenu)}
        x={ctxMenu?.x ?? 0}
        y={ctxMenu?.y ?? 0}
        onClose={() => setCtxMenu(null)}
        items={[
          { kind: 'label', label: isZh ? 'SVG 图形预览' : 'SVG Preview' },
          {
            id: 'svg-pin-canvas',
            label: isZh ? '固定到空间画布' : 'Pin to Spatial Canvas',
            icon: <Pin className="h-3.5 w-3.5 text-violet-600" />,
            accent: 'violet',
            onSelect: () =>
              pinPreviewToCanvas({
                title: isZh ? 'SVG 预览卡' : 'SVG Preview',
                content: code,
                previewLang: 'svg',
                sourceTaskId: selectedTaskId
              })
          },
          {
            id: 'svg-fullscreen',
            label: isZh ? '全屏放大查看' : 'View Fullscreen',
            icon: <Maximize2 className="h-3.5 w-3.5 text-sky-600" />,
            disabled: !svgDataUri,
            onSelect: () => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
              setFullscreen(true);
            }
          },
          {
            id: 'svg-toggle-tab',
            label:
              tab === 'preview'
                ? isZh
                  ? '查看源码'
                  : 'View Source'
                : isZh
                  ? '切换预览'
                  : 'Show Preview',
            icon:
              tab === 'preview' ? (
                <Code2 className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-sky-600" />
              ),
            onSelect: () => setTab((cur) => (cur === 'preview' ? 'code' : 'preview'))
          },
          { kind: 'separator' },
          {
            id: 'svg-copy',
            label: isZh ? '复制 SVG 源码' : 'Copy SVG Source',
            icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
            onSelect: () => void handleCopy()
          },
          {
            id: 'svg-download',
            label: isZh ? '下载 SVG 文件' : 'Download SVG',
            icon: <Download className="h-3.5 w-3.5 text-slate-500" />,
            disabled: !safeSvg,
            onSelect: () => {
              if (safeSvg) {
                downloadBlobText(safeSvg, `graphic-${Date.now()}.svg`, 'image/svg+xml');
              }
            }
          },
          ...(selectedTaskId
            ? [
                {
                  id: 'svg-save-ws',
                  label: isZh ? '保存为工作区文件...' : 'Save to Workspace File...',
                  icon: <Save className="h-3.5 w-3.5 text-emerald-600" />,
                  onSelect: () =>
                    void savePreviewToWorkspaceFile(selectedTaskId, 'graphic.svg', code, isZh)
                }
              ]
            : [])
        ]}
      />
    </>
  );
}

export function HtmlWidgetPreviewBlock({
  code,
  lang = 'html-preview',
  defaultPreview = true,
  fillHeight = false,
  isStreaming = false,
  isZh = true
}: {
  code: string;
  lang?: string;
  defaultPreview?: boolean;
  fillHeight?: boolean;
  isStreaming?: boolean;
  isZh?: boolean;
}) {
  const widgetId = useId();
  const [tab, setTab] = useState<'preview' | 'code'>(defaultPreview ? 'preview' : 'code');
  const userToggledTabRef = useRef(false);
  const [height, setHeight] = useState<number>(240);
  const [manualHeight, setManualHeight] = useState<number | null>(null);
  const [isDraggingHeight, setIsDraggingHeight] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [modalViewport, setModalViewport] = useState<'auto' | 'desktop' | 'tablet' | 'mobile'>(
    'auto'
  );
  const [modalZoom, setModalZoom] = useState(1);
  const [modalTab, setModalTab] = useState<'preview' | 'code'>('preview');
  const selectedTaskId = usePhasorStore((s) => s.selectedTaskId);
  const pinPreviewToCanvas = usePhasorStore((s) => s.pinPreviewToCanvas);
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState<null> | null>(null);

  // If a streamed ```html block grows into a full self-contained widget, auto-switch to preview
  // unless the user manually toggled tabs.
  useEffect(() => {
    if (defaultPreview && !userToggledTabRef.current) {
      setTab('preview');
    }
  }, [defaultPreview]);

  const inlineSrcDoc = useMemo(
    () =>
      buildSandboxedWidgetSrcDoc(code, widgetId, { mode: fillHeight ? 'fullscreen' : 'inline' }),
    [code, widgetId, fillHeight]
  );

  const fullscreenSrcDoc = useMemo(
    () => buildSandboxedWidgetSrcDoc(code, `${widgetId}-full`, { mode: 'fullscreen' }),
    [code, widgetId]
  );

  useEffect(() => {
    if (fillHeight) return;
    const onMessage = (evt: MessageEvent) => {
      const data = evt.data as { type?: string; id?: string; height?: number } | null;
      if (
        data?.type === 'phasor-widget-height' &&
        data.id === widgetId &&
        typeof data.height === 'number'
      ) {
        const clamped = Math.max(120, Math.min(680, Math.ceil(data.height)));
        setHeight((prev) => (Math.abs(prev - clamped) > 2 ? clamped : prev));
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [widgetId, fillHeight]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const modalFrameWidth =
    modalViewport === 'mobile'
      ? 390
      : modalViewport === 'tablet'
        ? 768
        : modalViewport === 'desktop'
          ? 1080
          : null;

  return (
    <>
      <div
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setCtxMenu({ x: e.clientX, y: e.clientY, data: null });
        }}
        className={
          fillHeight
            ? 'flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white'
            : 'group/preview relative my-2.5 overflow-hidden rounded-2xl border border-[#E6E9EF] bg-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.05)]'
        }
      >
        {fillHeight ? (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-3 py-1.5 text-[11px] text-slate-500">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-mono font-semibold text-slate-600 uppercase">
                {defaultPreview ? (isZh ? '交互预览' : 'Interactive Preview') : lang.toUpperCase()}
              </span>
              <div className="inline-flex items-center rounded-lg border border-slate-200/90 bg-slate-50 p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    userToggledTabRef.current = true;
                    setTab('preview');
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                    tab === 'preview'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  <span>{isZh ? '预览' : 'Preview'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userToggledTabRef.current = true;
                    setTab('code');
                  }}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                    tab === 'code'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Code2 className="h-3 w-3" />
                  <span>{isZh ? '源码' : 'Code'}</span>
                </button>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {tab === 'preview' && !isStreaming && (
                <>
                  <button
                    type="button"
                    onClick={() => setReloadNonce((n) => n + 1)}
                    title={isZh ? '重置预览' : 'Reload preview'}
                    className="rounded p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-800"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalViewport('auto');
                      setModalZoom(1);
                      setModalTab('preview');
                      setFullscreen(true);
                    }}
                    title={isZh ? '全屏预览' : 'Fullscreen preview'}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                  >
                    <Maximize2 className="h-3 w-3" />
                    <span>{isZh ? '放大' : 'Expand'}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}</span>
              </button>
            </div>
          </div>
        ) : (
          <FloatingPreviewCapsule alwaysVisible={tab === 'code' || isStreaming}>
            <button
              type="button"
              onClick={() => {
                userToggledTabRef.current = true;
                setTab('preview');
              }}
              title={isZh ? '预览' : 'Preview'}
              className={`inline-flex items-center rounded-full p-1 transition ${
                tab === 'preview'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Eye className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                userToggledTabRef.current = true;
                setTab('code');
              }}
              title={isZh ? '源码' : 'Code'}
              className={`inline-flex items-center rounded-full p-1 transition ${
                tab === 'code'
                  ? 'bg-slate-100 text-slate-900'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Code2 className="h-3 w-3" />
            </button>
            <span className="mx-0.5 h-3 w-px bg-slate-200/90" />
            {tab === 'preview' && !isStreaming && (
              <>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  title={isZh ? '重置预览' : 'Reload preview'}
                  className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setModalViewport('auto');
                    setModalZoom(1);
                    setModalTab('preview');
                    setFullscreen(true);
                  }}
                  title={isZh ? '全屏预览' : 'Fullscreen preview'}
                  className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleCopy()}
              title={copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制源码' : 'Copy'}
              className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
            >
              {copied ? (
                <Check className="h-3 w-3 text-emerald-600" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          </FloatingPreviewCapsule>
        )}

        {tab === 'preview' && !isStreaming ? (
          <div
            className={
              fillHeight
                ? 'phasor-latent-reveal relative flex min-h-0 flex-1 flex-col overflow-hidden'
                : 'phasor-latent-reveal relative overflow-hidden'
            }
          >
            <iframe
              key={`${widgetId}-${reloadNonce}`}
              srcDoc={inlineSrcDoc}
              sandbox="allow-scripts"
              title="Phasor Interactive Preview"
              style={fillHeight ? undefined : { height: `${manualHeight ?? height}px` }}
              className={
                fillHeight
                  ? 'block min-h-0 w-full flex-1 border-0 bg-white'
                  : `block w-full border-0 bg-white ${
                      isDraggingHeight ? 'pointer-events-none' : 'transition-[height] duration-150'
                    }`
              }
            />
            <LatentRevealShock kind="html" />
            {!fillHeight && (
              <PreviewResizeHandle
                currentHeight={manualHeight ?? height}
                onResize={(h) => setManualHeight(h)}
                onReset={() => setManualHeight(null)}
                onDragStateChange={setIsDraggingHeight}
                isZh={isZh}
              />
            )}
            <InlinePreviewCursorLayer isStreaming={isStreaming} code={code} />
          </div>
        ) : tab === 'preview' && isStreaming ? (
          <div
            className={
              fillHeight
                ? 'relative flex min-h-0 flex-1 flex-col overflow-hidden'
                : 'relative overflow-hidden'
            }
          >
            <LatentMatrixLoader
              kind="html"
              isZh={isZh}
              heightClass={fillHeight ? 'min-h-0 flex-1' : 'h-[220px]'}
            />
            <InlinePreviewCursorLayer isStreaming={isStreaming} code={code} />
          </div>
        ) : (
          <div
            className={
              fillHeight
                ? 'relative flex min-h-0 flex-1 flex-col bg-slate-50/70'
                : 'relative bg-slate-50/70'
            }
          >
            {isStreaming && <InlinePreviewCursorLayer isStreaming={isStreaming} code={code} />}
            <pre
              className={`overflow-auto p-3 font-mono text-[12px] leading-relaxed text-slate-800 ${
                fillHeight ? 'min-h-0 flex-1' : 'max-h-[460px] pt-10'
              }`}
            >
              <code>{code}</code>
            </pre>
          </div>
        )}
      </div>

      <PreviewModalPortal
        open={fullscreen}
        onClose={() => setFullscreen(false)}
        title={
          <>
            <Sparkles className="h-3.5 w-3.5 text-sky-600" />
            <span>
              {isZh ? '交互式 UI 预览（沙箱隔离）' : 'Interactive UI Preview (Sandboxed)'}
            </span>
          </>
        }
        toolbar={
          <>
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setModalTab('preview')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                  modalTab === 'preview'
                    ? 'bg-sky-50 text-sky-700'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>{isZh ? '预览' : 'Preview'}</span>
              </button>
              <button
                type="button"
                onClick={() => setModalTab('code')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                  modalTab === 'code'
                    ? 'bg-slate-100 text-slate-900'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Code2 className="h-3 w-3" />
                <span>{isZh ? '源码' : 'Code'}</span>
              </button>
            </div>
            {modalTab === 'preview' && (
              <>
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[10.5px]">
                  {(
                    [
                      { id: 'auto', label: isZh ? '自适应' : 'Auto', icon: null },
                      { id: 'desktop', label: '1080', icon: <Monitor className="h-3 w-3" /> },
                      { id: 'tablet', label: '768', icon: <Tablet className="h-3 w-3" /> },
                      { id: 'mobile', label: '390', icon: <Smartphone className="h-3 w-3" /> }
                    ] as const
                  ).map((vp) => (
                    <button
                      key={vp.id}
                      type="button"
                      onClick={() => setModalViewport(vp.id)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                        modalViewport === vp.id
                          ? 'bg-sky-50 text-sky-700'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {vp.icon}
                      <span>{vp.label}</span>
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setModalZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))}
                  title={isZh ? '缩小' : 'Zoom out'}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setModalZoom(1)}
                  title={isZh ? '重置 100%' : 'Reset 100%'}
                  className="w-11 rounded-lg border border-slate-200 bg-white py-1 text-center font-mono text-[11px] text-slate-700 transition hover:bg-slate-100"
                >
                  {Math.round(modalZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setModalZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}
                  title={isZh ? '放大' : 'Zoom in'}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setReloadNonce((n) => n + 1)}
                  title={isZh ? '重新加载' : 'Reload'}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => downloadBlobText(code, `preview-${Date.now()}.html`, 'text/html')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" />
              <span>HTML</span>
            </button>
          </>
        }
      >
        {modalTab === 'code' ? (
          <pre className="min-h-0 flex-1 overflow-auto bg-[var(--surface-inspector)] p-4 font-mono text-[12px] leading-relaxed text-slate-800">
            <code>{code}</code>
          </pre>
        ) : (
          <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[var(--surface-bg)] bg-[radial-gradient(var(--color-slate-300)_1px,transparent_1px)] [background-size:18px_18px] p-4 sm:p-6">
            <div
              style={{
                width: modalFrameWidth ? `${modalFrameWidth}px` : '100%',
                height: '100%',
                transform: modalZoom === 1 ? undefined : `scale(${modalZoom})`,
                transformOrigin: 'top center'
              }}
              className={`flex flex-col overflow-hidden bg-white transition-[width,transform] duration-150 ${
                modalFrameWidth
                  ? 'max-w-full rounded-xl border border-slate-200/90 shadow-lg'
                  : 'rounded-xl border border-slate-200/80 shadow-sm'
              }`}
            >
              <iframe
                key={`${widgetId}-full-${reloadNonce}`}
                srcDoc={fullscreenSrcDoc}
                sandbox="allow-scripts"
                title="Phasor Fullscreen Interactive Preview"
                className="h-full w-full flex-1 border-0 bg-white"
              />
            </div>
          </div>
        )}
      </PreviewModalPortal>
      <ContextMenu
        open={Boolean(ctxMenu)}
        x={ctxMenu?.x ?? 0}
        y={ctxMenu?.y ?? 0}
        onClose={() => setCtxMenu(null)}
        items={[
          { kind: 'label', label: isZh ? '交互式 HTML 预览' : 'Interactive HTML Preview' },
          {
            id: 'html-pin-canvas',
            label: isZh ? '固定到空间画布' : 'Pin to Spatial Canvas',
            icon: <Pin className="h-3.5 w-3.5 text-violet-600" />,
            accent: 'violet',
            onSelect: () =>
              pinPreviewToCanvas({
                title: isZh ? '交互预览卡' : 'Interactive Preview',
                content: code,
                previewLang: 'html',
                sourceTaskId: selectedTaskId
              })
          },
          {
            id: 'html-fullscreen',
            label: isZh ? '全屏查看' : 'View Fullscreen',
            icon: <Maximize2 className="h-3.5 w-3.5 text-sky-600" />,
            onSelect: () => setFullscreen(true)
          },
          {
            id: 'html-reload',
            label: isZh ? '重新渲染沙箱' : 'Reload Sandbox',
            icon: <RefreshCw className="h-3.5 w-3.5 text-slate-500" />,
            onSelect: () => setReloadNonce((n) => n + 1)
          },
          {
            id: 'html-toggle-tab',
            label:
              tab === 'preview'
                ? isZh
                  ? '查看 HTML 源码'
                  : 'View HTML Source'
                : isZh
                  ? '切换交互预览'
                  : 'Show Preview',
            icon:
              tab === 'preview' ? (
                <Code2 className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <Eye className="h-3.5 w-3.5 text-sky-600" />
              ),
            onSelect: () => {
              userToggledTabRef.current = true;
              setTab((cur) => (cur === 'preview' ? 'code' : 'preview'));
            }
          },
          { kind: 'separator' },
          {
            id: 'html-copy',
            label: isZh ? '复制 HTML 源码' : 'Copy HTML Source',
            icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
            onSelect: () => void handleCopy()
          },
          {
            id: 'html-download',
            label: isZh ? '下载 HTML 文件' : 'Download HTML',
            icon: <Download className="h-3.5 w-3.5 text-slate-500" />,
            onSelect: () => downloadBlobText(code, `preview-${Date.now()}.html`, 'text/html')
          },
          ...(selectedTaskId
            ? [
                {
                  id: 'html-save-ws',
                  label: isZh ? '保存为工作区文件...' : 'Save to Workspace File...',
                  icon: <Save className="h-3.5 w-3.5 text-emerald-600" />,
                  onSelect: () =>
                    void savePreviewToWorkspaceFile(selectedTaskId, 'preview.html', code, isZh)
                }
              ]
            : [])
        ]}
      />
    </>
  );
}

export function InlineImageCard({
  src,
  alt,
  rawPath,
  fillPane = false,
  onOpenFile,
  isZh = true
}: {
  src: string;
  alt?: string;
  rawPath?: string;
  fillPane?: boolean;
  onOpenFile?: (filePath: string) => void;
  isZh?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [lightbox, setLightbox] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [bgMode, setBgMode] = useState<'checker' | 'light' | 'dark'>('checker');
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(null);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  useEffect(() => {
    setFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
      setNaturalSize({ w: el.naturalWidth, h: el.naturalHeight });
    } else {
      setLoaded(false);
    }
  }, [src]);

  if (failed) {
    return (
      <span className="my-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11.5px] text-slate-600">
        <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
        <span>{alt || rawPath || 'Image'}</span>
      </span>
    );
  }

  const openLightbox = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setLightbox(true);
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const stageBgClass =
    bgMode === 'dark'
      ? 'bg-slate-900'
      : bgMode === 'light'
        ? 'bg-white'
        : 'bg-[var(--surface-inspector)] bg-[radial-gradient(var(--color-slate-300)_1px,transparent_1px)] [background-size:16px_16px]';

  return (
    <>
      <figure
        className={
          fillPane
            ? 'flex h-full w-full flex-col overflow-hidden bg-white'
            : 'my-2.5 inline-block max-w-full overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs'
        }
      >
        <div
          className={
            fillPane
              ? 'group relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-[var(--surface-inspector)] bg-[radial-gradient(var(--color-slate-300)_1px,transparent_1px)] [background-size:16px_16px] p-4'
              : 'group relative overflow-hidden bg-slate-50/60'
          }
        >
          {!loaded && (
            <LatentMatrixLoader
              kind="image"
              isZh={isZh}
              heightClass={fillPane ? 'h-full' : 'h-[210px] w-[320px] max-w-full'}
            />
          )}
          <img
            ref={imgRef}
            src={src}
            alt={alt || 'Generated image'}
            onError={() => setFailed(true)}
            onLoad={(e) => {
              const img = e.currentTarget;
              setLoaded(true);
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setNaturalSize({ w: img.naturalWidth, h: img.naturalHeight });
              }
            }}
            onClick={openLightbox}
            className={
              loaded
                ? fillPane
                  ? 'phasor-latent-reveal block max-h-full max-w-full cursor-zoom-in rounded-lg object-contain shadow-xs'
                  : 'phasor-latent-reveal block max-h-[420px] max-w-full cursor-zoom-in object-contain'
                : 'pointer-events-none absolute h-px w-px opacity-0'
            }
          />
          {loaded && <LatentRevealShock kind="image" />}
          {loaded && (
            <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
              <button
                type="button"
                onClick={openLightbox}
                title={isZh ? '放大预览' : 'Zoom'}
                className="rounded-lg bg-white/90 p-1.5 text-slate-700 shadow-sm ring-1 ring-slate-200/80 backdrop-blur-xs hover:bg-white hover:text-slate-950"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
              <a
                href={src}
                download={alt || 'image'}
                title={isZh ? '下载图片' : 'Download'}
                className="rounded-lg bg-white/90 p-1.5 text-slate-700 shadow-sm ring-1 ring-slate-200/80 backdrop-blur-xs hover:bg-white hover:text-slate-950"
              >
                <Download className="h-3.5 w-3.5" />
              </a>
            </div>
          )}
        </div>
        {(alt || naturalSize || (rawPath && onOpenFile)) && (
          <figcaption className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-[11px] text-slate-500">
            <span className="truncate">{alt || rawPath}</span>
            <div className="flex shrink-0 items-center gap-2">
              {naturalSize && (
                <span className="font-mono text-[10px] text-slate-400">
                  {naturalSize.w} × {naturalSize.h}
                </span>
              )}
              {rawPath && onOpenFile && !/^https?:\/\//i.test(rawPath) && (
                <button
                  type="button"
                  onClick={() => onOpenFile(rawPath)}
                  className="text-[10.5px] font-medium text-sky-600 hover:underline"
                >
                  {isZh ? '在文件面板查看' : 'Open in Files'}
                </button>
              )}
            </div>
          </figcaption>
        )}
      </figure>

      <PreviewModalPortal
        open={lightbox}
        onClose={() => setLightbox(false)}
        title={
          <>
            <ImageIcon className="h-3.5 w-3.5 shrink-0 text-sky-600" />
            <span className="truncate">
              {alt || rawPath || (isZh ? '图片预览' : 'Image Preview')}
            </span>
            {naturalSize && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-normal text-slate-500">
                {naturalSize.w} × {naturalSize.h}
              </span>
            )}
          </>
        }
        toolbar={
          <>
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 text-[10.5px]">
              {(['checker', 'light', 'dark'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setBgMode(mode)}
                  className={`rounded-md px-2 py-0.5 font-medium transition ${
                    bgMode === mode
                      ? 'bg-sky-50 text-sky-700'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {mode === 'checker'
                    ? isZh
                      ? '点阵'
                      : 'Grid'
                    : mode === 'light'
                      ? isZh
                        ? '浅白'
                        : 'Light'
                      : isZh
                        ? '深色'
                        : 'Dark'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}
              title={isZh ? '缩小' : 'Zoom out'}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={resetView}
              title={isZh ? '重置 100%' : 'Reset 100%'}
              className="w-12 rounded-lg border border-slate-200 bg-white py-1 text-center font-mono text-[11px] text-slate-700 transition hover:bg-slate-100"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}
              title={isZh ? '放大' : 'Zoom in'}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
              <button
                type="button"
                onClick={resetView}
                title={isZh ? '重置视图' : 'Reset view'}
                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            )}
            <a
              href={src}
              download={alt || 'image'}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isZh ? '下载' : 'Download'}</span>
            </a>
          </>
        }
      >
        <div
          onWheel={(e) => {
            e.preventDefault();
            const delta = e.deltaY < 0 ? 0.15 : -0.15;
            setZoom((z) => {
              const next = Math.max(0.25, Math.min(4, +(z + delta).toFixed(2)));
              if (next <= 1) setPan({ x: 0, y: 0 });
              return next;
            });
          }}
          onMouseDown={(e) => {
            if (zoom <= 1) return;
            dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
          }}
          onMouseMove={(e) => {
            if (!dragRef.current) return;
            setPan({
              x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
              y: dragRef.current.origY + (e.clientY - dragRef.current.startY)
            });
          }}
          onMouseUp={() => {
            dragRef.current = null;
          }}
          onMouseLeave={() => {
            dragRef.current = null;
          }}
          className={`flex flex-1 items-center justify-center overflow-hidden p-6 select-none ${stageBgClass} ${
            zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
          }`}
        >
          <img
            src={src}
            alt={alt || 'Zoomed image'}
            draggable={false}
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: 'center center'
            }}
            className="max-h-full max-w-full rounded-lg object-contain shadow-sm transition-transform duration-75"
          />
        </div>
      </PreviewModalPortal>
    </>
  );
}

export function InlineVideoCard({
  src,
  label,
  isZh = true
}: {
  src: string;
  label?: string;
  isZh?: boolean;
}) {
  return (
    <div className="my-2.5 max-w-2xl overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs">
      <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-3 py-1.5 text-[11px] text-slate-600">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
          <Film className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
          <span className="truncate">{label || (isZh ? '视频预览' : 'Video Preview')}</span>
        </span>
        <a
          href={src}
          download={label || 'video.mp4'}
          className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-white hover:text-slate-800"
        >
          <Download className="h-3 w-3" />
          <span>{isZh ? '下载' : 'Download'}</span>
        </a>
      </div>
      <video
        src={src}
        controls
        preload="metadata"
        className="block max-h-[420px] w-full bg-slate-950"
      />
    </div>
  );
}

export function InlineAudioCard({
  src,
  label,
  isZh = true
}: {
  src: string;
  label?: string;
  isZh?: boolean;
}) {
  return (
    <div className="my-2.5 max-w-lg overflow-hidden rounded-xl border border-slate-200/90 bg-white p-3 shadow-2xs">
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px] text-slate-600">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
          <Music className="h-3.5 w-3.5 shrink-0 text-violet-600" />
          <span className="truncate">{label || (isZh ? '音频预览' : 'Audio Preview')}</span>
        </span>
        <a
          href={src}
          download={label || 'audio.mp3'}
          className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        >
          <Download className="h-3 w-3" />
          <span>{isZh ? '下载' : 'Download'}</span>
        </a>
      </div>
      <audio src={src} controls preload="metadata" className="w-full" />
    </div>
  );
}

export function MathFormula({
  expr,
  displayMode = false
}: {
  expr: string;
  displayMode?: boolean;
}) {
  const [html, setHtml] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const katex = await loadKatex();
        const rendered = katex.renderToString(expr.trim(), {
          displayMode,
          throwOnError: false,
          strict: 'ignore',
          trust: false
        });
        if (!cancelled) setHtml(rendered);
      } catch {
        if (!cancelled) setHtml(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [expr, displayMode]);

  if (displayMode) {
    return html ? (
      <div
        className="my-2.5 overflow-x-auto rounded-xl border border-slate-100 bg-slate-50/60 px-4 py-3 text-center"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    ) : (
      <pre className="my-2 overflow-x-auto rounded-lg bg-slate-50 p-2.5 font-mono text-[12px] text-slate-700">
        {expr}
      </pre>
    );
  }

  return html ? (
    <span className="mx-0.5 inline-block align-middle" dangerouslySetInnerHTML={{ __html: html }} />
  ) : (
    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[12px] text-slate-800">
      {expr}
    </code>
  );
}

export function CsvTablePreview({
  content,
  filePath,
  isZh = true
}: {
  content: string;
  filePath?: string | null;
  isZh?: boolean;
}) {
  const delimiter = filePath?.toLowerCase().endsWith('.tsv') ? '\t' : undefined;
  const parsed = useMemo(() => parseCsvTable(content, delimiter), [content, delimiter]);
  const [query, setQuery] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortAsc, setSortAsc] = useState(true);

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let rows = q
      ? parsed.rows.filter((r) => r.some((cell) => cell.toLowerCase().includes(q)))
      : parsed.rows;
    if (sortCol !== null) {
      rows = [...rows].sort((a, b) => {
        const av = a[sortCol] ?? '';
        const bv = b[sortCol] ?? '';
        const an = Number(av);
        const bn = Number(bv);
        if (av !== '' && bv !== '' && Number.isFinite(an) && Number.isFinite(bn)) {
          return sortAsc ? an - bn : bn - an;
        }
        return sortAsc ? av.localeCompare(bv) : bv.localeCompare(av);
      });
    }
    return rows.slice(0, 1000);
  }, [parsed.rows, query, sortCol, sortAsc]);

  if (parsed.headers.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-xs text-slate-400">
        {isZh ? '空表格文件' : 'Empty table file'}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-white">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-medium text-slate-600">
          <Table2 className="h-3.5 w-3.5 text-emerald-600" />
          <span>
            {parsed.rows.length} {isZh ? '行' : 'rows'} × {parsed.headers.length}{' '}
            {isZh ? '列' : 'cols'}
          </span>
        </span>
        <div className="relative w-52">
          <Search className="pointer-events-none absolute top-1/2 left-2 h-3 w-3 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isZh ? '筛选表格行...' : 'Filter rows...'}
            className="w-full rounded-md border border-slate-200 bg-white py-1 pr-2 pl-7 text-[11px] text-slate-700 outline-none focus:border-sky-400"
          />
        </div>
      </div>

      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-[12px]">
          <thead className="sticky top-0 z-10 bg-slate-100/95 text-slate-700 shadow-2xs">
            <tr>
              <th className="w-10 border-b border-r border-slate-200/80 px-2 py-1.5 text-right font-mono text-[10px] text-slate-400">
                #
              </th>
              {parsed.headers.map((header, idx) => (
                <th
                  key={`${header}-${idx}`}
                  onClick={() => {
                    if (sortCol === idx) {
                      setSortAsc((a) => !a);
                    } else {
                      setSortCol(idx);
                      setSortAsc(true);
                    }
                  }}
                  className="cursor-pointer border-b border-r border-slate-200/80 px-3 py-1.5 font-semibold whitespace-nowrap select-none hover:bg-slate-200/60"
                >
                  <span className="inline-flex items-center gap-1">
                    <span>{header}</span>
                    {sortCol === idx &&
                      (sortAsc ? (
                        <ArrowUp className="h-3 w-3 text-sky-600" />
                      ) : (
                        <ArrowDown className="h-3 w-3 text-sky-600" />
                      ))}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-slate-700">
            {visibleRows.map((row, ri) => (
              <tr key={ri} className="hover:bg-sky-50/40">
                <td className="border-r border-slate-100 px-2 py-1 text-right font-mono text-[10px] text-slate-400">
                  {ri + 1}
                </td>
                {row.map((cell, ci) => (
                  <td
                    key={ci}
                    className="max-w-[320px] truncate border-r border-slate-100 px-3 py-1 font-mono text-[11.5px]"
                    title={cell}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function PdfEmbedPreview({
  src,
  fileName,
  onOpenExternal,
  embedded = false,
  isZh = true
}: {
  src: string;
  fileName: string;
  onOpenExternal?: () => void;
  embedded?: boolean;
  isZh?: boolean;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-100">
      {!embedded && (
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-3 py-1.5 text-[11px] text-slate-600">
          <span className="truncate font-medium">{fileName}</span>
          <div className="flex items-center gap-1.5">
            <a
              href={src}
              download={fileName}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3 w-3" />
              <span>{isZh ? '下载 PDF' : 'Download'}</span>
            </a>
            {onOpenExternal && (
              <button
                type="button"
                onClick={onOpenExternal}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-3 w-3" />
                <span>{isZh ? '外部打开' : 'Open Externally'}</span>
              </button>
            )}
          </div>
        </div>
      )}
      <iframe
        ref={iframeRef}
        src={src}
        title={fileName}
        className="w-full flex-1 border-0 bg-white"
      />
    </div>
  );
}

const LazyExcelPreview = lazy(() =>
  import('./previews/BinaryFilePreviews').then((m) => ({ default: m.ExcelPreview }))
);
const LazyWordDocxPreview = lazy(() =>
  import('./previews/BinaryFilePreviews').then((m) => ({ default: m.WordDocxPreview }))
);
const LazyPptxPreview = lazy(() =>
  import('./previews/BinaryFilePreviews').then((m) => ({ default: m.PptxPreview }))
);

function InlineCsvUrlPreview({
  src,
  fileName,
  isZh = true
}: {
  src: string;
  fileName: string;
  isZh?: boolean;
}) {
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!cancelled) setContent(text);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (loading) {
    return <LatentMatrixLoader kind="excel" isZh={isZh} heightClass="h-full" />;
  }
  if (error) {
    return (
      <div className="m-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700">
        {isZh ? `表格加载失败：${error}` : `Table load failed: ${error}`}
      </div>
    );
  }
  return (
    <div className="phasor-latent-reveal relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <CsvTablePreview content={content} filePath={fileName} isZh={isZh} />
      <LatentRevealShock kind="excel" />
    </div>
  );
}

function InlineHtmlUrlPreview({
  src,
  isZh = true
}: {
  src: string;
  isZh?: boolean;
}) {
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const res = await fetch(src);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!cancelled) setContent(text);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (loading) {
    return <LatentMatrixLoader kind="html" isZh={isZh} heightClass="h-full" />;
  }
  if (error) {
    return (
      <div className="m-3 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-700">
        {isZh ? `HTML 预览加载失败：${error}` : `HTML preview load failed: ${error}`}
      </div>
    );
  }
  return <HtmlWidgetPreviewBlock code={content} lang="html" defaultPreview fillHeight isZh={isZh} />;
}

const DOC_BADGE_META: Record<
  InlineDocumentUrlKind,
  { tag: string; badgeClass: string; heightClass: string }
> = {
  excel: {
    tag: 'EXCEL',
    badgeClass: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70',
    heightClass: 'h-[340px]'
  },
  csv: {
    tag: 'CSV',
    badgeClass: 'bg-teal-50 text-teal-700 ring-1 ring-teal-200/70',
    heightClass: 'h-[340px]'
  },
  html: {
    tag: 'HTML',
    badgeClass: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200/70',
    heightClass: 'h-[360px]'
  },
  word: {
    tag: 'WORD',
    badgeClass: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/70',
    heightClass: 'h-[360px]'
  },
  pptx: {
    tag: 'PPTX',
    badgeClass: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200/70',
    heightClass: 'h-[380px]'
  },
  pdf: {
    tag: 'PDF',
    badgeClass: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/70',
    heightClass: 'h-[440px]'
  }
};

export function InlineDocumentPreviewCard({
  src,
  kind,
  label,
  rawPath,
  onOpenFile,
  silentOnNotFound = false,
  isZh = true
}: {
  src: string;
  kind: InlineDocumentUrlKind;
  label?: string;
  rawPath?: string;
  onOpenFile?: (filePath: string) => void;
  silentOnNotFound?: boolean;
  isZh?: boolean;
}) {
  const [fullscreen, setFullscreen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [availability, setAvailability] = useState<'checking' | 'available' | 'missing'>(
    silentOnNotFound ? 'checking' : 'available'
  );

  const effectiveSrc = useMemo(() => {
    if (reloadNonce === 0) return src;
    const sep = src.includes('?') ? '&' : '?';
    return `${src}${sep}_r=${reloadNonce}`;
  }, [src, reloadNonce]);

  useEffect(() => {
    if (!silentOnNotFound) {
      setAvailability('available');
      return;
    }
    let cancelled = false;
    setAvailability('checking');
    void (async () => {
      try {
        const res = await fetch(effectiveSrc, { headers: { Range: 'bytes=0-0' } });
        if (!cancelled) {
          setAvailability(res.ok || res.status === 206 ? 'available' : 'missing');
        }
      } catch {
        if (!cancelled) setAvailability('missing');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [effectiveSrc, silentOnNotFound]);

  if (availability !== 'available') {
    return null;
  }

  const fileName =
    (rawPath ?? src)
      .replace(/[#?].*$/, '')
      .split(/[/\\]/)
      .pop() || 'document';
  const displayTitle = label?.trim() ? label.trim() : fileName;
  const meta = DOC_BADGE_META[kind];
  const needsHeaderDownload = kind === 'word' || kind === 'pdf' || kind === 'csv' || kind === 'html';

  const renderPreviewBody = (isModal = false) => {
    if (kind === 'excel') {
      return (
        <Suspense fallback={<LatentMatrixLoader kind="excel" isZh={isZh} heightClass="h-full" />}>
          <LazyExcelPreview
            src={effectiveSrc}
            fileName={fileName}
            embedded={!isModal}
            isZh={isZh}
          />
        </Suspense>
      );
    }
    if (kind === 'word') {
      return (
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{isZh ? '正在加载 Word 预览…' : 'Loading Word preview…'}</span>
            </div>
          }
        >
          <LazyWordDocxPreview
            src={effectiveSrc}
            fileName={fileName}
            embedded={!isModal}
            isZh={isZh}
          />
        </Suspense>
      );
    }
    if (kind === 'pptx') {
      return (
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{isZh ? '正在加载 PPTX 幻灯片…' : 'Loading PPTX deck…'}</span>
            </div>
          }
        >
          <LazyPptxPreview src={effectiveSrc} fileName={fileName} embedded={!isModal} isZh={isZh} />
        </Suspense>
      );
    }
    if (kind === 'pdf') {
      return (
        <PdfEmbedPreview src={effectiveSrc} fileName={fileName} embedded={!isModal} isZh={isZh} />
      );
    }
    if (kind === 'html') {
      return <InlineHtmlUrlPreview src={effectiveSrc} isZh={isZh} />;
    }
    return <InlineCsvUrlPreview src={effectiveSrc} fileName={fileName} isZh={isZh} />;
  };

  return (
    <>
      <div className="my-2.5 overflow-hidden rounded-2xl border border-[#E6E9EF] bg-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.06)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/75 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${meta.badgeClass}`}
            >
              {kind === 'excel' || kind === 'csv' ? (
                <FileSpreadsheet className="h-3 w-3" />
              ) : kind === 'pptx' ? (
                <Presentation className="h-3 w-3" />
              ) : (
                <FileText className="h-3 w-3" />
              )}
              {meta.tag}
            </span>
            <span
              className="truncate text-[12px] font-medium text-slate-800"
              title={rawPath ?? fileName}
            >
              {displayTitle}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              title={isZh ? '重新加载最新文件' : 'Reload latest file'}
              className="inline-flex items-center rounded-lg border border-transparent p-1 text-slate-400 transition hover:border-slate-200 hover:bg-white hover:text-slate-700"
            >
              <RefreshCw className="h-3 w-3" />
            </button>
            {needsHeaderDownload && (
              <a
                href={effectiveSrc}
                download={fileName}
                className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-0.5 text-[11px] font-medium text-slate-500 transition hover:border-slate-200 hover:bg-white hover:text-slate-800"
              >
                <Download className="h-3 w-3" />
                <span className="hidden sm:inline">{isZh ? '下载' : 'Download'}</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => setFullscreen(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-transparent px-2 py-0.5 text-[11px] font-medium text-slate-500 transition hover:border-slate-200 hover:bg-white hover:text-slate-800"
            >
              <Maximize2 className="h-3 w-3" />
              <span>{isZh ? '全屏' : 'Expand'}</span>
            </button>
            {onOpenFile && rawPath && (
              <button
                type="button"
                onClick={() => onOpenFile(rawPath)}
                className="inline-flex items-center gap-0.5 rounded-lg border border-transparent px-2 py-0.5 text-[11px] font-medium text-slate-500 transition hover:border-indigo-200/80 hover:bg-indigo-50/80 hover:text-indigo-600"
              >
                <span>{isZh ? '文件面板' : 'Files'}</span>
                <ArrowUpRight className="h-3 w-3" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((v) => !v)}
              title={
                collapsed
                  ? isZh
                    ? '展开预览'
                    : 'Expand preview'
                  : isZh
                    ? '折叠预览'
                    : 'Collapse preview'
              }
              className="inline-flex items-center gap-0.5 rounded-lg border border-transparent px-1.5 py-0.5 text-[11px] font-medium text-slate-500 transition hover:border-slate-200 hover:bg-white hover:text-slate-800"
            >
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${collapsed ? '-rotate-90' : ''}`}
              />
            </button>
          </div>
        </div>
        {!collapsed && (
          <div className={`flex ${meta.heightClass} min-h-0 flex-col overflow-hidden bg-white`}>
            {renderPreviewBody(false)}
          </div>
        )}
      </div>

      <PreviewModalPortal
        open={fullscreen}
        onClose={() => setFullscreen(false)}
        title={displayTitle}
      >
        <div className="flex h-full min-h-0 flex-col bg-white">{renderPreviewBody(true)}</div>
      </PreviewModalPortal>
    </>
  );
}
