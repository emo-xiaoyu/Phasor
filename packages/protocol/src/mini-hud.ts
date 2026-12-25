import { z } from 'zod';
import { AgentIdSchema } from './primitives.js';

export const MiniHudVisibilityModeSchema = z.enum(['on-minimize', 'always', 'off']);
export type MiniHudVisibilityMode = z.infer<typeof MiniHudVisibilityModeSchema>;

export const MiniHudFormFactorSchema = z.enum([
  'edge-capsule',
  'folded-spine',
  'phasor-orb',
  'dynamic-island',
  'folded-bookmark',
  'wave-ribbon',
  'desk-pet-strip',
  'magnetic-dial',
  'orbit-cluster',
  'industrial-caliper',
  'mercury-drop',
  'piano-keys',
  'fanned-deck',
  'prism-curtain',
  'flip-placard',
  'glass-terrarium'
]);
export type MiniHudFormFactor = z.infer<typeof MiniHudFormFactorSchema>;

export const MINI_HUD_FORM_FACTORS: readonly MiniHudFormFactor[] = [
  'edge-capsule',
  'folded-spine',
  'phasor-orb',
  'dynamic-island',
  'folded-bookmark',
  'wave-ribbon',
  'desk-pet-strip',
  'magnetic-dial',
  'orbit-cluster',
  'industrial-caliper',
  'mercury-drop',
  'piano-keys',
  'fanned-deck',
  'prism-curtain',
  'flip-placard',
  'glass-terrarium'
] as const;

export const MiniHudArtStyleSchema = z.enum(['vector', 'pixel', 'logo-only']);
export type MiniHudArtStyle = z.infer<typeof MiniHudArtStyleSchema>;

export const MiniHudSkinSchema = z.enum(['porcelain', 'obsidian', 'system']);
export type MiniHudSkin = z.infer<typeof MiniHudSkinSchema>;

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
  skin: MiniHudSkinSchema.default('porcelain'),
  edge: MiniHudEdgeSchema.default('right'),
  edgeOffsetPercent: z.number().min(0).max(100).default(50),
  visibleAgents: z.array(AgentIdSchema).default(DEFAULT_MINI_HUD_AGENTS),
  displayFilter: MiniHudDisplayFilterSchema.default('pinned'),
  quotaStyle: MiniHudQuotaStyleSchema.default('ring'),
  eyeTracking: z.boolean().default(true),
  showCollabTheater: z.boolean().default(true),
  autoFoldIdle: z.boolean().default(false),
  opacity: z.number().min(40).max(100).default(96),
  scale: z.number().min(80).max(140).default(100),
  deepseekPersona: MiniHudDeepSeekPersonaSchema.default('whale-girl'),
  idleDisplay: MiniHudIdleDisplaySchema.default('logo')
});
export type MiniHudSettings = z.infer<typeof MiniHudSettingsSchema>;
