import type { BotProfile, BotSkill, DiscoveredSkill } from '@phasor/protocol';
import {
  BookOpen,
  Check,
  Download,
  FileCode2,
  FolderSearch,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../api';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import { BOT_SKILL_PRESETS, type BotSkillPreset } from './bot-catalog';

export function BotSkillsModal({
  bot,
  onClose,
  onOpenFile,
  onSkillsChanged
}: {
  bot: BotProfile;
  onClose: () => void;
  onOpenFile?: (relPath: string) => void;
  onSkillsChanged?: (count: number) => void;
}) {
  const { locale } = useI18n();
  const { updateBotProfile } = usePhasorStore();
  const isZh = locale === 'zh';
  const isExclusive = bot.skillScope === 'exclusive';

  const [tab, setTab] = useState<'installed' | 'local' | 'library' | 'editor'>('installed');
  const [skills, setSkills] = useState<BotSkill[]>([]);
  const [localSkills, setLocalSkills] = useState<DiscoveredSkill[]>([]);
  const [localQuery, setLocalQuery] = useState('');
  const [importingId, setImportingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Editor state
  const [editingSlug, setEditingSlug] = useState<string | undefined>(undefined);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [triggersText, setTriggersText] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);

  const loadSkills = async () => {
    setLoading(true);
    try {
      const list = await api.listBotSkills(bot.id);
      setSkills(list);
      onSkillsChanged?.(list.length);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSkills();
    void api
      .listSkills()
      .then((list) => setLocalSkills(list))
      .catch(() => {});
  }, [bot.id]);

  const handleImportLocal = async (skill: DiscoveredSkill) => {
    setImportingId(skill.id);
    try {
      await api.importLocalSkillToBot(bot.id, skill.id);
      await loadSkills();
    } finally {
      setImportingId(null);
    }
  };

  const startCreate = () => {
    setEditingSlug(undefined);
    setName('');
    setDescription('');
    setTriggersText('');
    setContent('## 执行步骤\n1. \n2. \n');
    setTab('editor');
  };

  const startEdit = (sk: BotSkill) => {
    setEditingSlug(sk.slug);
    setName(sk.name);
    setDescription(sk.description);
    setTriggersText(sk.triggers.join(', '));
    setContent(sk.content);
    setTab('editor');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !content.trim() || saving) return;
    setSaving(true);
    try {
      const triggers = triggersText
        .split(/[,，]/)
        .map((s) => s.trim())
        .filter(Boolean);
      await api.upsertBotSkill(bot.id, {
        slug: editingSlug,
        name: name.trim(),
        description: description.trim(),
        triggers,
        enabled: true,
        content: content.trim()
      });
      await loadSkills();
      setTab('installed');
    } finally {
      setSaving(false);
    }
  };

  const handleInstallPreset = async (preset: BotSkillPreset) => {
    await api.upsertBotSkill(bot.id, {
      slug: preset.slug,
      name: isZh ? preset.nameZh : preset.nameEn,
      description: isZh ? preset.descZh : preset.descEn,
      triggers: preset.triggers,
      enabled: true,
      content: isZh ? preset.contentZh : preset.contentEn
    });
    await loadSkills();
  };

  const handleToggle = async (sk: BotSkill) => {
    await api.toggleBotSkill(bot.id, sk.slug, !sk.enabled);
    await loadSkills();
  };

  const handleDelete = async (slug: string) => {
    await api.deleteBotSkill(bot.id, slug);
    await loadSkills();
  };

  const installedSlugs = new Set(skills.map((s) => s.slug));

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[600px] max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Wand2 className="h-4 w-4 text-violet-600" />
            <div>
              <div className="text-sm font-bold text-slate-900">
                {isZh ? `${bot.name} 的专属技能` : `${bot.name}'s Exclusive Skills`}
              </div>
              <div className="text-[11px] text-slate-400">
                {isZh
                  ? '存储在 Bot 独立工作区 skills/*/SKILL.md，跨会话、跨仓库、切换底层模型始终生效'
                  : 'Stored in bot workspace skills/*/SKILL.md — persists across sessions, repos, and engines'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Pure Mode Banner */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/70 bg-violet-50/40 px-5 py-2.5 text-xs">
          <div className="min-w-0">
            <div className="font-semibold text-slate-800">
              {isZh ? '仅使用专属技能（纯净模式）' : 'Exclusive Skills Only (Pure Mode)'}
            </div>
            <div className="text-[11px] text-slate-500">
              {isZh
                ? '开启后本 Bot 将屏蔽本机其他全局技能，仅按下方已装备技能工作；不影响其他会话、任务与账号登录态。'
                : 'When enabled, this bot ignores host global skills and uses only equipped skills below. Other sessions and auth stay untouched.'}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isExclusive}
            onClick={() =>
              void updateBotProfile(bot.id, {
                skillScope: isExclusive ? 'inherit' : 'exclusive'
              })
            }
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition ${
              isExclusive ? 'bg-violet-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition ${
                isExclusive ? 'translate-x-4.5' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Sub-nav */}
        <div className="flex items-center justify-between border-b border-slate-200/70 bg-slate-50/60 px-5 py-2.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('installed')}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'installed'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              {isZh ? `已装备 (${skills.length})` : `Equipped (${skills.length})`}
            </button>
            <button
              type="button"
              onClick={() => setTab('local')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'local' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <FolderSearch className="h-3.5 w-3.5" />
              <span>
                {isZh ? `本机已装 (${localSkills.length})` : `Local Skills (${localSkills.length})`}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab('library')}
              className={`inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === 'library'
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-200/60'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>{isZh ? '技能模板库' : 'Templates'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={startCreate}
            className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{isZh ? '新建专属技能' : 'New Skill'}</span>
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 text-xs">
          {tab === 'installed' ? (
            loading ? (
              <div className="py-12 text-center text-slate-400">
                {isZh ? '加载中...' : 'Loading...'}
              </div>
            ) : skills.length === 0 ? (
              <div className="mx-auto max-w-md rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-6 py-10 text-center">
                <Sparkles className="mx-auto h-7 w-7 text-violet-400" />
                <div className="mt-2.5 text-sm font-bold text-slate-800">
                  {isZh ? '还没有为这个 Bot 装备专属技能' : 'No exclusive skills equipped yet'}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">
                  {isZh
                    ? '专属技能归属于这个数字员工本身，无论它背后运行的是 Antigravity、Claude 还是 Codex，都会自动遵循这些工作流。'
                    : 'Exclusive skills belong to this persistent bot itself and stay active regardless of which underlying model engine it uses.'}
                </p>
                <div className="mt-4 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('local')}
                    className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    {isZh
                      ? `从本机挑选 (${localSkills.length})`
                      : `Pick Local (${localSkills.length})`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('library')}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    {isZh ? '从模板库选择' : 'Browse Templates'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {skills.map((sk) => (
                  <div
                    key={sk.slug}
                    className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{sk.name}</span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500">
                            {sk.filePath}
                          </span>
                        </div>
                        {sk.description && (
                          <p className="mt-1 text-[11px] text-slate-500">{sk.description}</p>
                        )}
                        {sk.triggers.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {sk.triggers.map((tr) => (
                              <span
                                key={tr}
                                className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700"
                              >
                                #{tr}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={sk.enabled}
                          onClick={() => void handleToggle(sk)}
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                            sk.enabled ? 'bg-slate-900' : 'bg-slate-200'
                          }`}
                        >
                          <span
                            className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition ${
                              sk.enabled ? 'translate-x-4.5' : 'translate-x-1'
                            }`}
                          />
                        </button>
                        {onOpenFile && (
                          <button
                            type="button"
                            onClick={() => {
                              onOpenFile(sk.filePath);
                              onClose();
                            }}
                            title={isZh ? '在文件面板中查看原 SKILL.md' : 'Open SKILL.md'}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                          >
                            <FileCode2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEdit(sk)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(sk.slug)}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : tab === 'local' ? (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={localQuery}
                  onChange={(e) => setLocalQuery(e.target.value)}
                  placeholder={
                    isZh ? '搜索本机已安装的 SKILL.md...' : 'Search local installed skills...'
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
                />
              </div>

              {localSkills.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 py-10 text-center text-slate-400">
                  {isZh ? '未在本机发现已安装的 Skill' : 'No local skills discovered'}
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {localSkills
                    .filter((s) => {
                      const q = localQuery.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        s.name.toLowerCase().includes(q) ||
                        s.description.toLowerCase().includes(q) ||
                        s.source.toLowerCase().includes(q)
                      );
                    })
                    .map((sk) => {
                      const slugGuess = sk.dirPath.split(/[\\/]/).pop()?.toLowerCase() ?? '';
                      const alreadyEquipped =
                        installedSlugs.has(slugGuess) ||
                        skills.some((x) => x.name.toLowerCase() === sk.name.toLowerCase());
                      return (
                        <div
                          key={sk.id}
                          className={`flex flex-col justify-between rounded-xl border p-3 transition ${
                            alreadyEquipped
                              ? 'border-emerald-200 bg-emerald-50/30'
                              : 'border-slate-200/80 bg-white hover:border-slate-300'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-bold text-slate-900">{sk.name}</span>
                              {alreadyEquipped ? (
                                <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                                  <Check className="h-3 w-3" />
                                  {isZh ? '已装备' : 'Equipped'}
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={importingId === sk.id}
                                  onClick={() => void handleImportLocal(sk)}
                                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                                >
                                  <Download className="h-3 w-3" />
                                  <span>{isZh ? '装备给它' : 'Equip'}</span>
                                </button>
                              )}
                            </div>
                            {sk.description && (
                              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-500">
                                {sk.description}
                              </p>
                            )}
                          </div>
                          <div className="mt-2 flex items-center justify-between text-[10px] text-slate-400">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium">
                              {sk.source}
                            </span>
                            <span className="truncate pl-2 font-mono">{slugGuess}</span>
                          </div>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>
          ) : tab === 'library' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {BOT_SKILL_PRESETS.map((preset) => {
                const equipped = installedSlugs.has(preset.slug);
                return (
                  <div
                    key={preset.slug}
                    className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                      equipped
                        ? 'border-emerald-200 bg-emerald-50/30'
                        : 'border-slate-200/80 bg-white hover:border-slate-300'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          {isZh ? preset.nameZh : preset.nameEn}
                        </span>
                        {equipped ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                            <Check className="h-3 w-3" />
                            {isZh ? '已装备' : 'Equipped'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleInstallPreset(preset)}
                            className="rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-800"
                          >
                            {isZh ? '装备' : 'Equip'}
                          </button>
                        )}
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                        {isZh ? preset.descZh : preset.descEn}
                      </p>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {preset.triggers.map((tr) => (
                        <span
                          key={tr}
                          className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500"
                        >
                          #{tr}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    {isZh ? '技能名称' : 'Skill Name'}
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isZh ? '例如：数据库变更审查' : 'e.g. Schema Migration Review'}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-semibold text-slate-700">
                    {isZh ? '触发关键词（逗号分隔）' : 'Triggers (comma-separated)'}
                  </label>
                  <input
                    value={triggersText}
                    onChange={(e) => setTriggersText(e.target.value)}
                    placeholder={isZh ? '例如：sql, migration, 数据库' : 'e.g. sql, migration, db'}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  {isZh ? '简短说明' : 'Description'}
                </label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    isZh
                      ? '一句话描述这项技能什么时候使用'
                      : 'When and how this bot should apply this skill'
                  }
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
                />
              </div>

              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  {isZh
                    ? '技能指令正文（Markdown，写入 SKILL.md）'
                    : 'Skill Instructions (Markdown, saved to SKILL.md)'}
                </label>
                <textarea
                  required
                  rows={8}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/70 p-3 font-mono text-[11px] leading-relaxed text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setTab('installed')}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
                >
                  {isZh ? '取消' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={!name.trim() || !content.trim() || saving}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
                >
                  {isZh ? '保存技能到工作区' : 'Save Skill'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
