import type {
  MiniHudArtStyle,
  MiniHudFormFactor,
  MiniHudIdleDisplay,
  MiniHudSettings,
  MiniHudSkin
} from '@phasor/protocol';
import { Settings2 } from 'lucide-react';
import { useI18n } from '../../i18n';
import { LivingAgentBot } from './LivingAgentBot';
import {
  MINI_HUD_FORM_CATALOG,
  type MiniHudAgentSnapshot,
  type MiniHudSkinTokens
} from './living-bot-meta';

export interface MiniHudQuotasTabProps {
  snapshots: MiniHudAgentSnapshot[];
  settings: MiniHudSettings;
  dark: boolean;
  skinTokens: MiniHudSkinTokens;
  onSelectAgent: (agentId: string) => void;
  onSwitchToAgentTab: () => void;
  onPatchSettings?: (patch: Partial<MiniHudSettings>) => void;
  onOpenSettings: () => void;
}

export function MiniHudQuotasTab({
  snapshots,
  settings,
  dark,
  skinTokens,
  onSelectAgent,
  onSwitchToAgentTab,
  onPatchSettings,
  onOpenSettings
}: MiniHudQuotasTabProps) {
  const { locale, t } = useI18n();
  const isZh = locale === 'zh';
  const alabaster = skinTokens.alabaster;
  const muted = skinTokens.mutedCls;
  const subSurface = skinTokens.subSurfaceCls;

  const pillToggleCls = (active: boolean) =>
    `rounded-lg border px-1.5 py-1 text-[10px] font-medium transition ${
      active
        ? skinTokens.accentBtnCls
        : dark
          ? 'border-white/10 bg-white/5 text-slate-300'
          : alabaster
            ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#5C554C] hover:bg-[#EFECE4]/60'
            : 'border-slate-200 bg-white text-slate-600'
    }`;

  return (
    <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-2.5 py-2.5">
      <div className="space-y-1">
        {snapshots.map((s) => (
          <div
            key={s.agentId}
            onClick={() => {
              onSelectAgent(s.agentId);
              onSwitchToAgentTab();
            }}
            className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 transition ${
              dark ? 'hover:bg-white/6' : alabaster ? 'hover:bg-[#F6F4EF]' : 'hover:bg-slate-50'
            }`}
          >
            <LivingAgentBot
              agentId={s.agentId}
              mood={s.mood}
              artStyle={settings.artStyle}
              dark={dark}
              alabaster={alabaster}
              size={18}
              deepseekPersona={settings.deepseekPersona}
              customSvg={s.customSvg}
              accentColor={s.spec.accent}
            />
            <span className="w-20 shrink-0 truncate text-[11px] font-medium">{s.spec.name}</span>
            <div
              className={`h-1.5 flex-1 overflow-hidden rounded-full ${
                dark ? 'bg-white/10' : alabaster ? 'bg-[#E5DEC9]/75' : 'bg-slate-200/80'
              }`}
            >
              {s.quotaPercentUsed !== null && (
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(5, 100 - s.quotaPercentUsed)}%`,
                    backgroundColor: s.quotaPercentUsed >= 85 ? '#B42318' : s.spec.accent
                  }}
                />
              )}
            </div>
            <span
              className={`w-9 shrink-0 text-right font-mono text-[10.5px] tabular-nums ${muted}`}
            >
              {s.quotaPercentUsed !== null ? `${100 - s.quotaPercentUsed}%` : '--'}
            </span>
          </div>
        ))}
      </div>

      {onPatchSettings && (
        <div className={`space-y-2 rounded-xl border p-2 ${subSurface}`}>
          {/* 4 Art Styles */}
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                { id: 'vector', label: t.miniHud.artVector },
                { id: 'glyph', label: t.miniHud.artGlyph },
                { id: 'pixel', label: t.miniHud.artPixel },
                { id: 'logo-only', label: t.miniHud.artLogoOnly }
              ] as Array<{ id: MiniHudArtStyle; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPatchSettings({ artStyle: opt.id })}
                className={pillToggleCls(settings.artStyle === opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* 4 Skins (including Warm Alabaster) */}
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                { id: 'alabaster', label: t.miniHud.skinAlabaster },
                { id: 'porcelain', label: t.miniHud.skinPorcelain },
                { id: 'obsidian', label: t.miniHud.skinObsidian },
                { id: 'system', label: t.miniHud.skinSystem }
              ] as Array<{ id: MiniHudSkin; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPatchSettings({ skin: opt.id })}
                className={pillToggleCls(settings.skin === opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Idle display & 4px Zen Edge Line quick toggles */}
          <div className="grid grid-cols-2 gap-1">
            {(
              [
                { id: 'sleeping-bot', label: t.miniHud.idleDisplayBot },
                { id: 'logo', label: t.miniHud.idleDisplayLogo }
              ] as Array<{ id: MiniHudIdleDisplay; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPatchSettings({ idleDisplay: opt.id })}
                className={pillToggleCls(settings.idleDisplay === opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onPatchSettings({ autoFoldIdle: !settings.autoFoldIdle })}
            className={`flex w-full items-center justify-between rounded-lg border px-2 py-1 text-[10px] font-medium transition ${
              settings.autoFoldIdle
                ? skinTokens.accentBtnCls
                : dark
                  ? 'border-white/10 bg-white/5 text-slate-300'
                  : alabaster
                    ? 'border-[#E5DEC9] bg-[#FFFDF9] text-[#5C554C]'
                    : 'border-slate-200 bg-white text-slate-600'
            }`}
          >
            <span>{t.miniHud.zenFoldToggle}</span>
            <span>{settings.autoFoldIdle ? 'ON' : 'OFF'}</span>
          </button>

          {/* 8 Form Factors Quick Grid */}
          <div className="grid grid-cols-2 gap-1 pt-0.5">
            {MINI_HUD_FORM_CATALOG.map((form) => {
              const active = settings.formFactor === form.id;
              return (
                <button
                  key={form.id}
                  type="button"
                  onClick={() =>
                    onPatchSettings({
                      formFactor: form.id as MiniHudFormFactor,
                      edge: form.defaultEdge
                    })
                  }
                  className={`truncate text-left ${pillToggleCls(active)}`}
                >
                  {isZh ? form.nameZh : form.nameEn}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            className={`inline-flex w-full items-center justify-center gap-1 rounded-lg border py-1 text-[10.5px] font-medium transition ${skinTokens.accentBtnCls}`}
          >
            <Settings2 className="h-3 w-3" />
            <span>{t.miniHud.moreSettings}</span>
          </button>
        </div>
      )}
    </div>
  );
}
