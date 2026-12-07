import type { CustomMcpServer, DiscoveredMcpServer, McpProbeResult } from '@phasor/protocol';
import { Activity, Check, Copy, FolderOpen, KeyRound, Plug, Plus, RefreshCw, Server, Share2, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

export function McpServersTab() {
  const { settings, saveSettings } = usePhasorStore();
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';
  const [servers, setServers] = useState<DiscoveredMcpServer[]>([]);
  const [builtinMcp, setBuiltinMcp] = useState<{
    httpUrl: string;
    stdioCommand: string;
    stdioArgs: string[];
    tools: Array<{ name: string; description: string }>;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [probingId, setProbingId] = useState<string | null>(null);
  const [probeResults, setProbeResults] = useState<Record<string, McpProbeResult>>({});
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [transport, setTransport] = useState<'stdio' | 'http'>('stdio');
  const [command, setCommand] = useState('');
  const [argsText, setArgsText] = useState('');
  const [url, setUrl] = useState('');

  const loadServers = async () => {
    setLoading(true);
    try {
      setServers(await api.listMcpServers());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadServers();
    void api.getMcpServerInfo().then(setBuiltinMcp).catch(() => {});
  }, [settings.mcp.servers]);

  const copySnippet = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleProbe = async (srv: DiscoveredMcpServer) => {
    setProbingId(srv.id);
    try {
      const res = await api.probeMcp({
        transport: srv.transport,
        command: srv.command,
        args: srv.args,
        url: srv.url
      });
      setProbeResults((prev) => ({ ...prev, [srv.id]: res }));
    } finally {
      setProbingId(null);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (transport === 'stdio' && !command.trim()) return;
    if (transport === 'http' && !url.trim()) return;

    const item: CustomMcpServer = {
      id: `mcp-${Date.now()}`,
      name: name.trim(),
      transport,
      command: transport === 'stdio' ? command.trim() : '',
      args: transport === 'stdio' ? argsText.split(/\s+/).filter(Boolean) : [],
      url: transport === 'http' ? url.trim() : '',
      enabled: true
    };
    await saveSettings({
      mcp: { servers: [...settings.mcp.servers, item] }
    });
    setName('');
    setCommand('');
    setArgsText('');
    setUrl('');
  };

  const handleDeleteCustom = async (id: string) => {
    await saveSettings({
      mcp: { servers: settings.mcp.servers.filter((s) => s.id !== id) }
    });
  };

  const handleSync = async () => {
    const res = await api.syncMcpToLocal();
    setSyncMsg(`${t.settings.mcpTab.syncSuccess} ${res.syncedPaths.join(', ')}`);
    setTimeout(() => setSyncMsg(null), 4000);
    await loadServers();
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">{t.settings.mcpTab.title}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.mcpTab.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          {settings.mcp.servers.length > 0 && (
            <button
              type="button"
              onClick={() => void handleSync()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 font-medium text-sky-800 hover:bg-sky-100"
            >
              <Share2 className="h-3.5 w-3.5" />
              {t.settings.mcpTab.syncBtn}
            </button>
          )}
          <button
            type="button"
            onClick={() => void loadServers()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t.settings.mcpTab.refreshBtn}
          </button>
        </div>
      </div>

      {/* Built-in Phasor Local MCP Server */}
      {builtinMcp && (
        <div className="space-y-3 rounded-2xl border border-sky-200/80 bg-sky-50/40 p-4 shadow-2xs">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <Server className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
              <div>
                <div className="font-semibold text-slate-900">
                  {isZh ? 'Phasor 内置本地 MCP Server' : 'Phasor Built-in Local MCP Server'}
                </div>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  {isZh
                    ? '将 Phasor 看板任务、状态流转、交棒与交付物读取暴露为标准 MCP 工具，支持外部 Agent 自主协作。'
                    : 'Exposes Phasor board tasks, status transitions, handover, and worktree artifacts as standard MCP tools.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                void copySnippet(
                  'stdio-json',
                  JSON.stringify(
                    {
                      mcpServers: {
                        phasor: {
                          command: builtinMcp.stdioCommand,
                          args: builtinMcp.stdioArgs
                        }
                      }
                    },
                    null,
                    2
                  )
                )
              }
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
            >
              {copiedKey === 'stdio-json' ? (
                <Check className="h-3 w-3" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
              <span>
                {copiedKey === 'stdio-json'
                  ? isZh
                    ? '已复制 JSON'
                    : 'Copied JSON'
                  : isZh
                    ? '复制 Stdio 配置'
                    : 'Copy Stdio Config'}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-white px-3 py-2 font-mono text-[10px] text-slate-700">
            <span className="rounded bg-sky-50 px-1.5 py-0.5 font-semibold text-sky-700">
              HTTP JSON-RPC
            </span>
            <span className="min-w-0 flex-1 truncate">{builtinMcp.httpUrl}</span>
            <button
              type="button"
              onClick={() => void copySnippet('http', builtinMcp.httpUrl)}
              className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 font-sans text-[10px] font-medium text-slate-700 hover:bg-slate-200"
            >
              {copiedKey === 'http' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copiedKey === 'http' ? (isZh ? '已复制' : 'Copied') : isZh ? '复制' : 'Copy'}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {builtinMcp.tools.map((tool) => (
              <span
                key={tool.name}
                title={tool.description}
                className="rounded-md border border-sky-200/70 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-700"
              >
                {tool.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {syncMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800">
          {syncMsg}
        </div>
      )}

      {/* Server List */}
      {servers.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-[11px] text-slate-400">
          {t.settings.mcpTab.noServers}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          {servers.map((srv) => {
            const probe = probeResults[srv.id];
            return (
              <div key={srv.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Plug className="h-3.5 w-3.5 text-sky-600" />
                      <span className="font-semibold text-slate-900">{srv.name}</span>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                        {srv.source}
                      </span>
                      <span className="rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] text-violet-700">
                        {srv.transport}
                      </span>
                    </div>
                    <div className="mt-1 truncate font-mono text-[11px] text-slate-500">
                      {srv.transport === 'http'
                        ? srv.url
                        : `${srv.command ?? ''} ${srv.args.join(' ')}`.trim()}
                    </div>
                    {srv.envKeys.length > 0 && (
                      <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-slate-500">
                        <KeyRound className="h-3 w-3 text-amber-500" />
                        <span>{t.settings.mcpTab.envKeysLabel}</span>
                        {srv.envKeys.map((k) => (
                          <span key={k} className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-amber-800">
                            {k}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={probingId === srv.id}
                      onClick={() => void handleProbe(srv)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                    >
                      <Activity className="h-3 w-3 text-emerald-600" />
                      {probingId === srv.id ? t.settings.mcpTab.probing : t.settings.mcpTab.probeBtn}
                    </button>
                    {srv.configPath && (
                      <button
                        type="button"
                        onClick={() => void api.openLocalPath(srv.configPath!)}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-sky-600"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {srv.source === 'phasor' && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteCustom(srv.id)}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {probe && (
                  <div
                    className={`rounded-xl border px-3 py-2 text-[11px] ${
                      probe.ok
                        ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                        : 'border-rose-200 bg-rose-50/70 text-rose-800'
                    }`}
                  >
                    <div className="flex items-center justify-between font-medium">
                      <span>
                        {probe.serverName ? `${probe.serverName} ${probe.serverVersion ?? ''} · ` : ''}
                        {probe.detail}
                      </span>
                      <span className="font-mono">{probe.latencyMs}ms</span>
                    </div>
                    {probe.toolNames.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {probe.toolNames.slice(0, 12).map((tn) => (
                          <span key={tn} className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px]">
                            {tn}
                          </span>
                        ))}
                        {probe.toolNames.length > 12 && (
                          <span className="text-[10px]">+{probe.toolNames.length - 12}</span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add Custom MCP Server */}
      <form onSubmit={handleAdd} className="space-y-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="font-semibold text-slate-900">{t.settings.mcpTab.addTitle}</div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={t.settings.mcpTab.nameLabel}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            required
          />
          <select
            value={transport}
            onChange={(e) => setTransport(e.target.value as 'stdio' | 'http')}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400"
          >
            <option value="stdio">stdio</option>
            <option value="http">http</option>
          </select>
          {transport === 'stdio' ? (
            <>
              <input
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder={t.settings.mcpTab.commandLabel}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
                required
              />
              <input
                value={argsText}
                onChange={(e) => setArgsText(e.target.value)}
                placeholder={t.settings.mcpTab.argsLabel}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              />
            </>
          ) : (
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder={t.settings.mcpTab.urlLabel}
              className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              required
            />
          )}
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3.5 py-1.5 font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.settings.mcpTab.addBtn}
          </button>
        </div>
      </form>
    </div>
  );
}
