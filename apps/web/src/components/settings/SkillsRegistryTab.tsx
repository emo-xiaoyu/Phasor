import type { DiscoveredSkill, SkillSource } from '@phasor/protocol';
import { Eye, FolderOpen, Plus, RefreshCw, Search, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';

const SOURCES: Array<SkillSource | 'all'> = ['all', 'phasor', 'agents', 'claude', 'codex', 'gemini', 'pi', 'opencode', 'codebuddy'];

export function SkillsRegistryTab() {
  const { settings, saveSettings } = usePhasorStore();
  const { t } = useI18n();
  const [skills, setSkills] = useState<DiscoveredSkill[]>([]);
  const [loading, setLoading] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<SkillSource | 'all'>('all');
  const [query, setQuery] = useState('');
  const [preview, setPreview] = useState<{ name: string; content: string } | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [body, setBody] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const loadSkills = async () => {
    setLoading(true);
    try {
      setSkills(await api.listSkills());
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSkills();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skills.filter((sk) => {
      if (sourceFilter !== 'all' && sk.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        sk.name.toLowerCase().includes(q) ||
        sk.description.toLowerCase().includes(q) ||
        sk.id.toLowerCase().includes(q)
      );
    });
  }, [skills, sourceFilter, query]);

  const toggleSkill = async (id: string, nextEnabled: boolean) => {
    const prev = settings.skills.disabledSkillIds;
    const nextDisabled = nextEnabled
      ? prev.filter((x) => x !== id)
      : [...new Set([...prev, id])];
    await saveSettings({
      skills: { ...settings.skills, disabledSkillIds: nextDisabled }
    });
    setSkills((list) => list.map((s) => (s.id === id ? { ...s, enabled: nextEnabled } : s)));
  };

  const handlePreview = async (sk: DiscoveredSkill) => {
    const res = await api.readSkillContent(sk.skillFilePath);
    setPreview({ name: sk.name, content: res.content });
  };

  const handleToSnippet = async (sk: DiscoveredSkill) => {
    const res = await api.readSkillContent(sk.skillFilePath);
    const trigger = sk.name
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'skill';
    await saveSettings({
      snippets: [
        ...settings.snippets,
        {
          id: `snip-${Date.now()}`,
          trigger,
          title: sk.name,
          content: res.content.slice(0, 2000)
        }
      ]
    });
    setToast(`${t.settings.skillsTab.convertedToast}: /${trigger}`);
    setTimeout(() => setToast(null), 2500);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slug.trim() || !name.trim() || !desc.trim() || !body.trim()) return;
    await api.createSkill({
      slug: slug.trim(),
      name: name.trim(),
      description: desc.trim(),
      body: body.trim()
    });
    setSlug('');
    setName('');
    setDesc('');
    setBody('');
    setShowCreate(false);
    await loadSkills();
  };

  const handleDelete = async (sk: DiscoveredSkill) => {
    await api.deleteSkill(sk.id);
    await loadSkills();
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">{t.settings.skillsTab.title}</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.skillsTab.subtitle}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.settings.skillsTab.newSkill}
          </button>
          <button
            type="button"
            onClick={() => void loadSkills()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            {t.settings.skillsTab.refreshBtn}
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] font-medium text-emerald-800">
          {toast}
        </div>
      )}

      {showCreate && (
        <form onSubmit={handleCreate} className="space-y-2.5 rounded-2xl border border-sky-200 bg-white p-4 shadow-2xs">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <input
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              placeholder={t.settings.skillsTab.slugLabel}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              required
            />
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t.settings.skillsTab.nameLabel}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              required
            />
            <input
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder={t.settings.skillsTab.descLabel}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
              required
            />
          </div>
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t.settings.skillsTab.bodyLabel}
            rows={4}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] outline-none focus:border-sky-400 focus:bg-white"
            required
          />
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              className="rounded-xl bg-sky-600 px-3.5 py-1.5 font-medium text-white hover:bg-sky-700"
            >
              {t.settings.skillsTab.createBtn}
            </button>
          </div>
        </form>
      )}

      {/* Search & Source Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200/90 bg-white p-3 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1">
          {SOURCES.map((src) => (
            <button
              key={src}
              type="button"
              onClick={() => setSourceFilter(src)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition ${
                sourceFilter === src
                  ? 'bg-sky-50 text-sky-900'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
              }`}
            >
              {src === 'all' ? `${t.settings.skillsTab.allSources} (${skills.length})` : src}
            </button>
          ))}
        </div>
        <div className="relative w-56">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.settings.skillsTab.searchPlaceholder}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-[11px] outline-none focus:border-sky-400 focus:bg-white"
          />
        </div>
      </div>

      {/* Skills List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-8 text-center text-[11px] text-slate-400">
          {t.settings.skillsTab.noSkills}
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
          {filtered.map((sk) => (
            <div key={sk.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">{sk.name}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                    {sk.source}
                  </span>
                </div>
                <div className="mt-0.5 line-clamp-2 text-[11px] text-slate-500">{sk.description}</div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handlePreview(sk)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-50"
                >
                  <Eye className="h-3 w-3" />
                  {t.settings.skillsTab.previewBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void handleToSnippet(sk)}
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-200 bg-violet-50 px-2 py-1 text-[11px] text-violet-700 hover:bg-violet-100"
                >
                  <Sparkles className="h-3 w-3" />
                  {t.settings.skillsTab.toSnippetBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void api.openLocalPath(sk.dirPath)}
                  title={t.settings.skillsTab.openFolder}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-50 hover:text-sky-600"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                </button>
                {sk.source === 'phasor' && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(sk)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
                <input
                  type="checkbox"
                  checked={sk.enabled}
                  onChange={(e) => void toggleSkill(sk.id, e.target.checked)}
                  className="ml-1 h-4 w-4 cursor-pointer accent-sky-600"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-xs"
          onClick={() => setPreview(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[80vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
              <span className="font-semibold text-slate-900">{preview.name} — SKILL.md</span>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="flex-1 overflow-auto bg-slate-50 p-4 font-mono text-[11px] leading-relaxed text-slate-700 whitespace-pre-wrap">
              {preview.content}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
