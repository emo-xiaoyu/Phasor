import type { RemoteAccessOverview, SshHostProfile, WslDistroInfo } from '@phasor/protocol';
import {
  Activity,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
  Trash2,
  Unlink
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

export function RemoteHostsTab() {
  const {
    settings,
    saveSettings,
    openSettings,
    runtimeTargets,
    activeTargetId,
    switchingTargetId,
    refreshRuntimeTargets,
    connectRuntimeTarget,
    selectRuntimeTarget,
    disconnectRuntimeTarget
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const remote = settings.remote;
  const relayCfg = remote.relay ?? {
    enabled: false,
    relayUrl: '',
    deviceId: '',
    sharedSecret: '',
    e2eeEnabled: true
  };

  const [distros, setDistros] = useState<WslDistroInfo[]>([]);
  const [loadingWsl, setLoadingWsl] = useState(false);
  const [loadingTargets, setLoadingTargets] = useState(false);
  const [targetError, setTargetError] = useState<string | null>(null);
  const [tunnelOverview, setTunnelOverview] = useState<RemoteAccessOverview | null>(null);
  const [loadingTunnels, setLoadingTunnels] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [generatingRelay, setGeneratingRelay] = useState(false);

  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [user, setUser] = useState('root');
  const [identityFile, setIdentityFile] = useState('');
  const [remotePath, setRemotePath] = useState('~');
  const [remoteDaemonPort, setRemoteDaemonPort] = useState('4318');
  const [remoteDaemonCommand, setRemoteDaemonCommand] = useState('');
  const [autoBootstrap, setAutoBootstrap] = useState(true);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [sshResults, setSshResults] = useState<
    Record<string, { ok: boolean; latencyMs: number; banner: string; sshAuthOk: boolean }>
  >({});

  const loadWsl = async () => {
    setLoadingWsl(true);
    try {
      setDistros(await api.listWslDistros());
    } finally {
      setLoadingWsl(false);
    }
  };

  const loadTargets = async () => {
    setLoadingTargets(true);
    try {
      await refreshRuntimeTargets();
    } finally {
      setLoadingTargets(false);
    }
  };

  const loadTunnels = async () => {
    setLoadingTunnels(true);
    try {
      setTunnelOverview(await api.getRemoteTunnels());
    } catch {
      // Ignore probe errors
    } finally {
      setLoadingTunnels(false);
    }
  };

  useEffect(() => {
    void loadWsl();
    void loadTargets();
    void loadTunnels();
  }, []);

  const [relayUrlDraft, setRelayUrlDraft] = useState(relayCfg.relayUrl);
  const [relayDeviceIdDraft, setRelayDeviceIdDraft] = useState(relayCfg.deviceId);
  const [relaySecretDraft, setRelaySecretDraft] = useState('');

  useEffect(() => {
    setRelayUrlDraft(relayCfg.relayUrl);
  }, [relayCfg.relayUrl]);

  useEffect(() => {
    setRelayDeviceIdDraft(relayCfg.deviceId);
  }, [relayCfg.deviceId]);

  const updateRelay = async (patch: Partial<typeof relayCfg>) => {
    await saveSettings({
      remote: {
        ...remote,
        relay: { ...relayCfg, ...patch }
      }
    });
    void loadTunnels();
  };

  const handleGenerateRelayCreds = async () => {
    setGeneratingRelay(true);
    try {
      const creds = await api.generateRelaySecret();
      await updateRelay({
        deviceId: creds.deviceId,
        sharedSecret: creds.sharedSecret,
        e2eeEnabled: true
      });
    } finally {
      setGeneratingRelay(false);
    }
  };

  const handleCopyUrl = (url: string) => {
    void navigator.clipboard?.writeText(url);
    setCopiedUrl(url);
    setTimeout(() => setCopiedUrl((cur) => (cur === url ? null : cur)), 2000);
  };

  const handleConnect = async (targetId: string) => {
    setTargetError(null);
    try {
      const state = await connectRuntimeTarget(targetId);
      if (state.status === 'error' && state.error) {
        setTargetError(state.error);
      }
    } catch (err) {
      setTargetError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSelect = async (targetId: string) => {
    setTargetError(null);
    try {
      await selectRuntimeTarget(targetId);
    } catch (err) {
      setTargetError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDisconnect = async (targetId: string) => {
    setTargetError(null);
    try {
      await disconnectRuntimeTarget(targetId);
    } catch (err) {
      setTargetError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddSsh = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !host.trim() || !user.trim()) return;
    const item: SshHostProfile = {
      id: `ssh-${Date.now()}`,
      name: name.trim(),
      host: host.trim(),
      port: Number(port) || 22,
      user: user.trim(),
      identityFile: identityFile.trim(),
      remoteWorkspacePath: remotePath.trim() || '~',
      remoteDaemonPort: Number(remoteDaemonPort) || 4318,
      remoteDaemonCommand: remoteDaemonCommand.trim(),
      autoBootstrap,
      enabled: true
    };
    await saveSettings({
      remote: { ...remote, sshHosts: [...remote.sshHosts, item] }
    });
    await refreshRuntimeTargets();
    setName('');
    setHost('');
    setPort('22');
    setIdentityFile('');
    setRemoteDaemonPort('4318');
    setRemoteDaemonCommand('');
    setAutoBootstrap(true);
  };

  const handleTestSsh = async (h: SshHostProfile) => {
    setTestingId(h.id);
    try {
      const res = await api.testSshHost({
        host: h.host,
        port: h.port,
        user: h.user,
        identityFile: h.identityFile
      });
      setSshResults((p) => ({ ...p, [h.id]: res }));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{t.settings.remoteTab.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.remoteTab.subtitle}</p>
      </div>

      {/* Direction Helper: Phone -> Desktop Access moved to unified Mobile & Remote Access tab */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/50 px-4 py-3">
        <div className="text-[11px] text-slate-700">
          {isZh
            ? '想用手机扫码查看并操控当前桌面端会话（局域网 / Cloudflare / Tailscale HTTPS）？请前往「手机与远程访问」一站式开启。'
            : 'Want to access this desktop workbench from your phone (LAN / Cloudflare / Tailscale HTTPS)? Manage tunnels and QR pairing in Mobile & Remote Access.'}
        </div>
        <button
          type="button"
          onClick={() => openSettings('channels')}
          className="shrink-0 rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800"
        >
          {isZh ? '前往手机与远程访问' : 'Open Mobile Access'}
        </button>
      </div>

      {/* RuntimeTarget Bridge & Switcher */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <Cpu className="h-4 w-4 text-sky-600" />
              <span>{t.settings.remoteTab.targetsTitle}</span>
            </div>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {t.settings.remoteTab.targetsSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTargets()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3 w-3 ${loadingTargets ? 'animate-spin' : ''}`} />
            {t.settings.remoteTab.refreshTargets}
          </button>
        </div>

        {targetError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
            {targetError}
          </div>
        )}

        <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
          {runtimeTargets.map(({ target, state }) => {
            const isActive = activeTargetId === target.id;
            const isBusy = switchingTargetId === target.id || state.status === 'connecting';
            const isConnected = state.status === 'connected';
            return (
              <div
                key={target.id}
                className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 ${
                  isActive ? 'bg-sky-50/50' : ''
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900">
                      {target.kind === 'local' ? t.settings.remoteTab.localLabel : target.label}
                    </span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-600">
                      {target.kind}
                    </span>
                    {isActive && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-semibold text-sky-800">
                        <CheckCircle2 className="h-3 w-3" />
                        {t.settings.remoteTab.activeBadge}
                      </span>
                    )}
                    {!isActive && isConnected && (
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
                        {t.settings.remoteTab.connectedBadge}
                      </span>
                    )}
                    {state.status === 'connecting' && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                        {t.settings.remoteTab.connectingBadge}
                      </span>
                    )}
                    {state.status === 'error' && (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700">
                        {t.settings.remoteTab.errorBadge}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
                    {state.localUrl && <span>{state.localUrl}</span>}
                    {state.platform && <span>{state.platform}</span>}
                    {state.hostname && <span>{state.hostname}</span>}
                    {typeof state.latencyMs === 'number' && isConnected && (
                      <span>{state.latencyMs}ms</span>
                    )}
                  </div>
                  {state.error && (
                    <div className="mt-1 text-[10px] text-rose-600">{state.error}</div>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {isConnected && !isActive && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleSelect(target.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                      {t.settings.remoteTab.switchTo}
                    </button>
                  )}
                  {!isConnected && target.kind !== 'local' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleConnect(target.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Link2 className="h-3 w-3" />
                      )}
                      {t.settings.remoteTab.connectAndSwitch}
                    </button>
                  )}
                  {isConnected && target.kind !== 'local' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleDisconnect(target.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-600 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                    >
                      <Unlink className="h-3 w-3" />
                      {t.settings.remoteTab.disconnect}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* WSL2 Distributions */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <Terminal className="h-4 w-4 text-sky-600" />
            <span>{t.settings.remoteTab.wslTitle}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadWsl()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`h-3 w-3 ${loadingWsl ? 'animate-spin' : ''}`} />
            {t.settings.remoteTab.refreshWsl}
          </button>
        </div>

        {distros.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-[11px] text-slate-400">
            {t.settings.remoteTab.noWsl}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
            {distros.map((d) => {
              const preferred = remote.preferredWslDistro === d.name;
              return (
                <div key={d.name} className="flex items-center justify-between px-3.5 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-900">{d.name}</span>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                      WSL {d.version}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        /running/i.test(d.state)
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {d.state}
                    </span>
                    {d.isDefault && (
                      <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700">
                        {t.settings.remoteTab.wslDefault}
                      </span>
                    )}
                  </div>
                  <input
                    type="radio"
                    name="wsl-pref"
                    checked={preferred}
                    onChange={() =>
                      void saveSettings({ remote: { ...remote, preferredWslDistro: d.name } })
                    }
                    className="h-4 w-4 cursor-pointer accent-sky-600"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SSH Remote Hosts */}
      <div className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="flex items-center gap-2 font-semibold text-slate-900">
          <Server className="h-4 w-4 text-violet-600" />
          <span>{t.settings.remoteTab.sshTitle}</span>
        </div>

        <div className="space-y-2">
          {remote.sshHosts.map((h) => {
            const res = sshResults[h.id];
            return (
              <div
                key={h.id}
                className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{h.name}</span>
                      <span className="font-mono text-[11px] text-slate-600">
                        {h.user}@{h.host}:{h.port}
                      </span>
                      <span className="rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] text-violet-700">
                        daemon :{h.remoteDaemonPort ?? 4318}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                      {h.remoteWorkspacePath}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={testingId === h.id}
                      onClick={() => void handleTestSsh(h)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <Activity className="h-3 w-3 text-emerald-600" />
                      {testingId === h.id
                        ? t.settings.remoteTab.testingSsh
                        : t.settings.remoteTab.testSsh}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await saveSettings({
                          remote: {
                            ...remote,
                            sshHosts: remote.sshHosts.filter((x) => x.id !== h.id)
                          }
                        });
                        await refreshRuntimeTargets();
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {res && (
                  <div
                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-[10px] ${
                      res.ok
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                        : 'border-rose-200 bg-rose-50 text-rose-800'
                    }`}
                  >
                    <span>
                      {res.banner} ·{' '}
                      {res.ok
                        ? res.sshAuthOk
                          ? t.settings.remoteTab.authReady
                          : t.settings.remoteTab.tcpOnly
                        : ''}
                    </span>
                    <span className="font-mono">{res.latencyMs}ms</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <form onSubmit={handleAddSsh} className="space-y-2.5 border-t border-slate-100 pt-3">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.settings.remoteTab.sshName}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              required
            />
            <input
              value={host}
              onChange={(e) => setHost(e.target.value)}
              placeholder={t.settings.remoteTab.sshHost}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              required
            />
            <input
              value={port}
              onChange={(e) => setPort(e.target.value)}
              placeholder={t.settings.remoteTab.sshPort}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            />
            <input
              value={user}
              onChange={(e) => setUser(e.target.value)}
              placeholder={t.settings.remoteTab.sshUser}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              required
            />
            <input
              value={identityFile}
              onChange={(e) => setIdentityFile(e.target.value)}
              placeholder={t.settings.remoteTab.sshKey}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            />
            <input
              value={remotePath}
              onChange={(e) => setRemotePath(e.target.value)}
              placeholder={t.settings.remoteTab.sshPath}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            />
            <input
              value={remoteDaemonPort}
              onChange={(e) => setRemoteDaemonPort(e.target.value)}
              placeholder={t.settings.remoteTab.sshDaemonPort}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            />
            <input
              value={remoteDaemonCommand}
              onChange={(e) => setRemoteDaemonCommand(e.target.value)}
              placeholder={t.settings.remoteTab.sshDaemonCmd}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white sm:col-span-2"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={autoBootstrap}
                onChange={(e) => setAutoBootstrap(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-sky-600"
              />
              <span>{t.settings.remoteTab.sshAutoBootstrap}</span>
            </label>
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.settings.remoteTab.addSsh}
            </button>
          </div>
        </form>
      </div>

      {/* Phase 5: Out-of-LAN Tunnels (Tailscale / Cloudflared) & E2EE WebSocket Relay */}
      <div className="space-y-3 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-2xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/80">
              <Globe className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-900">
                {isZh ? '外网穿透与 E2EE 远程中继' : 'Out-of-LAN Tunnels & E2EE Relay'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isZh
                  ? '自动探测 Tailscale / Cloudflare Tunnel 状态，并支持配置端到端加密远程中继通道供手机外网直连。'
                  : 'Auto-detect Tailscale & Cloudflare Tunnel and configure an E2EE WebSocket Relay for mobile access outside LAN.'}
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={loadingTunnels}
            onClick={() => void loadTunnels()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            {loadingTunnels ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{isZh ? '探测通道' : 'Probe'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {/* Tailscale Card */}
          <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">Tailscale</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  tunnelOverview?.tailscale.running
                    ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                    : tunnelOverview?.tailscale.installed
                      ? 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'
                      : 'bg-slate-100 text-slate-500'
                }`}
              >
                {tunnelOverview?.tailscale.running
                  ? isZh
                    ? '已连通'
                    : 'Connected'
                  : tunnelOverview?.tailscale.installed
                    ? isZh
                      ? '已安装未连接'
                      : 'Installed'
                    : isZh
                      ? '未检测到'
                      : 'Not Found'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {tunnelOverview?.tailscale.detail ||
                (isZh ? '点击探测检查本机状态' : 'Click Probe to check')}
            </div>
            {tunnelOverview && tunnelOverview.tailscale.accessUrls.length > 0 && (
              <div className="mt-2 space-y-1">
                {tunnelOverview.tailscale.accessUrls.map((url) => (
                  <div
                    key={url}
                    className="flex items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 font-mono text-[10.5px] text-slate-700"
                  >
                    <span className="truncate">{url}</span>
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(url)}
                      className="shrink-0 text-slate-400 hover:text-sky-600"
                    >
                      {copiedUrl === url ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Cloudflare Tunnel Card */}
          <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-900">Cloudflare Tunnel</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  tunnelOverview?.cloudflared.installed
                    ? 'bg-sky-50 text-sky-700 ring-1 ring-sky-200'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {tunnelOverview?.cloudflared.installed
                  ? isZh
                    ? '可用'
                    : 'Ready'
                  : isZh
                    ? '未检测到'
                    : 'Not Found'}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500">
              {tunnelOverview?.cloudflared.detail ||
                (isZh ? '点击探测检查本机状态' : 'Click Probe to check')}
            </div>
          </div>
        </div>

        {/* E2EE Relay Config */}
        <div className="rounded-xl border border-slate-200/80 bg-[var(--surface-subtle)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span className="text-xs font-semibold text-slate-900">
                {isZh ? 'E2EE WebSocket 远程中继' : 'E2EE WebSocket Relay'}
              </span>
              {tunnelOverview && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    tunnelOverview.relay.status === 'ready' ||
                    tunnelOverview.relay.status === 'connected'
                      ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                      : tunnelOverview.relay.status === 'error'
                        ? 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
                        : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {tunnelOverview.relay.status}
                </span>
              )}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-600">
              <input
                type="checkbox"
                checked={relayCfg.enabled}
                onChange={(e) => void updateRelay({ enabled: e.target.checked })}
                className="h-3.5 w-3.5 rounded accent-sky-600"
              />
              <span>{isZh ? '启用中继配置' : 'Enable Relay'}</span>
            </label>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-3">
            <input
              value={relayUrlDraft}
              onChange={(e) => setRelayUrlDraft(e.target.value)}
              onBlur={() => {
                if (relayUrlDraft !== relayCfg.relayUrl) {
                  void updateRelay({ relayUrl: relayUrlDraft });
                }
              }}
              placeholder="wss://relay.your-domain.com/ws"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
            />
            <input
              value={relayDeviceIdDraft}
              onChange={(e) => setRelayDeviceIdDraft(e.target.value)}
              onBlur={() => {
                if (relayDeviceIdDraft !== relayCfg.deviceId) {
                  void updateRelay({ deviceId: relayDeviceIdDraft });
                }
              }}
              placeholder={isZh ? '设备 ID（如 phasor-xxx）' : 'Device ID (phasor-xxx)'}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
            />
            <input
              type="password"
              value={relaySecretDraft}
              onChange={(e) => setRelaySecretDraft(e.target.value)}
              onBlur={() => {
                const trimmed = relaySecretDraft.trim();
                if (trimmed) {
                  setRelaySecretDraft('');
                  void updateRelay({ sharedSecret: trimmed });
                }
              }}
              placeholder={
                relayCfg.hasSharedSecret
                  ? '••••••••'
                  : isZh
                    ? 'E2EE 256-bit 配对密钥'
                    : 'E2EE 256-bit secret'
              }
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400"
            />
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600">
              <input
                type="checkbox"
                checked={relayCfg.e2eeEnabled}
                onChange={(e) => void updateRelay({ e2eeEnabled: e.target.checked })}
                className="h-3.5 w-3.5 rounded accent-sky-600"
              />
              <span>
                {isZh
                  ? '强制端到端加密（中继不可见明文）'
                  : 'Enforce E2EE (relay sees ciphertext only)'}
              </span>
            </label>
            <button
              type="button"
              disabled={generatingRelay}
              onClick={() => void handleGenerateRelayCreds()}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
            >
              <KeyRound className="h-3 w-3" />
              <span>
                {isZh ? '一键生成设备 ID 与 E2EE 密钥' : 'Generate Device ID & E2EE Secret'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
