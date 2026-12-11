import 'katex/dist/katex.min.css';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Film,
  Image as ImageIcon,
  Maximize2,
  Music,
  Pin,
  Save,
  RefreshCw,
  Search,
  Sparkles,
  Table2,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  buildSandboxedWidgetSrcDoc,
  parseCsvTable,
  sanitizeSvgMarkup
} from '../lib/previewUtils';
import { api } from '../api';
import { usePhasorStore } from '../store';
import { ContextMenu, type ContextMenuState } from './ContextMenu';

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
    katexPromise = import('katex').then((mod) => mod.default);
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
        className="my-2.5 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 bg-slate-50/90 px-3 py-1.5 text-[11px] text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-mono font-semibold text-indigo-600 uppercase">Mermaid</span>
            <div className="inline-flex items-center rounded-lg border border-slate-200/90 bg-white p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => setTab('preview')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                  tab === 'preview' ? 'bg-indigo-50 text-indigo-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>{isZh ? '流程图' : 'Diagram'}</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('code')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                  tab === 'code' ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Code2 className="h-3 w-3" />
                <span>{isZh ? '源码' : 'Code'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1">
            {svg && tab === 'preview' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setFullscreen(true);
                  }}
                  title={isZh ? '放大查看' : 'Zoom fullscreen'}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>{isZh ? '放大' : 'Expand'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => downloadBlobText(svg, `diagram-${Date.now()}.svg`, 'image/svg+xml')}
                  title={isZh ? '导出 SVG' : 'Export SVG'}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
                >
                  <Download className="h-3 w-3" />
                  <span>SVG</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {tab === 'preview' && !isStreaming && svg ? (
          <div className="overflow-x-auto bg-white p-4">
            <div
              className="flex min-w-0 justify-center [&_svg]:h-auto [&_svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: svg }}
            />
          </div>
        ) : (
          <div className="bg-slate-50/70">
            {tab === 'preview' && isStreaming && (
              <div className="flex items-center gap-1.5 border-b border-slate-200/70 bg-indigo-50/60 px-3 py-1 text-[10.5px] text-indigo-700">
                <Sparkles className="h-3 w-3 animate-pulse" />
                <span>{isZh ? '图表生成中，完成后自动渲染...' : 'Generating diagram, will render once complete...'}</span>
              </div>
            )}
            {tab === 'preview' && !isStreaming && error && (
              <div className="border-b border-amber-200 bg-amber-50/80 px-3 py-1.5 text-[10.5px] text-amber-800">
                {isZh ? 'Mermaid 语法渲染失败，已回退显示源码：' : 'Mermaid render fallback: '}
                <span className="font-mono">{error.slice(0, 140)}</span>
              </div>
            )}
            <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed text-slate-800">
              <code>{code}</code>
            </pre>
          </div>
        )}
      </div>

      {fullscreen && svg && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/65 p-5 backdrop-blur-xs"
          onClick={() => setFullscreen(false)}
        >
          <div
            className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
              <span className="font-semibold text-slate-800">
                {isZh ? 'Mermaid 流程图预览' : 'Mermaid Diagram Preview'}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.2).toFixed(2)))}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="w-12 text-center font-mono text-[11px] text-slate-600">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(2)))}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => downloadBlobText(svg, `diagram-${Date.now()}.svg`, 'image/svg+xml')}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{isZh ? '导出 SVG' : 'Export SVG'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-white p-6">
              <div
                style={{ transform: `scale(${zoom})`, transformOrigin: 'top center' }}
                className="flex min-w-0 justify-center transition-transform duration-150 [&_svg]:max-w-none"
                dangerouslySetInnerHTML={{ __html: svg }}
              />
            </div>
          </div>
        </div>
      )}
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
            label: tab === 'preview' ? (isZh ? '查看源码' : 'View Source') : isZh ? '切换预览' : 'Show Preview',
            icon: tab === 'preview' ? <Code2 className="h-3.5 w-3.5 text-slate-500" /> : <Eye className="h-3.5 w-3.5 text-sky-600" />,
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
                  onSelect: () => downloadBlobText(svg, `diagram-${Date.now()}.svg`, 'image/svg+xml')
                }
              ]
            : []),
          ...(selectedTaskId
            ? [
                {
                  id: 'mmd-save-ws',
                  label: isZh ? '保存为工作区文件...' : 'Save to Workspace File...',
                  icon: <Save className="h-3.5 w-3.5 text-emerald-600" />,
                  onSelect: () => void savePreviewToWorkspaceFile(selectedTaskId, 'diagram.mmd', code, isZh)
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
  isZh = true
}: {
  code: string;
  isZh?: boolean;
}) {
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [copied, setCopied] = useState(false);
  const safeSvg = useMemo(() => sanitizeSvgMarkup(code), [code]);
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

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setCtxMenu({ x: e.clientX, y: e.clientY, data: null });
      }}
      className="my-2.5 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs"
    >
      <div className="flex items-center justify-between gap-2 border-b border-slate-200/75 bg-slate-50/90 px-3 py-1.5 text-[11px] text-slate-500">
        <div className="flex items-center gap-2">
          <span className="font-mono font-semibold text-violet-600 uppercase">SVG</span>
          <div className="inline-flex items-center rounded-lg border border-slate-200/90 bg-white p-0.5 text-[10px]">
            <button
              type="button"
              onClick={() => setTab('preview')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                tab === 'preview' ? 'bg-violet-50 text-violet-700' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Eye className="h-3 w-3" />
              <span>{isZh ? '预览' : 'Preview'}</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('code')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                tab === 'code' ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Code2 className="h-3 w-3" />
              <span>{isZh ? '源码' : 'Code'}</span>
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => downloadBlobText(safeSvg, `graphic-${Date.now()}.svg`, 'image/svg+xml')}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
          >
            <Download className="h-3 w-3" />
            <span>SVG</span>
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
            <span>{copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {tab === 'preview' ? (
        <div className="flex items-center justify-center overflow-auto bg-[radial-gradient(#e2e8f0_1px,transparent_1px)] [background-size:14px_14px] p-5">
          <div
            className="flex max-w-full justify-center [&_svg]:max-h-[420px] [&_svg]:max-w-full"
            dangerouslySetInnerHTML={{ __html: safeSvg }}
          />
        </div>
      ) : (
        <pre className="overflow-x-auto bg-slate-50/70 p-3 font-mono text-[12px] leading-relaxed text-slate-800">
          <code>{code}</code>
        </pre>
      )}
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
            id: 'svg-toggle-tab',
            label: tab === 'preview' ? (isZh ? '查看源码' : 'View Source') : isZh ? '切换预览' : 'Show Preview',
            icon: tab === 'preview' ? <Code2 className="h-3.5 w-3.5 text-slate-500" /> : <Eye className="h-3.5 w-3.5 text-sky-600" />,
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
            onSelect: () => downloadBlobText(safeSvg, `graphic-${Date.now()}.svg`, 'image/svg+xml')
          },
          ...(selectedTaskId
            ? [
                {
                  id: 'svg-save-ws',
                  label: isZh ? '保存为工作区文件...' : 'Save to Workspace File...',
                  icon: <Save className="h-3.5 w-3.5 text-emerald-600" />,
                  onSelect: () => void savePreviewToWorkspaceFile(selectedTaskId, 'graphic.svg', code, isZh)
                }
              ]
            : [])
        ]}
      />
    </div>
  );
}

export function HtmlWidgetPreviewBlock({
  code,
  lang = 'html-preview',
  defaultPreview = true,
  isStreaming = false,
  isZh = true
}: {
  code: string;
  lang?: string;
  defaultPreview?: boolean;
  isStreaming?: boolean;
  isZh?: boolean;
}) {
  const widgetId = useId();
  const [tab, setTab] = useState<'preview' | 'code'>(defaultPreview ? 'preview' : 'code');
  const userToggledTabRef = useRef(false);
  const [height, setHeight] = useState<number>(220);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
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

  const srcDoc = useMemo(
    () => buildSandboxedWidgetSrcDoc(code, widgetId),
    [code, widgetId]
  );

  useEffect(() => {
    const onMessage = (evt: MessageEvent) => {
      const data = evt.data as { type?: string; id?: string; height?: number } | null;
      if (data?.type === 'phasor-widget-height' && data.id === widgetId && typeof data.height === 'number') {
        const clamped = Math.max(96, Math.min(760, Math.ceil(data.height) + 8));
        setHeight(clamped);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [widgetId]);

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
        className="my-2.5 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/75 bg-slate-50/90 px-3 py-1.5 text-[11px] text-slate-500">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 font-mono font-semibold text-sky-600 uppercase">
              <Sparkles className="h-3 w-3" />
              {defaultPreview ? (isZh ? '交互预览' : 'Interactive Preview') : lang.toUpperCase()}
            </span>
            <div className="inline-flex items-center rounded-lg border border-slate-200/90 bg-white p-0.5 text-[10px]">
              <button
                type="button"
                onClick={() => {
                  setTab('preview');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                  tab === 'preview' ? 'bg-sky-50 text-sky-700' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Eye className="h-3 w-3" />
                <span>{isZh ? '预览' : 'Preview'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('code');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                  tab === 'code' ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:text-slate-800'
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
                  className="rounded p-1 text-slate-400 transition hover:bg-white hover:text-slate-800"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setFullscreen(true)}
                  title={isZh ? '全屏预览' : 'Fullscreen preview'}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
                >
                  <Maximize2 className="h-3 w-3" />
                  <span>{isZh ? '放大' : 'Expand'}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-white hover:text-slate-800"
            >
              {copied ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {tab === 'preview' && !isStreaming ? (
          <iframe
            key={`${widgetId}-${reloadNonce}`}
            srcDoc={srcDoc}
            sandbox="allow-scripts"
            title="Phasor Interactive Preview"
            style={{ height: `${height}px` }}
            className="block w-full border-0 bg-white transition-[height] duration-150"
          />
        ) : (
          <div className="bg-slate-50/70">
            {tab === 'preview' && isStreaming && (
              <div className="flex items-center gap-1.5 border-b border-slate-200/70 bg-sky-50/60 px-3 py-1 text-[10.5px] text-sky-700">
                <Sparkles className="h-3 w-3 animate-pulse" />
                <span>{isZh ? '交互组件生成中，完成后自动渲染...' : 'Generating interactive preview...'}</span>
              </div>
            )}
            <pre className="overflow-x-auto p-3 font-mono text-[12px] leading-relaxed text-slate-800">
              <code>{code}</code>
            </pre>
          </div>
        )}
      </div>

      {fullscreen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/65 p-5 backdrop-blur-xs"
          onClick={() => setFullscreen(false)}
        >
          <div
            className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs">
              <span className="font-semibold text-slate-800">
                {isZh ? '交互式 UI 预览（沙箱隔离）' : 'Interactive UI Preview (Sandboxed)'}
              </span>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200/70 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <iframe
              srcDoc={srcDoc}
              sandbox="allow-scripts"
              title="Phasor Fullscreen Interactive Preview"
              className="w-full flex-1 border-0 bg-white"
            />
          </div>
        </div>
      )}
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
            label: tab === 'preview' ? (isZh ? '查看 HTML 源码' : 'View HTML Source') : isZh ? '切换交互预览' : 'Show Preview',
            icon: tab === 'preview' ? <Code2 className="h-3.5 w-3.5 text-slate-500" /> : <Eye className="h-3.5 w-3.5 text-sky-600" />,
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
                  onSelect: () => void savePreviewToWorkspaceFile(selectedTaskId, 'preview.html', code, isZh)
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
  onOpenFile,
  isZh = true
}: {
  src: string;
  alt?: string;
  rawPath?: string;
  onOpenFile?: (filePath: string) => void;
  isZh?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const [lightbox, setLightbox] = useState(false);
  const [zoom, setZoom] = useState(1);

  if (failed) {
    return (
      <span className="my-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11.5px] text-slate-600">
        <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
        <span>{alt || rawPath || 'Image'}</span>
      </span>
    );
  }

  return (
    <>
      <figure className="my-2.5 inline-block max-w-full overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="group relative bg-slate-50/60">
          <img
            src={src}
            alt={alt || 'Generated image'}
            onError={() => setFailed(true)}
            onClick={() => {
              setZoom(1);
              setLightbox(true);
            }}
            className="block max-h-[420px] max-w-full cursor-zoom-in object-contain"
          />
          <div className="absolute top-2 right-2 flex items-center gap-1 opacity-0 transition group-hover:opacity-100">
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setLightbox(true);
              }}
              title={isZh ? '放大预览' : 'Zoom'}
              className="rounded-lg bg-slate-900/75 p-1.5 text-white shadow-sm backdrop-blur-xs hover:bg-slate-900"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
            <a
              href={src}
              download={alt || 'image'}
              title={isZh ? '下载图片' : 'Download'}
              className="rounded-lg bg-slate-900/75 p-1.5 text-white shadow-sm backdrop-blur-xs hover:bg-slate-900"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
        {(alt || (rawPath && onOpenFile)) && (
          <figcaption className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-[11px] text-slate-500">
            <span className="truncate">{alt || rawPath}</span>
            {rawPath && onOpenFile && !/^https?:\/\//i.test(rawPath) && (
              <button
                type="button"
                onClick={() => onOpenFile(rawPath)}
                className="shrink-0 text-[10.5px] font-medium text-sky-600 hover:underline"
              >
                {isZh ? '在文件面板查看' : 'Open in Files'}
              </button>
            )}
          </figcaption>
        )}
      </figure>

      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/75 p-5 backdrop-blur-xs"
          onClick={() => setLightbox(false)}
        >
          <div
            className="mx-auto flex h-full w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700/60 bg-slate-900 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 text-xs text-slate-200">
              <span className="truncate font-medium">{alt || rawPath || 'Image Preview'}</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.25, +(z - 0.25).toFixed(2)))}
                  className="rounded-lg bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <span className="w-12 text-center font-mono text-[11px]">{Math.round(zoom * 100)}%</span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}
                  className="rounded-lg bg-slate-800 p-1.5 text-slate-200 hover:bg-slate-700"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <a
                  href={src}
                  download={alt || 'image'}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-100 hover:bg-slate-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{isZh ? '下载' : 'Download'}</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(false)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="flex flex-1 items-center justify-center overflow-auto p-6">
              <img
                src={src}
                alt={alt || 'Zoomed image'}
                style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
                className="max-h-full max-w-full object-contain transition-transform duration-150"
              />
            </div>
          </div>
        </div>
      )}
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
      <video src={src} controls preload="metadata" className="block max-h-[420px] w-full bg-slate-950" />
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
    <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[12px] text-slate-800">{expr}</code>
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
            {parsed.rows.length} {isZh ? '行' : 'rows'} × {parsed.headers.length} {isZh ? '列' : 'cols'}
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
  isZh = true
}: {
  src: string;
  fileName: string;
  onOpenExternal?: () => void;
  isZh?: boolean;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-slate-100">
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
      <iframe
        ref={iframeRef}
        src={src}
        title={fileName}
        className="w-full flex-1 border-0 bg-white"
      />
    </div>
  );
}
