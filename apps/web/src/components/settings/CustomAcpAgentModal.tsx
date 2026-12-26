import type { AcpProbeResult, CustomAcpAgentConfig } from '@phasor/protocol';
import { Activity, CheckCircle2, Loader2, Plug, X, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';

interface CustomAcpAgentModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: (agentId: string) => void;
}

interface AcpPresetItem {
  presetId: string;
  id: string;
  label: string;
  command: string;
  args: string[];
  descriptionZh: string;
  descriptionEn: string;
  installCommand: string;
}

export function CustomAcpAgentModal({ open, onClose, onSaved }: CustomAcpAgentModalProps) {
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';
  const [presets, setPresets] = useState<AcpPresetItem[]>([]);
  const [id, setId] = useState('');
  const [label, setLabel] = useState('');
  const [command, setCommand] = useState('');
  const [argsText, setArgsText] = useState('acp');
  const [defaultModel, setDefaultModel] = useState('');
  const [description, setDescription] = useState('');
  const [installCommand, setInstallCommand] = useState('');
  const [presetId, setPresetId] = useState<string | null>(null);
  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<AcpProbeResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setProbeResult(null);
    void api
      .getAcpPresets()
      .then((list) => setPresets(list))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const applyPreset = (p: AcpPresetItem) => {
    setId(p.id);
    setLabel(p.label);
    setCommand(p.command);
    setArgsText(p.args.join(' '));
    setDescription(isZh ? p.descriptionZh : p.descriptionEn);
    setInstallCommand(p.installCommand);
    setPresetId(p.presetId);
    setProbeResult(null);
    setErrorMsg(null);
  };

  const parsedArgs = argsText.trim().split(/\s+/).filter(Boolean);

  const handleProbe = async () => {
    if (!command.trim()) return;
    setProbing(true);
    setProbeResult(null);
    setErrorMsg(null);
    try {
      const res = await api.probeCustomAcpAgent({
        command: command.trim(),
        args: parsedArgs
      });
      setProbeResult(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setProbing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id.trim() || !label.trim() || !command.trim()) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload: CustomAcpAgentConfig = {
        id: id.trim().toLowerCase(),
        label: label.trim(),
        command: command.trim(),
        args: parsedArgs.length > 0 ? parsedArgs : ['acp'],
        env: {},
        defaultModel: defaultModel.trim() || null,
        models: defaultModel.trim()
          ? [
              {
                id: defaultModel.trim(),
                label: defaultModel.trim(),
                isDefault: true,
                supportedEfforts: []
              }
            ]
          : [],
        description: description.trim(),
        installCommand: installCommand.trim() || null,
        presetId,
        enabled: true,
        showInStatusBar: false
      };
      await api.upsertCustomAcpAgent(payload);
      onSaved(payload.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      data-settings-submodal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-900/35 p-4 backdrop-blur-xs"
    >
      <div
        onMouseDown={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600 ring-1 ring-sky-200/70">
              <Plug className="h-4.5 w-4.5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {t.settings.engines.customAcpModalTitle}
              </h3>
              <p className="mt-0.5 text-[11px] text-slate-500">
                {t.settings.engines.customAcpModalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {presets.length > 0 && (
          <div className="mt-4">
            <div className="mb-1.5 text-[11px] font-semibold text-slate-600">
              {t.settings.engines.customAcpPresetsLabel}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {presets.map((p) => (
                <button
                  key={p.presetId}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    presetId === p.presetId
                      ? 'border-sky-400 bg-sky-50 text-sky-700'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleSave} className="mt-4 space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t.settings.engines.customAcpIdLabel}
              </label>
              <input
                required
                value={id}
                onChange={(e) => setId(e.target.value)}
                placeholder="kimi"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t.settings.engines.customAcpNameLabel}
              </label>
              <input
                required
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Kimi CLI (ACP)"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t.settings.engines.customAcpCommandLabel}
              </label>
              <input
                required
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="kimi"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t.settings.engines.customAcpArgsLabel}
              </label>
              <input
                value={argsText}
                onChange={(e) => setArgsText(e.target.value)}
                placeholder="acp"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t.settings.engines.customAcpModelLabel}
              </label>
              <input
                value={defaultModel}
                onChange={(e) => setDefaultModel(e.target.value)}
                placeholder="default"
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600">
                {t.settings.engines.customAcpDescLabel}
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={isZh ? '标准 ACP 智能体' : 'Standard ACP agent'}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
          </div>

          {probeResult && (
            <div
              className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] ${
                probeResult.ok
                  ? 'border-emerald-200 bg-emerald-50/80 text-emerald-800'
                  : 'border-amber-200 bg-amber-50/80 text-amber-800'
              }`}
            >
              {probeResult.ok ? (
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
              ) : (
                <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-semibold">
                  {probeResult.detail} ({probeResult.latencyMs}ms)
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={!command.trim() || probing}
              onClick={() => void handleProbe()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            >
              {probing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
              ) : (
                <Activity className="h-3.5 w-3.5 text-sky-600" />
              )}
              <span>
                {probing ? t.settings.engines.probingAcp : t.settings.engines.probeAcpBtn}
              </span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
              >
                {t.settings.engines.customAcpCancelBtn}
              </button>
              <button
                type="submit"
                disabled={saving || !id.trim() || !label.trim() || !command.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-2xs transition hover:bg-sky-700 disabled:opacity-50"
              >
                {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{t.settings.engines.customAcpSaveBtn}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
