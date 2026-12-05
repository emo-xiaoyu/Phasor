import type { SshHostProfile, WslDistroInfo } from '@phasor/protocol';
import { Activity, Plus, RefreshCw, Server, Terminal, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

export function RemoteHostsTab() {
  const { settings, saveSettings } = usePhasorStore();
  const { t } = useI18n();
  const remote = settings.remote;

  const [distros, setDistros] = useState<WslDistroInfo[]>([]);
  const [loadingWsl, setLoadingWsl] = useState(false);

  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('22');
  const [user, setUser] = useState('root');
  const [identityFile, setIdentityFile] = useState('');
  const [remotePath, setRemotePath] = useState('~');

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

  useEffect(() => {
    void loadWsl();
  }, []);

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
      enabled: true
    };
    await saveSettings({
      remote: { ...remote, sshHosts: [...remote.sshHosts, item] }
    });
    setName('');
    setHost('');
    setPort('22');
    setIdentityFile('');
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
              <div key={h.id} className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{h.name}</span>
                      <span className="font-mono text-[11px] text-slate-600">
                        {h.user}@{h.host}:{h.port}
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
                      {testingId === h.id ? t.settings.remoteTab.testingSsh : t.settings.remoteTab.testSsh}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void saveSettings({
                          remote: {
                            ...remote,
                            sshHosts: remote.sshHosts.filter((x) => x.id !== h.id)
                          }
                        })
                      }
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

        <form onSubmit={handleAddSsh} className="grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-3">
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
          <div className="flex items-center gap-2">
            <input
              value={remotePath}
              onChange={(e) => setRemotePath(e.target.value)}
              placeholder={t.settings.remoteTab.sshPath}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            />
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
    </div>
  );
}
