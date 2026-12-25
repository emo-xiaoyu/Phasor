import { KeyRound, Loader2, ShieldCheck, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { api, setStoredAccessToken } from '../api';
import { useI18n } from '../i18n';
import { PhasorLogo } from './PhasorLogo';

interface MobilePairGateProps {
  remoteAccessAvailable: boolean;
  initialError?: string | null;
  onAuthenticated: () => void;
}

function detectClientDeviceLabel(): string {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = /iPhone/i.test(ua)
    ? 'iPhone'
    : /iPad/i.test(ua)
      ? 'iPad'
      : /Android/i.test(ua)
        ? 'Android'
        : /Macintosh|Mac OS/i.test(ua)
          ? 'macOS'
          : /Windows/i.test(ua)
            ? 'Windows'
            : 'Remote Browser';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /CriOS|Chrome\//i.test(ua)
      ? 'Chrome'
      : /FxiOS|Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : '';
  return browser ? `${platform} · ${browser}` : platform;
}

export function MobilePairGate({
  remoteAccessAvailable,
  initialError,
  onAuthenticated
}: MobilePairGateProps) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const [mode, setMode] = useState<'code' | 'token'>('code');
  const [code, setCode] = useState('');
  const [token, setToken] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'code') {
        const res = await api.exchangePairingCode(code.trim(), detectClientDeviceLabel());
        setStoredAccessToken(res.accessToken);
        onAuthenticated();
      } else {
        setStoredAccessToken(token.trim());
        const status = await api.getAuthStatus();
        if (!status.authenticated) {
          setStoredAccessToken('');
          setError(isZh ? '访问令牌无效，请检查后重试。' : 'Invalid access token.');
          return;
        }
        onAuthenticated();
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isZh
            ? '配对失败，请确认配对码未过期。'
            : 'Pairing failed. Please verify the code.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh w-screen items-center justify-center bg-[var(--surface-bg)] px-4 py-8 text-slate-900">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200/90 bg-white p-6 shadow-xl">
        <div className="flex flex-col items-center text-center">
          <PhasorLogo size={44} />
          <h1 className="mt-3 text-lg font-bold tracking-tight text-slate-900">
            {isZh ? '连接桌面端 Phasor 工作台' : 'Connect to Desktop Phasor'}
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            {remoteAccessAvailable
              ? isZh
                ? '请输入桌面端显示的 6 位一次性配对码，或粘贴已保存的访问令牌。配对后任务执行仍在桌面端进行。'
                : 'Enter the 6-digit one-time pairing code shown on desktop, or paste a saved token. Execution stays on your desktop.'
              : isZh
                ? '当前桌面端未开启手机远程访问。请在桌面端“设置 → 手机与远程访问”开启局域网或外网 HTTPS 隧道后重试。'
                : 'Remote access is currently disabled on your desktop daemon. Enable LAN or an HTTPS tunnel in Settings → Mobile & Remote Access.'}
          </p>
        </div>

        {remoteAccessAvailable && (
          <>
            <div className="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setMode('code');
                  setError(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  mode === 'code'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>{isZh ? '一次性配对码' : 'Pairing Code'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('token');
                  setError(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 transition ${
                  mode === 'token'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>{isZh ? '访问令牌' : 'Access Token'}</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              {mode === 'code' ? (
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="123-456"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-center font-mono text-xl font-bold tracking-[0.25em] text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
                  required
                />
              ) : (
                <input
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder={isZh ? '粘贴访问令牌...' : 'Paste access token...'}
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 font-mono text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
                  required
                />
              )}

              {error && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ShieldCheck className="h-4 w-4" />
                )}
                <span>{isZh ? '验证并进入工作台' : 'Verify & Connect'}</span>
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
