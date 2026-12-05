import type { AgentId, AgentLoginMode } from '@phasor/protocol';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  ShieldAlert,
  Sparkles,
  Terminal,
  X
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api, openExternalBrowserUrl } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

const DEFAULT_ENV_KEY: Partial<Record<AgentId, string>> = {
  claude: 'ANTHROPIC_API_KEY',
  codex: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  antigravity: 'GEMINI_API_KEY',
  opencode: 'OPENAI_API_KEY',
  pi: 'OPENAI_API_KEY',
  dsh: 'DEEPSEEK_API_KEY'
};

export function AgentAuthModal() {
  const {
    agents,
    quotas,
    authModalState,
    activeLoginSession,
    closeAuthModal,
    closeSettings,
    setShowTerminal,
    startAgentLogin,
    submitAgentLoginCode,
    cancelAgentLogin,
    bootstrap
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';

  const agent = agents.find((a) => a.id === authModalState?.agentId);
  const existingProfiles = quotas.filter((q) => q.agentId === authModalState?.agentId);
  const hasSignedIn = existingProfiles.some((p) => p.authenticated);

  const [mode, setMode] = useState<'oauth' | 'apikey'>('oauth');
  const [createNewSlot, setCreateNewSlot] = useState(false);
  const [setAsDefault, setSetAsDefault] = useState(true);
  const [loginMode, setLoginMode] = useState<AgentLoginMode>('browser_oauth');
  const [authCode, setAuthCode] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showManualCode, setShowManualCode] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  // API Key form fields
  const [acctName, setAcctName] = useState('');
  const [planLabel, setPlanLabel] = useState('');
  const [envKey, setEnvKey] = useState('API_KEY');
  const [envValue, setEnvValue] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  useEffect(() => {
    if (!authModalState?.open || !agent) return;
    const initial =
      authModalState.initialMode ?? (agent.supportsOAuthLogin ? 'oauth' : 'apikey');
    setMode(initial);
    setCreateNewSlot(
      authModalState.createNewSlot !== undefined
        ? authModalState.createNewSlot
        : !authModalState.profileId && hasSignedIn
    );
    setSetAsDefault(true);
    setLoginMode('browser_oauth');
    setAuthCode('');
    setShowManualCode(false);
    setErrorText(null);
    setAcctName('');
    setPlanLabel('');
    setEnvKey(DEFAULT_ENV_KEY[agent.id] ?? 'API_KEY');
    setEnvValue('');
  }, [authModalState?.open, authModalState?.agentId, authModalState?.profileId, authModalState?.createNewSlot, authModalState?.initialMode]);

  if (!authModalState?.open || !agent) return null;

  const sessionForAgent =
    activeLoginSession && activeLoginSession.agentId === agent.id ? activeLoginSession : null;
  const isRunning =
    sessionForAgent?.status === 'starting' ||
    sessionForAgent?.status === 'waiting_browser' ||
    sessionForAgent?.status === 'waiting_code';

  const copyText = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleStartOAuth = async () => {
    setErrorText(null);
    try {
      await startAgentLogin({
        agentId: agent.id,
        profileId: createNewSlot ? null : (authModalState.profileId ?? null),
        createNewSlot,
        setAsDefault,
        loginMode
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSubmitCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sessionForAgent || !authCode.trim()) return;
    await submitAgentLoginCode(sessionForAgent.id, authCode.trim());
    setAuthCode('');
  };

  const handleSaveApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!acctName.trim() || !envKey.trim() || !envValue.trim()) return;
    setSavingKey(true);
    setErrorText(null);
    try {
      await api.createQuota({
        name: acctName.trim(),
        agentId: agent.id,
        envOverrides: { [envKey.trim()]: envValue.trim() },
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: setAsDefault,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        accountEmail: acctName.includes('@') ? acctName.trim() : null,
        planLabel: planLabel.trim() || 'API Key'
      });
      await bootstrap();
      closeAuthModal();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingKey(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
      onClick={closeAuthModal}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="phasor-animate-in flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_28px_70px_-15px_rgba(15,23,42,0.28)]"
      >
        <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white shadow-2xs">
              <AgentBrandIcon agentId={agent.id} size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {agent.label} · {t.settings.agentAuthModal.titleSuffix}
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.agentAuthModal.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Mode Switcher */}
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {agent.supportsOAuthLogin && (
              <button
                type="button"
                onClick={() => setMode('oauth')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                  mode === 'oauth' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Globe className="h-3.5 w-3.5 text-sky-600" />
                <span>{t.settings.agentAuthModal.oauthTab}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMode('apikey')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                mode === 'apikey' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5 text-amber-600" />
              <span>{t.settings.agentAuthModal.apiKeyTab}</span>
            </button>
          </div>

          {errorText && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[11px] text-rose-800">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
              <span>{errorText}</span>
            </div>
          )}

          {mode === 'oauth' && agent.supportsOAuthLogin ? (
            <div className="space-y-4">
              {!agent.available && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-800">
                  {isZh
                    ? `请先安装 ${agent.label} CLI，然后再进行浏览器 OAuth 登录。`
                    : `Install ${agent.label} CLI first before running browser OAuth sign-in.`}
                </div>
              )}

              <div className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                <label className="flex cursor-pointer items-start gap-2 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={createNewSlot}
                    disabled={isRunning}
                    onChange={(e) => setCreateNewSlot(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-sky-600"
                  />
                  <span>{t.settings.agentAuthModal.isolatedSlotLabel}</span>
                </label>

                <label className="flex cursor-pointer items-start gap-2 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={setAsDefault}
                    disabled={isRunning}
                    onChange={(e) => setSetAsDefault(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-sky-600"
                  />
                  <span>{t.settings.agentAuthModal.setDefaultLabel}</span>
                </label>

                {agent.supportsDeviceAuth && (
                  <div className="pt-1">
                    <div className="mb-1.5 text-[11px] font-medium text-slate-600">
                      {t.settings.agentAuthModal.loginMethodLabel}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => setLoginMode('browser_oauth')}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                          loginMode === 'browser_oauth'
                            ? 'border-sky-300 bg-sky-50 text-sky-800'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {t.settings.agentAuthModal.methodBrowser}
                      </button>
                      <button
                        type="button"
                        disabled={isRunning}
                        onClick={() => setLoginMode('device_auth')}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                          loginMode === 'device_auth'
                            ? 'border-sky-300 bg-sky-50 text-sky-800'
                            : 'border-slate-200 bg-white text-slate-600'
                        }`}
                      >
                        {t.settings.agentAuthModal.methodDevice}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={!agent.available || isRunning}
                  onClick={() => void handleStartOAuth()}
                  className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-40"
                >
                  {isRunning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ExternalLink className="h-3.5 w-3.5" />
                  )}
                  <span>{t.settings.agentAuthModal.startBrowserLogin}</span>
                </button>

                {isRunning && sessionForAgent && (
                  <button
                    type="button"
                    onClick={() => void cancelAgentLogin(sessionForAgent.id)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-600 hover:bg-slate-50"
                  >
                    {t.settings.agentAuthModal.cancelLogin}
                  </button>
                )}
              </div>

              {/* Active Session Status */}
              {sessionForAgent && (
                <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {sessionForAgent.status === 'completed' ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      ) : sessionForAgent.status === 'failed' || sessionForAgent.status === 'cancelled' ? (
                        <ShieldAlert className="h-4 w-4 text-rose-500" />
                      ) : (
                        <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
                      )}
                      <span className="font-semibold text-slate-800">
                        {sessionForAgent.status === 'completed'
                          ? t.settings.agentAuthModal.loginCompleted
                          : sessionForAgent.status === 'failed' || sessionForAgent.status === 'cancelled'
                            ? `${t.settings.agentAuthModal.loginFailed}: ${sessionForAgent.errorMessage ?? ''}`
                            : sessionForAgent.status === 'waiting_code'
                              ? t.settings.agentAuthModal.waitingCode
                              : sessionForAgent.status === 'waiting_browser'
                                ? t.settings.agentAuthModal.waitingBrowser
                                : t.settings.agentAuthModal.startingLogin}
                      </span>
                    </div>
                    {sessionForAgent.detectedEmail && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        {sessionForAgent.detectedEmail}
                      </span>
                    )}
                  </div>

                  {sessionForAgent.authUrl && (
                    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sky-200 bg-white p-2.5">
                      <button
                        type="button"
                        onClick={() => void openExternalBrowserUrl(sessionForAgent.authUrl!)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700"
                      >
                        <ExternalLink className="h-3 w-3" />
                        {t.settings.agentAuthModal.openBrowserAgain}
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyText('url', sessionForAgent.authUrl!)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                      >
                        {copiedKey === 'url' ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedKey === 'url'
                          ? t.settings.agentAuthModal.copied
                          : t.settings.agentAuthModal.copyLink}
                      </button>
                      <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-400">
                        {sessionForAgent.authUrl}
                      </span>
                    </div>
                  )}

                  {sessionForAgent.deviceCode && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                      <div>
                        <div className="text-[10px] font-medium text-amber-700">
                          {t.settings.agentAuthModal.deviceCodeLabel}
                        </div>
                        <div className="font-mono text-base font-bold tracking-widest text-amber-950">
                          {sessionForAgent.deviceCode}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void copyText('code', sessionForAgent.deviceCode!)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100"
                      >
                        {copiedKey === 'code' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        {copiedKey === 'code' ? t.settings.agentAuthModal.copied : 'Copy'}
                      </button>
                    </div>
                  )}

                  {(sessionForAgent.needsCodeInput || showManualCode) && isRunning && (
                    <form onSubmit={handleSubmitCode} className="flex items-center gap-2">
                      <input
                        value={authCode}
                        onChange={(e) => setAuthCode(e.target.value)}
                        placeholder={t.settings.agentAuthModal.codePlaceholder}
                        className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400"
                      />
                      <button
                        type="submit"
                        disabled={!authCode.trim()}
                        className="rounded-lg bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                      >
                        {t.settings.agentAuthModal.submitCode}
                      </button>
                    </form>
                  )}

                  {!sessionForAgent.needsCodeInput && !showManualCode && isRunning && (
                    <button
                      type="button"
                      onClick={() => setShowManualCode(true)}
                      className="text-[10px] text-slate-400 underline hover:text-slate-700"
                    >
                      {isZh ? '页面返回了授权码？点击手动粘贴' : 'Have an authorization code? Paste manually'}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSaveApiKey} className="space-y-3">
              {agent.consoleKeyUrl && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/50 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-[11px] text-sky-900">
                    <Sparkles className="h-3.5 w-3.5 text-sky-600" />
                    <span>
                      {isZh
                        ? `前往 ${agent.label} 官方控制台创建或复制 API Key`
                        : `Open ${agent.label} console in browser to get an API Key`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openExternalBrowserUrl(agent.consoleKeyUrl!)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {t.settings.agentAuthModal.openConsoleKey}
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <input
                  value={acctName}
                  onChange={(e) => setAcctName(e.target.value)}
                  placeholder={t.settings.agentAuthModal.accountNamePlaceholder}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                  required
                />
                <input
                  value={planLabel}
                  onChange={(e) => setPlanLabel(e.target.value)}
                  placeholder={t.settings.agentAuthModal.planPlaceholder}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                />
                <input
                  value={envKey}
                  onChange={(e) => setEnvKey(e.target.value)}
                  placeholder="ENV KEY"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                  required
                />
                <input
                  type="password"
                  value={envValue}
                  onChange={(e) => setEnvValue(e.target.value)}
                  placeholder={t.settings.agentAuthModal.apiKeyPlaceholder}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                  required
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-slate-700">
                  <input
                    type="checkbox"
                    checked={setAsDefault}
                    onChange={(e) => setSetAsDefault(e.target.checked)}
                    className="rounded border-slate-300 text-sky-600"
                  />
                  <span>{t.settings.agentAuthModal.setDefaultLabel}</span>
                </label>
                <div className="flex items-center gap-2">
                  {(agent.id === 'pi' || agent.id === 'opencode' || agent.id === 'antigravity') && (
                    <button
                      type="button"
                      onClick={() => {
                        closeAuthModal();
                        closeSettings();
                        setShowTerminal(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Terminal className="h-3.5 w-3.5 text-slate-500" />
                      <span>{isZh ? '打开内置终端进行交互式登录' : 'Open Terminal for CLI Login'}</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingKey}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    {savingKey ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Terminal className="h-3.5 w-3.5" />}
                    <span>{t.settings.agentAuthModal.saveApiKeyAccount}</span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
