import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  CheckCircle2,
  ExternalLink,
  Loader2,
  RefreshCw,
  Sparkles,
  X
} from 'lucide-react';
import { api, type AppUpdateCheckInfo, type AppUpdateDownloadInfo } from '../api';
import { useI18n } from '../i18n';

interface AppUpdateModalProps {
  updateInfo: AppUpdateCheckInfo;
  onClose: () => void;
  onRechecked?: (info: AppUpdateCheckInfo) => void;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function AppUpdateModal({ updateInfo, onClose, onRechecked }: AppUpdateModalProps) {
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';
  const [info, setInfo] = useState<AppUpdateCheckInfo>(updateInfo);
  const [dl, setDl] = useState<AppUpdateDownloadInfo | null>(null);
  const [useMirror, setUseMirror] = useState(isZh);
  const [checking, setChecking] = useState(false);
  const [installNotice, setInstallNotice] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);

  useEffect(() => {
    setInfo(updateInfo);
  }, [updateInfo]);

  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const status = await api.getAppUpdateStatus();
        if (active) setDl(status);
      } catch {
        // Ignore transient poll errors
      }
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const isDownloading = dl?.status === 'downloading';
  const isDownloaded =
    dl?.status === 'downloaded' &&
    (!info.latestVersion || dl.version === info.latestVersion.replace(/^v/i, ''));
  const isInstalling = dl?.status === 'installing';

  const handleDownload = async () => {
    if (!info.downloadUrl || !info.latestVersion) {
      void api.openExternalUrl(info.releaseUrl);
      return;
    }
    setInstallError(null);
    setInstallNotice(null);
    try {
      const next = await api.startAppUpdateDownload({
        downloadUrl: info.downloadUrl,
        version: info.latestVersion,
        fileName: info.assetName ?? undefined,
        useMirror
      });
      setDl(next);
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCancel = async () => {
    try {
      const next = await api.cancelAppUpdateDownload();
      setDl(next);
    } catch {
      // Ignore
    }
  };

  const handleInstall = async () => {
    setInstallError(null);
    setInstallNotice(null);
    try {
      const res = await api.installAppUpdate();
      if (res.ok) {
        setInstallNotice(res.message);
      } else {
        setInstallError(res.message);
      }
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRecheck = async () => {
    if (checking) return;
    setChecking(true);
    try {
      const fresh = await api.checkForUpdates();
      setInfo(fresh);
      onRechecked?.(fresh);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-sky-50/70 via-white to-emerald-50/60 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-200/80">
              <Sparkles className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[14px] font-semibold text-slate-900">
                  {t.app.updateModalTitle}
                </h2>
                {info.latestVersion && (
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
                    v{info.currentVersion} → v{info.latestVersion}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[11.5px] text-slate-500">
                {info.assetName
                  ? `${info.assetName}${info.assetSize ? ` · ${formatBytes(info.assetSize)}` : ''}`
                  : t.app.updateModalSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void handleRecheck()}
              disabled={checking}
              title={isZh ? '重新检查更新' : 'Recheck updates'}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 px-5 py-4">
          {info.releaseNotes ? (
            <div>
              <div className="mb-1.5 text-[11.5px] font-semibold text-slate-700">
                {t.app.updateChangelog}
              </div>
              <div className="max-h-60 overflow-y-auto whitespace-pre-wrap rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 text-[12px] leading-relaxed text-slate-700">
                {info.releaseNotes}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3 text-[12px] text-slate-500">
              {t.app.updateNoNotes}
            </div>
          )}

          {/* Download Progress */}
          {isDownloading && dl && (
            <div className="space-y-1.5 rounded-xl border border-sky-200/80 bg-sky-50/50 p-3">
              <div className="flex items-center justify-between text-[11.5px] font-medium text-sky-900">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
                  {t.app.updateDownloading}
                </span>
                <span className="font-mono text-[11px] text-sky-700">
                  {dl.percent}% · {formatBytes(dl.downloadedBytes)}
                  {dl.totalBytes ? ` / ${formatBytes(dl.totalBytes)}` : ''}
                  {dl.speedBytesPerSec > 0 ? ` · ${formatBytes(dl.speedBytesPerSec)}/s` : ''}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-sky-200/70">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all duration-200"
                  style={{ width: `${Math.max(4, dl.percent)}%` }}
                />
              </div>
            </div>
          )}

          {isDownloaded && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-3 py-2.5 text-[12px] text-emerald-800">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>{t.app.updateReadyToInstall}</span>
            </div>
          )}

          {installNotice && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] text-emerald-800">
              {installNotice}
            </div>
          )}

          {(installError || (dl?.status === 'error' && dl.error)) && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[12px] text-rose-700">
              {installError || dl?.error}
            </div>
          )}

          {!isDownloading && !isDownloaded && info.downloadUrl && (
            <label className="flex cursor-pointer items-center gap-2 text-[11.5px] text-slate-600">
              <input
                type="checkbox"
                checked={useMirror}
                onChange={(e) => setUseMirror(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
              />
              <span>{t.app.updateUseMirror}</span>
            </label>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <button
            type="button"
            onClick={() => void api.openExternalUrl(info.releaseUrl)}
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-slate-500 transition hover:text-sky-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>GitHub Releases</span>
          </button>

          <div className="flex items-center gap-2">
            {isDownloading ? (
              <button
                type="button"
                onClick={() => void handleCancel()}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 transition hover:bg-slate-100"
              >
                {isZh ? '取消下载' : 'Cancel'}
              </button>
            ) : isDownloaded ? (
              <button
                type="button"
                onClick={() => void handleInstall()}
                disabled={isInstalling}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {isInstalling ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                )}
                <span>{t.app.updateInstallNow}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleDownload()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-xs transition hover:bg-sky-700"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" />
                <span>{info.downloadUrl ? t.app.updateDownloadNow : t.app.updateOpenRelease}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
