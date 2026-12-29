import type {
  AgentId,
  BotConnectorBinding,
  BotGroupTurnPolicy,
  BotPersonaStyle,
  BotProfile,
  CanvasAccent,
  GroupBanterMode,
  GroupRoundMode
} from '@phasor/protocol';
import {
  Check,
  Clock,
  FolderGit2,
  LayoutGrid,
  Link2,
  Monitor,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Users,
  X
} from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../i18n';
import { usePhasorStore } from '../store';
import { AgentBrandIcon } from './AgentBrandIcon';
import { AgentSelectDropdown } from './AgentSelectDropdown';
import { BOT_AVATAR_PRESETS, BotAvatarBadge } from './BotAvatarBadge';
import { BotModelDropdown } from './BotModelDropdown';
import {
  BOT_TEMPLATES,
  type BotTemplateCategory,
  type BotTemplateSpec,
  CONNECTOR_CATALOG,
  type ConnectorCategory
} from './bot-catalog';
import { ConnectorBrandIcon } from './ConnectorBrandIcon';

const ACCENTS: CanvasAccent[] = ['sky', 'violet', 'sage', 'amber', 'rose', 'slate'];

export function BotTemplateGalleryModal({
  onClose,
  onSelectTemplate,
  onBlankBot
}: {
  onClose: () => void;
  onSelectTemplate: (tpl: BotTemplateSpec) => void;
  onBlankBot?: () => void;
}) {
  const { locale } = useI18n();
  const isZh = locale === 'zh';
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | BotTemplateCategory>('all');
  const [selectedId, setSelectedId] = useState<string>(BOT_TEMPLATES[0].id);

  const categories: Array<{ id: 'all' | BotTemplateCategory; label: string }> = [
    { id: 'all', label: isZh ? '全部' : 'All' },
    { id: 'coding', label: isZh ? '编程' : 'Coding' },
    { id: 'release', label: isZh ? '发布与 CI' : 'Release & CI' },
    { id: 'planning', label: isZh ? '规划与文档' : 'Planning' },
    { id: 'ops', label: isZh ? '运维' : 'Ops' },
    { id: 'support', label: isZh ? '支持与分诊' : 'Support' },
    { id: 'assistant', label: isZh ? '个人助理' : 'Assistant' }
  ];

  const filtered = BOT_TEMPLATES.filter((tpl) => {
    if (category !== 'all' && tpl.category !== category) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      tpl.nameZh.toLowerCase().includes(q) ||
      tpl.nameEn.toLowerCase().includes(q) ||
      tpl.summaryZh.toLowerCase().includes(q) ||
      tpl.summaryEn.toLowerCase().includes(q)
    );
  });

  const active = filtered.find((t) => t.id === selectedId) ?? filtered[0] ?? BOT_TEMPLATES[0];

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[620px] max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5">
          <div className="text-sm font-bold text-slate-900">
            {isZh ? 'Bot 模板' : 'Bot Templates'}
          </div>
          <div className="flex items-center gap-2">
            {onBlankBot && (
              <button
                type="button"
                onClick={onBlankBot}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{isZh ? '空白 bot' : 'Blank bot'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body 2-column */}
        <div className="flex min-h-0 flex-1">
          {/* Left: Search + Categories + List */}
          <div className="flex w-[56%] flex-col border-r border-slate-200/80 p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={isZh ? '搜索模板...' : 'Search templates...'}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    category === cat.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="mt-3 flex-1 space-y-1 overflow-y-auto pr-1">
              {filtered.map((tpl) => {
                const isSelected = active.id === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setSelectedId(tpl.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition ${
                      isSelected ? 'bg-sky-50/90 ring-1 ring-sky-200' : 'hover:bg-slate-50'
                    }`}
                  >
                    <BotAvatarBadge
                      bot={{
                        name: isZh ? tpl.nameZh : tpl.nameEn,
                        avatar: { preset: tpl.avatarPreset, accent: tpl.accent, customUrl: null }
                      }}
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-900">
                        {isZh ? tpl.nameZh : tpl.nameEn}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">
                        {isZh ? tpl.summaryZh : tpl.summaryEn}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Template Preview */}
          <div className="flex w-[44%] flex-col overflow-y-auto bg-slate-50/50 p-5">
            <div className="flex items-center gap-3">
              <BotAvatarBadge
                bot={{
                  name: isZh ? active.nameZh : active.nameEn,
                  avatar: { preset: active.avatarPreset, accent: active.accent, customUrl: null }
                }}
                size="lg"
              />
              <div className="min-w-0">
                <div className="text-base font-bold text-slate-900">
                  {isZh ? active.nameZh : active.nameEn}
                </div>
                <div className="text-[11px] text-slate-400">@{active.handle} · Phasor</div>
              </div>
            </div>

            <p className="mt-3 text-xs leading-relaxed text-slate-600">
              {isZh ? active.summaryZh : active.summaryEn}
            </p>

            <button
              type="button"
              onClick={() => onSelectTemplate(active)}
              className="mt-4 w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
            >
              {isZh ? '使用模板...' : 'Use template...'}
            </button>

            {/* Sample chat preview */}
            <div className="mt-4 rounded-xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold text-slate-600">
                <BotAvatarBadge
                  bot={{
                    name: isZh ? active.nameZh : active.nameEn,
                    avatar: { preset: active.avatarPreset, accent: active.accent, customUrl: null }
                  }}
                  size="xs"
                />
                <span>{isZh ? active.nameZh : active.nameEn}</span>
                <span className="font-normal text-slate-400">
                  {isZh ? '在它的聊天中' : 'in chat'}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-slate-700">
                {isZh ? active.sampleChatZh : active.sampleChatEn}
              </p>
            </div>

            <div className="mt-4 space-y-2 text-xs">
              <div className="font-semibold text-slate-500">
                {isZh ? '它首先会做什么' : 'What it does first'}
              </div>
              <p className="leading-relaxed text-slate-700">
                {isZh ? active.firstActionZh : active.firstActionEn}
              </p>
            </div>

            <div className="mt-4 space-y-2 border-t border-slate-200/80 pt-3.5 text-xs">
              <div className="font-semibold text-slate-500">{isZh ? '包含内容' : 'Includes'}</div>
              {active.scheduleLabelZh && (
                <div className="flex items-center gap-2 text-[11px] text-slate-700">
                  <Clock className="h-3.5 w-3.5 text-sky-600" />
                  <span>{isZh ? active.scheduleLabelZh : active.scheduleLabelEn}</span>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {active.recommendedConnectors.map((cid) => {
                  const app = CONNECTOR_CATALOG.find((c) => c.id === cid);
                  if (!app) return null;
                  return (
                    <span
                      key={cid}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                    >
                      <ConnectorBrandIcon appId={app.id} size={18} />
                      <span>{app.name}</span>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function CreateBotModal({
  onClose,
  initialTemplate
}: {
  onClose: () => void;
  initialTemplate?: BotTemplateSpec | null;
}) {
  const { agents, settings, tasks, createBotProfile } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const mergedProjects = (() => {
    const map = new Map<string, { name: string; repoPath: string }>();
    for (const p of settings.projects) {
      if (p.repoPath) map.set(p.repoPath.toLowerCase(), { name: p.name, repoPath: p.repoPath });
    }
    for (const tk of tasks) {
      if (!tk.repoPath) continue;
      const key = tk.repoPath.toLowerCase();
      if (!map.has(key)) {
        const base =
          tk.repoPath
            .replace(/[\\/]+$/, '')
            .split(/[\\/]/)
            .pop() || tk.repoPath;
        map.set(key, { name: base, repoPath: tk.repoPath });
      }
    }
    return Array.from(map.values());
  })();

  const defaultEngine =
    agents.find((a) => a.available && a.id !== 'simulator')?.id ?? 'antigravity';

  const [name, setName] = useState(
    initialTemplate ? (isZh ? initialTemplate.nameZh : initialTemplate.nameEn) : ''
  );
  const [handle, setHandle] = useState(initialTemplate?.handle ?? '');
  const [agentId, setAgentId] = useState<AgentId>(defaultEngine);
  const [model, setModel] = useState<string | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [personaStyle, setPersonaStyle] = useState<BotPersonaStyle>(
    initialTemplate?.personaStyle ?? 'chief-of-staff'
  );
  const [roleSummary, setRoleSummary] = useState(
    initialTemplate ? (isZh ? initialTemplate.summaryZh : initialTemplate.summaryEn) : ''
  );
  const [customInstruction, setCustomInstruction] = useState(
    initialTemplate ? (isZh ? initialTemplate.instructionZh : initialTemplate.instructionEn) : ''
  );
  const [boundProjectPath, setBoundProjectPath] = useState<string>('');
  const [preset, setPreset] = useState(initialTemplate?.avatarPreset ?? 'jade-whale');
  const [accent, setAccent] = useState<CanvasAccent>(initialTemplate?.accent ?? 'sky');
  const [recommendedConnectorIds, setRecommendedConnectorIds] = useState<string[]>(
    initialTemplate?.recommendedConnectors ?? []
  );
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const selectedAgent = agents.find((a) => a.id === agentId);

  const applyTemplate = (tpl: BotTemplateSpec) => {
    setName(isZh ? tpl.nameZh : tpl.nameEn);
    setHandle(tpl.handle);
    setPersonaStyle(tpl.personaStyle);
    setRoleSummary(isZh ? tpl.summaryZh : tpl.summaryEn);
    setCustomInstruction(isZh ? tpl.instructionZh : tpl.instructionEn);
    setPreset(tpl.avatarPreset);
    setAccent(tpl.accent);
    setRecommendedConnectorIds(tpl.recommendedConnectors);
    setShowTemplates(false);
  };

  const doSubmit = async () => {
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const connectors: BotConnectorBinding[] = recommendedConnectorIds
        .map((cid) => CONNECTOR_CATALOG.find((c) => c.id === cid))
        .filter((c): c is NonNullable<typeof c> => Boolean(c))
        .map((app) => ({
          id: `conn-${app.id}-${Date.now().toString(36)}`,
          appId: app.id,
          name: app.name,
          category: app.category,
          enabled: true,
          endpointUrl: '',
          notes: '',
          addedAt: now
        }));

      await createBotProfile({
        name: name.trim(),
        handle: handle.trim() || undefined,
        avatar: { preset, accent },
        agentId,
        profileId,
        model: model?.trim() || null,
        personaStyle,
        roleSummary: roleSummary.trim(),
        customInstruction: customInstruction.trim(),
        boundProjectPath: boundProjectPath || null,
        connectors,
        runBootstrap: true
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  if (showTemplates) {
    return (
      <BotTemplateGalleryModal
        onClose={() => setShowTemplates(false)}
        onSelectTemplate={applyTemplate}
        onBlankBot={() => setShowTemplates(false)}
      />
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          void doSubmit();
        }}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            void doSubmit();
          }
        }}
        className="w-full max-w-[500px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
      >
        {/* Soft Sky Gradient Header */}
        <div className="flex items-center justify-between bg-gradient-to-b from-sky-50/90 to-white px-5 pb-2 pt-4">
          <span className="text-xs font-bold text-slate-700">{isZh ? '新建 bot' : 'New bot'}</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 pb-5 pt-2">
          {/* Avatar + Big Name Input */}
          <div className="relative flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => setShowAvatarPicker((v) => !v)}
              className="group relative shrink-0"
              title={isZh ? '点击更换可爱头像' : 'Change avatar'}
            >
              <BotAvatarBadge
                bot={{ name: name || 'Bot', avatar: { preset, accent, customUrl: null } }}
                size="xl"
                interactive
                playBoot
              />
              <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-xs transition group-hover:border-sky-300 group-hover:text-sky-600">
                <Pencil className="h-3 w-3" />
              </span>
            </button>

            <div className="min-w-0 flex-1">
              <input
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={isZh ? '名称（如：小玉、PR 评审官）' : 'Name (e.g. Jade, PR Reviewer)'}
                className="w-full bg-transparent text-lg font-bold text-slate-900 outline-none placeholder:text-slate-300"
              />
              <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-400">
                <span>@</span>
                <input
                  value={handle}
                  onChange={(e) => setHandle(e.target.value)}
                  placeholder={isZh ? '可选标识符' : 'optional-handle'}
                  className="w-40 bg-transparent text-slate-500 outline-none placeholder:text-slate-300"
                />
              </div>
            </div>
          </div>

          {/* Expandable Cute Avatar Picker */}
          {showAvatarPicker && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-3">
              <div className="grid grid-cols-3 gap-2">
                {BOT_AVATAR_PRESETS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setPreset(item.id);
                      setAccent(item.defaultAccent);
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl p-1.5 transition ${
                      preset === item.id ? 'bg-white ring-2 ring-sky-400' : 'hover:bg-white/80'
                    }`}
                  >
                    <BotAvatarBadge
                      bot={{
                        name: item.labelZh,
                        avatar: { preset: item.id, accent: item.defaultAccent, customUrl: null }
                      }}
                      size="md"
                    />
                    <span className="text-[10px] font-medium text-slate-600">
                      {isZh ? item.labelZh : item.labelEn}
                    </span>
                  </button>
                ))}
              </div>
              <div className="mt-2.5 flex items-center justify-between border-t border-slate-200/70 pt-2">
                <span className="text-[10px] font-semibold text-slate-400">
                  {isZh ? '背景色系' : 'Background'}
                </span>
                <div className="flex items-center gap-1.5">
                  {ACCENTS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccent(c)}
                      className={`h-4 w-4 rounded-full border ${
                        c === 'sky'
                          ? 'bg-sky-400'
                          : c === 'violet'
                            ? 'bg-violet-400'
                            : c === 'sage'
                              ? 'bg-emerald-400'
                              : c === 'amber'
                                ? 'bg-amber-400'
                                : c === 'rose'
                                  ? 'bg-rose-400'
                                  : 'bg-slate-400'
                      } ${accent === c ? 'ring-2 ring-slate-900 ring-offset-1' : 'border-white'}`}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Role & SOUL textarea */}
          <div>
            <textarea
              rows={4}
              value={customInstruction || roleSummary}
              onChange={(e) => {
                setCustomInstruction(e.target.value);
                if (!roleSummary) {
                  setRoleSummary(e.target.value.slice(0, 48));
                }
              }}
              placeholder={
                isZh
                  ? '它是谁，负责做什么？（会自动沉淀到 SOUL.md）'
                  : 'Who is it, and what is it responsible for? (Saved to SOUL.md)'
              }
              className="w-full resize-none rounded-xl border border-slate-200/90 bg-white px-3.5 py-2.5 text-xs leading-relaxed text-slate-800 outline-none focus:border-sky-400 focus:ring-2 focus:ring-sky-100"
            />
          </div>

          {/* Engine + Bound Project */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <Monitor className="h-3 w-3" />
                <span>{isZh ? '智能体引擎' : 'Agent Engine'}</span>
              </label>
              <AgentSelectDropdown
                agents={agents}
                value={agentId}
                isZh={isZh}
                onChange={(nextId) => {
                  setAgentId(nextId);
                  setModel(null);
                  setProfileId(null);
                }}
              />
            </div>

            <div>
              <label className="mb-1 flex items-center gap-1 text-[11px] font-medium text-slate-500">
                <FolderGit2 className="h-3 w-3" />
                <span>{isZh ? '绑定项目（可选）' : 'Bound Project'}</span>
              </label>
              <select
                value={boundProjectPath}
                onChange={(e) => setBoundProjectPath(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-sky-400"
              >
                <option value="">{isZh ? '无（独立文件夹 Bot）' : 'None (standalone)'}</option>
                {mergedProjects.map((p) => (
                  <option key={p.repoPath} value={p.repoPath}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-[11px]">
            <span className="font-medium text-slate-500">
              {isZh ? '模型（原生 / 运营商）' : 'Model (Native / Provider)'}
            </span>
            <BotModelDropdown
              agentId={agentId}
              agent={selectedAgent}
              providers={settings.providers ?? []}
              model={model}
              profileId={profileId}
              placement="top"
              showAgentBadge={false}
              isZh={isZh}
              onSelect={(nextModel, nextProfileId) => {
                setModel(nextModel);
                setProfileId(nextProfileId);
              }}
            />
          </div>

          {/* Footer: Templates + Create */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => setShowTemplates(true)}
              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>{isZh ? '模板' : 'Templates'}</span>
            </button>

            <button
              type="submit"
              disabled={!name.trim() || submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
            >
              <span>{isZh ? '创建' : 'Create'}</span>
              <kbd className="rounded bg-white/15 px-1.5 py-0.5 font-mono text-[10px] text-white/80">
                Ctrl↵
              </kbd>
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}

export function BotConnectorGalleryModal({
  bot,
  onClose
}: {
  bot: BotProfile;
  onClose: () => void;
}) {
  const { updateBotProfile } = usePhasorStore();
  const { locale } = useI18n();
  const isZh = locale === 'zh';

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | ConnectorCategory>('all');
  const [configuringAppId, setConfiguringAppId] = useState<string | null>(null);
  const [endpointUrl, setEndpointUrl] = useState('');
  const [notes, setNotes] = useState('');

  const categories: Array<{ id: 'all' | ConnectorCategory; label: string }> = [
    { id: 'all', label: isZh ? '全部' : 'All' },
    { id: 'coding', label: isZh ? '编程' : 'Coding' },
    { id: 'chat', label: isZh ? '聊天' : 'Chat' },
    { id: 'monitoring', label: isZh ? '监控' : 'Monitoring' },
    { id: 'docs', label: isZh ? '文档与项目' : 'Docs & PM' },
    { id: 'custom', label: isZh ? '自定义' : 'Custom' }
  ];

  const boundIds = new Set(bot.connectors.map((c) => c.appId));

  const filtered = CONNECTOR_CATALOG.filter((app) => {
    if (category !== 'all' && app.category !== category) return false;
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      app.name.toLowerCase().includes(q) ||
      app.descZh.toLowerCase().includes(q) ||
      app.descEn.toLowerCase().includes(q)
    );
  });

  const handleConfirmAdd = async (appId: string) => {
    const app = CONNECTOR_CATALOG.find((c) => c.id === appId);
    if (!app) return;
    const next: BotConnectorBinding[] = [
      ...bot.connectors.filter((c) => c.appId !== appId),
      {
        id: `conn-${appId}-${Date.now().toString(36)}`,
        appId: app.id,
        name: app.name,
        category: app.category,
        enabled: true,
        endpointUrl: endpointUrl.trim(),
        notes: notes.trim(),
        addedAt: new Date().toISOString()
      }
    ];
    await updateBotProfile(bot.id, { connectors: next });
    setConfiguringAppId(null);
    setEndpointUrl('');
    setNotes('');
  };

  const handleRemove = async (appId: string) => {
    const next = bot.connectors.filter((c) => c.appId !== appId);
    await updateBotProfile(bot.id, { connectors: next });
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[600px] max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-3.5">
          <div className="text-sm font-bold text-slate-900">
            {isZh ? `向 ${bot.name} 添加应用连接器` : `Add Connectors to ${bot.name}`}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3 border-b border-slate-200/70 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  isZh
                    ? '搜索应用（如 GitHub、Slack、Linear、Sentry）...'
                    : 'Search apps (GitHub, Slack, Linear...)'
                }
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 py-2 pl-9 pr-3 text-xs text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setCategory('custom');
                setConfiguringAppId('custom-url');
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>{isZh ? '通过 URL 添加' : 'Add via URL'}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  category === cat.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="mb-2 text-[11px] font-medium text-slate-400">
            {isZh ? `应用 ${filtered.length}` : `${filtered.length} apps`}
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {filtered.map((app) => {
              const isAdded = boundIds.has(app.id);
              const isEditing = configuringAppId === app.id;
              return (
                <div
                  key={app.id}
                  className={`rounded-xl border p-3 transition ${
                    isAdded
                      ? 'border-emerald-200 bg-emerald-50/30'
                      : 'border-slate-200/80 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ConnectorBrandIcon appId={app.id} size={32} />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-900">{app.name}</div>
                        <div className="truncate text-[11px] text-slate-500">
                          {isZh ? app.descZh : app.descEn}
                        </div>
                      </div>
                    </div>

                    {isAdded ? (
                      <button
                        type="button"
                        onClick={() => void handleRemove(app.id)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:border-rose-200 hover:text-rose-600"
                      >
                        <Check className="h-3 w-3" />
                        <span>{isZh ? '已添加' : 'Added'}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfiguringAppId(isEditing ? null : app.id);
                          setEndpointUrl('');
                          setNotes('');
                        }}
                        className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-900 hover:text-white"
                      >
                        {isZh ? '添加' : 'Add'}
                      </button>
                    )}
                  </div>

                  {isEditing && (
                    <div className="mt-3 space-y-2 border-t border-slate-100 pt-2.5 text-[11px]">
                      <input
                        value={endpointUrl}
                        onChange={(e) => setEndpointUrl(e.target.value)}
                        placeholder={app.defaultEndpointHint}
                        className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfiguringAppId(null)}
                          className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100"
                        >
                          {isZh ? '取消' : 'Cancel'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleConfirmAdd(app.id)}
                          className="rounded-lg bg-slate-900 px-3 py-1 font-semibold text-white hover:bg-slate-800"
                        >
                          {isZh ? '确认绑定' : 'Connect'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export function CreateBotGroupModal({ onClose }: { onClose: () => void }) {
  const { botState, settings, tasks, createBotGroup } = usePhasorStore();
  const { t, locale } = useI18n();
  const isZh = locale === 'zh';

  const activeBots = botState.profiles.filter((b) => !b.archived);
  const mergedProjects = (() => {
    const map = new Map<string, { name: string; repoPath: string }>();
    for (const p of settings.projects) {
      if (p.repoPath) map.set(p.repoPath.toLowerCase(), { name: p.name, repoPath: p.repoPath });
    }
    for (const tk of tasks) {
      if (!tk.repoPath) continue;
      const key = tk.repoPath.toLowerCase();
      if (!map.has(key)) {
        const base =
          tk.repoPath
            .replace(/[\\/]+$/, '')
            .split(/[\\/]/)
            .pop() || tk.repoPath;
        map.set(key, { name: base, repoPath: tk.repoPath });
      }
    }
    return Array.from(map.values());
  })();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>(activeBots.slice(0, 3).map((b) => b.id));
  const [defaultReplyBotId, setDefaultReplyBotId] = useState<string>(activeBots[0]?.id ?? '');
  const [turnPolicy, setTurnPolicy] = useState<BotGroupTurnPolicy>('roundtable');
  const [roundMode, setRoundMode] = useState<GroupRoundMode>('parallel_burst');
  const [banterMode, setBanterMode] = useState<GroupBanterMode>('smart_pick');
  const [boundProjectPath, setBoundProjectPath] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [autoSynthesize, setAutoSynthesize] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const toggleMember = (id: string) => {
    setMemberIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      if (!next.includes(defaultReplyBotId)) {
        setDefaultReplyBotId(next[0] ?? '');
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || memberIds.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await createBotGroup({
        name: name.trim(),
        description: description.trim(),
        memberBotIds: memberIds,
        defaultReplyBotId: defaultReplyBotId || memberIds[0],
        turnPolicy,
        roundMode,
        banterMode,
        maxBotHops: 2,
        boundProjectPath: boundProjectPath || null,
        systemPrompt: systemPrompt.trim(),
        autoSynthesize
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 p-6 backdrop-blur-xs"
      onClick={onClose}
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
        className="flex max-h-[88vh] w-full max-w-[520px] flex-col overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl"
      >
        <div className="flex shrink-0 items-center justify-between bg-gradient-to-b from-sky-50/90 to-white px-5 pb-3 pt-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Users className="h-4 w-4 text-sky-600" />
            <span>{t.botFleet.createGroupModal.title}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-5 pb-5 pt-2 text-xs">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                {t.botFleet.createGroupModal.nameLabel}
              </label>
              <input
                autoFocus
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t.botFleet.createGroupModal.namePlaceholder}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-slate-700">
                {t.botFleet.group.boundProject}
              </label>
              <select
                value={boundProjectPath}
                onChange={(e) => setBoundProjectPath(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-900 outline-none focus:border-sky-400"
              >
                <option value="">
                  {isZh ? '跟随各 Bot 绑定项目' : 'Inherit each bot project'}
                </option>
                {mergedProjects.map((p) => (
                  <option key={p.repoPath} value={p.repoPath}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              {t.botFleet.createGroupModal.descLabel}
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t.botFleet.createGroupModal.descPlaceholder}
              className="w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>

          <div>
            <label className="mb-1.5 block font-semibold text-slate-700">
              {t.botFleet.createGroupModal.membersLabel}
            </label>
            <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-2">
              {activeBots.map((bot) => {
                const checked = memberIds.includes(bot.id);
                return (
                  <button
                    key={bot.id}
                    type="button"
                    onClick={() => toggleMember(bot.id)}
                    className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left transition ${
                      checked
                        ? 'bg-sky-50 text-sky-900 ring-1 ring-sky-300'
                        : 'bg-white text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <BotAvatarBadge bot={bot} size="xs" />
                      <span>
                        <span className="block font-bold">{bot.name}</span>
                        <span className="text-[10px] text-slate-400">@{bot.handle}</span>
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500">
                      <AgentBrandIcon agentId={bot.agentId} size={12} />
                      <span>{bot.agentId}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {memberIds.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  {t.botFleet.createGroupModal.defaultReplyLabel}
                </label>
                <select
                  value={defaultReplyBotId}
                  onChange={(e) => setDefaultReplyBotId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-900 outline-none focus:border-sky-400"
                >
                  {activeBots
                    .filter((b) => memberIds.includes(b.id))
                    .map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block font-semibold text-slate-700">
                  {t.botFleet.group.turnPolicy}
                </label>
                <select
                  value={turnPolicy}
                  onChange={(e) => setTurnPolicy(e.target.value as BotGroupTurnPolicy)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-slate-900 outline-none focus:border-sky-400"
                >
                  <option value="roundtable">{t.botFleet.group.policyRoundtable}</option>
                  <option value="coordinator">{t.botFleet.group.policyCoordinator}</option>
                  <option value="parallel_broadcast">{t.botFleet.group.policyParallel}</option>
                  <option value="ordered_pipeline">{t.botFleet.group.policyPipeline}</option>
                  <option value="mention_or_default">{t.botFleet.group.policyMention}</option>
                </select>
              </div>
            </div>
          )}

          {turnPolicy === 'roundtable' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5">
                <div className="mb-1 text-[11px] font-semibold text-slate-700">
                  {t.botFleet.group.roundModeLabel}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      ['parallel_burst', t.botFleet.group.roundModeParallel],
                      ['rolling_roundtable', t.botFleet.group.roundModeRolling]
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setRoundMode(id)}
                      className={`truncate rounded-lg px-2 py-1 text-[10.5px] font-semibold transition ${
                        roundMode === id
                          ? 'bg-slate-900 text-white'
                          : 'bg-white text-slate-600 ring-1 ring-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-2.5">
                <div className="mb-1 text-[11px] font-semibold text-slate-700">
                  {t.botFleet.group.banterModeLabel}
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      ['smart_pick', t.botFleet.group.banterModeSmart],
                      ['all_chime_in', t.botFleet.group.banterModeAll],
                      ['off', t.botFleet.group.banterModeOff]
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setBanterMode(id)}
                      className={`truncate rounded-lg px-1.5 py-1 text-[10px] font-semibold transition ${
                        banterMode === id
                          ? 'bg-slate-900 text-white'
                          : 'bg-white text-slate-600 ring-1 ring-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold text-slate-700">
              {t.botFleet.group.systemPrompt}
            </label>
            <textarea
              rows={2}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder={t.botFleet.group.systemPromptPlaceholder}
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-slate-900 outline-none focus:border-sky-400 focus:bg-white"
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3 py-2">
            <div>
              <div className="font-semibold text-slate-700">{t.botFleet.group.autoSynthesize}</div>
              <div className="text-[10px] text-slate-400">
                {t.botFleet.group.autoSynthesizeHint}
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoSynthesize}
              onChange={(e) => setAutoSynthesize(e.target.checked)}
              className="h-4 w-4 accent-slate-900"
            />
          </label>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={!name.trim() || memberIds.length === 0 || submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-40"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{t.botFleet.createGroupModal.submit}</span>
            </button>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
}
