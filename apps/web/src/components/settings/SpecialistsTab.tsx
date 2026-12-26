import type { AgentId } from '@phasor/protocol';
import { Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

export function SpecialistsTab() {
  const { specialists, agents, bootstrap } = usePhasorStore();
  const { t, locale } = useI18n();

  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [handle, setHandle] = useState('');
  const [nameZh, setNameZh] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [descZh, setDescZh] = useState('');
  const [preferredAgentId, setPreferredAgentId] = useState<AgentId>('codex');
  const [preferredModel, setPreferredModel] = useState('');
  const [systemInstruction, setSystemInstruction] = useState('');

  const resetForm = () => {
    setEditingId(undefined);
    setHandle('');
    setNameZh('');
    setNameEn('');
    setDescZh('');
    setPreferredAgentId('codex');
    setPreferredModel('');
    setSystemInstruction('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!handle.trim() || !nameZh.trim() || !systemInstruction.trim()) return;
    await api.upsertSpecialist({
      id: editingId,
      handle: handle.trim().replace(/^@+/, ''),
      nameZh: nameZh.trim(),
      nameEn: nameEn.trim() || nameZh.trim(),
      descZh: descZh.trim(),
      descEn: descZh.trim(),
      preferredAgentId,
      preferredModel: preferredModel.trim() || null,
      systemInstruction: systemInstruction.trim()
    });
    resetForm();
    await bootstrap();
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{t.settings.specialistsTab.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.specialistsTab.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {specialists.map((s) => (
          <div
            key={s.id}
            className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <div>
                  <div className="font-semibold text-slate-900">
                    {locale === 'zh' ? s.nameZh : s.nameEn}
                    <span className="ml-1.5 font-mono text-[10px] text-slate-400">@{s.handle}</span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {locale === 'zh' ? s.descZh : s.descEn}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(s.id);
                    setHandle(s.handle);
                    setNameZh(s.nameZh);
                    setNameEn(s.nameEn);
                    setDescZh(s.descZh);
                    setPreferredAgentId(s.preferredAgentId);
                    setPreferredModel(s.preferredModel ?? '');
                    setSystemInstruction(s.systemInstruction);
                  }}
                  className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteSpecialist(s.id);
                    await bootstrap();
                  }}
                  className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex items-center gap-2 text-[10px] text-slate-500">
              <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5">
                <AgentBrandIcon agentId={s.preferredAgentId} size={11} />
                {s.preferredAgentId}
              </span>
              {s.preferredModel && (
                <span className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-sky-700">
                  {s.preferredModel}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs"
      >
        <div className="font-semibold text-slate-900">{t.settings.specialistsTab.addTitle}</div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input
            value={handle}
            onChange={(e) => setHandle(e.target.value)}
            placeholder={t.settings.specialistsTab.handleLabel}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono outline-none focus:border-sky-400 focus:bg-white"
            required
          />
          <input
            value={nameZh}
            onChange={(e) => setNameZh(e.target.value)}
            placeholder={t.settings.specialistsTab.nameZhLabel}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-sky-400 focus:bg-white"
            required
          />
          <input
            value={nameEn}
            onChange={(e) => setNameEn(e.target.value)}
            placeholder={t.settings.specialistsTab.nameEnLabel}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-sky-400 focus:bg-white"
          />
          <input
            value={descZh}
            onChange={(e) => setDescZh(e.target.value)}
            placeholder={t.settings.specialistsTab.descZhLabel}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-sky-400 focus:bg-white"
          />
          <select
            value={preferredAgentId}
            onChange={(e) => setPreferredAgentId(e.target.value as AgentId)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-sky-400 focus:bg-white"
          >
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {t.settings.specialistsTab.agentLabel}: {a.label}
              </option>
            ))}
          </select>
          <input
            value={preferredModel}
            onChange={(e) => setPreferredModel(e.target.value)}
            placeholder={t.settings.specialistsTab.modelLabel}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
          />
        </div>
        <textarea
          value={systemInstruction}
          onChange={(e) => setSystemInstruction(e.target.value)}
          placeholder={t.settings.specialistsTab.instructionLabel}
          rows={3}
          className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 outline-none focus:border-sky-400 focus:bg-white"
          required
        />
        <div className="flex justify-end gap-2">
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-slate-600 hover:bg-slate-50"
            >
              {t.settings.specialistsTab.resetBtn}
            </button>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-4 py-1.5 font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.settings.specialistsTab.saveBtn}
          </button>
        </div>
      </form>
    </div>
  );
}
