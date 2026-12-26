import type { AllowedToolRule, ExecutionMode } from '@phasor/protocol';
import { Plus, Shield, ShieldAlert, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useI18n } from '../../i18n';
import { usePhasorStore } from '../../store';
import { AgentBrandIcon } from '../AgentBrandIcon';

const EXECUTION_MODES: ExecutionMode[] = ['full-auto', 'accept-edits', 'plan', 'ask'];

export function PermissionsTab() {
  const { settings, saveSettings } = usePhasorStore();
  const { t } = useI18n();
  const perms = settings.permissions;

  const [newPattern, setNewPattern] = useState('');
  const [patternError, setPatternError] = useState('');
  const [allowlist, setAllowlist] = useState<AllowedToolRule[]>([]);

  const loadAllowlist = async () => {
    try {
      setAllowlist(await api.listAllowlist());
    } catch {
      // Ignore fetch errors
    }
  };

  useEffect(() => {
    void loadAllowlist();
  }, []);

  const handleAddPattern = async () => {
    const trimmed = newPattern.trim();
    if (!trimmed) return;
    try {
      new RegExp(trimmed, 'i');
      setPatternError('');
    } catch {
      setPatternError(t.settings.permissionsTab.invalidRegex);
      return;
    }
    if (perms.blockedCommandPatterns.includes(trimmed)) {
      setNewPattern('');
      return;
    }
    await saveSettings({
      permissions: {
        ...perms,
        blockedCommandPatterns: [...perms.blockedCommandPatterns, trimmed]
      }
    });
    setNewPattern('');
  };

  const handleRemovePattern = async (pattern: string) => {
    await saveSettings({
      permissions: {
        ...perms,
        blockedCommandPatterns: perms.blockedCommandPatterns.filter((p) => p !== pattern)
      }
    });
  };

  const handleRevoke = async (rule: AllowedToolRule) => {
    await api.revokeAllowlist(rule.scopeKey, rule.toolName);
    await loadAllowlist();
  };

  return (
    <div className="space-y-5 text-xs">
      <div>
        <h3 className="text-base font-bold text-slate-900">{t.settings.permissionsTab.title}</h3>
        <p className="mt-0.5 text-[11px] text-slate-500">{t.settings.permissionsTab.subtitle}</p>
      </div>

      {/* Default Execution Mode & Destructive Guard */}
      <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200/90 bg-white shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div>
            <div className="font-semibold text-slate-900">
              {t.settings.permissionsTab.defaultModeTitle}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-500">
              {t.settings.permissionsTab.defaultModeDesc}
            </div>
          </div>
          <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1">
            {EXECUTION_MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() =>
                  void saveSettings({
                    permissions: { ...perms, defaultExecutionMode: mode }
                  })
                }
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  perms.defaultExecutionMode === mode
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {t.composer.modes[mode]}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 p-4">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <div>
              <div className="font-semibold text-slate-900">
                {t.settings.permissionsTab.destructiveTitle}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {t.settings.permissionsTab.destructiveDesc}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={perms.requireApprovalOnDestructive}
            onChange={(e) =>
              void saveSettings({
                permissions: { ...perms, requireApprovalOnDestructive: e.target.checked }
              })
            }
            className="h-4 w-4 cursor-pointer accent-sky-600"
          />
        </div>

        {/* Destructive Pattern List */}
        <div className="space-y-3 p-4">
          <div className="font-semibold text-slate-800">
            {t.settings.permissionsTab.patternsTitle}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {perms.blockedCommandPatterns.map((pat) => (
              <span
                key={pat}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1 font-mono text-[11px] text-amber-900"
              >
                <span>{pat}</span>
                <button
                  type="button"
                  onClick={() => void handleRemovePattern(pat)}
                  className="text-amber-600 hover:text-rose-600"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input
              value={newPattern}
              onChange={(e) => {
                setNewPattern(e.target.value);
                setPatternError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleAddPattern();
                }
              }}
              placeholder={t.settings.permissionsTab.patternPlaceholder}
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-800 outline-none focus:border-sky-400 focus:bg-white"
            />
            <button
              type="button"
              onClick={() => void handleAddPattern()}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              {t.settings.permissionsTab.addPattern}
            </button>
          </div>
          {patternError && <div className="text-[11px] text-rose-600">{patternError}</div>}
        </div>
      </div>

      {/* Remembered Always Allow Rules */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs">
        <div className="mb-3 flex items-center gap-2">
          <Shield className="h-4 w-4 text-sky-600" />
          <div>
            <div className="font-semibold text-slate-900">
              {t.settings.permissionsTab.allowlistTitle}
            </div>
            <div className="text-[11px] text-slate-500">
              {t.settings.permissionsTab.allowlistDesc}
            </div>
          </div>
        </div>

        {allowlist.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-4 text-center text-[11px] text-slate-400">
            {t.settings.permissionsTab.noAllowlist}
          </div>
        ) : (
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200/80">
            {allowlist.map((rule) => (
              <div
                key={`${rule.scopeKey}:${rule.toolName}`}
                className="flex items-center justify-between gap-3 px-3.5 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <AgentBrandIcon agentId={rule.agentId} size={15} />
                  <span className="truncate font-medium text-slate-800">{rule.taskTitle}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
                    {rule.toolName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevoke(rule)}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="h-3 w-3" />
                  {t.settings.permissionsTab.revoke}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
