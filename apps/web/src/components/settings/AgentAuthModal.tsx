import { type AgentId, type AgentLoginMode, PI_OFFICIAL_API_PROVIDERS } from '@phasor/protocol';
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
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { api, openExternalBrowserUrl } from '../../api';
import { useI18n } from '../../i18n';
import { modalBackdropVariants, modalPanelVariants } from '../../lib/motion';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

const DEFAULT_ENV_KEY: Partial<Record<AgentId, string>> = {
  claude: 'ANTHROPIC_API_KEY',
  codex: 'OPENAI_API_KEY',
  gemini: 'GEMINI_API_KEY',
  antigravity: 'GEMINI_API_KEY',
  opencode: 'OPENAI_API_KEY',
  codebuddy: 'CODEBUDDY_API_KEY',
  workbuddy: 'CODEBUDDY_API_KEY',
  pi: 'MINIMAX_API_KEY',
  omp: 'DEEPSEEK_API_KEY',
  grok: 'XAI_API_KEY',
  dsh: 'DEEPSEEK_API_KEY'
};

export function AgentAuthModal() {
  const {
    agents,
    quotas,
    authModalState,
    activeLoginSession,
    closeAuthModal,
    clearStaleLoginSession,
    closeSettings,
    openSettings,
    setShowTerminal,
    startAgentLogin,
    submitAgentLoginCode,
    cancelAgentLogin,
    refreshAgents,
    bootstrap
  } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';

  const rawAgent = agents.find((a) => a.id === authModalState?.agentId);
  const lastAgentRef = useRef(rawAgent);
  if (rawAgent) {
    lastAgentRef.current = rawAgent;
  }
  const agent = rawAgent ?? lastAgentRef.current;
  const existingProfiles = quotas.filter((q) => q.agentId === agent?.id);
  const hasSignedIn = existingProfiles.some((p) => p.authenticated);

  const supportsOAuth = Boolean(agent?.supportsOAuthLogin);
  const supportsApiKey = Boolean(agent?.supportsApiKeyInAccounts);
  const isPi = agent?.id === 'pi' || agent?.id === 'omp';
  const isAntigravity = agent?.id === 'antigravity';

  const [mode, setMode] = useState<'oauth' | 'apikey'>('oauth');
  const [createNewSlot, setCreateNewSlot] = useState(false);
  const [setAsDefault, setSetAsDefault] = useState(true);
  const [loginMode, setLoginMode] = useState<AgentLoginMode>('browser_oauth');
  const [selectedOAuthProvider, setSelectedOAuthProvider] = useState<string>('');
  const [authCode, setAuthCode] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showManualCode, setShowManualCode] = useState(false);
  const [startingOAuth, setStartingOAuth] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  // API Key form fields (dsh official key & Pi multi-vendor official key)
  const [selectedPiVendorId, setSelectedPiVendorId] = useState<string>(
    PI_OFFICIAL_API_PROVIDERS[0].id
  );
  const [acctName, setAcctName] = useState('');
  const [planLabel, setPlanLabel] = useState('');
  const [envKey, setEnvKey] = useState('DEEPSEEK_API_KEY');
  const [envValue, setEnvValue] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  const selectedPiVendor =
    PI_OFFICIAL_API_PROVIDERS.find((p) => p.id === selectedPiVendorId) ??
    PI_OFFICIAL_API_PROVIDERS[0];

  useEffect(() => {
    if (!authModalState?.open || !agent) return;
    const canOAuth = Boolean(agent.supportsOAuthLogin);
    const canKey = Boolean(agent.supportsApiKeyInAccounts);
    let initial: 'oauth' | 'apikey' = canOAuth ? 'oauth' : 'apikey';
    if (authModalState.initialMode === 'oauth' && canOAuth) initial = 'oauth';
    if (authModalState.initialMode === 'apikey' && canKey) initial = 'apikey';
    setMode(initial);
    setCreateNewSlot(
      agent.id === 'antigravity'
        ? false
        : authModalState.createNewSlot !== undefined
          ? authModalState.createNewSlot
          : !authModalState.profileId && hasSignedIn
    );
    setSetAsDefault(true);
    setLoginMode('browser_oauth');
    const requestedOAuth = authModalState.initialOAuthProvider
      ? agent.oauthProviders?.find(
          (p) => p.id.toLowerCase() === authModalState.initialOAuthProvider?.toLowerCase()
        )?.id
      : undefined;
    setSelectedOAuthProvider(requestedOAuth ?? agent.oauthProviders?.[0]?.id ?? '');
    setAuthCode('');
    setShowManualCode(false);
    setErrorText(null);

    if (agent.id === 'pi' || agent.id === 'omp') {
      const firstVendor = PI_OFFICIAL_API_PROVIDERS[0];
      setSelectedPiVendorId(firstVendor.id);
      setAcctName(firstVendor.label);
      setPlanLabel(firstVendor.id);
      setEnvKey(firstVendor.envKey);
    } else if (agent.id === 'dsh') {
      setAcctName('DeepSeek 官方 Key');
      setPlanLabel('按量计费');
      setEnvKey('DEEPSEEK_API_KEY');
    } else if (agent.id === 'codebuddy') {
      setAcctName('CodeBuddy API Key');
      setPlanLabel('CODEBUDDY_API_KEY');
      setEnvKey('CODEBUDDY_API_KEY');
    } else if (agent.id === 'workbuddy') {
      setAcctName('WorkBuddy API Key');
      setPlanLabel('CODEBUDDY_API_KEY');
      setEnvKey('CODEBUDDY_API_KEY');
    } else {
      setAcctName('');
      setPlanLabel('');
      setEnvKey(DEFAULT_ENV_KEY[agent.id] ?? 'API_KEY');
    }
    setEnvValue('');
  }, [
    authModalState?.open,
    authModalState?.agentId,
    authModalState?.profileId,
    authModalState?.createNewSlot,
    authModalState?.initialMode,
    authModalState?.initialOAuthProvider
  ]);

  useEffect(() => {
    if (!authModalState?.open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeAuthModal();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [authModalState?.open, closeAuthModal]);

  const completedSessionId =
    authModalState?.open &&
    agent &&
    activeLoginSession &&
    activeLoginSession.agentId === agent.id &&
    activeLoginSession.status === 'completed'
      ? activeLoginSession.id
      : null;

  useEffect(() => {
    if (!completedSessionId) return;
    let cancelled = false;
    const minVisibleDelay = new Promise((resolve) => setTimeout(resolve, 900));
    void Promise.all([refreshAgents().catch(() => {}), minVisibleDelay]).then(() => {
      if (!cancelled) {
        closeAuthModal();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [completedSessionId, refreshAgents, closeAuthModal]);

  if (!agent) return null;
  const isOpen = Boolean(authModalState?.open);

  const sessionForAgent =
    activeLoginSession && activeLoginSession.agentId === agent.id ? activeLoginSession : null;
  const isRunning =
    sessionForAgent?.status === 'starting' ||
    sessionForAgent?.status === 'waiting_browser' ||
    sessionForAgent?.status === 'waiting_code';

  const handleSelectPiVendor = (vendorId: string) => {
    setSelectedPiVendorId(vendorId);
    const spec = PI_OFFICIAL_API_PROVIDERS.find((p) => p.id === vendorId);
    if (spec) {
      setAcctName(spec.label);
      setPlanLabel(spec.id);
      setEnvKey(spec.envKey);
    }
  };

  const copyText = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard error
    }
  };

  const handleStartOAuth = async (forceReauth = false) => {
    if (startingOAuth) return;
    setStartingOAuth(true);
    setErrorText(null);
    const chosenOAuth = agent.oauthProviders?.find((p) => p.id === selectedOAuthProvider);
    try {
      await startAgentLogin({
        agentId: agent.id,
        profileId: isAntigravity
          ? null
          : createNewSlot
            ? null
            : (authModalState?.profileId ?? null),
        createNewSlot: isAntigravity ? false : createNewSlot,
        setAsDefault,
        loginMode,
        oauthProvider: chosenOAuth?.id || undefined,
        oauthMethod: chosenOAuth?.method || undefined,
        forceReauth
      });
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setStartingOAuth(false);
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
      const envOverrides: Record<string, string> = {
        [envKey.trim()]: envValue.trim(),
        ...(agent.id === 'pi'
          ? { PHASOR_PI_PROVIDER: selectedPiVendor.id }
          : agent.id === 'omp'
            ? { PHASOR_OMP_PROVIDER: selectedPiVendor.id }
            : {})
      };
      await api.createQuota({
        name: acctName.trim(),
        agentId: agent.id,
        envOverrides,
        quotaUsedPercent: 0,
        status: 'healthy',
        isDefault: setAsDefault,
        autoFallback: true,
        fallbackAgentId: null,
        fallbackProfileId: null,
        accountEmail: acctName.includes('@') ? acctName.trim() : null,
        planLabel: planLabel.trim() || (isPi ? selectedPiVendor.id : 'API Key')
      });
      await refreshAgents();
      await bootstrap();
      closeAuthModal();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingKey(false);
    }
  };

  const activeConsoleUrl = isPi ? selectedPiVendor.consoleUrl : agent.consoleKeyUrl;
  const showModeTabs = supportsOAuth && supportsApiKey;
  const agySignedIn = isAntigravity && (agent.authStatus === 'ready' || hasSignedIn);
  const agyCurrentEmail =
    existingProfiles.find((p) => p.accountEmail)?.accountEmail ??
    agent.accounts?.[0]?.email ??
    null;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="agent-auth-backdrop"
          data-settings-submodal="true"
          variants={modalBackdropVariants}
          initial="hidden"
          animate="visible"
          exit="exit"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closeAuthModal();
            }
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
        >
          <motion.div
            key="agent-auth-panel"
            variants={modalPanelVariants}
            initial="hidden"
            animate="visible"
            exit="exit"
            onMouseDown={(e) => e.stopPropagation()}
            className="flex max-h-[88vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_28px_70px_-15px_rgba(15,23,42,0.28)]"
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
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {supportsOAuth && !supportsApiKey
                      ? isZh
                        ? '通过官方浏览器 OAuth 完成授权登录；如需接入第三方中转或 Token Plan，请前往「服务商」。'
                        : 'Sign in via official browser OAuth. For third-party relays or Token Plans, use Providers.'
                      : isPi
                        ? isZh
                          ? `支持 ${agent.label} 官方浏览器 OAuth 订阅登录，或按厂商配置官方 API Key 自动解锁该厂商模型。`
                          : `Sign in with ${agent.label} official OAuth or add a vendor API key to unlock that vendor’s models.`
                        : agent.id === 'codebuddy'
                          ? isZh
                            ? '支持 CodeBuddy 官方浏览器登录（中国站微信 / 国际站 Google & GitHub / 企业 iOA），或配置官方 CODEBUDDY_API_KEY。'
                            : 'Sign in via CodeBuddy official browser OAuth (CN WeChat / International / Enterprise iOA), or configure CODEBUDDY_API_KEY.'
                          : isZh
                            ? '配置 DeepSeek 官方 API Key，自动实时查询账户余额并支持按量计费调用。'
                            : 'Configure your official DeepSeek API key with live credit balance inspection.'}
                  </p>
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
              {/* Mode Switcher — only rendered when an agent officially supports BOTH OAuth & API Key (Pi) */}
              {showModeTabs && (
                <div className="inline-flex rounded-xl border border-slate-200 bg-slate-100/80 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('oauth');
                      setErrorText(null);
                      clearStaleLoginSession();
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                      mode === 'oauth'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Globe className="h-3.5 w-3.5 text-sky-600" />
                    <span>{t.settings.agentAuthModal.oauthTab}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('apikey');
                      setErrorText(null);
                      clearStaleLoginSession();
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition ${
                      mode === 'apikey'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <KeyRound className="h-3.5 w-3.5 text-amber-600" />
                    <span>
                      {isPi
                        ? isZh
                          ? '官方厂商 API Key'
                          : 'Vendor API Key'
                        : t.settings.agentAuthModal.apiKeyTab}
                    </span>
                  </button>
                </div>
              )}

              {errorText && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[11px] text-rose-800">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                  <span>{errorText}</span>
                </div>
              )}

              {mode === 'oauth' && supportsOAuth ? (
                <div className="space-y-4">
                  {!agent.available && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[11px] text-amber-800">
                      {isZh
                        ? `请先安装 ${agent.label} CLI，然后再进行浏览器 OAuth 登录。`
                        : `Install ${agent.label} CLI first before running browser OAuth sign-in.`}
                    </div>
                  )}

                  {/* Official OAuth Provider Selector for OpenCode & Pi */}
                  {agent.oauthProviders && agent.oauthProviders.length > 0 && (
                    <div className="space-y-2 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                      <div className="text-[11px] font-semibold text-slate-700">
                        {isZh ? '选择官方 OAuth 登录渠道' : 'Choose Official OAuth Provider'}
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {agent.oauthProviders.map((prov) => {
                          const active = selectedOAuthProvider === prov.id;
                          return (
                            <button
                              key={prov.id}
                              type="button"
                              disabled={isRunning}
                              onClick={() => {
                                setSelectedOAuthProvider(prov.id);
                                setErrorText(null);
                                clearStaleLoginSession();
                              }}
                              className={`rounded-xl border px-3 py-2 text-left transition ${
                                active
                                  ? 'border-sky-400 bg-sky-50/90 text-sky-950 shadow-2xs'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                              }`}
                            >
                              <div className="font-semibold text-[11px]">{prov.label}</div>
                              {prov.description && (
                                <div className="mt-0.5 text-[10px] text-slate-500">
                                  {prov.description}
                                </div>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4">
                    {isAntigravity ? (
                      <div className="text-[11px] leading-relaxed text-slate-600">
                        {agySignedIn
                          ? isZh
                            ? `当前本机 Antigravity 已登录${agyCurrentEmail ? `（${agyCurrentEmail}）` : ''}。点击下方「登出并登录其他 Google 账号」会先执行官方登出（ACP logout），再打开浏览器让你选择其他 Google 账号完成授权。`
                            : `Antigravity is currently signed in${agyCurrentEmail ? ` (${agyCurrentEmail})` : ''}. Clicking below signs out the existing OS session via ACP logout first, then opens Google OAuth in your browser to choose another Google account.`
                          : isZh
                            ? 'Antigravity CLI 与本机 Antigravity 桌面应用共用同一系统登录凭据；点击下方按钮将跳转浏览器完成 Google OAuth 授权。'
                            : 'Antigravity CLI shares system credentials with the Antigravity desktop app. Click below to sign in via Google OAuth.'}
                      </div>
                    ) : (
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
                    )}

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

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!agent.available || isRunning || startingOAuth}
                        onClick={() => void handleStartOAuth(agySignedIn)}
                        className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white shadow-xs transition hover:bg-slate-800 disabled:opacity-40"
                      >
                        {isRunning || startingOAuth ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ExternalLink className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {startingOAuth
                            ? isZh
                              ? '正在拉起浏览器登录...'
                              : 'Launching browser sign-in...'
                            : agySignedIn
                              ? isZh
                                ? '登出并登录其他 Google 账号'
                                : 'Sign Out & Switch Google Account'
                              : t.settings.agentAuthModal.startBrowserLogin}
                        </span>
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

                    {!supportsApiKey && (
                      <button
                        type="button"
                        onClick={() => {
                          closeAuthModal();
                          openSettings('providers');
                        }}
                        className="text-[11px] font-medium text-sky-700 hover:underline"
                      >
                        {isZh
                          ? '使用第三方 API / Token Plan？前往服务商 →'
                          : 'Use Third-Party API / Token Plan? →'}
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
                          ) : sessionForAgent.status === 'failed' ||
                            sessionForAgent.status === 'cancelled' ? (
                            <ShieldAlert className="h-4 w-4 text-rose-500" />
                          ) : (
                            <Loader2 className="h-4 w-4 animate-spin text-sky-600" />
                          )}
                          <span className="font-semibold text-slate-800">
                            {sessionForAgent.status === 'completed'
                              ? isZh
                                ? `${t.settings.agentAuthModal.loginCompleted} 正在同步额度并关闭...`
                                : `${t.settings.agentAuthModal.loginCompleted} Syncing quota...`
                              : sessionForAgent.status === 'failed' ||
                                  sessionForAgent.status === 'cancelled'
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
                            {copiedKey === 'code' ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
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
                          {isZh
                            ? '页面返回了授权码？点击手动粘贴'
                            : 'Have an authorization code? Paste manually'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSaveApiKey} className="space-y-3.5">
                  {/* Official Pi Multi-Vendor Picker */}
                  {isPi && (
                    <div className="space-y-2 rounded-2xl border border-slate-200/90 bg-slate-50/70 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-800">
                          {isZh
                            ? '选择模型厂商（配置哪家的 Key 即解锁哪家的官方模型）'
                            : 'Select Vendor (configuring a vendor key unlocks its models in Pi)'}
                        </span>
                        <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                          {selectedPiVendor.envKey}
                        </span>
                      </div>
                      <div className="grid max-h-40 grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-3">
                        {PI_OFFICIAL_API_PROVIDERS.map((spec) => {
                          const active = spec.id === selectedPiVendor.id;
                          return (
                            <button
                              key={spec.id}
                              type="button"
                              onClick={() => handleSelectPiVendor(spec.id)}
                              className={`truncate rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-medium transition ${
                                active
                                  ? 'border-sky-400 bg-sky-50 font-semibold text-sky-900'
                                  : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                              }`}
                            >
                              {spec.label}
                            </button>
                          );
                        })}
                      </div>
                      {selectedPiVendor.defaultModels.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 pt-1">
                          <span className="text-[10px] text-slate-500">
                            {isZh ? '将解锁模型：' : 'Unlocks models:'}
                          </span>
                          {selectedPiVendor.defaultModels.map((m) => (
                            <span
                              key={m}
                              className="rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700"
                            >
                              {m}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeConsoleUrl && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50/50 px-3.5 py-2.5">
                      <div className="flex items-center gap-2 text-[11px] text-sky-900">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                        <span>
                          {isZh
                            ? `前往 ${isPi ? selectedPiVendor.label : agent.label} 官方控制台创建或复制 API Key`
                            : `Open ${isPi ? selectedPiVendor.label : agent.label} console to get an API Key`}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void openExternalBrowserUrl(activeConsoleUrl)}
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
                      {isPi && (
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
                          <span>{isZh ? '终端交互登录' : 'CLI Terminal'}</span>
                        </button>
                      )}
                      <button
                        type="submit"
                        disabled={savingKey}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                      >
                        {savingKey ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <KeyRound className="h-3.5 w-3.5" />
                        )}
                        <span>{t.settings.agentAuthModal.saveApiKeyAccount}</span>
                      </button>
                    </div>
                  </div>
                </form>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
