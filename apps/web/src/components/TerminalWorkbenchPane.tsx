import type { Task } from '@phasor/protocol';
import { FitAddon } from '@xterm/addon-fit';
import { Terminal as XTerm } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { Plus, RotateCcw, Terminal as TerminalIcon, Trash2, X } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { getTerminalWsUrl } from '../api';
import { useI18n } from '../i18n';

interface TermTab {
  id: string;
  label: string;
}

interface TerminalInstanceHandle {
  sendInput: (data: string) => void;
  clear: () => void;
  restart: () => void;
  closeSession: () => void;
  fit: () => void;
  focus: () => void;
}

const PORCELAIN_XTERM_THEME = {
  background: '#FAFBFD',
  foreground: '#1E293B',
  cursor: '#0284C7',
  cursorAccent: '#FFFFFF',
  selectionBackground: '#BAE6FD',
  selectionForeground: '#0F172A',
  black: '#1E293B',
  red: '#DC2626',
  green: '#059669',
  yellow: '#D97706',
  blue: '#0284C7',
  magenta: '#7C3AED',
  cyan: '#0891B2',
  white: '#64748B',
  brightBlack: '#475569',
  brightRed: '#EF4444',
  brightGreen: '#10B981',
  brightYellow: '#F59E0B',
  brightBlue: '#0EA5E9',
  brightMagenta: '#8B5CF6',
  brightCyan: '#06B6D4',
  brightWhite: '#0F172A'
};

interface TerminalTabViewportProps {
  taskId: string;
  tabId: string;
  isActive: boolean;
  onRegister: (tabId: string, handle: TerminalInstanceHandle | null) => void;
}

function TerminalTabViewport({
  taskId,
  tabId,
  isActive,
  onRegister
}: TerminalTabViewportProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<TerminalInstanceHandle | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const term = new XTerm({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, 'Courier New', monospace",
      fontSize: 12,
      lineHeight: 1.35,
      scrollback: 5000,
      allowProposedApi: true,
      theme: PORCELAIN_XTERM_THEME
    });
    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.open(container);

    let disposed = false;
    let ws: WebSocket | null = null;

    const safeFitAndResize = () => {
      if (disposed || !container.offsetWidth || !container.offsetHeight) return;
      try {
        fitAddon.fit();
        if (ws && ws.readyState === WebSocket.OPEN && term.cols > 0 && term.rows > 0) {
          ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
        }
      } catch {
        // Ignore transient layout measurements
      }
    };

    // Smart copy/paste shortcuts: Ctrl+Shift+C / Ctrl+Shift+V, and Ctrl+C copies if text selected
    term.attachCustomKeyEventHandler((ev) => {
      if (ev.type !== 'keydown') return true;
      const isCtrlOrCmd = ev.ctrlKey || ev.metaKey;
      if (isCtrlOrCmd && ev.shiftKey && ev.key.toLowerCase() === 'c') {
        const sel = term.getSelection();
        if (sel) {
          void navigator.clipboard.writeText(sel).catch(() => {});
        }
        return false;
      }
      if (isCtrlOrCmd && ev.shiftKey && ev.key.toLowerCase() === 'v') {
        void navigator.clipboard
          .readText()
          .then((text) => {
            if (text && ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'input', data: text }));
            }
          })
          .catch(() => {});
        return false;
      }
      if (isCtrlOrCmd && !ev.shiftKey && ev.key.toLowerCase() === 'c' && term.hasSelection()) {
        const sel = term.getSelection();
        if (sel) {
          void navigator.clipboard.writeText(sel).catch(() => {});
          term.clearSelection();
          return false;
        }
      }
      return true;
    });

    ws = new WebSocket(getTerminalWsUrl(taskId, tabId));
    ws.onopen = () => {
      safeFitAndResize();
    };
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as { type?: string; data?: string };
        if (msg.type === 'output' && typeof msg.data === 'string') {
          term.write(msg.data);
        }
      } catch {
        // Ignore malformed frame
      }
    };
    ws.onclose = () => {
      if (!disposed) {
        term.write('\r\n\x1b[90m[disconnected]\x1b[0m\r\n');
      }
    };

    const dataDisposable = term.onData((data) => {
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    });

    const resizeObserver = new ResizeObserver(() => {
      safeFitAndResize();
    });
    resizeObserver.observe(container);

    const handle: TerminalInstanceHandle = {
      sendInput: (data: string) => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'input', data }));
        }
      },
      clear: () => {
        term.clear();
      },
      restart: () => {
        term.clear();
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'restart' }));
          setTimeout(safeFitAndResize, 120);
        }
      },
      closeSession: () => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'close' }));
        }
      },
      fit: safeFitAndResize,
      focus: () => {
        term.focus();
      }
    };
    handleRef.current = handle;
    onRegister(tabId, handle);

    const rafId = requestAnimationFrame(() => {
      safeFitAndResize();
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      onRegister(tabId, null);
      handleRef.current = null;
      resizeObserver.disconnect();
      dataDisposable.dispose();
      ws?.close();
      term.dispose();
    };
  }, [onRegister, tabId, taskId]);

  useEffect(() => {
    if (!isActive) return;
    const id = requestAnimationFrame(() => {
      handleRef.current?.fit();
      handleRef.current?.focus();
    });
    return () => cancelAnimationFrame(id);
  }, [isActive]);

  return (
    <div
      className={`absolute inset-0 h-full w-full bg-[#FAFBFD] px-2 py-1.5 ${
        isActive ? 'z-10 visible opacity-100 pointer-events-auto' : 'z-0 invisible opacity-0 pointer-events-none'
      }`}
    >
      <div ref={hostRef} className="h-full w-full" />
    </div>
  );
}

interface TerminalWorkbenchPaneProps {
  task?: Task;
  selectedTaskId: string | null;
  header?: ReactNode;
}

export function TerminalWorkbenchPane({
  task,
  selectedTaskId,
  header
}: TerminalWorkbenchPaneProps) {
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';

  const [termTabs, setTermTabs] = useState<TermTab[]>([{ id: 'shell-1', label: 'Shell 1' }]);
  const [activeTermId, setActiveTermId] = useState<string>('shell-1');
  const handlesRef = useRef<Map<string, TerminalInstanceHandle>>(new Map());

  // Reset tab handles map when switching tasks cleanly
  useEffect(() => {
    setTermTabs([{ id: 'shell-1', label: 'Shell 1' }]);
    setActiveTermId('shell-1');
  }, [selectedTaskId]);

  const registerHandle = useCallback((tabId: string, handle: TerminalInstanceHandle | null) => {
    if (handle) {
      handlesRef.current.set(tabId, handle);
    } else {
      handlesRef.current.delete(tabId);
    }
  }, []);

  const activeHandle = () => handlesRef.current.get(activeTermId) ?? null;

  const sendLine = (line: string) => {
    activeHandle()?.sendInput(`${line}\r`);
    activeHandle()?.focus();
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden bg-white text-slate-800">
      {header}

      {/* Terminal Tab Strip & Quick Commands */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-slate-50/90 px-2 py-1">
        <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
          {termTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTermId(tab.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 py-1 font-mono text-[11px] transition ${
                tab.id === activeTermId
                  ? 'border border-slate-200/90 bg-white font-semibold text-indigo-700 shadow-2xs'
                  : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-800'
              }`}
            >
              <TerminalIcon className="h-3 w-3 text-indigo-500" />
              <span>{tab.label}</span>
              {termTabs.length > 1 && (
                <span
                  role="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handlesRef.current.get(tab.id)?.closeSession();
                    setTermTabs((prev) => {
                      const next = prev.filter((item) => item.id !== tab.id);
                      if (activeTermId === tab.id && next[0]) {
                        setActiveTermId(next[0].id);
                      }
                      return next;
                    });
                  }}
                  className="ml-0.5 rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-2.5 w-2.5" />
                </span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              const id = `shell-${Date.now().toString(36)}`;
              setTermTabs((prev) => [...prev, { id, label: `Shell ${prev.length + 1}` }]);
              setActiveTermId(id);
            }}
            title={isZh ? '新建独立终端页签' : 'New independent PTY tab'}
            className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => sendLine('git status')}
            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:border-sky-300 hover:text-sky-700"
          >
            git status
          </button>
          <button
            type="button"
            onClick={() => sendLine('pnpm test')}
            className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-600 hover:border-sky-300 hover:text-sky-700"
          >
            pnpm test
          </button>
          <button
            type="button"
            onClick={() => activeHandle()?.clear()}
            title={isZh ? '清屏' : 'Clear'}
            className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            <Trash2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => activeHandle()?.restart()}
            title={isZh ? '重启 Shell' : 'Restart shell'}
            className="rounded p-1 text-slate-400 hover:bg-slate-200/60 hover:text-slate-700"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {!task || !selectedTaskId ? (
        <div className="flex flex-1 items-center justify-center bg-[#FAFBFD] text-xs text-slate-400">
          {t.terminal.emptyTask}
        </div>
      ) : (
        <div className="relative min-h-0 flex-1 overflow-hidden bg-[#FAFBFD]">
          {termTabs.map((tab) => (
            <TerminalTabViewport
              key={`${selectedTaskId}:${tab.id}`}
              taskId={selectedTaskId}
              tabId={tab.id}
              isActive={tab.id === activeTermId}
              onRegister={registerHandle}
            />
          ))}
        </div>
      )}
    </div>
  );
}
