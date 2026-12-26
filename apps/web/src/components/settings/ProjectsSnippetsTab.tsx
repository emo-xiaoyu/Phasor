import type { AgentId, PromptSnippet, SavedProject } from '@phasor/protocol';
import { FolderGit2, FolderOpen, Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api, pickLocalFolder } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';
import { FolderPickerModal } from '../FolderPickerModal';

export function ProjectsSnippetsTab() {
  const { settings, saveSettings, agents } = usePhasorStore();
  const { t } = useI18n();

  const [projName, setProjName] = useState('');
  const [projPath, setProjPath] = useState('');
  const [projPreview, setProjPreview] = useState('');
  const [projAgent, setProjAgent] = useState<AgentId | ''>('');
  const [pickingProjFolder, setPickingProjFolder] = useState(false);
  const [showProjBrowser, setShowProjBrowser] = useState(false);

  const [snipTrigger, setSnipTrigger] = useState('');
  const [snipTitle, setSnipTitle] = useState('');
  const [snipContent, setSnipContent] = useState('');

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim() || !projPath.trim()) return;
    const item: SavedProject = {
      id: `proj-${Date.now()}`,
      name: projName.trim(),
      repoPath: projPath.trim(),
      defaultPreviewUrl: projPreview.trim(),
      defaultAgentId: projAgent ? (projAgent as AgentId) : null
    };
    await saveSettings({
      projects: [...settings.projects, item]
    });
    setProjName('');
    setProjPath('');
    setProjPreview('');
    setProjAgent('');
  };

  const handleDeleteProject = async (id: string) => {
    await saveSettings({
      projects: settings.projects.filter((p) => p.id !== id)
    });
  };

  const handleAddSnippet = async (e: React.FormEvent) => {
    e.preventDefault();
    const trigger = snipTrigger.replace(/^\/+/, '').trim();
    if (!trigger || !snipTitle.trim() || !snipContent.trim()) return;
    const item: PromptSnippet = {
      id: `snip-${Date.now()}`,
      trigger,
      title: snipTitle.trim(),
      content: snipContent.trim()
    };
    await saveSettings({
      snippets: [...settings.snippets, item]
    });
    setSnipTrigger('');
    setSnipTitle('');
    setSnipContent('');
  };

  const handleDeleteSnippet = async (id: string) => {
    await saveSettings({
      snippets: settings.snippets.filter((s) => s.id !== id)
    });
  };

  return (
    <div className="space-y-6 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{t.settings.projectsTab.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.projectsTab.subtitle}</p>
      </div>

      {/* Saved Favorite Projects */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
          <FolderGit2 className="h-4 w-4 text-sky-600" />
          <span>{t.settings.projectsTab.projectsTitle}</span>
        </div>

        <div className="space-y-2">
          {settings.projects.map((p) => (
            <div
              key={p.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900">{p.name}</span>
                  {p.defaultAgentId && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] text-slate-600">
                      <AgentBrandIcon agentId={p.defaultAgentId} size={12} />
                      {p.defaultAgentId}
                    </span>
                  )}
                  {p.defaultPreviewUrl && (
                    <span className="rounded bg-violet-50 px-1.5 py-0.5 font-mono text-[10px] text-violet-700">
                      {p.defaultPreviewUrl}
                    </span>
                  )}
                </div>
                <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                  {p.repoPath}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void api.openLocalPath(p.repoPath)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  <FolderOpen className="h-3 w-3 text-sky-600" />
                  {t.settings.projectsTab.openFolder}
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteProject(p.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAddProject}
          className="mt-3 grid grid-cols-1 gap-2.5 border-t border-slate-100 pt-3 sm:grid-cols-2"
        >
          <input
            value={projName}
            onChange={(e) => setProjName(e.target.value)}
            placeholder={t.settings.projectsTab.projName}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
            required
          />
          <div className="flex items-center gap-1.5">
            <input
              value={projPath}
              onChange={(e) => setProjPath(e.target.value)}
              placeholder={t.settings.projectsTab.projPath}
              className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              required
            />
            <button
              type="button"
              disabled={pickingProjFolder}
              onClick={async () => {
                setPickingProjFolder(true);
                try {
                  const res = await pickLocalFolder(projPath);
                  if (res.path) {
                    setProjPath(res.path);
                    if (!projName.trim()) {
                      const base = res.path
                        .replace(/[\\/]+$/, '')
                        .split(/[\\/]/)
                        .pop();
                      if (base) setProjName(base);
                    }
                  } else if (res.fallbackToBrowserModal) {
                    setShowProjBrowser(true);
                  }
                } finally {
                  setPickingProjFolder(false);
                }
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <FolderOpen className="h-3.5 w-3.5 text-sky-600" />
              {pickingProjFolder ? t.folderPicker.browsingFolder : t.folderPicker.browseFolder}
            </button>
          </div>
          <input
            value={projPreview}
            onChange={(e) => setProjPreview(e.target.value)}
            placeholder={t.settings.projectsTab.projPreview}
            className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
          />
          <div className="flex items-center gap-2">
            <select
              value={projAgent}
              onChange={(e) => setProjAgent(e.target.value as AgentId | '')}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-800 outline-none focus:border-sky-400"
            >
              <option value="">{t.settings.projectsTab.anyAgent}</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.settings.projectsTab.addProject}
            </button>
          </div>
        </form>
      </div>

      {/* Reusable Prompt Snippets */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex items-center gap-2 font-semibold text-slate-900">
          <Sparkles className="h-4 w-4 text-violet-600" />
          <span>{t.settings.projectsTab.snippetsTitle}</span>
        </div>

        <div className="space-y-2">
          {settings.snippets.map((sn) => (
            <div
              key={sn.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/60 px-3.5 py-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-violet-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-violet-800">
                    /{sn.trigger}
                  </span>
                  <span className="font-semibold text-slate-900">{sn.title}</span>
                </div>
                <div className="mt-1 line-clamp-2 text-[11px] text-slate-500">{sn.content}</div>
              </div>
              <button
                type="button"
                onClick={() => void handleDeleteSnippet(sn.id)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <form
          onSubmit={handleAddSnippet}
          className="mt-3 space-y-2.5 border-t border-slate-100 pt-3"
        >
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              value={snipTrigger}
              onChange={(e) => setSnipTrigger(e.target.value)}
              placeholder={t.settings.projectsTab.snipTrigger}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              required
            />
            <input
              value={snipTitle}
              onChange={(e) => setSnipTitle(e.target.value)}
              placeholder={t.settings.projectsTab.snipTitle}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              required
            />
          </div>
          <div className="flex items-end gap-2">
            <textarea
              value={snipContent}
              onChange={(e) => setSnipContent(e.target.value)}
              placeholder={t.settings.projectsTab.snipContent}
              rows={2}
              className="flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
              required
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.settings.projectsTab.addSnippet}
            </button>
          </div>
        </form>
      </div>
      <FolderPickerModal
        open={showProjBrowser}
        initialPath={projPath}
        onClose={() => setShowProjBrowser(false)}
        onSelect={(chosen) => {
          setProjPath(chosen);
          if (!projName.trim()) {
            const base = chosen
              .replace(/[\\/]+$/, '')
              .split(/[\\/]/)
              .pop();
            if (base) setProjName(base);
          }
        }}
      />
    </div>
  );
}
