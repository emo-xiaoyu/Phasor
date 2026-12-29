import {
  Check,
  Code2,
  Copy,
  Eye,
  Maximize2,
  Monitor,
  RefreshCw,
  Smartphone,
  Sparkles,
  Tablet,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { LatentMatrixLoader, LatentRevealShock } from '../LatentMatrixLoader';
import {
  FloatingPreviewCapsule,
  InlinePreviewCursorLayer,
  PreviewModalPortal,
  PreviewResizeHandle
} from '../RichMediaBlocks';

interface JsxWidgetPreviewProps {
  code: string;
  lang?: string;
  fillHeight?: boolean;
  isZh?: boolean;
  isStreaming?: boolean;
}

/**
 * Lightweight, 100% offline React-compatible hooks runtime + Tailwind-style utility stylesheet
 * embedded inside a strict `sandbox="allow-scripts"` iframe so JSX/TSX interactive prototypes
 * render instantaneously with zero external CDN requests.
 */
const SANDBOX_REACT_RUNTIME = `
const __PHASOR_REACT__ = (() => {
  const Fragment = Symbol('Fragment');
  let rootComponent = null;
  let rootContainer = null;
  let hookStates = [];
  let hookIndex = 0;
  let pendingEffects = [];
  let effectCleanups = [];

  function createElement(type, props, ...children) {
    const flat = [];
    const pushChild = (c) => {
      if (c === null || c === undefined || typeof c === 'boolean') return;
      if (Array.isArray(c)) {
        for (const item of c) pushChild(item);
      } else {
        flat.push(c);
      }
    };
    for (const c of children) pushChild(c);
    return { type, props: { ...(props || {}), children: flat } };
  }

  function renderVNode(vnode) {
    if (vnode === null || vnode === undefined || typeof vnode === 'boolean') {
      return document.createTextNode('');
    }
    if (typeof vnode === 'string' || typeof vnode === 'number') {
      return document.createTextNode(String(vnode));
    }
    if (Array.isArray(vnode)) {
      const frag = document.createDocumentFragment();
      for (const item of vnode) frag.appendChild(renderVNode(item));
      return frag;
    }
    if (vnode.type === Fragment) {
      const frag = document.createDocumentFragment();
      for (const child of (vnode.props?.children || [])) frag.appendChild(renderVNode(child));
      return frag;
    }
    if (typeof vnode.type === 'function') {
      return renderVNode(vnode.type(vnode.props || {}));
    }
    const isSvg = vnode.type === 'svg' || vnode.type === 'path' || vnode.type === 'circle' || vnode.type === 'rect' || vnode.type === 'line' || vnode.type === 'polygon' || vnode.type === 'polyline' || vnode.type === 'g' || vnode.type === 'defs' || vnode.type === 'linearGradient' || vnode.type === 'stop' || vnode.type === 'text';
    const el = isSvg
      ? document.createElementNS('http://www.w3.org/2000/svg', vnode.type)
      : document.createElement(vnode.type);
    const props = vnode.props || {};
    for (const [k, v] of Object.entries(props)) {
      if (k === 'children' || k === 'key' || v === undefined || v === null) continue;
      if (k === 'ref' && typeof v === 'object') {
        v.current = el;
      } else if (k === 'className') {
        el.setAttribute('class', String(v));
      } else if (k === 'style' && typeof v === 'object') {
        Object.assign(el.style, v);
      } else if (k === 'dangerouslySetInnerHTML' && v && typeof v.__html === 'string') {
        el.innerHTML = v.__html;
      } else if (k.startsWith('on') && typeof v === 'function') {
        const evtName = k.slice(2).toLowerCase();
        el.addEventListener(evtName === 'doubleclick' ? 'dblclick' : evtName, v);
      } else if (k === 'value' && ('value' in el)) {
        el.value = String(v);
      } else if (k === 'checked' && ('checked' in el)) {
        el.checked = Boolean(v);
      } else if (typeof v === 'boolean') {
        if (v) el.setAttribute(k, '');
      } else {
        el.setAttribute(k === 'htmlFor' ? 'for' : k, String(v));
      }
    }
    for (const child of (props.children || [])) {
      el.appendChild(renderVNode(child));
    }
    return el;
  }

  function rerender() {
    if (!rootComponent || !rootContainer) return;
    hookIndex = 0;
    pendingEffects = [];
    const dom = renderVNode(createElement(rootComponent, {}));
    rootContainer.innerHTML = '';
    rootContainer.appendChild(dom);
    for (const eff of pendingEffects) {
      const idx = eff.idx;
      if (typeof effectCleanups[idx] === 'function') {
        try { effectCleanups[idx](); } catch {}
      }
      const cleanup = eff.fn();
      effectCleanups[idx] = typeof cleanup === 'function' ? cleanup : null;
    }
  }

  function useState(initial) {
    const idx = hookIndex++;
    if (!(idx in hookStates)) {
      hookStates[idx] = typeof initial === 'function' ? initial() : initial;
    }
    const setState = (next) => {
      const val = typeof next === 'function' ? next(hookStates[idx]) : next;
      if (!Object.is(val, hookStates[idx])) {
        hookStates[idx] = val;
        rerender();
      }
    };
    return [hookStates[idx], setState];
  }

  function useReducer(reducer, initialArg, init) {
    const [state, setState] = useState(() => (init ? init(initialArg) : initialArg));
    const dispatch = (action) => setState((prev) => reducer(prev, action));
    return [state, dispatch];
  }

  function useRef(initial) {
    const idx = hookIndex++;
    if (!(idx in hookStates)) hookStates[idx] = { current: initial };
    return hookStates[idx];
  }

  function useMemo(factory, deps) {
    const idx = hookIndex++;
    const prev = hookStates[idx];
    const changed = !prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
    if (changed) {
      const value = factory();
      hookStates[idx] = { value, deps };
      return value;
    }
    return prev.value;
  }

  function useCallback(fn, deps) {
    return useMemo(() => fn, deps);
  }

  function useEffect(fn, deps) {
    const idx = hookIndex++;
    const prev = hookStates[idx];
    const changed = !prev || !deps || !prev.deps || deps.some((d, i) => !Object.is(d, prev.deps[i]));
    if (changed) {
      hookStates[idx] = { deps };
      pendingEffects.push({ idx, fn });
    }
  }

  function createContext(defaultValue) {
    const ctx = {
      _val: defaultValue,
      Provider: ({ value, children }) => {
        ctx._val = value;
        return createElement(Fragment, null, ...(Array.isArray(children) ? children : [children]));
      }
    };
    return ctx;
  }

  function useContext(ctx) {
    return ctx ? ctx._val : undefined;
  }

  function mount(Component, container) {
    rootComponent = Component;
    rootContainer = container;
    hookStates = [];
    effectCleanups = [];
    rerender();
  }

  return {
    Fragment,
    createElement,
    useState,
    useReducer,
    useRef,
    useMemo,
    useCallback,
    useEffect,
    createContext,
    useContext,
    mount
  };
})();
const React = __PHASOR_REACT__;
const { Fragment, useState, useReducer, useRef, useMemo, useCallback, useEffect, createContext, useContext } = React;
`;

const BASE_UTILITY_CSS = `
*, *::before, *::after { box-sizing: border-box; }
html { margin: 0; padding: 0; height: auto; background: #ffffff; overflow-x: auto; }
body { margin: 0; padding: 16px; height: auto; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; color: #0f172a; background: #ffffff; line-height: 1.5; -webkit-font-smoothing: antialiased; }
.flex { display: flex; } .inline-flex { display: inline-flex; } .grid { display: grid; } .block { display: block; } .hidden { display: none; }
.flex-col { flex-direction: column; } .flex-wrap { flex-wrap: wrap; } .items-center { align-items: center; } .justify-between { justify-content: space-between; } .justify-center { justify-content: center; }
.grid-cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .grid-cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.gap-1 { gap: 4px; } .gap-2 { gap: 8px; } .gap-3 { gap: 12px; } .gap-4 { gap: 16px; }
.p-2 { padding: 8px; } .p-3 { padding: 12px; } .p-4 { padding: 16px; } .p-5 { padding: 20px; } .p-6 { padding: 24px; }
.px-2 { padding-left: 8px; padding-right: 8px; } .px-3 { padding-left: 12px; padding-right: 12px; } .px-4 { padding-left: 16px; padding-right: 16px; }
.py-1 { padding-top: 4px; padding-bottom: 4px; } .py-1\\.5 { padding-top: 6px; padding-bottom: 6px; } .py-2 { padding-top: 8px; padding-bottom: 8px; }
.mt-1 { margin-top: 4px; } .mt-2 { margin-top: 8px; } .mt-3 { margin-top: 12px; } .mt-4 { margin-top: 16px; } .mb-2 { margin-bottom: 8px; } .mb-3 { margin-bottom: 12px; }
.w-full { width: 100%; } .max-w-md { max-width: 28rem; } .max-w-lg { max-width: 32rem; } .mx-auto { margin-left: auto; margin-right: auto; }
.rounded { border-radius: 4px; } .rounded-md { border-radius: 6px; } .rounded-lg { border-radius: 8px; } .rounded-xl { border-radius: 12px; } .rounded-2xl { border-radius: 16px; } .rounded-full { border-radius: 9999px; }
.border { border: 1px solid #e2e8f0; } .border-slate-200 { border-color: #e2e8f0; } .border-sky-200 { border-color: #bae6fd; }
.bg-white { background-color: #ffffff; } .bg-slate-50 { background-color: #f8fafc; } .bg-slate-100 { background-color: #f1f5f9; } .bg-slate-900 { background-color: #0f172a; }
.bg-sky-50 { background-color: #f0f9ff; } .bg-sky-500 { background-color: #0ea5e9; } .bg-sky-600 { background-color: #0284c7; }
.bg-indigo-50 { background-color: #eef2ff; } .bg-indigo-600 { background-color: #4f46e5; }
.bg-emerald-50 { background-color: #ecfdf5; } .bg-emerald-500 { background-color: #10b981; } .bg-emerald-600 { background-color: #059669; }
.bg-rose-50 { background-color: #fff1f2; } .bg-rose-500 { background-color: #f43f5e; } .bg-amber-50 { background-color: #fffbeb; }
.text-white { color: #ffffff; } .text-slate-400 { color: #94a3b8; } .text-slate-500 { color: #64748b; } .text-slate-600 { color: #475569; } .text-slate-700 { color: #334155; } .text-slate-900 { color: #0f172a; }
.text-sky-600 { color: #0284c7; } .text-sky-700 { color: #0369a1; } .text-indigo-600 { color: #4f46e5; } .text-emerald-600 { color: #059669; } .text-rose-600 { color: #e11d48; }
.text-xs { font-size: 12px; } .text-sm { font-size: 14px; } .text-base { font-size: 16px; } .text-lg { font-size: 18px; } .text-xl { font-size: 20px; } .text-2xl { font-size: 24px; }
.font-medium { font-weight: 500; } .font-semibold { font-weight: 600; } .font-bold { font-weight: 700; } .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.shadow { box-shadow: 0 1px 3px rgba(15,23,42,.1); } .shadow-sm { box-shadow: 0 1px 2px rgba(15,23,42,.06); } .shadow-md { box-shadow: 0 4px 12px rgba(15,23,42,.08); }
.cursor-pointer { cursor: pointer; } .transition { transition: all 150ms ease; }
button { cursor: pointer; font-family: inherit; }
`;

function prepareJsxSource(rawCode: string): string {
  // Strip ESM imports (React hooks are pre-injected in sandbox scope)
  let cleaned = rawCode
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
    .replace(/^\s*import\s+['"][^'"]+['"];?\s*$/gm, '');

  // Rewrite `export default function Name` or `export default () => ...` into `const __PhasorDefaultExport__ = ...`
  let hasDefaultExport = false;
  cleaned = cleaned.replace(
    /export\s+default\s+function\s+([A-Za-z0-9_$]+)?/m,
    (_m, name?: string) => {
      hasDefaultExport = true;
      return `const __PhasorDefaultExport__ = function ${name || 'App'}`;
    }
  );
  if (!hasDefaultExport) {
    cleaned = cleaned.replace(/export\s+default\s+/m, () => {
      hasDefaultExport = true;
      return 'const __PhasorDefaultExport__ = ';
    });
  }
  cleaned = cleaned.replace(/^\s*export\s+(?=(?:const|let|var|function|class)\b)/gm, '');

  const fallbackProbe = `
const __PhasorResolvedComponent__ =
  typeof __PhasorDefaultExport__ !== 'undefined'
    ? __PhasorDefaultExport__
    : typeof App !== 'undefined'
      ? App
      : typeof Preview !== 'undefined'
        ? Preview
        : typeof Demo !== 'undefined'
          ? Demo
          : null;
if (typeof __PhasorResolvedComponent__ === 'function') {
  __PHASOR_REACT__.mount(__PhasorResolvedComponent__, document.getElementById('root'));
} else if (__PhasorResolvedComponent__) {
  __PHASOR_REACT__.mount(() => __PhasorResolvedComponent__, document.getElementById('root'));
} else {
  document.getElementById('root').innerHTML = '<div style="color:#64748b;font-size:12px;">Export a default React component (or name it App / Preview / Demo) to render inline.</div>';
}
`;
  return `${cleaned}\n${fallbackProbe}`;
}

export function JsxWidgetPreview({
  code,
  lang = 'tsx',
  fillHeight = false,
  isZh = true,
  isStreaming = false
}: JsxWidgetPreviewProps) {
  const widgetId = useId();
  const [tab, setTab] = useState<'preview' | 'code'>('preview');
  const [inlineDoc, setInlineDoc] = useState<string>('');
  const [fullscreenDoc, setFullscreenDoc] = useState<string>('');
  const [compileError, setCompileError] = useState<string | null>(null);
  const [height, setHeight] = useState<number>(260);
  const [manualHeight, setManualHeight] = useState<number | null>(null);
  const [isDraggingHeight, setIsDraggingHeight] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [copied, setCopied] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [modalViewport, setModalViewport] = useState<'auto' | 'desktop' | 'tablet' | 'mobile'>(
    'auto'
  );
  const [modalZoom, setModalZoom] = useState(1);
  const [modalTab, setModalTab] = useState<'preview' | 'code'>('preview');

  useEffect(() => {
    if (isStreaming) return;
    let cancelled = false;
    const compile = async () => {
      try {
        const { transform } = await import('sucrase');
        const prepared = prepareJsxSource(code);
        const result = transform(prepared, {
          transforms: ['typescript', 'jsx'],
          jsxPragma: 'React.createElement',
          jsxFragmentPragma: 'React.Fragment',
          production: true
        });
        const safeCode = result.code.replace(/<\/script>/gi, '<\\/script>');
        const buildDoc = (withHeightReporter: boolean) => `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>${BASE_UTILITY_CSS}
html, body { scrollbar-width: thin; scrollbar-color: rgba(148,163,184,0.38) transparent; }
::-webkit-scrollbar { width: 6px; height: 6px; }
::-webkit-scrollbar-track { background: transparent; }
::-webkit-scrollbar-thumb { background: rgba(148,163,184,0.36); border-radius: 999px; }
::-webkit-scrollbar-thumb:hover { background: rgba(100,116,139,0.56); }
</style>
</head>
<body>
<div id="root"></div>
<script>
${SANDBOX_REACT_RUNTIME}
try {
${safeCode}
} catch (err) {
  document.getElementById('root').innerHTML =
    '<pre style="color:#be123c;background:#fff1f2;border:1px solid #fecdd3;border-radius:10px;padding:12px;font-size:11.5px;white-space:pre-wrap;">' +
    String(err && err.stack ? err.stack : err) + '</pre>';
}
${
  withHeightReporter
    ? `(function(){
  var id = ${JSON.stringify(widgetId)};
  var lastH = 0;
  var count = 0;
  var rafId = 0;
  function report(){
    rafId = 0;
    if (count > 40) return;
    var root = document.getElementById('root');
    if (!root) return;
    var rect = root.getBoundingClientRect();
    var cs = window.getComputedStyle(document.body);
    var pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    var h = Math.ceil(rect.height + pad + 10);
    if (h > 0 && Math.abs(h - lastH) > 2) {
      lastH = h;
      count += 1;
      try { parent.postMessage({ type: 'phasor-widget-height', id: id, height: h }, '*'); } catch {}
    }
  }
  function schedule(){ if (!rafId) rafId = requestAnimationFrame(report); }
  window.addEventListener('load', function(){ schedule(); setTimeout(report, 120); setTimeout(report, 360); });
  if (typeof ResizeObserver !== 'undefined') {
    var rootEl = document.getElementById('root');
    if (rootEl) new ResizeObserver(schedule).observe(rootEl);
  }
  if (typeof MutationObserver !== 'undefined') {
    var rootEl2 = document.getElementById('root');
    if (rootEl2) new MutationObserver(function(){ count = 0; schedule(); }).observe(rootEl2, { childList: true, subtree: true, attributes: true });
  }
  setTimeout(report, 60);
})();`
    : ''
}
</script>
</body>
</html>`;
        if (!cancelled) {
          setInlineDoc(buildDoc(!fillHeight));
          setFullscreenDoc(buildDoc(false));
          setCompileError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setCompileError(err instanceof Error ? err.message : String(err));
        }
      }
    };
    void compile();
    return () => {
      cancelled = true;
    };
  }, [code, isStreaming, widgetId, fillHeight]);

  useEffect(() => {
    if (fillHeight) return;
    const onMsg = (ev: MessageEvent) => {
      const d = ev.data as { type?: string; id?: string; height?: number } | null;
      if (d?.type === 'phasor-widget-height' && d.id === widgetId && typeof d.height === 'number') {
        const clamped = Math.max(120, Math.min(680, Math.ceil(d.height)));
        setHeight((prev) => (Math.abs(prev - clamped) > 2 ? clamped : prev));
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [widgetId, fillHeight]);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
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
        className={
          fillHeight
            ? 'flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-white'
            : 'group/preview relative my-2.5 overflow-hidden rounded-2xl border border-[#E6E9EF] bg-white shadow-[0_2px_10px_-4px_rgba(15,23,42,0.05)]'
        }
      >
        {fillHeight ? (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-white px-3 py-1.5">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-semibold text-slate-600 uppercase">
                {lang.toUpperCase()} {isZh ? '组件预览' : 'React Preview'}
              </span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px]">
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
                <>
                  <button
                    type="button"
                    onClick={() => setNonce((n) => n + 1)}
                    title={isZh ? '重新运行组件' : 'Reload Component'}
                    className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setModalViewport('auto');
                      setModalZoom(1);
                      setModalTab('preview');
                      setExpanded(true);
                    }}
                    title={isZh ? '放大预览' : 'Expand Preview'}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                  >
                    <Maximize2 className="h-3 w-3" />
                    <span>{isZh ? '放大' : 'Expand'}</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleCopy}
                title={isZh ? '复制源码' : 'Copy Code'}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        ) : (
          <FloatingPreviewCapsule
            alwaysVisible={tab === 'code' || isStreaming || Boolean(compileError)}
          >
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
            {tab === 'preview' && !isStreaming && !compileError && (
              <>
                <button
                  type="button"
                  onClick={() => setNonce((n) => n + 1)}
                  title={isZh ? '重新运行组件' : 'Reload Component'}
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
                    setExpanded(true);
                  }}
                  title={isZh ? '放大预览' : 'Expand Preview'}
                  className="inline-flex items-center rounded-full p-1 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  <Maximize2 className="h-3 w-3" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleCopy}
              title={copied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制源码' : 'Copy Code'}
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

        {tab === 'code' ? (
          <pre
            className={`overflow-auto bg-slate-50/40 p-3 font-mono text-[11.5px] leading-5 text-slate-700 ${
              fillHeight ? 'min-h-0 flex-1' : 'max-h-[420px] pt-10'
            }`}
          >
            {code}
          </pre>
        ) : compileError ? (
          <div className="p-3 pt-10 text-xs text-rose-700">
            <div className="font-semibold">
              {isZh ? 'JSX/TSX 编译错误' : 'JSX/TSX Compile Error'}
            </div>
            <pre className="mt-1 overflow-auto rounded-lg bg-rose-50 p-2 font-mono text-[11px]">
              {compileError}
            </pre>
          </div>
        ) : isStreaming || !inlineDoc ? (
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
          </div>
        ) : (
          <div
            className={
              fillHeight
                ? 'phasor-latent-reveal relative flex min-h-0 flex-1 flex-col overflow-hidden'
                : 'phasor-latent-reveal relative overflow-hidden'
            }
          >
            <iframe
              key={`${widgetId}-${nonce}`}
              title="Phasor JSX Component Preview"
              srcDoc={inlineDoc}
              sandbox="allow-scripts"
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
          </div>
        )}
        <InlinePreviewCursorLayer isStreaming={isStreaming} code={code} />
      </div>

      <PreviewModalPortal
        open={expanded}
        onClose={() => setExpanded(false)}
        title={
          <>
            <Sparkles className="h-3.5 w-3.5 text-sky-600" />
            <span>
              {lang.toUpperCase()} {isZh ? '组件全屏预览' : 'Component Fullscreen Preview'}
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
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setModalZoom(1)}
                  className="w-11 rounded-lg border border-slate-200 bg-white py-1 text-center font-mono text-[11px] text-slate-700 transition hover:bg-slate-100"
                >
                  {Math.round(modalZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => setModalZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setNonce((n) => n + 1)}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 transition hover:bg-slate-100"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
              </>
            )}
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
                key={`${widgetId}-full-${nonce}`}
                title="Phasor JSX Fullscreen Preview"
                srcDoc={fullscreenDoc}
                sandbox="allow-scripts"
                className="h-full w-full flex-1 border-0 bg-white"
              />
            </div>
          </div>
        )}
      </PreviewModalPortal>
    </>
  );
}
