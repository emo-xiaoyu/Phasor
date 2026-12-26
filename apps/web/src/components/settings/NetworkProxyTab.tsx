import type { ProxySettings } from '@phasor/protocol';
import { Activity, Check } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

export function NetworkProxyTab() {
  const { settings, systemProxy, saveSettings } = usePhasorStore();
  const { t } = useI18n();

  const [proxy, setProxy] = useState<ProxySettings>(settings.proxy);
  const [saved, setSaved] = useState(false);
  const [testUrl, setTestUrl] = useState('https://api.openai.com');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings({ proxy });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testEndpoint(testUrl);
      setTestResult(res.detail);
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{t.settings.proxyTab.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.proxyTab.subtitle}</p>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
      >
        <div>
          <label className="mb-2 block font-semibold text-slate-800">
            {t.settings.proxyTab.modeLabel}
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(['system', 'manual', 'direct'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setProxy((p) => ({ ...p, mode }))}
                className={`rounded-xl border px-3 py-2 font-medium transition ${
                  proxy.mode === mode
                    ? 'border-sky-500 bg-sky-50 text-sky-900'
                    : 'border-slate-200 bg-slate-50/70 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {t.settings.proxyTab.modes[mode]}
              </button>
            ))}
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            {t.settings.proxyTab.detectedLabel}{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
              {systemProxy ?? t.settings.proxyTab.noneDetected}
            </code>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block font-medium text-slate-700">
              {t.settings.proxyTab.proxyUrlLabel}
            </label>
            <input
              value={proxy.proxyUrl}
              onChange={(e) => setProxy((p) => ({ ...p, proxyUrl: e.target.value }))}
              disabled={proxy.mode !== 'manual'}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white disabled:opacity-50"
            />
          </div>
          <div>
            <label className="mb-1 block font-medium text-slate-700">
              {t.settings.proxyTab.noProxyLabel}
            </label>
            <input
              value={proxy.noProxy}
              onChange={(e) => setProxy((p) => ({ ...p, noProxy: e.target.value }))}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800"
          >
            {saved && <Check className="h-3.5 w-3.5 text-emerald-400" />}
            {t.settings.proxyTab.saveProxy}
          </button>
        </div>
      </form>

      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="mb-2 font-semibold text-slate-900">{t.settings.proxyTab.testTitle}</div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={testUrl}
            onChange={(e) => setTestUrl(e.target.value)}
            className="min-w-[240px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
          />
          <button
            type="button"
            disabled={testing}
            onClick={() => void handleTest()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <Activity className="h-3.5 w-3.5 text-sky-600" />
            {t.settings.proxyTab.testBtn}
          </button>
        </div>
        {testResult && (
          <div className="mt-2 rounded-lg bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-700">
            {testResult}
          </div>
        )}
      </div>
    </div>
  );
}
