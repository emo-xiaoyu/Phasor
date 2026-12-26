import type { ActivePluginTheme, TaskSearchHit } from '@phasor/protocol';
import {
  Bot,
  FileCode2,
  GitBranch,
  GitFork,
  Globe,
  Kanban,
  Languages,
  Loader2,
  MessageSquare,
  Network,
  Palette,
  Plus,
  Search,
  Settings,
  Sparkles,
  Terminal,
  X
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { api } from '../api';
import { useI18n } from '../i18n';
import { modalBackdropVariants, modalPanelVariants, silkSnappySpring } from '../lib/motion';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';

interface CommandPaletteItem {
  id: string;
  section: 'actions' | 'themes' | 'tasks' | 'search';
  title: string;
  subtitle?: string;
  badge?: string;
  shortcut?: string;
  icon: ReactNode;
  swatches?: string[];
  active?: boolean;
  keywords?: string;
  onSelect: () => void;
}

export function CommandPaletteModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { locale, toggleLocale } = useI18n();
  const isZh = locale === 'zh';

  const {
    tasks,
    selectedTaskId,
    viewMode,
    settingsGeneral,
    botEnabled,
    showTerminal,
    pluginsRevision,
    setViewMode,
    selectTask,
    createQuickSession,
    setShowCreateModal,
    openSettings,
    closeSettings,
    closeAuthModal,
    toggleInspectorDockTab,
    setShowTerminal,
    setShowBotDock,
    openFileInInspector,
    saveSettings
  } = usePhasorStore(
    useShallow((s) => ({
      tasks: s.tasks,
      selectedTaskId: s.selectedTaskId,
      viewMode: s.viewMode,
      settingsGeneral: s.settings.general,
      botEnabled: s.botState.status.enabled,
      showTerminal: s.showTerminal,
      pluginsRevision: s.pluginsRevision,
      setViewMode: s.setViewMode,
      selectTask: s.selectTask,
      createQuickSession: s.createQuickSession,
      setShowCreateModal: s.setShowCreateModal,
      openSettings: s.openSettings,
      closeSettings: s.closeSettings,
      closeAuthModal: s.closeAuthModal,
      toggleInspectorDockTab: s.toggleInspectorDockTab,
      setShowTerminal: s.setShowTerminal,
      setShowBotDock: s.setShowBotDock,
      openFileInInspector: s.openFileInInspector,
      saveSettings: s.saveSettings
    }))
  );

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [pluginThemes, setPluginThemes] = useState<ActivePluginTheme[]>([]);
  const [searchHits, setSearchHits] = useState<TaskSearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setSelectedIndex(0);
    setSearchHits([]);
    requestAnimationFrame(() => inputRef.current?.focus());
    let cancelled = false;
    void api
      .listPluginThemes()
      .then((list) => {
        if (!cancelled) setPluginThemes(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [open, pluginsRevision]);

  // Debounced cross-session full-text search across messages, thoughts, tools, and artifacts
  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = setTimeout(() => {
      void api
        .searchTasks(trimmed, { limit: 24, includeArchived })
        .then((res) => {
          if (!cancelled) {
            setSearchHits(res.hits ?? []);
            setSearching(false);
          }
        })
        .catch(() => {
          if (!cancelled) {
            setSearchHits([]);
            setSearching(false);
          }
        });
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query, includeArchived]);

  const items = useMemo<CommandPaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const matchText = (text: string) => !q || text.toLowerCase().includes(q);
    const result: CommandPaletteItem[] = [];

    const closeAnd = (fn: () => void) => () => {
      onClose();
      fn();
    };

    const closeAllAnd = (fn: () => void) => () => {
      onClose();
      closeSettings();
      closeAuthModal();
      fn();
    };

    const actionItems: CommandPaletteItem[] = [
      {
        id: 'act-new-task',
        section: 'actions',
        title: isZh ? '新建任务（隔离 Worktree）' : 'New Task (Isolated Worktree)',
        subtitle: isZh
          ? '创建带分支与仓库隔离的新任务'
          : 'Create a workspace task with optional Git Worktree',
        shortcut: 'Ctrl+N',
        icon: <Plus className="h-3.5 w-3.5 text-sky-600" />,
        keywords: 'new task create worktree 新建 任务',
        onSelect: closeAllAnd(() => setShowCreateModal(true))
      },
      {
        id: 'act-quick-session',
        section: 'actions',
        title: isZh ? '新建快速会话' : 'New Quick Session',
        subtitle: isZh ? '立即开启轻量对话会话' : 'Start a lightweight chat session immediately',
        icon: <Sparkles className="h-3.5 w-3.5 text-violet-600" />,
        keywords: 'quick session chat 新建 会话 对话',
        onSelect: closeAllAnd(() => {
          void createQuickSession();
        })
      },
      {
        id: 'act-view-chat',
        section: 'actions',
        title: isZh ? '切换视图：聊天流' : 'Switch View: Chat',
        badge: viewMode === 'chat' ? (isZh ? '当前' : 'Active') : undefined,
        icon: <MessageSquare className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'chat view 聊天 对话',
        onSelect: closeAllAnd(() => setViewMode('chat'))
      },
      {
        id: 'act-view-board',
        section: 'actions',
        title: isZh ? '切换视图：任务看板 2.0' : 'Switch View: Kanban Board 2.0',
        badge: viewMode === 'board' ? (isZh ? '当前' : 'Active') : undefined,
        icon: <Kanban className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'board kanban 看板',
        onSelect: closeAllAnd(() => setViewMode('board'))
      },
      {
        id: 'act-view-canvas',
        section: 'actions',
        title: isZh ? '切换视图：空间画布' : 'Switch View: Spatial Canvas',
        badge: viewMode === 'canvas' ? (isZh ? '当前' : 'Active') : undefined,
        icon: <Network className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'canvas spatial 画布',
        onSelect: closeAllAnd(() => setViewMode('canvas'))
      },
      {
        id: 'act-panel-files',
        section: 'actions',
        title: isZh ? '打开右侧工作台：文件浏览器' : 'Toggle Inspector: Files',
        icon: <FileCode2 className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'files inspector explorer 文件',
        onSelect: closeAllAnd(() => toggleInspectorDockTab('files'))
      },
      {
        id: 'act-panel-git',
        section: 'actions',
        title: isZh ? '打开右侧工作台：Git Diff 工作台' : 'Toggle Inspector: Git Workbench',
        icon: <GitBranch className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'git diff commit branch 变更',
        onSelect: closeAllAnd(() => toggleInspectorDockTab('diff'))
      },
      {
        id: 'act-panel-tree',
        section: 'actions',
        title: isZh ? '打开右侧工作台：激光过程树' : 'Toggle Inspector: Process Tree',
        icon: <GitFork className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'process tree trace 过程树',
        onSelect: closeAllAnd(() => toggleInspectorDockTab('tree'))
      },
      {
        id: 'act-panel-browser',
        section: 'actions',
        title: isZh ? '打开右侧工作台：内置浏览器' : 'Toggle Inspector: Built-in Browser',
        icon: <Globe className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'browser preview web 浏览器 预览',
        onSelect: closeAllAnd(() => toggleInspectorDockTab('preview'))
      },
      {
        id: 'act-panel-terminal',
        section: 'actions',
        title: isZh ? '开关底部内置终端' : 'Toggle Built-in Terminal',
        shortcut: 'Ctrl+`',
        icon: <Terminal className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'terminal shell pty 终端',
        onSelect: closeAllAnd(() => setShowTerminal(!showTerminal))
      },
      {
        id: 'act-bot-dock',
        section: 'actions',
        title: isZh ? '呼出 / 收起个人助手 (Bot)' : 'Toggle Personal Assistant (Bot)',
        badge: botEnabled ? 'ON' : undefined,
        shortcut: 'Ctrl+.',
        icon: <Bot className="h-3.5 w-3.5 text-emerald-600" />,
        keywords: 'bot assistant 助手',
        onSelect: closeAllAnd(() => setShowBotDock(true))
      },
      {
        id: 'act-settings-plugins',
        section: 'actions',
        title: isZh ? '打开设置：插件市场与主题包' : 'Open Settings: Plugin Marketplace & Themes',
        icon: <Palette className="h-3.5 w-3.5 text-indigo-600" />,
        keywords: 'plugins marketplace themes 插件 市场 主题',
        onSelect: closeAnd(() => openSettings('plugins'))
      },
      {
        id: 'act-settings-engines',
        section: 'actions',
        title: isZh ? '打开设置：Agent 引擎管理' : 'Open Settings: Agent Engines',
        icon: <Settings className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'engines agents cli 引擎 设置',
        onSelect: closeAnd(() => openSettings('agents'))
      },
      {
        id: 'act-settings-general',
        section: 'actions',
        title: isZh ? '打开设置中心' : 'Open Settings',
        shortcut: 'Ctrl+,',
        icon: <Settings className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'settings preferences 设置',
        onSelect: closeAnd(() => openSettings())
      },
      {
        id: 'act-toggle-lang',
        section: 'actions',
        title: isZh ? '切换界面语言（中文 / English）' : 'Switch UI Language (English / 中文)',
        icon: <Languages className="h-3.5 w-3.5 text-slate-600" />,
        keywords: 'language locale zh en 语言 切换',
        onSelect: closeAnd(() => toggleLocale())
      }
    ];

    for (const item of actionItems) {
      if (matchText(`${item.title} ${item.subtitle ?? ''} ${item.keywords ?? ''}`)) {
        result.push(item);
      }
    }

    // One-click surface & plugin theme switching
    const activePluginKey = settingsGeneral.activePluginThemeId ?? null;
    const builtinSurfaces: Array<{
      id: 'porcelain' | 'frost' | 'slate';
      zh: string;
      en: string;
      swatches: string[];
    }> = [
      {
        id: 'porcelain',
        zh: '宣瓷暖雾 (Warm Alabaster)',
        en: 'Warm Alabaster',
        swatches: ['#F6F4EF', '#FFFDF9', '#9A5B25']
      },
      {
        id: 'frost',
        zh: '曜瓷冰蓝 (Obsidian Frost)',
        en: 'Obsidian Frost',
        swatches: ['#EEF2F7', '#FFFFFF', '#2563EB']
      },
      {
        id: 'slate',
        zh: '瑞士石墨 (Swiss Graphite)',
        en: 'Swiss Graphite',
        swatches: ['#F3F3F1', '#FFFFFF', '#27272A']
      }
    ];
    for (const surf of builtinSurfaces) {
      const label = isZh ? `主题：${surf.zh}` : `Theme: ${surf.en}`;
      if (matchText(`${label} theme surface 主题 配色 ${surf.id}`)) {
        const isCurrent = !activePluginKey && settingsGeneral.surfaceTheme === surf.id;
        result.push({
          id: `theme-builtin-${surf.id}`,
          section: 'themes',
          title: label,
          active: isCurrent,
          badge: isCurrent ? (isZh ? '使用中' : 'Active') : undefined,
          swatches: surf.swatches,
          icon: <Palette className="h-3.5 w-3.5 text-sky-600" />,
          onSelect: closeAnd(() => {
            void saveSettings({
              general: {
                ...settingsGeneral,
                surfaceTheme: surf.id,
                activePluginThemeId: null
              }
            });
          })
        });
      }
    }
    for (const th of pluginThemes) {
      const thName =
        typeof th.name === 'string'
          ? th.name
          : isZh
            ? th.name.zh || th.name.en
            : th.name.en || th.name.zh;
      const label = isZh ? `插件主题：${thName}` : `Plugin Theme: ${thName}`;
      if (matchText(`${label} ${th.pluginId} ${th.themeId} theme 主题 配色`)) {
        const isCurrent = activePluginKey === th.key;
        const swatches = [
          th.tokens['--surface-bg'],
          th.tokens['--surface-card'],
          th.tokens['--phasor-accent']
        ].filter((v): v is string => Boolean(v));
        result.push({
          id: `theme-plugin-${th.key}`,
          section: 'themes',
          title: label,
          subtitle: th.pluginId,
          active: isCurrent,
          badge: isCurrent ? (isZh ? '使用中' : 'Active') : undefined,
          swatches,
          icon: <Palette className="h-3.5 w-3.5 text-indigo-600" />,
          onSelect: closeAnd(() => {
            void saveSettings({
              general: {
                ...settingsGeneral,
                activePluginThemeId: th.key
              }
            });
          })
        });
      }
    }

    // Matching tasks & sessions (instant local filter)
    const candidateTasks = tasks
      .filter((tItem) => includeArchived || !tItem.archived)
      .filter((tItem) =>
        matchText(
          `${tItem.title} ${tItem.description} ${tItem.branchName} ${tItem.activeAgentId} ${tItem.repoPath}`
        )
      )
      .slice(0, q ? 8 : 5);

    for (const tItem of candidateTasks) {
      result.push({
        id: `task-${tItem.id}`,
        section: 'tasks',
        title: tItem.title,
        subtitle: `${tItem.activeAgentId} · ${tItem.branchName}`,
        badge: tItem.id === selectedTaskId ? (isZh ? '当前' : 'Current') : tItem.status,
        active: tItem.id === selectedTaskId,
        icon: <AgentBrandIcon agentId={tItem.activeAgentId} size={14} />,
        onSelect: closeAllAnd(() => {
          setViewMode('chat');
          void selectTask(tItem.id);
        })
      });
    }

    // Cross-session full-text search hits (messages, thoughts, tool calls, artifacts)
    for (const hit of searchHits) {
      if (hit.matchKind === 'task' && candidateTasks.some((tItem) => tItem.id === hit.taskId)) {
        continue;
      }
      const kindLabel =
        hit.matchKind === 'artifact'
          ? isZh
            ? '文件变更'
            : 'Artifact'
          : hit.matchKind === 'thought'
            ? isZh
              ? '思考'
              : 'Thought'
            : hit.matchKind === 'tool_call'
              ? isZh
                ? '工具'
                : 'Tool'
              : hit.matchKind === 'message'
                ? isZh
                  ? '对话'
                  : 'Message'
                : isZh
                  ? '任务'
                  : 'Task';
      result.push({
        id: `hit-${hit.taskId}-${hit.matchKind}-${hit.nodeId ?? hit.filePath ?? hit.snippet.slice(0, 16)}`,
        section: 'search',
        title: hit.filePath ? `${hit.taskTitle} · ${hit.filePath}` : hit.taskTitle,
        subtitle: hit.snippet,
        badge: kindLabel,
        icon: <AgentBrandIcon agentId={hit.activeAgentId} size={14} />,
        onSelect: closeAllAnd(() => {
          setViewMode('chat');
          void selectTask(hit.taskId).then(() => {
            if (hit.filePath) {
              void openFileInInspector(hit.taskId, hit.filePath);
            }
          });
        })
      });
    }

    return result;
  }, [
    query,
    isZh,
    onClose,
    viewMode,
    showTerminal,
    botEnabled,
    settingsGeneral,
    pluginThemes,
    tasks,
    includeArchived,
    selectedTaskId,
    searchHits,
    setShowCreateModal,
    createQuickSession,
    setViewMode,
    toggleInspectorDockTab,
    setShowTerminal,
    setShowBotDock,
    openSettings,
    closeSettings,
    closeAuthModal,
    toggleLocale,
    saveSettings,
    selectTask,
    openFileInInspector
  ]);

  useEffect(() => {
    setSelectedIndex((prev) => (items.length === 0 ? 0 : Math.min(prev, items.length - 1)));
  }, [items.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (items.length === 0 ? 0 : (prev + 1) % items.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length === 0 ? 0 : (prev - 1 + items.length) % items.length
        );
      } else if (e.key === 'Enter' && items[selectedIndex]) {
        e.preventDefault();
        items[selectedIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, items, selectedIndex, onClose]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-cp-index="${selectedIndex}"]`);
    if (activeEl instanceof HTMLElement) {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  const sectionLabel: Record<CommandPaletteItem['section'], string> = {
    actions: isZh ? '快捷命令' : 'Quick Actions',
    themes: isZh ? '瓷白主题切换' : 'Porcelain Themes',
    tasks: isZh ? '任务与会话' : 'Tasks & Sessions',
    search: isZh ? '跨会话全文检索' : 'Cross-Session Full-Text Matches'
  };

  let lastSection: CommandPaletteItem['section'] | null = null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="cmd-palette-backdrop"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          className="fixed inset-0 z-[95] flex items-start justify-center bg-slate-900/30 px-3 pt-[10vh] backdrop-blur-[2px]"
          onMouseDown={onClose}
        >
          <motion.div
            key="cmd-palette-panel"
            role="dialog"
            aria-modal="true"
            aria-label={isZh ? '全局命令面板与全文搜索' : 'Command Palette & Full-Text Search'}
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onMouseDown={(e) => e.stopPropagation()}
            className="flex max-h-[72vh] w-full max-w-[620px] flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xl"
          >
            <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3">
              {searching ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-500" />
              ) : (
                <Search className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSelectedIndex(0);
                }}
                placeholder={
                  isZh
                    ? '搜索命令、主题、任务或跨会话对话与文件（输入 ≥2 字触发全文检索）...'
                    : 'Search commands, themes, tasks, or full-text messages & files (≥2 chars)...'
                }
                className="min-w-0 flex-1 bg-transparent text-[13.5px] text-slate-900 placeholder:text-slate-400 outline-none"
              />
              <label className="hidden shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100 sm:inline-flex">
                <input
                  type="checkbox"
                  checked={includeArchived}
                  onChange={(e) => setIncludeArchived(e.target.checked)}
                  className="h-3 w-3 rounded border-slate-300 text-sky-600"
                />
                <span>{isZh ? '含归档' : 'Archived'}</span>
              </label>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div ref={listRef} className="flex-1 overflow-y-auto px-2 py-2">
              {items.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  {searching
                    ? isZh
                      ? '正在跨会话全文检索...'
                      : 'Searching across sessions...'
                    : isZh
                      ? '没有找到匹配的命令、主题或对话内容'
                      : 'No matching commands, themes, or session content'}
                </div>
              ) : (
                items.map((item, idx) => {
                  const showHeader = item.section !== lastSection;
                  lastSection = item.section;
                  const isSelected = idx === selectedIndex;
                  return (
                    <div key={item.id}>
                      {showHeader && (
                        <div className="mt-2 mb-1 px-2.5 text-[10.5px] font-semibold tracking-wide text-slate-400 uppercase first:mt-0.5">
                          {sectionLabel[item.section]}
                        </div>
                      )}
                      <button
                        type="button"
                        data-cp-index={idx}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        onClick={item.onSelect}
                        className={`relative flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                          isSelected ? 'text-slate-950' : 'text-slate-700 hover:bg-slate-50/70'
                        }`}
                      >
                        {isSelected && (
                          <motion.span
                            layoutId="cmd-palette-active-row"
                            transition={silkSnappySpring}
                            className="absolute inset-0 rounded-xl bg-sky-50/90 ring-[0.5px] ring-sky-200/70"
                          />
                        )}
                        <span className="relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-200/80 bg-white shadow-2xs">
                          {item.icon}
                        </span>
                        <div className="relative z-10 min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[12.5px] font-medium text-slate-900">
                              {item.title}
                            </span>
                            {item.swatches && item.swatches.length > 0 && (
                              <span className="inline-flex shrink-0 items-center gap-1">
                                {item.swatches.map((hex, sIdx) => (
                                  <span
                                    key={`${item.id}-sw-${sIdx}`}
                                    className="h-3 w-3 rounded-full border border-black/15"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </span>
                            )}
                          </div>
                          {item.subtitle && (
                            <div className="mt-0.5 truncate text-[11px] text-slate-500">
                              {item.subtitle}
                            </div>
                          )}
                        </div>
                        {item.badge && (
                          <span
                            className={`relative z-10 shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                              item.active
                                ? 'bg-sky-100 text-sky-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                        {item.shortcut && (
                          <kbd className="relative z-10 hidden shrink-0 rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 sm:inline-block">
                            {item.shortcut}
                          </kbd>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[10.5px] text-slate-400">
              <div className="flex items-center gap-3">
                <span>↑↓ {isZh ? '选择' : 'Navigate'}</span>
                <span>↵ {isZh ? '执行' : 'Run'}</span>
                <span>Esc {isZh ? '关闭' : 'Close'}</span>
              </div>
              <span className="font-mono">Ctrl+K / ⌘K</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
