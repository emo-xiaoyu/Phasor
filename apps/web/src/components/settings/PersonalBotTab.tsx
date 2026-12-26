import type {
  AgentId,
  BotAutonomyLevel,
  BotPersonaStyle,
  BotSettings,
  LanAccessInfo
} from '@phasor/protocol';
import {
  Bot,
  Check,
  Copy,
  MessageCircle,
  Power,
  Radar,
  Send,
  ShieldCheck,
  Sparkles
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

const PERSONAS: BotPersonaStyle[] = ['chief-of-staff', 'concise', 'coach', 'custom'];
const AUTONOMY_LEVELS: BotAutonomyLevel[] = ['suggest', 'assist', 'autopilot'];

export function PersonalBotTab() {
  const { settings, agents, botState, saveSettings, toggleBot, setShowBotDock, closeSettings } =
    usePhasorStore();
  const { t } = useI18n();
  const [draft, setRawDraft] = useState<BotSettings>(settings.bot);
  const [isDirty, setIsDirty] = useState(false);
  const [lanInfo, setLanInfo] = useState<LanAccessInfo | null>(null);
  const [tgTestResult, setTgTestResult] = useState('');
  const [feishuTestResult, setFeishuTestResult] = useState('');
  const [copied, setCopied] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const setDraft: typeof setRawDraft = (updater) => {
    setIsDirty(true);
    setRawDraft(updater);
  };

  useEffect(() => {
    if (!isDirty) {
      setRawDraft(settings.bot);
    }
  }, [settings.bot, isDirty]);

  useEffect(() => {
    void api
      .getChannelsInfo()
      .then(setLanInfo)
      .catch(() => {});
  }, []);

  const selectedEngine = agents.find((a) => a.id === draft.agentId);
  const callbackUrl = lanInfo?.lanUrls[0]
    ? `${lanInfo.lanUrls[0]}/api/bot/im/feishu/webhook`
    : `http://127.0.0.1:${lanInfo?.port ?? 4318}/api/bot/im/feishu/webhook`;

  const handleSave = async () => {
    await saveSettings({ bot: draft });
    setIsDirty(false);
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 1800);
  };

  const handleTestIm = async (channel: 'telegram' | 'feishu') => {
    await saveSettings({ bot: draft });
    if (channel === 'telegram') setTgTestResult('...');
    else setFeishuTestResult('...');
    const res = await api.testBotIm(channel);
    if (channel === 'telegram') setTgTestResult(res.detail);
    else setFeishuTestResult(res.detail);
  };

  const copyCallback = async () => {
    await navigator.clipboard.writeText(callbackUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">{t.settings.botTab.title}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.botTab.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            closeSettings();
            setShowBotDock(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-[11px] font-semibold text-sky-800 hover:bg-sky-100"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t.app.bot}
        </button>
      </div>

      {/* Hero Power Switch & Live Telemetry */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${
                botState.status.enabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-600'
                  : 'border-slate-200 bg-slate-100 text-slate-400'
              }`}
            >
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-slate-900">{t.settings.botTab.masterTitle}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    botState.status.enabled
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {botState.status.enabled
                    ? t.settings.botTab.onlineBadge
                    : t.settings.botTab.offlineBadge}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {t.settings.botTab.masterDesc}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void toggleBot(!botState.status.enabled)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              botState.status.enabled
                ? 'border border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            <Power className="h-3.5 w-3.5" />
            {botState.status.enabled ? t.botDock.disableBtn : t.botDock.enableBtn}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-4">
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[10px] text-slate-400">{t.settings.botTab.lastPatrol}</div>
            <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800">
              {botState.status.lastPatrolAt
                ? new Date(botState.status.lastPatrolAt).toLocaleTimeString()
                : t.settings.botTab.neverPatrol}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[10px] text-slate-400">{t.settings.botTab.memoriesCount}</div>
            <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800">
              {botState.status.memoriesCount}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[10px] text-slate-400">{t.settings.botTab.playbooksCount}</div>
            <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800">
              {botState.status.playbooksCount}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 px-3 py-2">
            <div className="text-[10px] text-slate-400">{t.settings.botTab.imStatus}</div>
            <div className="mt-0.5 font-mono text-[11px] font-semibold text-slate-800">
              {botState.status.telegramConnected ? 'TG ' : ''}
              {botState.status.feishuReady
                ? 'Feishu'
                : !botState.status.telegramConnected
                  ? '—'
                  : ''}
            </div>
          </div>
        </div>
      </div>

      {/* Brain & Persona */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <Sparkles className="h-4 w-4 text-sky-600" />
          <span>{t.settings.botTab.brainTitle}</span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">{t.settings.botTab.botNameLabel}</span>
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-400 focus:bg-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">{t.settings.botTab.engineLabel}</span>
            <select
              value={draft.agentId}
              onChange={(e) =>
                setDraft({ ...draft, agentId: e.target.value as AgentId, model: null })
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-400"
            >
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label} {a.available ? '' : '(Offline)'}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">{t.settings.botTab.modelLabel}</span>
            <select
              value={draft.model ?? ''}
              onChange={(e) => setDraft({ ...draft, model: e.target.value || null })}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-400"
            >
              <option value="">Default</option>
              {(settings.providers ?? [])
                .filter(
                  (p) =>
                    p.enabled &&
                    (p.hasApiKey || Boolean(p.apiKey)) &&
                    p.targetAgents.includes(draft.agentId) &&
                    p.models.length > 0
                )
                .map((p) => (
                  <optgroup key={p.id} label={p.name}>
                    {p.models.map((m) => (
                      <option key={`${p.id}:${m.id}`} value={m.id}>
                        {m.label || m.id}
                      </option>
                    ))}
                  </optgroup>
                ))}
              {(selectedEngine?.models ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label || m.id}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] text-slate-500">{t.settings.botTab.personaLabel}</span>
          <div className="flex flex-wrap gap-1.5">
            {PERSONAS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setDraft({ ...draft, personaStyle: p })}
                className={`rounded-xl border px-3 py-1.5 text-[11px] font-medium transition ${
                  draft.personaStyle === p
                    ? 'border-sky-300 bg-sky-50 text-sky-900'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.settings.botTab.personas[p]}
              </button>
            ))}
          </div>
        </div>

        {draft.personaStyle === 'custom' && (
          <label className="block space-y-1">
            <span className="text-[11px] text-slate-500">
              {t.settings.botTab.customInstructionLabel}
            </span>
            <textarea
              rows={2}
              value={draft.customInstruction}
              onChange={(e) => setDraft({ ...draft, customInstruction: e.target.value })}
              placeholder={t.settings.botTab.customInstructionPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-400 focus:bg-white"
            />
          </label>
        )}
      </div>

      {/* Autonomy & Patrol */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <Radar className="h-4 w-4 text-emerald-600" />
          <span>{t.settings.botTab.autonomyTitle}</span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {AUTONOMY_LEVELS.map((lvl) => {
            const active = draft.autonomyLevel === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => setDraft({ ...draft, autonomyLevel: lvl })}
                className={`rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-sky-300 bg-sky-50/80 ring-1 ring-sky-200'
                    : 'border-slate-200 bg-slate-50/50 hover:bg-slate-100/70'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-semibold text-slate-900">
                    {t.settings.botTab.autonomyLevels[lvl].title}
                  </span>
                  {active && <ShieldCheck className="h-3.5 w-3.5 text-sky-600" />}
                </div>
                <div className="mt-1 text-[10px] leading-relaxed text-slate-500">
                  {t.settings.botTab.autonomyLevels[lvl].desc}
                </div>
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-slate-100 pt-3 sm:grid-cols-3">
          <label className="space-y-1">
            <span className="text-[11px] text-slate-500">
              {t.settings.botTab.patrolIntervalLabel}
            </span>
            <input
              type="number"
              min={15}
              max={3600}
              value={draft.patrolIntervalSec}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  patrolIntervalSec: Math.max(15, Number(e.target.value) || 60)
                })
              }
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs outline-none focus:border-sky-400"
            />
          </label>
          <label className="flex items-center gap-2 pt-4">
            <input
              type="checkbox"
              checked={draft.autoHealOnFailure}
              onChange={(e) => setDraft({ ...draft, autoHealOnFailure: e.target.checked })}
              className="h-4 w-4 accent-sky-600"
            />
            <span className="text-[11px] text-slate-700">{t.settings.botTab.autoHealLabel}</span>
          </label>
          <label className="flex items-center gap-2 pt-4">
            <input
              type="checkbox"
              checked={draft.autoBriefingEnabled}
              onChange={(e) => setDraft({ ...draft, autoBriefingEnabled: e.target.checked })}
              className="h-4 w-4 accent-sky-600"
            />
            <span className="text-[11px] text-slate-700">
              {t.settings.botTab.autoBriefingLabel}
            </span>
          </label>
        </div>
      </div>

      {/* IM Bi-Directional Bridge */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2">
            <MessageCircle className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
            <div>
              <div className="font-semibold text-slate-900">{t.settings.botTab.imTitle}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{t.settings.botTab.imDesc}</div>
            </div>
          </div>
          <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-slate-700">
            <input
              type="checkbox"
              checked={draft.im.syncDesktopAndIm}
              onChange={(e) =>
                setDraft({ ...draft, im: { ...draft.im, syncDesktopAndIm: e.target.checked } })
              }
              className="h-4 w-4 accent-sky-600"
            />
            <span>Sync</span>
          </label>
        </div>

        {/* Telegram */}
        <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-800">{t.settings.botTab.telegramTitle}</span>
            <label className="flex items-center gap-1.5 text-[11px]">
              <input
                type="checkbox"
                checked={draft.im.telegramEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, im: { ...draft.im, telegramEnabled: e.target.checked } })
                }
                className="h-4 w-4 accent-sky-600"
              />
              <span>{t.settings.botTab.telegramEnable}</span>
            </label>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="password"
              value={draft.im.telegramBotToken}
              onChange={(e) =>
                setDraft({ ...draft, im: { ...draft.im, telegramBotToken: e.target.value } })
              }
              placeholder={t.settings.botTab.telegramTokenLabel}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
            />
            <div className="flex gap-2">
              <input
                value={draft.im.telegramAllowedChatId}
                onChange={(e) =>
                  setDraft({ ...draft, im: { ...draft.im, telegramAllowedChatId: e.target.value } })
                }
                placeholder={t.settings.botTab.telegramChatIdLabel}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => void handleTestIm('telegram')}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Send className="h-3 w-3 text-sky-600" />
                {t.settings.botTab.testBtn}
              </button>
            </div>
          </div>
          {tgTestResult && (
            <div className="font-mono text-[10px] text-slate-600">{tgTestResult}</div>
          )}
        </div>

        {/* Feishu */}
        <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-800">{t.settings.botTab.feishuTitle}</span>
              {botState.status.feishuWsConnected && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  {t.settings.botTab.feishuWsLive}
                </span>
              )}
            </div>
            <label className="flex items-center gap-1.5 text-[11px]">
              <input
                type="checkbox"
                checked={draft.im.feishuEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, im: { ...draft.im, feishuEnabled: e.target.checked } })
                }
                className="h-4 w-4 accent-sky-600"
              />
              <span>{t.settings.botTab.feishuEnable}</span>
            </label>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
            <input
              type="checkbox"
              checked={draft.im.feishuLongConnectionEnabled ?? true}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  im: { ...draft.im, feishuLongConnectionEnabled: e.target.checked }
                })
              }
              className="h-3.5 w-3.5 accent-sky-600"
            />
            <span>{t.settings.botTab.feishuLongConnLabel}</span>
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              value={draft.im.feishuAppId}
              onChange={(e) =>
                setDraft({ ...draft, im: { ...draft.im, feishuAppId: e.target.value } })
              }
              placeholder={t.settings.botTab.feishuAppIdLabel}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
            />
            <input
              type="password"
              value={draft.im.feishuAppSecret}
              onChange={(e) =>
                setDraft({ ...draft, im: { ...draft.im, feishuAppSecret: e.target.value } })
              }
              placeholder={t.settings.botTab.feishuAppSecretLabel}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
            />
            <input
              value={draft.im.feishuChatId ?? ''}
              onChange={(e) =>
                setDraft({ ...draft, im: { ...draft.im, feishuChatId: e.target.value } })
              }
              placeholder={t.settings.botTab.feishuChatIdLabel}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
            />
            <input
              value={draft.im.feishuWebhookUrl}
              onChange={(e) =>
                setDraft({ ...draft, im: { ...draft.im, feishuWebhookUrl: e.target.value } })
              }
              placeholder={t.settings.botTab.feishuWebhookLabel}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
            />
            <div className="flex gap-2 sm:col-span-2">
              <input
                type="password"
                value={draft.im.feishuVerificationToken}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    im: { ...draft.im, feishuVerificationToken: e.target.value }
                  })
                }
                placeholder={t.settings.botTab.feishuVerifyLabel}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
              />
              <button
                type="button"
                onClick={() => void handleTestIm('feishu')}
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
              >
                <Send className="h-3 w-3 text-sky-600" />
                {t.settings.botTab.testBtn}
              </button>
            </div>
          </div>
          <div className="text-[10px] text-sky-700">{t.settings.botTab.approvalCardHint}</div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] text-slate-500">
            <span>{t.settings.botTab.feishuCallbackHint}</span>
            <code className="rounded bg-white px-1.5 py-0.5 font-mono text-slate-700">
              {callbackUrl}
            </code>
            <button
              type="button"
              onClick={() => void copyCallback()}
              className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 font-medium text-sky-700 shadow-2xs hover:bg-sky-50"
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            </button>
          </div>
          {feishuTestResult && (
            <div className="font-mono text-[10px] text-slate-600">{feishuTestResult}</div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-end gap-3">
        {savedToast && (
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
            <Check className="h-3.5 w-3.5" />
            Saved
          </span>
        )}
        <button
          type="button"
          onClick={() => void handleSave()}
          className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          {t.settings.botTab.saveBtn}
        </button>
      </div>
    </div>
  );
}
