import type {
  ChannelWebhook,
  LanAccessInfo,
  PairEndpoint,
  PairedSession,
  PairingCodeInfo,
  RemoteAccessOverview,
  WebhookEventType
} from '@phasor/protocol';
import {
  AlertTriangle,
  BellRing,
  Check,
  Cloud,
  Copy,
  Download,
  Globe,
  KeyRound,
  Laptop,
  Loader2,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  Smartphone,
  Square,
  Trash2,
  Wifi
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, openExternalBrowserUrl } from '../../api';
import { useI18n } from '../../i18n';
import { encodeQrMatrix, renderQrSvgPath } from '../../lib/qrcode';
import { usePhasorStore } from '../../store';

const ALL_EVENTS: WebhookEventType[] = [
  'run.completed',
  'run.failed',
  'approval.requested',
  'quota.exhausted'
];

function formatCountdown(remainingSec: number): string {
  const m = Math.floor(remainingSec / 60);
  const s = remainingSec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatRelativeTime(iso: string, isZh: boolean): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return isZh ? '刚刚' : 'just now';
  if (diffSec < 3600) {
    const mins = Math.floor(diffSec / 60);
    return isZh ? `${mins} 分钟前` : `${mins}m ago`;
  }
  if (diffSec < 86_400) {
    const hrs = Math.floor(diffSec / 3600);
    return isZh ? `${hrs} 小时前` : `${hrs}h ago`;
  }
  const days = Math.floor(diffSec / 86_400);
  return isZh ? `${days} 天前` : `${days}d ago`;
}

export function ChannelsMobileTab() {
  const { settings, saveSettings } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const ct = t.settings.channelsTab;
  const ch = settings.channels;

  const [lanInfo, setLanInfo] = useState<LanAccessInfo | null>(null);
  const [tunnelOverview, setTunnelOverview] = useState<RemoteAccessOverview | null>(null);
  const [sessions, setSessions] = useState<PairedSession[]>([]);
  const [loadingTunnels, setLoadingTunnels] = useState(false);
  const [rebinding, setRebinding] = useState(false);
  const [cfAction, setCfAction] = useState<'idle' | 'installing' | 'starting' | 'stopping'>('idle');
  const [cfMode, setCfMode] = useState<'quick' | 'named'>(() =>
    ch.cloudflarePublicUrl || ch.hasCloudflareNamedToken ? 'named' : 'quick'
  );
  const [cfPublicUrlDraft, setCfPublicUrlDraft] = useState(() => ch.cloudflarePublicUrl ?? '');
  const [cfTokenDraft, setCfTokenDraft] = useState('');
  const [tsAction, setTsAction] = useState<'idle' | 'starting' | 'stopping'>('idle');
  const [tunnelError, setTunnelError] = useState<string | null>(null);

  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [pairingInfo, setPairingInfo] = useState<PairingCodeInfo | null>(null);
  const [selectedPairUrlIdx, setSelectedPairUrlIdx] = useState(0);
  const [creatingPair, setCreatingPair] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [rotateNotice, setRotateNotice] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showVirtualNics, setShowVirtualNics] = useState(false);

  const [whName, setWhName] = useState('');
  const [whKind, setWhKind] = useState<ChannelWebhook['kind']>('feishu');
  const [whUrl, setWhUrl] = useState('');
  const [whSecret, setWhSecret] = useState('');
  const [testStatus, setTestStatus] = useState<Record<string, string>>({});

  const refreshLanInfo = useCallback(async () => {
    try {
      const info = await api.getChannelsInfo();
      setLanInfo(info);
      return info;
    } catch {
      return null;
    }
  }, []);

  const refreshTunnels = useCallback(async () => {
    setLoadingTunnels(true);
    try {
      const ov = await api.getRemoteTunnels();
      setTunnelOverview(ov);
      return ov;
    } catch {
      return null;
    } finally {
      setLoadingTunnels(false);
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    try {
      const res = await api.listPairedSessions();
      setSessions(res.sessions ?? []);
    } catch {
      // Ignore session fetch errors
    }
  }, []);

  useEffect(() => {
    void refreshLanInfo();
    void refreshTunnels();
    void refreshSessions();
  }, [refreshLanInfo, refreshTunnels, refreshSessions]);

  useEffect(() => {
    if (!pairingInfo) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pairingInfo]);

  const waitForBindSync = useCallback(
    async (expectedHost: '0.0.0.0' | '127.0.0.1') => {
      setRebinding(true);
      try {
        for (let attempt = 0; attempt < 8; attempt += 1) {
          await new Promise((r) => setTimeout(r, attempt === 0 ? 180 : 250));
          const info = await refreshLanInfo();
          if (info && (info.boundHost ?? info.host) === expectedHost) {
            break;
          }
        }
      } finally {
        setRebinding(false);
      }
    },
    [refreshLanInfo]
  );

  const handleToggleLan = async (enabled: boolean) => {
    await saveSettings({ channels: { ...ch, allowLanAccess: enabled } });
    await waitForBindSync(enabled ? '0.0.0.0' : '127.0.0.1');
    void refreshTunnels();
  };

  const handleManualRebind = async () => {
    setRebinding(true);
    try {
      await api.rebindLanListener();
      await waitForBindSync(ch.allowLanAccess ? '0.0.0.0' : '127.0.0.1');
    } finally {
      setRebinding(false);
    }
  };

  const handleCreatePair = useCallback(async () => {
    setCreatingPair(true);
    setRotateNotice(false);
    try {
      const info = await api.createPairingCode(300);
      setPairingInfo(info);
      setSelectedPairUrlIdx(0);
      setNowMs(Date.now());
      await refreshLanInfo();
    } finally {
      setCreatingPair(false);
    }
  }, [refreshLanInfo]);

  const handleCloudflaredInstall = async () => {
    setCfAction('installing');
    setTunnelError(null);
    try {
      const res = await api.installCloudflared();
      setTunnelOverview(res.overview);
      if (res.status.error) setTunnelError(res.status.error);
    } catch (err) {
      setTunnelError(err instanceof Error ? err.message : String(err));
    } finally {
      setCfAction('idle');
    }
  };

  useEffect(() => {
    setCfPublicUrlDraft(ch.cloudflarePublicUrl ?? '');
  }, [ch.cloudflarePublicUrl]);

  const handleCloudflaredStart = async () => {
    setCfAction('starting');
    setTunnelError(null);
    try {
      if (cfMode === 'named') {
        const cleanUrl = cfPublicUrlDraft.trim();
        const cleanToken = cfTokenDraft.trim();
        await saveSettings({
          channels: {
            ...ch,
            cloudflarePublicUrl: cleanUrl,
            ...(cleanToken ? { cloudflareNamedToken: cleanToken } : {})
          }
        });
        if (cleanToken) setCfTokenDraft('');
        const res = await api.startCloudflaredTunnel({
          mode: 'named',
          publicUrl: cleanUrl,
          ...(cleanToken ? { token: cleanToken } : {})
        });
        setTunnelOverview(res.overview);
        if (res.status.error) {
          setTunnelError(res.status.error);
        } else if (res.status.running) {
          await handleCreatePair();
        }
      } else {
        const res = await api.startCloudflaredTunnel({ mode: 'quick' });
        setTunnelOverview(res.overview);
        if (res.status.error) {
          setTunnelError(res.status.error);
        } else if (res.status.running) {
          await handleCreatePair();
        }
      }
    } catch (err) {
      setTunnelError(err instanceof Error ? err.message : String(err));
      void refreshTunnels();
    } finally {
      setCfAction('idle');
    }
  };

  const handleCloudflaredStop = async () => {
    setCfAction('stopping');
    setTunnelError(null);
    try {
      const res = await api.stopCloudflaredTunnel();
      setTunnelOverview(res.overview);
      if (pairingInfo) {
        await handleCreatePair();
      }
    } catch (err) {
      setTunnelError(err instanceof Error ? err.message : String(err));
    } finally {
      setCfAction('idle');
    }
  };

  const handleTailscaleStart = async () => {
    setTsAction('starting');
    setTunnelError(null);
    try {
      const res = await api.startTailscaleServe();
      setTunnelOverview(res.overview);
      if (res.status.error) {
        setTunnelError(res.status.error);
      } else if (res.status.running) {
        await handleCreatePair();
      }
    } catch (err) {
      setTunnelError(err instanceof Error ? err.message : String(err));
      void refreshTunnels();
    } finally {
      setTsAction('idle');
    }
  };

  const handleTailscaleStop = async () => {
    setTsAction('stopping');
    setTunnelError(null);
    try {
      const res = await api.stopTailscaleServe();
      setTunnelOverview(res.overview);
      if (pairingInfo) {
        await handleCreatePair();
      }
    } catch (err) {
      setTunnelError(err instanceof Error ? err.message : String(err));
    } finally {
      setTsAction('idle');
    }
  };

  const handleRotateToken = async () => {
    setRotatingToken(true);
    try {
      await api.rotateAccessToken();
      setPairingInfo(null);
      setSessions([]);
      setRotateNotice(true);
      setTimeout(() => setRotateNotice(false), 3500);
    } finally {
      setRotatingToken(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setRevokingId(sessionId);
    try {
      await api.revokePairedSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    } finally {
      setRevokingId(null);
    }
  };

  const pairEndpoints: PairEndpoint[] = useMemo(() => {
    if (!pairingInfo) return [];
    if (pairingInfo.pairEndpoints && pairingInfo.pairEndpoints.length > 0) {
      return pairingInfo.pairEndpoints;
    }
    return pairingInfo.pairUrls.map((url, idx) => ({
      url,
      baseUrl: url.split('/?')[0] ?? url,
      channel: 'lan' as const,
      label: url.replace(/^https?:\/\//, '').split('/')[0] ?? url,
      isHttps: url.startsWith('https://'),
      recommended: idx === 0
    }));
  }, [pairingInfo]);

  const activeEndpoint = pairEndpoints[selectedPairUrlIdx] ?? pairEndpoints[0] ?? null;
  const activePairUrl = activeEndpoint?.url ?? '';
  const remainingSec = pairingInfo
    ? Math.max(0, Math.floor((new Date(pairingInfo.expiresAt).getTime() - nowMs) / 1000))
    : 0;

  const qrSvg = useMemo(() => {
    if (!activePairUrl) return null;
    try {
      const matrix = encodeQrMatrix(activePairUrl);
      return renderQrSvgPath(matrix, 4);
    } catch {
      return null;
    }
  }, [activePairUrl]);

  const copyText = async (val: string) => {
    await navigator.clipboard.writeText(val);
    setCopiedUrl(val);
    setTimeout(() => setCopiedUrl((cur) => (cur === val ? null : cur)), 1500);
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

  const boundHost = lanInfo?.boundHost ?? lanInfo?.host ?? '127.0.0.1';
  const boundPort = lanInfo?.port ?? 4318;
  const isListeningAll = boundHost === '0.0.0.0';
  const lanInterfaces = lanInfo?.lanInterfaces ?? [];
  const primaryNics = lanInterfaces.filter((item) => item.kind !== 'virtual');
  const virtualNics = lanInterfaces.filter((item) => item.kind === 'virtual');
  const visibleNics = showVirtualNics || primaryNics.length === 0 ? lanInterfaces : primaryNics;

  const cfStatus = tunnelOverview?.cloudflared;
  const tsStatus = tunnelOverview?.tailscale;
  const tsServe = tunnelOverview?.tailscaleServe;
  const tailscaleLoginLink = (tunnelError || tsServe?.error || '').match(
    /https:\/\/login\.tailscale\.com\/[^\s]+/i
  )?.[0];

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{ct.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{ct.subtitle}</p>
      </div>

      {/* 1. Unified Mobile QR Pairing Card (Primary Action) */}
      <div className="space-y-3.5 rounded-2xl border border-sky-200/80 bg-gradient-to-b from-sky-50/60 to-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-sky-100/90 text-sky-700">
              <QrCode className="h-4 w-4" />
            </div>
            <div>
              <div className="font-semibold text-slate-900">{ct.pairTitle}</div>
              <p className="mt-0.5 text-[11px] text-slate-500">{ct.pairDesc}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={creatingPair}
            onClick={() => void handleCreatePair()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-[11px] font-medium text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${creatingPair ? 'animate-spin' : ''}`} />
            <span>{pairingInfo ? ct.refreshPairQr : ct.generatePairQr}</span>
          </button>
        </div>

        {pairingInfo && (
          <div className="flex flex-col items-center gap-4 rounded-xl border border-slate-200/90 bg-white p-4 sm:flex-row sm:items-start">
            {qrSvg && (
              <div className="shrink-0 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xs">
                <svg
                  viewBox={`0 0 ${qrSvg.viewBoxSize} ${qrSvg.viewBoxSize}`}
                  className="h-40 w-40"
                  shapeRendering="crispEdges"
                  role="img"
                  aria-label="Phasor Mobile Pairing QR Code"
                >
                  <rect width="100%" height="100%" fill="#ffffff" />
                  <path d={qrSvg.pathData} fill="#0f172a" />
                </svg>
              </div>
            )}

            <div className="min-w-0 flex-1 space-y-2.5 text-center sm:text-left">
              <div className="flex flex-wrap items-baseline justify-center gap-3 sm:justify-start">
                <div className="font-mono text-2xl font-bold tracking-[0.2em] text-slate-900">
                  {pairingInfo.code}
                </div>
                <div
                  className={`text-[11px] font-medium ${
                    remainingSec > 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {remainingSec > 0
                    ? `${ct.expiresIn}: ${formatCountdown(remainingSec)}`
                    : ct.expired}
                </div>
              </div>

              {pairEndpoints.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
                  {pairEndpoints.map((ep, idx) => (
                    <button
                      key={ep.url}
                      type="button"
                      onClick={() => setSelectedPairUrlIdx(idx)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[10.5px] transition ${
                        idx === selectedPairUrlIdx
                          ? 'border-sky-300 bg-sky-50 font-semibold text-sky-900'
                          : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <span>{ep.label}</span>
                      {ep.isHttps && (
                        <span className="rounded bg-emerald-100 px-1 py-0 text-[9px] font-bold text-emerald-800">
                          HTTPS
                        </span>
                      )}
                      {ep.recommended && (
                        <span className="rounded bg-sky-200/70 px-1 py-0 text-[9px] font-semibold text-sky-900">
                          {ct.recommended}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {activePairUrl && (
                <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                  <span className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-slate-600">
                    {activePairUrl}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(activePairUrl)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-1 text-[10.5px] font-medium text-sky-700 shadow-2xs hover:bg-sky-50"
                  >
                    {copiedUrl === activePairUrl ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedUrl === activePairUrl ? ct.copied : ct.copyPairLink}</span>
                  </button>
                </div>
              )}

              <p className="text-[10.5px] leading-relaxed text-slate-500">{ct.pwaTip}</p>
            </div>
          </div>
        )}
      </div>

      {/* 2. Out-of-LAN HTTPS Tunnels (4G / 5G Remote Access) */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <Globe className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <div className="font-semibold text-slate-900">{ct.tunnelsTitle}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{ct.tunnelsDesc}</div>
            </div>
          </div>
          <button
            type="button"
            disabled={loadingTunnels}
            onClick={() => void refreshTunnels()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${loadingTunnels ? 'animate-spin' : ''}`} />
            <span>{ct.probeTunnels}</span>
          </button>
        </div>

        {tunnelError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
            <span className="min-w-0 flex-1 break-words">{tunnelError}</span>
            {tailscaleLoginLink && (
              <button
                type="button"
                onClick={() => void openExternalBrowserUrl(tailscaleLoginLink)}
                className="shrink-0 rounded-lg bg-rose-700 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-rose-800"
              >
                {isZh ? '去 Tailscale 控制台开启' : 'Open Tailscale Console'}
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Cloudflare Quick Tunnel */}
          <div className="flex flex-col justify-between space-y-3 rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Cloud className="h-3.5 w-3.5 text-sky-600" />
                  <span>{ct.cfTitle}</span>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    cfStatus?.running
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : cfStatus?.installed
                        ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {cfStatus?.running
                    ? ct.cfActive
                    : cfStatus?.installed
                      ? ct.cfReady
                      : ct.cfNotFound}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">{ct.cfDesc}</p>

              {/* Quick vs Fixed Named Tunnel Mode Switch */}
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/60 p-0.5 text-[10.5px] font-medium">
                <button
                  type="button"
                  onClick={() => setCfMode('quick')}
                  className={`rounded-md py-1 transition ${
                    cfMode === 'quick'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {ct.cfQuickTab}
                </button>
                <button
                  type="button"
                  onClick={() => setCfMode('named')}
                  className={`rounded-md py-1 transition ${
                    cfMode === 'named'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {ct.cfNamedTab}
                </button>
              </div>

              {cfMode === 'named' && (
                <div className="space-y-1.5 pt-0.5">
                  <input
                    value={cfPublicUrlDraft}
                    onChange={(e) => setCfPublicUrlDraft(e.target.value)}
                    onBlur={() => {
                      if (cfPublicUrlDraft.trim() !== (ch.cloudflarePublicUrl ?? '')) {
                        void saveSettings({
                          channels: { ...ch, cloudflarePublicUrl: cfPublicUrlDraft.trim() }
                        });
                      }
                    }}
                    placeholder={ct.cfPublicUrlPlaceholder}
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-sky-400"
                  />
                  <input
                    type="password"
                    value={cfTokenDraft}
                    onChange={(e) => setCfTokenDraft(e.target.value)}
                    placeholder={
                      ch.hasCloudflareNamedToken
                        ? ct.cfTokenSavedPlaceholder
                        : ct.cfTokenPlaceholder
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-slate-800 outline-none focus:border-sky-400"
                  />
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[10.5px] text-slate-600">
                    <input
                      type="checkbox"
                      checked={Boolean(ch.autoStartNamedTunnel)}
                      onChange={(e) =>
                        void saveSettings({
                          channels: { ...ch, autoStartNamedTunnel: e.target.checked }
                        })
                      }
                      className="h-3.5 w-3.5 rounded accent-sky-600"
                    />
                    <span>{ct.cfAutoStart}</span>
                  </label>
                </div>
              )}

              {cfStatus?.publicUrl && (
                <div className="flex items-center justify-between gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-emerald-900">
                  <span className="truncate">{cfStatus.publicUrl}</span>
                  <button
                    type="button"
                    onClick={() => void copyText(cfStatus.publicUrl!)}
                    className="shrink-0 text-slate-400 hover:text-sky-600"
                  >
                    {copiedUrl === cfStatus.publicUrl ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {cfStatus?.running ? (
                <button
                  type="button"
                  disabled={cfAction !== 'idle'}
                  onClick={() => void handleCloudflaredStop()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  {cfAction === 'stopping' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Square className="h-3 w-3 fill-current" />
                  )}
                  <span>{ct.cfStop}</span>
                </button>
              ) : cfStatus?.installed ? (
                <button
                  type="button"
                  disabled={cfAction !== 'idle'}
                  onClick={() => void handleCloudflaredStart()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {cfAction === 'starting' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3 fill-current" />
                  )}
                  <span>{cfAction === 'starting' ? ct.cfStarting : ct.cfStart}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={cfAction !== 'idle' || cfStatus?.canInstall === false}
                  onClick={() => void handleCloudflaredInstall()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                >
                  {cfAction === 'installing' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>{cfAction === 'installing' ? ct.cfInstalling : ct.cfInstall}</span>
                </button>
              )}
            </div>
          </div>

          {/* Tailscale Serve HTTPS */}
          <div className="flex flex-col justify-between space-y-3 rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                  <Radio className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{ct.tsTitle}</span>
                </div>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    tsServe?.running
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : tsStatus?.running
                        ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                        : tsStatus?.installed
                          ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                          : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {tsServe?.running
                    ? ct.tsActive
                    : tsStatus?.running
                      ? ct.tsConnected
                      : tsStatus?.installed
                        ? ct.tsNotConnected
                        : ct.tsNotFound}
                </span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                {tsServe?.publicUrl ? ct.tsDesc : tsStatus?.detail || ct.tsDesc}
              </p>
              {tsServe?.publicUrl && (
                <div className="flex items-center justify-between gap-1.5 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[10.5px] text-emerald-900">
                  <span className="truncate">{tsServe.publicUrl}</span>
                  <button
                    type="button"
                    onClick={() => void copyText(tsServe.publicUrl!)}
                    className="shrink-0 text-slate-400 hover:text-sky-600"
                  >
                    {copiedUrl === tsServe.publicUrl ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              {tsServe?.running ? (
                <button
                  type="button"
                  disabled={tsAction !== 'idle'}
                  onClick={() => void handleTailscaleStop()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  {tsAction === 'stopping' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Square className="h-3 w-3 fill-current" />
                  )}
                  <span>{ct.tsStop}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={tsAction !== 'idle' || !tsStatus?.running}
                  onClick={() => void handleTailscaleStart()}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-45"
                >
                  {tsAction === 'starting' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3 w-3 fill-current" />
                  )}
                  <span>{tsAction === 'starting' ? ct.tsStarting : ct.tsStart}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 3. LAN Direct Access (Same Wi-Fi) with Live Hot-Rebind */}
      <div className="space-y-3.5 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <Wifi className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-slate-900">{ct.lanTitle}</span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                    isListeningAll
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isListeningAll ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                  {rebinding
                    ? ct.rebinding
                    : isListeningAll
                      ? `${ct.boundAll}:${boundPort}`
                      : `${ct.boundLocal}:${boundPort}`}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">{ct.lanDesc}</div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={ch.allowLanAccess}
            disabled={rebinding}
            onChange={(e) => void handleToggleLan(e.target.checked)}
            className="h-4 w-4 cursor-pointer accent-sky-600"
          />
        </div>

        {(lanInfo?.needsRebind || lanInfo?.rebindError) && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
            <div className="flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>{lanInfo.rebindError || ct.needsRebindHint}</span>
            </div>
            <button
              type="button"
              disabled={rebinding}
              onClick={() => void handleManualRebind()}
              className="rounded-lg bg-amber-700 px-2.5 py-1 text-[10.5px] font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              {ct.rebindNow}
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2.5">
          <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-700">
            <input
              type="checkbox"
              checked={ch.requireAccessToken}
              onChange={(e) =>
                void saveSettings({ channels: { ...ch, requireAccessToken: e.target.checked } })
              }
              className="h-3.5 w-3.5 rounded accent-sky-600"
            />
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>{ct.requireTokenLabel}</span>
          </label>

          <button
            type="button"
            disabled={rotatingToken}
            onClick={() => void handleRotateToken()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <KeyRound className="h-3 w-3 text-amber-600" />
            <span>{ct.rotateToken}</span>
          </button>
        </div>

        {rotateNotice && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
            {ct.tokenRotated}
          </div>
        )}

        {visibleNics.length > 0 && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {visibleNics.map((nic) => (
                <div
                  key={nic.url}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-700"
                >
                  <span
                    className={`rounded px-1.5 py-0.5 text-[9.5px] font-semibold ${
                      nic.kind === 'physical'
                        ? 'bg-emerald-50 text-emerald-700'
                        : nic.kind === 'tailscale'
                          ? 'bg-sky-50 text-sky-700'
                          : 'bg-slate-200/80 text-slate-500'
                    }`}
                  >
                    {nic.kind === 'physical'
                      ? ct.physicalNic
                      : nic.kind === 'tailscale'
                        ? ct.tailscaleNic
                        : ct.virtualNic}
                  </span>
                  <span className="max-w-28 truncate text-[10.5px] text-slate-500">{nic.name}</span>
                  <span className="font-mono text-[11px] text-slate-800">{nic.url}</span>
                  <button
                    type="button"
                    onClick={() => void copyText(nic.url)}
                    className="inline-flex items-center gap-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-sky-700 shadow-2xs hover:bg-sky-50"
                  >
                    {copiedUrl === nic.url ? (
                      <Check className="h-3 w-3 text-emerald-600" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {copiedUrl === nic.url ? ct.copied : ct.copyUrl}
                  </button>
                </div>
              ))}
            </div>
            {virtualNics.length > 0 && primaryNics.length > 0 && (
              <button
                type="button"
                onClick={() => setShowVirtualNics((v) => !v)}
                className="text-[10.5px] font-medium text-slate-400 hover:text-slate-600"
              >
                {showVirtualNics
                  ? isZh
                    ? '隐藏虚拟网卡（WSL / Docker / 代理）'
                    : 'Hide virtual adapters'
                  : isZh
                    ? `显示 ${virtualNics.length} 个虚拟网卡`
                    : `Show ${virtualNics.length} virtual adapters`}
              </button>
            )}
          </div>
        )}

        {ch.allowLanAccess && lanInfo?.platform === 'win32' && (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-[10.5px] leading-relaxed text-slate-500">
            {ct.firewallHint}
          </div>
        )}
      </div>

      {/* 4. Paired Devices Management */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <div className="font-semibold text-slate-900">{ct.pairedDevicesTitle}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{ct.pairedDevicesDesc}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void refreshSessions()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
        </div>

        {sessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-3 text-center text-[11px] text-slate-400">
            {ct.noPairedDevices}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
            {sessions.map((sess) => (
              <div
                key={sess.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                    {/iPhone|iPad|Android|Mobile/i.test(sess.deviceName) ? (
                      <Smartphone className="h-3.5 w-3.5" />
                    ) : (
                      <Laptop className="h-3.5 w-3.5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate font-semibold text-slate-900">
                        {sess.deviceName}
                      </span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] uppercase text-slate-600">
                        {sess.channel}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                      <span>
                        {ct.lastSeen}: {formatRelativeTime(sess.lastSeenAt, isZh)}
                      </span>
                      {sess.lastIp && <span className="font-mono">{sess.lastIp}</span>}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={revokingId === sess.id}
                  onClick={() => void handleRevokeSession(sess.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[10.5px] font-medium text-rose-700 hover:border-rose-200 hover:bg-rose-50 disabled:opacity-50"
                >
                  {revokingId === sess.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Trash2 className="h-3 w-3" />
                  )}
                  <span>{ct.revokeDevice}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5. Outbound IM Webhooks */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-start gap-2.5">
          <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
          <div>
            <div className="font-semibold text-slate-900">{ct.webhookTitle}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">{ct.webhookDesc}</div>
          </div>
        </div>

        <div className="space-y-2">
          {ch.webhooks.map((wh) => (
            <div
              key={wh.id}
              className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3"
            >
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
                    <span className="font-mono text-[10px] text-slate-600">
                      {testStatus[wh.id]}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleTest(wh)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Send className="h-3 w-3 text-sky-600" />
                    {ct.testWebhook}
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
                <span className="text-slate-500">{ct.eventsLabel}</span>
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
                      {ct.eventNames[ev]}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAddWebhook}
          className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2"
        >
          <input
            value={whName}
            onChange={(e) => setWhName(e.target.value)}
            placeholder={ct.whName}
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
            placeholder={ct.whUrl}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white sm:col-span-2"
            required
          />
          <input
            type="password"
            value={whSecret}
            onChange={(e) => setWhSecret(e.target.value)}
            placeholder={ct.whSecret}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {ct.addWebhook}
          </button>
        </form>
      </div>
    </div>
  );
}
