import type { EventNode, MiniHudSettings } from '@phasor/protocol';
import { AlertCircle, ArrowUpRight, GitMerge, Loader2, Sparkles, Wrench } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { useI18n } from '../../i18n';
import { LivingAgentBot } from './LivingAgentBot';
import {
  getLivingBotSpec,
  type MiniHudSessionItem,
  type MiniHudSkinTokens
} from './living-bot-meta';
import { buildRecentTranscriptEntries } from './mini-hud-drop';

export interface MiniHudSessionPeekProps {
  session: MiniHudSessionItem;
  nodes: EventNode[] | undefined;
  hydrated: boolean;
  childTopics: MiniHudSessionItem[];
  mergedSubMap: Record<string, boolean>;
  settings: MiniHudSettings;
  dark: boolean;
  skinTokens: MiniHudSkinTokens;
  busyAction: boolean;
  onHydrateTask?: (taskId: string) => void;
  onMergeSubTopic?: (subTaskId: string) => void;
  onOpenTask: (taskId: string) => void;
}

export function MiniHudSessionPeek({
  session,
  nodes,
  hydrated,
  childTopics,
  mergedSubMap,
  settings,
  dark,
  skinTokens,
  busyAction,
  onHydrateTask,
  onMergeSubTopic,
  onOpenTask
}: MiniHudSessionPeekProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const alabaster = skinTokens.alabaster;
  const muted = skinTokens.mutedCls;

  useEffect(() => {
    if (!hydrated && onHydrateTask) {
      onHydrateTask(session.taskId);
    }
  }, [hydrated, onHydrateTask, session.taskId]);

  const entries = useMemo(() => buildRecentTranscriptEntries(nodes ?? [], 6), [nodes]);
  const isLive = session.status === 'running';

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [entries.length, entries[entries.length - 1]?.text]);

  return (
    <div className="space-y-1.5 px-2.5 pt-0.5 pb-2">
      {/* Live Mini Transcript Stream */}
      <div
        ref={scrollRef}
        className={`max-h-[144px] space-y-1.5 overflow-y-auto rounded-lg border px-2 py-1.5 text-[10.5px] leading-snug ${
          dark
            ? 'border-white/10 bg-black/25'
            : alabaster
              ? 'border-[#E5DEC9]/90 bg-[#FFFDF9]/95'
              : 'border-slate-200/80 bg-white/95'
        }`}
      >
        {entries.length === 0 ? (
          !hydrated && onHydrateTask ? (
            <div className={`flex items-center gap-1.5 py-1 text-[10.5px] ${muted}`}>
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>{t.miniHud.liveTranscriptLoading}</span>
            </div>
          ) : session.previewText ? (
            <p className={`line-clamp-3 ${muted}`}>{session.previewText}</p>
          ) : (
            <p className={`py-0.5 ${muted}`}>{t.miniHud.liveTranscriptEmpty}</p>
          )
        ) : (
          entries.map((entry, idx) => {
            const isLast = idx === entries.length - 1;
            if (entry.role === 'user') {
              return (
                <div key={entry.id} className="flex justify-end">
                  <div
                    className={`max-w-[88%] rounded-lg px-2 py-1 text-[10.5px] ${
                      dark
                        ? 'bg-sky-500/20 text-sky-100'
                        : alabaster
                          ? 'bg-[#F3E6D8] text-[#3F2E1E]'
                          : 'bg-sky-50 text-sky-900'
                    }`}
                  >
                    {entry.text}
                  </div>
                </div>
              );
            }

            if (entry.role === 'tool' || entry.role === 'thought' || entry.role === 'collab') {
              return (
                <div
                  key={entry.id}
                  className={`flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-mono text-[9.5px] ${
                    dark
                      ? 'bg-white/[0.045] text-slate-300'
                      : alabaster
                        ? 'bg-[#F6F4EF] text-[#5C554C]'
                        : 'bg-slate-100/80 text-slate-600'
                  }`}
                >
                  {entry.role === 'thought' ? (
                    <Sparkles className="h-2.5 w-2.5 shrink-0 text-violet-500" />
                  ) : (
                    <Wrench className="h-2.5 w-2.5 shrink-0 opacity-70" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {entry.target ? `${entry.text} · ${entry.target}` : entry.text}
                  </span>
                  {(entry.additions > 0 || entry.deletions > 0) && (
                    <span className="shrink-0 font-semibold">
                      {entry.additions > 0 && (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          +{entry.additions}
                        </span>
                      )}
                      {entry.deletions > 0 && (
                        <span className="ml-0.5 text-rose-600 dark:text-rose-400">
                          -{entry.deletions}
                        </span>
                      )}
                    </span>
                  )}
                </div>
              );
            }

            if (entry.role === 'error') {
              return (
                <div
                  key={entry.id}
                  className="flex items-start gap-1 rounded-md bg-rose-500/10 px-1.5 py-1 text-[10px] text-rose-600 dark:text-rose-300"
                >
                  <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
                  <span className="line-clamp-2">{entry.text}</span>
                </div>
              );
            }

            return (
              <div
                key={entry.id}
                className={`rounded-lg px-1.5 py-0.5 text-[10.5px] leading-relaxed ${
                  dark ? 'text-slate-200' : 'text-slate-700'
                }`}
              >
                <span>{entry.text}</span>
                {isLive && isLast && (
                  <span
                    className="ml-1 inline-block h-2.5 w-1.5 animate-pulse rounded-xs align-middle"
                    style={{ backgroundColor: skinTokens.accentHex }}
                  />
                )}
              </div>
            );
          })
        )}

        {isLive && (
          <div
            className="flex items-center gap-1 pt-0.5 font-mono text-[9.5px] font-medium"
            style={{ color: skinTokens.accentHex }}
          >
            <span
              className="h-1.5 w-1.5 rounded-full animate-pulse"
              style={{ backgroundColor: skinTokens.accentHex }}
            />
            <span>{t.miniHud.liveStreamingBadge}</span>
          </div>
        )}
      </div>

      {/* Collaborative Sub-Topics */}
      {childTopics.length > 0 && (
        <div className="space-y-1 pt-0.5">
          {childTopics.slice(0, 4).map((sub) => {
            const subSpec = getLivingBotSpec(sub.agentId);
            const canMerge =
              (sub.status === 'done' || sub.status === 'review') && Boolean(onMergeSubTopic);
            return (
              <div
                key={sub.taskId}
                className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1 text-[10.5px] ${
                  dark
                    ? 'border-white/10 bg-white/[0.04]'
                    : alabaster
                      ? 'border-[#E5DEC9] bg-[#FFFDF9]'
                      : 'border-slate-200/80 bg-white/90'
                }`}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className={muted}>↳</span>
                  <LivingAgentBot
                    agentId={sub.agentId}
                    mood={sub.status === 'running' ? 'working' : 'idle'}
                    artStyle={settings.artStyle}
                    dark={dark}
                    alabaster={alabaster}
                    size={16}
                    deepseekPersona={settings.deepseekPersona}
                    accentColor={subSpec.accent}
                  />
                  <span className="truncate font-medium">{sub.title}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {canMerge && (
                    <button
                      type="button"
                      disabled={busyAction || Boolean(mergedSubMap[sub.taskId])}
                      onClick={(e) => {
                        e.stopPropagation();
                        onMergeSubTopic?.(sub.taskId);
                      }}
                      className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${
                        dark
                          ? 'border-emerald-400/30 bg-emerald-500/18 text-emerald-200'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                      }`}
                    >
                      <GitMerge className="h-2.5 w-2.5" />
                      <span>
                        {mergedSubMap[sub.taskId] ? t.miniHud.subTopicMerged : t.miniHud.mergeShort}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenTask(sub.taskId);
                    }}
                    className={`inline-flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[10px] font-medium transition ${skinTokens.accentBtnCls}`}
                  >
                    <span>{t.miniHud.jumpShort}</span>
                    <ArrowUpRight className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="flex items-center justify-between pt-0.5">
        {session.activeModel ? (
          <span className={`max-w-[140px] truncate font-mono text-[9.5px] ${muted}`}>
            {session.activeModel}
          </span>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={() => onOpenTask(session.taskId)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10.5px] font-medium shadow-2xs transition ${skinTokens.accentBtnCls}`}
        >
          <span>{t.miniHud.silkySummonSession}</span>
          <ArrowUpRight className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}
