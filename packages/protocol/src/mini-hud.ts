import { z } from 'zod';
import { AgentIdSchema } from './primitives.js';

export const MiniHudVisibilityModeSchema = z.enum(['on-minimize', 'always', 'off']);
export type MiniHudVisibilityMode = z.infer<typeof MiniHudVisibilityModeSchema>;

export const MINI_HUD_FORM_FACTORS = [
  'edge-capsule',
  'dynamic-island',
  'desk-pet-strip',
  'magnetic-dial',
  'orbit-cluster',
  'mercury-drop',
  'fanned-deck',
  'flip-placard'
] as const;

const RawMiniHudFormFactorEnum = z.enum(MINI_HUD_FORM_FACTORS);

export const MiniHudFormFactorSchema = z.preprocess(
  (val) =>
    typeof val === 'string' && (MINI_HUD_FORM_FACTORS as readonly string[]).includes(val)
      ? val
      : 'edge-capsule',
  RawMiniHudFormFactorEnum
);
export type MiniHudFormFactor = z.infer<typeof RawMiniHudFormFactorEnum>;

export const MINI_HUD_ART_STYLES = ['vector', 'glyph', 'pixel', 'logo-only'] as const;
const RawMiniHudArtStyleEnum = z.enum(MINI_HUD_ART_STYLES);

export const MiniHudArtStyleSchema = z.preprocess(
  (val) =>
    typeof val === 'string' && (MINI_HUD_ART_STYLES as readonly string[]).includes(val)
      ? val
      : 'vector',
  RawMiniHudArtStyleEnum
);
export type MiniHudArtStyle = z.infer<typeof RawMiniHudArtStyleEnum>;

export const MINI_HUD_SKINS = ['alabaster', 'porcelain', 'obsidian', 'system'] as const;
const RawMiniHudSkinEnum = z.enum(MINI_HUD_SKINS);

export const MiniHudSkinSchema = z.preprocess(
  (val) =>
    typeof val === 'string' && (MINI_HUD_SKINS as readonly string[]).includes(val)
      ? val
      : 'alabaster',
  RawMiniHudSkinEnum
);
export type MiniHudSkin = z.infer<typeof RawMiniHudSkinEnum>;

export const MiniHudEdgeSchema = z.enum(['left', 'right', 'top', 'bottom']);
export type MiniHudEdge = z.infer<typeof MiniHudEdgeSchema>;

export const MiniHudQuotaStyleSchema = z.enum(['ring', 'pill', 'hidden']);
export type MiniHudQuotaStyle = z.infer<typeof MiniHudQuotaStyleSchema>;

export const MiniHudDisplayFilterSchema = z.enum(['pinned', 'active-first', 'active-only']);
export type MiniHudDisplayFilter = z.infer<typeof MiniHudDisplayFilterSchema>;

export const MiniHudDeepSeekPersonaSchema = z.enum(['whale-girl', 'whale']);
export type MiniHudDeepSeekPersona = z.infer<typeof MiniHudDeepSeekPersonaSchema>;

export const MiniHudIdleDisplaySchema = z.enum(['logo', 'sleeping-bot']);
export type MiniHudIdleDisplay = z.infer<typeof MiniHudIdleDisplaySchema>;

export const MiniHudBotMoodSchema = z.enum([
  'idle',
  'working',
  'thinking',
  'approval',
  'done',
  'error',
  'sleeping',
  'playful'
]);
export type MiniHudBotMood = z.infer<typeof MiniHudBotMoodSchema>;

export const MiniHudCollabModeSchema = z.enum(['none', 'relay', 'handoff', 'collab', 'group']);
export type MiniHudCollabMode = z.infer<typeof MiniHudCollabModeSchema>;

export const DEFAULT_MINI_HUD_AGENTS: string[] = [
  'claude',
  'codex',
  'antigravity',
  'dsh',
  'gemini',
  'codebuddy'
];

export const MiniHudSettingsSchema = z.object({
  visibility: MiniHudVisibilityModeSchema.default('on-minimize'),
  formFactor: MiniHudFormFactorSchema.default('edge-capsule'),
  artStyle: MiniHudArtStyleSchema.default('vector'),
  artStyleDefaultVersion: z.number().int().default(2),
  skin: MiniHudSkinSchema.default('alabaster'),
  edge: MiniHudEdgeSchema.default('right'),
  edgeOffsetPercent: z.number().min(0).max(100).default(50),
  displayId: z.number().int().nullable().default(null),
  hotkeyEnabled: z.boolean().default(false),
  hotkeyAccelerator: z
    .preprocess(
      (val) => (typeof val === 'string' && val.trim() ? val.trim().slice(0, 64) : 'Alt+Shift+H'),
      z.string().min(1).max(64)
    )
    .default('Alt+Shift+H'),
  visibleAgents: z.array(AgentIdSchema).default(() => [...DEFAULT_MINI_HUD_AGENTS]),
  displayFilter: MiniHudDisplayFilterSchema.default('pinned'),
  quotaStyle: MiniHudQuotaStyleSchema.default('ring'),
  eyeTracking: z.boolean().default(true),
  showCollabTheater: z.boolean().default(true),
  autoFoldIdle: z.boolean().default(false),
  opacity: z.number().min(40).max(100).default(96),
  scale: z.number().min(80).max(140).default(100),
  deepseekPersona: MiniHudDeepSeekPersonaSchema.default('whale-girl'),
  idleDisplay: MiniHudIdleDisplaySchema.default('sleeping-bot'),
  idleDisplayDefaultVersion: z.number().int().default(2)
});
export type MiniHudSettings = z.infer<typeof MiniHudSettingsSchema>;
