import type { CanvasAccent } from '@phasor/protocol';
import { NodeResizer, type Node, type NodeProps } from '@xyflow/react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  FileCode2,
  FileDiff,
  Globe,
  Loader2,
  Maximize2,
  Pin,
  Radio,
  Send,
  RefreshCw,
  StickyNote,
  X
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, openExternalBrowserUrl } from '../api';
import { useI18n } from '../i18n';
import { getContainedTaskIdsInSection } from '../lib/canvas-geometry';
import { parseUnifiedDiffFiles } from '../lib/diff-utils';
import { usePhasorStore } from '../store';
import {
  HtmlWidgetPreviewBlock,
  MermaidDiagramBlock,
  SvgPreviewBlock
} from './RichMediaBlocks';

const WIDGET_ACCENTS: Record<
  CanvasAccent,
  { bg: string; header: string; border: string; dot: string; frameBg: string }
> = {
  slate: {
    bg: 'bg-slate-50/95',
    header: 'bg-slate-100/90',
    border: 'border-slate-300/90',
    dot: 'bg-slate-400',
    frameBg: 'bg-slate-100/35'
  },
  violet: {
    bg: 'bg-violet-50/95',
    header: 'bg-violet-100/80',
    border: 'border-violet-300/80',
    dot: 'bg-violet-500',
    frameBg: 'bg-violet-50/40'
  },
  sage: {
    bg: 'bg-emerald-50/95',
    header: 'bg-emerald-100/75',
    border: 'border-emerald-300/80',
    dot: 'bg-emerald-500',
    frameBg: 'bg-emerald-50/40'
  },
  sky: {
    bg: 'bg-sky-50/95',
    header: 'bg-sky-100/80',
    border: 'border-sky-300/80',
    dot: 'bg-sky-500',
    frameBg: 'bg-sky-50/40'
  },
  amber: {
    bg: 'bg-amber-50/95',
    header: 'bg-amber-100/85',
    border: 'border-amber-300/85',
    dot: 'bg-amber-500',
    frameBg: 'bg-amber-50/40'
  },
  rose: {
    bg: 'bg-rose-50/95',
    header: 'bg-rose-100/80',
    border: 'border-rose-300/80',
    dot: 'bg-rose-500',
    frameBg: 'bg-rose-50/40'
  }
};

const ACCENT_CYCLE: CanvasAccent[] = ['amber', 'sky', 'violet', 'sage', 'rose', 'slate'];

export interface CanvasWidgetNodeData extends Record<string, unknown> {
  widgetId: string;
}

export function StickyNoteNode({ data }: NodeProps<Node<CanvasWidgetNodeData>>) {
  const {
    canvasWidgets,
    selectedTaskId,
    updateCanvasWidget,
    removeCanvasWidget,
    insertTextIntoComposer
  } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const widget = canvasWidgets.find((w) => w.id === data.widgetId);
  const [editingTitle, setEditingTitle] = useState(false);

  if (!widget) return null;
  const palette = WIDGET_ACCENTS[widget.accent] ?? WIDGET_ACCENTS.amber;

  const cycleAccent = () => {
    const idx = ACCENT_CYCLE.indexOf(widget.accent);
    const next = ACCENT_CYCLE[(idx + 1) % ACCENT_CYCLE.length] ?? 'amber';
    updateCanvasWidget(widget.id, { accent: next });
  };

  return (
    <div
      className={`group relative flex h-full w-full flex-col rounded-2xl border shadow-[0_12px_28px_-12px_rgba(15,23,42,0.16)] ${palette.bg} ${palette.border}`}
    >
      <NodeResizer
        minWidth={220}
        minHeight={160}
        maxWidth={720}
        maxHeight={720}
        isVisible
        lineClassName="phasor-resizer-line"
        handleClassName="phasor-resizer-handle"
        onResizeEnd={(_, p) =>
          updateCanvasWidget(widget.id, {
            x: Math.round(p.x),
            y: Math.round(p.y),
            width: Math.round(p.width),
            height: Math.round(p.height)
          })
        }
      />
      <div
        className={`phasor-canvas-drag-handle flex h-9 shrink-0 cursor-grab items-center justify-between gap-2 rounded-t-2xl border-b border-black/5 px-3 active:cursor-grabbing ${palette.header}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <StickyNote className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          {editingTitle ? (
            <input
              autoFocus
              value={widget.title}
              onChange={(e) => updateCanvasWidget(widget.id, { title: e.target.value })}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false);
              }}
              className="nodrag min-w-0 flex-1 rounded border border-sky-300 bg-white px-1.5 py-0.5 text-[11.5px] font-semibold text-slate-900 outline-none"
            />
          ) : (
            <span
              onDoubleClick={() => setEditingTitle(true)}
              className="truncate text-[12px] font-semibold text-slate-800"
            >
              {widget.title}
            </span>
          )}
        </div>
        <div className="nodrag flex shrink-0 items-center gap-1">
          <button
            type="button"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData('application/phasor-sticky-text', widget.content ?? '');
              e.dataTransfer.setData('text/plain', widget.content ?? '');
            }}
            onClick={() => {
              if (selectedTaskId && widget.content?.trim()) {
                insertTextIntoComposer(selectedTaskId, widget.content.trim());
              }
            }}
            title={
              isZh
                ? '点击或拖拽到窗口，将便签转为 Prompt 发送'
                : 'Click or drag onto a window to send note as Prompt'
            }
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/80 hover:text-sky-600"
          >
            <Send className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={cycleAccent}
            title={isZh ? '切换便签颜色' : 'Cycle note color'}
            className="flex h-5 w-5 items-center justify-center rounded-md hover:bg-white/70"
          >
            <span className={`h-2.5 w-2.5 rounded-full ${palette.dot}`} />
          </button>
          <button
            type="button"
            onClick={() => removeCanvasWidget(widget.id)}
            title={isZh ? '删除便签' : 'Delete note'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <textarea
        value={widget.content ?? ''}
        onChange={(e) => updateCanvasWidget(widget.id, { content: e.target.value })}
        placeholder={isZh ? '输入需求说明、验收清单或架构备忘...' : 'Write notes, acceptance checklist, or architecture ideas...'}
        className="nodrag nowheel min-h-0 flex-1 resize-none rounded-b-2xl bg-transparent p-3 text-[12px] leading-relaxed text-slate-800 outline-none placeholder:text-slate-400"
      />
    </div>
  );
}

export function PinnedPreviewNode({ data }: NodeProps<Node<CanvasWidgetNodeData>>) {
  const { canvasWidgets, updateCanvasWidget, removeCanvasWidget } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const widget = canvasWidgets.find((w) => w.id === data.widgetId);
  const [copied, setCopied] = useState(false);

  if (!widget) return null;
  const palette = WIDGET_ACCENTS[widget.accent] ?? WIDGET_ACCENTS.violet;

  return (
    <div
      className={`group relative flex h-full w-full flex-col rounded-2xl border bg-white shadow-[0_14px_34px_-12px_rgba(15,23,42,0.16)] ${palette.border}`}
    >
      <NodeResizer
        minWidth={320}
        minHeight={240}
        maxWidth={1280}
        maxHeight={960}
        isVisible
        lineClassName="phasor-resizer-line"
        handleClassName="phasor-resizer-handle"
        onResizeEnd={(_, p) =>
          updateCanvasWidget(widget.id, {
            x: Math.round(p.x),
            y: Math.round(p.y),
            width: Math.round(p.width),
            height: Math.round(p.height)
          })
        }
      />
      <div
        className={`phasor-canvas-drag-handle flex h-10 shrink-0 cursor-grab items-center justify-between gap-2 rounded-t-2xl border-b border-slate-200/80 px-3 active:cursor-grabbing ${palette.header}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Pin className="h-3.5 w-3.5 shrink-0 text-violet-600" />
          <span className="truncate text-[12px] font-semibold text-slate-900">{widget.title}</span>
          <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-violet-700 uppercase">
            {widget.previewLang ?? 'html'}
          </span>
        </div>
        <div className="nodrag flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(widget.content ?? '');
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            }}
            title={isZh ? '复制源码' : 'Copy source'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-white/80 hover:text-slate-900"
          >
            <Copy className={`h-3.5 w-3.5 ${copied ? 'text-emerald-600' : ''}`} />
          </button>
          <button
            type="button"
            onClick={() =>
              updateCanvasWidget(widget.id, {
                width: widget.width > 760 ? 560 : 880,
                height: widget.height > 620 ? 440 : 680
              })
            }
            title={isZh ? '切换尺寸' : 'Toggle size'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-white/80 hover:text-slate-900"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => removeCanvasWidget(widget.id)}
            title={isZh ? '移除预览卡片' : 'Remove preview card'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="nodrag nowheel min-h-0 flex-1 overflow-auto rounded-b-2xl bg-white p-2">
        {widget.previewLang === 'svg' ? (
          <SvgPreviewBlock code={widget.content ?? ''} isZh={isZh} />
        ) : widget.previewLang === 'mermaid' ? (
          <MermaidDiagramBlock code={widget.content ?? ''} isZh={isZh} />
        ) : (
          <HtmlWidgetPreviewBlock
            code={widget.content ?? ''}
            lang="html"
            defaultPreview
            isZh={isZh}
          />
        )}
      </div>
    </div>
  );
}

export function SectionFrameNode({ data }: NodeProps<Node<CanvasWidgetNodeData>>) {
  const {
    canvasWidgets,
    canvasItems,
    updateCanvasWidget,
    removeCanvasWidget,
    setCanvasBroadcastTasks,
    setCanvasBroadcastOpen
  } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const widget = canvasWidgets.find((w) => w.id === data.widgetId);
  const [editingTitle, setEditingTitle] = useState(false);

  if (!widget) return null;
  const palette = WIDGET_ACCENTS[widget.accent] ?? WIDGET_ACCENTS.sky;
  const containedIds = getContainedTaskIdsInSection(widget, canvasItems);

  const cycleAccent = () => {
    const idx = ACCENT_CYCLE.indexOf(widget.accent);
    const next = ACCENT_CYCLE[(idx + 1) % ACCENT_CYCLE.length] ?? 'sky';
    updateCanvasWidget(widget.id, { accent: next });
  };

  return (
    <div
      className={`relative flex h-full w-full flex-col rounded-3xl border-2 border-dashed transition-colors ${palette.frameBg} ${palette.border}`}
    >
      <NodeResizer
        minWidth={360}
        minHeight={widget.collapsed ? 48 : 260}
        maxWidth={3200}
        maxHeight={2400}
        isVisible
        lineClassName="phasor-resizer-line"
        handleClassName="phasor-resizer-handle"
        onResizeEnd={(_, p) =>
          updateCanvasWidget(widget.id, {
            x: Math.round(p.x),
            y: Math.round(p.y),
            width: Math.round(p.width),
            height: widget.collapsed ? widget.height : Math.round(p.height)
          })
        }
      />

      <div
        className={`phasor-canvas-drag-handle flex h-10 shrink-0 cursor-grab items-center justify-between gap-2 px-4 active:cursor-grabbing ${
          widget.collapsed ? 'rounded-3xl' : 'rounded-t-3xl border-b border-black/5'
        } ${palette.header}`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${palette.dot}`} />
          {editingTitle ? (
            <input
              autoFocus
              value={widget.title}
              onChange={(e) => updateCanvasWidget(widget.id, { title: e.target.value })}
              onBlur={() => setEditingTitle(false)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') setEditingTitle(false);
              }}
              className="nodrag rounded border border-sky-300 bg-white px-2 py-0.5 text-xs font-bold text-slate-900 outline-none"
            />
          ) : (
            <span
              onDoubleClick={() => setEditingTitle(true)}
              className="truncate text-xs font-bold tracking-tight text-slate-800"
            >
              {widget.title}
            </span>
          )}
          <span className="rounded-full bg-white/80 px-2 py-0 text-[10px] font-semibold text-slate-500">
            {containedIds.length} {isZh ? '个窗口' : containedIds.length === 1 ? 'win' : 'wins'}
          </span>
        </div>

        <div className="nodrag flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={containedIds.length === 0}
            onClick={() => {
              setCanvasBroadcastTasks(containedIds);
              setCanvasBroadcastOpen(true);
            }}
            title={isZh ? '向分组内全部窗口广播指令' : 'Broadcast to all windows in group'}
            className="inline-flex items-center gap-1 rounded-lg bg-white/85 px-2 py-0.5 text-[10.5px] font-medium text-sky-700 ring-1 ring-sky-200/80 transition hover:bg-sky-50 disabled:opacity-40"
          >
            <Radio className="h-3 w-3" />
            <span>{isZh ? '组内广播' : 'Broadcast'}</span>
          </button>
          <button
            type="button"
            onClick={cycleAccent}
            title={isZh ? '切换分组颜色' : 'Cycle color'}
            className="flex h-6 w-6 items-center justify-center rounded-md hover:bg-white/75"
          >
            <span className={`h-2.5 w-2.5 rounded-full ${palette.dot}`} />
          </button>
          <button
            type="button"
            onClick={() => updateCanvasWidget(widget.id, { collapsed: !widget.collapsed })}
            title={widget.collapsed ? (isZh ? '展开分组框' : 'Expand frame') : isZh ? '折叠为胶囊' : 'Collapse frame'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-white/75"
          >
            {widget.collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => removeCanvasWidget(widget.id)}
            title={isZh ? '删除分组框（保留内部窗口）' : 'Remove frame (keeps windows)'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function FileDiffWidgetNode({ data }: NodeProps<Node<CanvasWidgetNodeData>>) {
  const {
    canvasWidgets,
    updateCanvasWidget,
    removeCanvasWidget,
    selectedTaskId,
    insertTextIntoComposer,
    openFileInInspector,
    setViewMode
  } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const widget = canvasWidgets.find((w) => w.id === data.widgetId);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);

  const taskId = widget?.sourceTaskId ?? selectedTaskId;
  const filePath = widget?.filePath ?? '';
  const isDiff = Boolean(widget?.diffMode);

  const loadContent = useCallback(async () => {
    if (!taskId || !filePath) return;
    setLoading(true);
    setError(null);
    try {
      if (isDiff) {
        const diffRes = await api.getDiff(taskId);
        const files = parseUnifiedDiffFiles(diffRes.diff || '');
        const norm = filePath.replace(/\\/g, '/').replace(/^\.\//, '');
        const matched = files.find(
          (f) => f.filePath.replace(/\\/g, '/').replace(/^\.\//, '') === norm
        );
        const joinedPatch = matched
          ? matched.hunks.map((h) => h.rawPatch).join('\n')
          : '';
        setText(joinedPatch || diffRes.diff || '');
      } else {
        const res = await api.readArtifact(taskId, filePath);
        setText(res.content || '');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [taskId, filePath, isDiff]);

  useEffect(() => {
    void loadContent();
  }, [loadContent]);

  if (!widget) return null;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-emerald-200/90 bg-white shadow-[0_14px_34px_-12px_rgba(16,185,129,0.2)]">
      <NodeResizer
        minWidth={360}
        minHeight={240}
        lineClassName="!border-emerald-400/50"
        handleClassName="!h-2.5 !w-2.5 !rounded-full !border-2 !border-white !bg-emerald-500"
        onResizeEnd={(_, params) => {
          updateCanvasWidget(widget.id, {
            x: Math.round(params.x),
            y: Math.round(params.y),
            width: Math.round(params.width),
            height: Math.round(params.height)
          });
        }}
      />

      <div className="phasor-canvas-drag-handle flex h-10 shrink-0 cursor-grab items-center justify-between gap-2 border-b border-emerald-200/70 bg-emerald-50/75 px-3 active:cursor-grabbing">
        <div className="flex min-w-0 items-center gap-1.5">
          {isDiff ? (
            <FileDiff className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : (
            <FileCode2 className="h-3.5 w-3.5 shrink-0 text-sky-600" />
          )}
          <span className="truncate font-mono text-[11.5px] font-semibold text-slate-800" title={filePath}>
            {filePath || widget.title}
          </span>
        </div>
        <div className="nodrag flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => updateCanvasWidget(widget.id, { diffMode: !isDiff })}
            className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 hover:border-emerald-300 hover:text-emerald-700"
          >
            {isDiff ? (isZh ? '源码' : 'Source') : 'Diff'}
          </button>
          <button
            type="button"
            onClick={() => void loadContent()}
            title={isZh ? '刷新内容' : 'Refresh'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-white/80 hover:text-slate-800"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          </button>
          {selectedTaskId && filePath && (
            <button
              type="button"
              onClick={() => insertTextIntoComposer(selectedTaskId, `@${filePath} `)}
              title={isZh ? '引用到当前选中窗口' : 'Reference in selected window'}
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-white/80 hover:text-sky-600"
            >
              <Send className="h-3 w-3" />
            </button>
          )}
          {taskId && filePath && (
            <button
              type="button"
              onClick={() => {
                setViewMode('chat');
                void openFileInInspector(taskId, filePath, { preferDiff: isDiff });
              }}
              title={isZh ? '在文件面板打开' : 'Open in Files pane'}
              className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-white/80 hover:text-emerald-700"
            >
              <Maximize2 className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => removeCanvasWidget(widget.id)}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="nodrag nowheel min-h-0 flex-1 overflow-auto bg-[#FAFBFD] font-mono text-[11px] leading-relaxed">
        {loading && !text ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{isZh ? '加载中...' : 'Loading...'}</span>
          </div>
        ) : error ? (
          <div className="p-3 text-xs text-rose-600">{error}</div>
        ) : !text ? (
          <div className="py-10 text-center text-xs text-slate-400">
            {isDiff ? (isZh ? '该文件暂无未提交 Diff' : 'No uncommitted diff for this file') : isZh ? '空文件' : 'Empty file'}
          </div>
        ) : isDiff ? (
          <div className="py-1">
            {text.split(/\r?\n/).map((line, idx) => {
              let cls = 'text-slate-700';
              if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('diff ')) {
                cls = 'bg-slate-100 font-semibold text-slate-600';
              } else if (line.startsWith('@@')) {
                cls = 'bg-sky-50 text-sky-700';
              } else if (line.startsWith('+')) {
                cls = 'bg-emerald-50 text-emerald-800';
              } else if (line.startsWith('-')) {
                cls = 'bg-rose-50 text-rose-800';
              }
              return (
                <div key={idx} className={`whitespace-pre px-3 py-0.5 ${cls}`}>
                  {line || ' '}
                </div>
              );
            })}
          </div>
        ) : (
          <pre className="whitespace-pre p-3 text-slate-800">{text.slice(0, 60_000)}</pre>
        )}
      </div>
    </div>
  );
}

export function BrowserWidgetNode({ data }: NodeProps<Node<CanvasWidgetNodeData>>) {
  const { canvasWidgets, updateCanvasWidget, removeCanvasWidget } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const widget = canvasWidgets.find((w) => w.id === data.widgetId);
  const [urlDraft, setUrlDraft] = useState(widget?.url || 'http://localhost:5173');
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (widget?.url) setUrlDraft(widget.url);
  }, [widget?.url]);

  if (!widget) return null;

  const activeUrl = widget.url || 'http://localhost:5173';

  const handleNavigate = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = urlDraft.trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    updateCanvasWidget(widget.id, { url: normalized, title: normalized });
    setNonce((n) => n + 1);
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden rounded-2xl border border-sky-200/90 bg-white shadow-[0_14px_34px_-12px_rgba(14,165,233,0.2)]">
      <NodeResizer
        minWidth={380}
        minHeight={280}
        lineClassName="!border-sky-400/50"
        handleClassName="!h-2.5 !w-2.5 !rounded-full !border-2 !border-white !bg-sky-500"
        onResizeEnd={(_, params) => {
          updateCanvasWidget(widget.id, {
            x: Math.round(params.x),
            y: Math.round(params.y),
            width: Math.round(params.width),
            height: Math.round(params.height)
          });
        }}
      />

      <div className="phasor-canvas-drag-handle flex h-10 shrink-0 cursor-grab items-center justify-between gap-2 border-b border-sky-200/70 bg-sky-50/75 px-2.5 active:cursor-grabbing">
        <Globe className="h-3.5 w-3.5 shrink-0 text-sky-600" />
        <form onSubmit={handleNavigate} className="nodrag flex min-w-0 flex-1 items-center gap-1">
          <input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="http://localhost:5173"
            className="w-full min-w-0 rounded-md border border-sky-200/80 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-700 outline-none focus:border-sky-400"
          />
        </form>
        <div className="nodrag flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setNonce((n) => n + 1)}
            title={isZh ? '刷新页面' : 'Reload'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-white/80 hover:text-slate-800"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => void openExternalBrowserUrl(activeUrl)}
            title={isZh ? '在外部浏览器打开' : 'Open in external browser'}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-white/80 hover:text-sky-700"
          >
            <ExternalLink className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => removeCanvasWidget(widget.id)}
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-400 hover:bg-rose-50 hover:text-rose-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="nodrag nowheel min-h-0 flex-1 bg-white">
        <iframe
          key={`${activeUrl}-${nonce}`}
          src={activeUrl}
          title={widget.title || 'Canvas Browser Preview'}
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          className="h-full w-full border-0 bg-white"
        />
      </div>
    </div>
  );
}
