import { Check, Copy, ExternalLink, MessageSquareHeart, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { openExternalBrowserUrl } from '../api';
import { useI18n } from '../i18n';
import { PHASOR_LINKS } from '../lib/milestones';
import { applePanelSpring } from '../lib/motion';
import { usePhasorStore } from '../store';

interface FeedbackModalProps {
  appVersion?: string;
  onClose: () => void;
}

type FeedbackCategory = 'bug' | 'feature' | 'other';

export function FeedbackModal({ appVersion, onClose }: FeedbackModalProps) {
  const { t } = useI18n();
  const agents = usePhasorStore((s) => s.agents);
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [title, setTitle] = useState('');
  const [detail, setDetail] = useState('');
  const [includeDiag, setIncludeDiag] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const buildReportBody = () => {
    const categoryLabel =
      category === 'bug'
        ? 'Bug Report'
        : category === 'feature'
          ? 'Feature Request'
          : 'Feedback';
    const readyEngines = agents.filter(
      (a) => a.id !== 'simulator' && a.available && a.authStatus === 'ready'
    ).length;
    const parts: string[] = [];
    parts.push(`**Category**: ${categoryLabel}`);
    if (detail.trim()) {
      parts.push('', detail.trim());
    }
    if (includeDiag) {
      const platform = window.phasorDesktop?.platform || navigator.platform || 'web';
      const runtime = window.phasorDesktop?.isElectron ? 'Desktop (Electron)' : 'Web Browser';
      parts.push(
        '',
        '---',
        '**Environment**',
        `- Phasor Version: ${appVersion || '4.4.0'}`,
        `- Runtime: ${runtime}`,
        `- Platform: ${platform}`,
        `- Ready Engines: ${readyEngines}`
      );
    }
    return parts.join('\n');
  };

  const handleCopy = async () => {
    const fullText = title.trim()
      ? `# ${title.trim()}\n\n${buildReportBody()}`
      : buildReportBody();
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleOpenGithub = () => {
    const params = new URLSearchParams();
    const prefix =
      category === 'bug' ? '[Bug] ' : category === 'feature' ? '[Feature] ' : '[Feedback] ';
    if (title.trim()) {
      params.set('title', `${prefix}${title.trim()}`);
    }
    params.set('body', buildReportBody());
    void openExternalBrowserUrl(`${PHASOR_LINKS.issues}?${params.toString()}`);
    onClose();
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
        className="w-full max-w-[500px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_24px_70px_-20px_rgba(15,23,42,0.28)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-sky-50/70 via-white to-violet-50/50 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600 ring-1 ring-sky-200/80">
              <MessageSquareHeart className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-[15px] font-semibold text-slate-900">{t.feedback.title}</h2>
              <p className="mt-0.5 text-[11.5px] text-slate-500">{t.feedback.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form */}
        <div className="space-y-4 px-5 py-4">
          <div>
            <div className="mb-1.5 text-[11.5px] font-semibold text-slate-700">
              {t.feedback.categoryLabel}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'bug', label: t.feedback.catBug },
                  { id: 'feature', label: t.feedback.catFeature },
                  { id: 'other', label: t.feedback.catOther }
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCategory(opt.id)}
                  className={`rounded-xl border px-3 py-1.5 text-[12px] font-medium transition ${
                    category === opt.id
                      ? 'border-sky-300 bg-sky-50 text-sky-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-[11.5px] font-semibold text-slate-700">
              {t.feedback.titleLabel}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t.feedback.titlePlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12.5px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[11.5px] font-semibold text-slate-700">
              {t.feedback.detailLabel}
            </label>
            <textarea
              rows={4}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder={t.feedback.detailPlaceholder}
              className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-[12.5px] text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2 text-[11.5px] text-slate-600 select-none">
            <input
              type="checkbox"
              checked={includeDiag}
              onChange={(e) => setIncludeDiag(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-sky-600 focus:ring-sky-500"
            />
            <span>{t.feedback.includeDiag}</span>
          </label>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/70 px-5 py-3">
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 transition hover:bg-slate-50"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-500" />
            )}
            <span>{copied ? t.feedback.copied : t.feedback.copyReport}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-[12px] font-medium text-slate-700 transition hover:bg-slate-50"
            >
              {t.feedback.cancel}
            </button>
            <button
              type="button"
              onClick={handleOpenGithub}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-xs transition hover:bg-sky-700"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{t.feedback.submitGithub}</span>
            </button>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}
