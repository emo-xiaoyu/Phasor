import type { ChannelWebhook, LanAccessInfo, WebhookEventType } from '@phasor/protocol';
import { BellRing, Check, Copy, Plus, Send, Smartphone, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

const ALL_EVENTS: WebhookEventType[] = ['run.completed', 'run.failed', 'approval.requested', 'quota.exhausted'];

export function ChannelsMobileTab() {
  const { settings, saveSettings } = usePhasorStore();
  const { t } = useI18n();
  const ch = settings.channels;

  const [lanInfo, setLanInfo] = useState<LanAccessInfo | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [whName, setWhName] = useState('');
  const [whKind, setWhKind] = useState<ChannelWebhook['kind']>('feishu');
  const [whUrl, setWhUrl] = useState('');
  const [whSecret, setWhSecret] = useState('');
  const [testStatus, setTestStatus] = useState<Record<string, string>>({});

  useEffect(() => {
    void api.getChannelsInfo().then(setLanInfo).catch(() => {});
  }, [ch.allowLanAccess]);

  const copyText = async (val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedUrl(val);
    setTimeout(() => setCopiedUrl(null), 1500);
  };

  const handleAddWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whName.trim() || !whUrl.trim()) return;
    const item: ChannelWebhook = {
      id: `wh-${Date.now()}`,
      name: whName.trim(),
      kind: whKind,
      url: whUrl.trim(),
      secret: whSecret.trim(),
      enabled: true,
      events: ALL_EVENTS
    };
    await saveSettings({
      channels: { ...ch, webhooks: [...ch.webhooks, item] }
    });
    setWhName('');
    setWhUrl('');
    setWhSecret('');
  };

  const toggleWebhookEvent = async (wh: ChannelWebhook, evt: WebhookEventType) => {
    const nextEvents = wh.events.includes(evt)
      ? wh.events.filter((x) => x !== evt)
      : [...wh.events, evt];
    await saveSettings({
      channels: {
        ...ch,
        webhooks: ch.webhooks.map((w) => (w.id === wh.id ? { ...w, events: nextEvents } : w))
      }
    });
  };

  const handleTest = async (wh: ChannelWebhook) => {
    setTestStatus((p) => ({ ...p, [wh.id]: '...' }));
    const res = await api.testWebhook(wh);
    setTestStatus((p) => ({ ...p, [wh.id]: res.ok ? `OK (${res.detail})` : res.detail }));
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{t.settings.channelsTab.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.channelsTab.subtitle}</p>
      </div>

      {/* LAN & Mobile Access */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <div className="font-semibold text-slate-900">{t.settings.channelsTab.lanTitle}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{t.settings.channelsTab.lanDesc}</div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={ch.allowLanAccess}
            onChange={(e) =>
              void saveSettings({ channels: { ...ch, allowLanAccess: e.target.checked } })
            }
            className="h-4 w-4 cursor-pointer accent-sky-600"
          />
        </div>

        {lanInfo && lanInfo.lanUrls.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {lanInfo.lanUrls.map((u) => (
              <div
                key={u}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-700"
              >
                <span>{u}</span>
                <button
                  type="button"
                  onClick={() => void copyText(u)}
                  className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-sans font-medium text-sky-700 shadow-2xs hover:bg-sky-50"
                >
                  {copiedUrl === u ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedUrl === u ? t.settings.channelsTab.copied : t.settings.channelsTab.copyUrl}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Webhooks */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-start gap-2.5">
          <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
          <div>
            <div className="font-semibold text-slate-900">{t.settings.channelsTab.webhookTitle}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">{t.settings.channelsTab.webhookDesc}</div>
          </div>
        </div>

        <div className="space-y-2">
          {ch.webhooks.map((wh) => (
            <div key={wh.id} className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="font-semibold text-slate-900">{wh.name}</span>
                  <span className="rounded bg-violet-100 px-1.5 py-0.5 font-mono text-[10px] text-violet-800">
                    {wh.kind}
                  </span>
                  <span className="truncate font-mono text-[10px] text-slate-400">{wh.url}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {testStatus[wh.id] && (
                    <span className="font-mono text-[10px] text-slate-600">{testStatus[wh.id]}</span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleTest(wh)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Send className="h-3 w-3 text-sky-600" />
                    {t.settings.channelsTab.testWebhook}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void saveSettings({
                        channels: { ...ch, webhooks: ch.webhooks.filter((w) => w.id !== wh.id) }
                      })
                    }
                    className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[10px]">
                <span className="text-slate-500">{t.settings.channelsTab.eventsLabel}</span>
                {ALL_EVENTS.map((ev) => {
                  const active = wh.events.includes(ev);
                  return (
                    <button
                      key={ev}
                      type="button"
                      onClick={() => void toggleWebhookEvent(wh, ev)}
                      className={`rounded-md border px-2 py-0.5 font-medium transition ${
                        active
                          ? 'border-sky-300 bg-sky-50 text-sky-800'
                          : 'border-slate-200 bg-white text-slate-400'
                      }`}
                    >
                      {t.settings.channelsTab.eventNames[ev]}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddWebhook} className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2">
          <input
            value={whName}
            onChange={(e) => setWhName(e.target.value)}
            placeholder={t.settings.channelsTab.whName}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            required
          />
          <select
            value={whKind}
            onChange={(e) => setWhKind(e.target.value as ChannelWebhook['kind'])}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400"
          >
            <option value="feishu">Feishu / Lark</option>
            <option value="slack">Slack</option>
            <option value="discord">Discord</option>
            <option value="generic">Generic JSON Webhook</option>
          </select>
          <input
            value={whUrl}
            onChange={(e) => setWhUrl(e.target.value)}
            placeholder={t.settings.channelsTab.whUrl}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            required
          />
          <div className="flex items-center gap-2">
            <input
              value={whSecret}
              onChange={(e) => setWhSecret(e.target.value)}
              placeholder={t.settings.channelsTab.whSecret}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.settings.channelsTab.addWebhook}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
