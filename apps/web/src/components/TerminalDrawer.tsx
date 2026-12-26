import {
  Copy,
  ExternalLink,
  FolderOpen,
  GitBranch,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Terminal as TerminalIcon,
  Trash2,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api, getTerminalWsUrl } from '../api';
import { useI18n } from '../i18n';
import { applePanelSpring } from '../lib/motion';
import { usePhasorStore } from '../store';
import { ContextMenu, type ContextMenuState } from './ContextMenu';

function cleanTerminalOutput(raw: string): string {
  return raw
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, '');
}

export function TerminalDrawer() {
  const { showTerminal, setShowTerminal, selectedTaskId, tasks, insertTextIntoComposer } =
    usePhasorStore(
      useShallow((s) => ({
        showTerminal: s.showTerminal,
        setShowTerminal: s.setShowTerminal,
        selectedTaskId: s.selectedTaskId,
        tasks: s.tasks,
        insertTextIntoComposer: s.insertTextIntoComposer
      }))
    );
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const [output, setOutput] = useState('');
  const [cmd, setCmd] = useState('');
  const [termCtx, setTermCtx] = useState<ContextMenuState<{ selection: string }> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const task = tasks.find((item) => item.id === selectedTaskId);

  useEffect(() => {
    if (!showTerminal || !selectedTaskId) return;
    setOutput('');
    const ws = new WebSocket(getTerminalWsUrl(selectedTaskId));
    wsRef.current = ws;

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(String(evt.data)) as { type?: string; data?: string };
        if (msg.type === 'output' && typeof msg.data === 'string') {
          setOutput((prev) => (prev + msg.data).slice(-40000));
        }
      } catch {
        // Ignore malformed terminal message
      }
    };

    return () => {
      ws.close();
      if (wsRef.current === ws) {
        wsRef.current = null;
      }
    };
  }, [showTerminal, selectedTaskId]);

  useEffect(() => {
    if (preRef.current) {
      preRef.current.scrollTop = preRef.current.scrollHeight;
    }
  }, [output]);

  const sendCommand = (line: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'input', data: `${line}\r\n` }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cmd.trim()) return;
    sendCommand(cmd);
    setCmd('');
  };

  const handleRestart = () => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    setOutput('');
    wsRef.current.send(JSON.stringify({ type: 'restart' }));
  };

  return (
    <>
      <AnimatePresence initial={false}>
        {showTerminal && (
          <motion.div
            key="terminal-drawer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 256, opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={applePanelSpring}
            className="flex shrink-0 flex-col overflow-hidden border-t border-slate-200/80 bg-white/90 text-slate-800 backdrop-blur-xl"
          >
            <div className="flex items-center justify-between border-b border-slate-200/80 bg-slate-50/90 px-4 py-1.5 text-xs">
              <div className="flex items-center gap-2.5">
                <TerminalIcon className="h-3.5 w-3.5 text-sky-600" />
                <span className="font-semibold text-slate-800">{t.terminal.title}</span>
                {task && (
                  <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-500">
                    {task.worktreePath}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {task && (
                  <>
                    <button
                      type="button"
                      onClick={() => sendCommand('git status')}
                      className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-600 hover:border-sky-300 hover:text-sky-700"
                    >
                      {t.terminal.quickStatus}
                    </button>
                    <button
                      type="button"
                      onClick={() => setOutput('')}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 hover:border-sky-300 hover:text-sky-700"
                    >
                      <Trash2 className="h-3 w-3" />
                      {t.terminal.clear}
                    </button>
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 text-[10px] text-slate-600 hover:border-sky-300 hover:text-sky-700"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {t.terminal.restart}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setShowTerminal(false)}
                  className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {!task ? (
              <div className="flex flex-1 items-center justify-center bg-[var(--surface-inspector)] text-xs text-slate-400">
                {t.terminal.emptyTask}
              </div>
            ) : (
              <>
                <pre
                  ref={preRef}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    const selection = window.getSelection()?.toString().trim() ?? '';
                    setTermCtx({ x: e.clientX, y: e.clientY, data: { selection } });
                  }}
                  className="flex-1 overflow-y-auto bg-[var(--surface-inspector)] px-4 py-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap break-words text-slate-800"
                >
                  {cleanTerminalOutput(output) || '> Ready...'}
                </pre>
                <form
                  onSubmit={handleSubmit}
                  className="flex items-center gap-2 border-t border-slate-200/80 bg-white px-4 py-2"
                >
                  <span className="font-mono text-xs font-semibold text-sky-600">PS&gt;</span>
                  <input
                    value={cmd}
                    onChange={(e) => setCmd(e.target.value)}
                    placeholder={t.terminal.placeholder}
                    className="flex-1 bg-transparent font-mono text-xs text-slate-800 outline-none placeholder:text-slate-400"
                  />
                  <button
                    type="submit"
                    disabled={!cmd.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-sky-500 disabled:opacity-40"
                  >
                    <Send className="h-3 w-3" />
                    {t.terminal.send}
                  </button>
                </form>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      <ContextMenu
        open={Boolean(termCtx)}
        x={termCtx?.x ?? 0}
        y={termCtx?.y ?? 0}
        onClose={() => setTermCtx(null)}
        items={
          task
            ? [
                {
                  id: 'term-copy-sel',
                  label: termCtx?.data.selection
                    ? isZh
                      ? '复制选中文本'
                      : 'Copy Selection'
                    : isZh
                      ? '复制全部输出'
                      : 'Copy All Output',
                  icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
                  onSelect: () =>
                    void navigator.clipboard?.writeText(
                      termCtx?.data.selection || cleanTerminalOutput(output)
                    )
                },
                {
                  id: 'term-send-chat',
                  label: termCtx?.data.selection
                    ? isZh
                      ? '将选中日志发送到聊天排查'
                      : 'Send Selected Output to Chat'
                    : isZh
                      ? '将近期终端日志发送到聊天'
                      : 'Send Recent Terminal Output to Chat',
                  icon: <MessageSquarePlus className="h-3.5 w-3.5 text-violet-600" />,
                  accent: 'violet',
                  onSelect: () => {
                    const text = (
                      termCtx?.data.selection || cleanTerminalOutput(output).slice(-1800)
                    ).trim();
                    if (text) insertTextIntoComposer(task.id, `\`\`\`\n${text}\n\`\`\`\n`);
                  }
                },
                { kind: 'separator' },
                {
                  id: 'term-git-status',
                  label: 'git status',
                  icon: <GitBranch className="h-3.5 w-3.5 text-sky-600" />,
                  onSelect: () => sendCommand('git status')
                },
                {
                  id: 'term-git-diff',
                  label: 'git diff --stat',
                  icon: <GitBranch className="h-3.5 w-3.5 text-emerald-600" />,
                  onSelect: () => sendCommand('git diff --stat')
                },
                { kind: 'separator' },
                {
                  id: 'term-copy-cwd',
                  label: isZh ? '复制当前工作目录' : 'Copy Working Directory',
                  icon: <Copy className="h-3.5 w-3.5 text-slate-500" />,
                  onSelect: () => void navigator.clipboard?.writeText(task.worktreePath)
                },
                {
                  id: 'term-open-exp',
                  label: isZh ? '在资源管理器中打开目录' : 'Open Folder in Explorer',
                  icon: <FolderOpen className="h-3.5 w-3.5 text-amber-600" />,
                  onSelect: () => void api.openLocalPath(task.worktreePath, 'explorer')
                },
                {
                  id: 'term-open-vs',
                  label: isZh ? '在 VS Code 中打开目录' : 'Open Folder in VS Code',
                  icon: <ExternalLink className="h-3.5 w-3.5 text-sky-600" />,
                  onSelect: () => void api.openLocalPath(task.worktreePath, 'vscode')
                },
                { kind: 'separator' },
                {
                  id: 'term-clear',
                  label: isZh ? '清空终端输出' : 'Clear Output',
                  icon: <Trash2 className="h-3.5 w-3.5 text-slate-500" />,
                  onSelect: () => setOutput('')
                },
                {
                  id: 'term-restart',
                  label: isZh ? '重启终端会话' : 'Restart Terminal',
                  icon: <RotateCcw className="h-3.5 w-3.5 text-amber-600" />,
                  onSelect: handleRestart
                }
              ]
            : []
        }
      />
    </>
  );
}
