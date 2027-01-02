import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  QrCode,
  Smartphone,
  Wifi,
  X
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import { openExternalBrowserUrl } from '../api';
import { useI18n } from '../i18n';
import { PHASOR_LINKS } from '../lib/milestones';
import { applePanelSpring } from '../lib/motion';
import { encodeQrMatrix, renderQrSvgPath } from '../lib/qrcode';

interface MobileDownloadModalProps {
  onClose: () => void;
  onOpenRemotePairing: () => void;
}

type QrTargetKind = 'page' | 'releases' | 'altstore';

export function MobileDownloadModal({ onClose, onOpenRemotePairing }: MobileDownloadModalProps) {
  const { t } = useI18n();
  const [qrTarget, setQrTarget] = useState<QrTargetKind>('page');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const activeQrUrl =
    qrTarget === 'altstore'
      ? PHASOR_LINKS.iosAltStore
      : qrTarget === 'releases'
        ? PHASOR_LINKS.androidApk
        : PHASOR_LINKS.mobileDownload;

  const qrSvg = useMemo(() => {
    try {
      const matrix = encodeQrMatrix(activeQrUrl);
      return renderQrSvgPath(matrix, 3);
    } catch {
      return null;
    }
  }, [activeQrUrl]);

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.15 } }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-[3px]"
      onMouseDown={onClose}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.98, y: 4, transition: { duration: 0.12 } }}
        transition={applePanelSpring}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-[580px] overflow-hidden rounded-2xl border border-[#E5DEC9] bg-[#FFFDF9] shadow-[0_24px_70px_-20px_rgba(44,34,24,0.28)]"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#E5DEC9]/80 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#D9C3AC] bg-[#F8EFE5] text-[#8B4F1E]">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold tracking-tight text-[#1F1D1A]">
                {t.mobileDownload.title}
              </h2>
              <p className="mt-0.5 text-xs text-[#6B645B]">{t.mobileDownload.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-[#7D756A] transition hover:bg-[#F3EFE6] hover:text-[#1F1D1A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-[188px_1fr]">
          {/* Left: Scannable QR Card */}
          <div className="flex flex-col items-center justify-between rounded-2xl border border-[#E5DEC9]/90 bg-[#F6F4EF]/85 p-3.5 text-center">
            <div className="flex w-full items-center justify-center gap-1 rounded-xl border border-[#E5DEC9] bg-[#FFFDF9] p-0.5 text-[10.5px] font-medium">
              {(
                [
                  { id: 'page', label: t.mobileDownload.qrTabPage },
                  { id: 'releases', label: 'GitHub' },
                  { id: 'altstore', label: 'iOS' }
                ] as Array<{ id: QrTargetKind; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setQrTarget(tab.id)}
                  className={`flex-1 rounded-lg px-1.5 py-1 transition ${
                    qrTarget === tab.id
                      ? 'bg-[#F8EFE5] text-[#8B4F1E] shadow-2xs'
                      : 'text-[#6B645B] hover:text-[#1F1D1A]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="my-3 flex h-[138px] w-[138px] items-center justify-center rounded-xl border border-[#E5DEC9] bg-white p-2 shadow-2xs">
              {qrSvg ? (
                <svg
                  viewBox={`0 0 ${qrSvg.viewBoxSize} ${qrSvg.viewBoxSize}`}
                  className="h-full w-full"
                  role="img"
                  aria-label="Phasor Mobile Download QR Code"
                >
                  <rect width={qrSvg.viewBoxSize} height={qrSvg.viewBoxSize} fill="#FFFFFF" />
                  <path d={qrSvg.pathData} fill="#1F1D1A" />
                </svg>
              ) : (
                <QrCode className="h-10 w-10 text-[#9A9184]" />
              )}
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-[#1F1D1A]">
                {t.mobileDownload.scanHintTitle}
              </div>
              <p className="text-[10.5px] leading-snug text-[#6B645B]">
                {qrTarget === 'altstore'
                  ? t.mobileDownload.qrDescAltStore
                  : qrTarget === 'releases'
                    ? t.mobileDownload.qrDescReleases
                    : t.mobileDownload.qrDescPage}
              </p>
            </div>
          </div>

          {/* Right: Android / iOS / PWA & Remote Pairing Cards */}
          <div className="flex flex-col justify-between gap-2.5">
            {/* Android */}
            <div className="rounded-xl border border-[#E5DEC9]/90 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F1D1A]">
                    <span>{t.mobileDownload.androidTitle}</span>
                    <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 ring-1 ring-emerald-200/80">
                      .apk
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#6B645B]">
                    {t.mobileDownload.androidDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void openExternalBrowserUrl(PHASOR_LINKS.androidApk)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#D9C3AC] bg-[#F8EFE5] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#8B4F1E] transition hover:bg-[#F2E3D3]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t.mobileDownload.downloadBtn}</span>
                </button>
              </div>
            </div>

            {/* iOS */}
            <div className="rounded-xl border border-[#E5DEC9]/90 bg-white p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1F1D1A]">
                    <span>{t.mobileDownload.iosTitle}</span>
                    <span className="rounded-full bg-sky-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-sky-700 ring-1 ring-sky-200/80">
                      AltStore / .ipa
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#6B645B]">{t.mobileDownload.iosDesc}</p>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopy('altstore', PHASOR_LINKS.iosAltStore)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-100"
                >
                  {copiedKey === 'altstore' ? (
                    <Check className="h-3 w-3 text-emerald-600" />
                  ) : (
                    <Copy className="h-3 w-3 text-slate-400" />
                  )}
                  <span>
                    {copiedKey === 'altstore'
                      ? t.mobileDownload.copied
                      : t.mobileDownload.copyAltStore}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void openExternalBrowserUrl(PHASOR_LINKS.iosIpa)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:bg-slate-50"
                >
                  <ExternalLink className="h-3 w-3 text-slate-400" />
                  <span>{t.mobileDownload.downloadIpa}</span>
                </button>
              </div>
            </div>

            {/* PWA & Direct Pairing */}
            <div className="rounded-xl border border-sky-200/80 bg-sky-50/55 p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <Wifi className="h-3.5 w-3.5 shrink-0 text-sky-600" />
                    <span>{t.mobileDownload.pwaTitle}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600">{t.mobileDownload.pwaDesc}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRemotePairing();
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-[11.5px] font-semibold text-sky-700 shadow-2xs transition hover:bg-sky-50"
                >
                  <span>{t.mobileDownload.openPairingBtn}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-[#E5DEC9]/80 bg-[#F6F4EF]/75 px-5 py-3 text-[11.5px]">
          <button
            type="button"
            onClick={() => void openExternalBrowserUrl(PHASOR_LINKS.mobileDownload)}
            className="inline-flex items-center gap-1.5 font-medium text-[#8B4F1E] transition hover:underline"
          >
            <Globe className="h-3.5 w-3.5" />
            <span>{t.mobileDownload.openWebPortal}</span>
            <ExternalLink className="h-3 w-3 opacity-70" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#E5DEC9] bg-white px-3 py-1 text-xs font-medium text-[#5C554C] transition hover:bg-[#F3EFE6]"
          >
            {t.mobileDownload.closeBtn}
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
