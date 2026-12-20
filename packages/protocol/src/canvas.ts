import { z } from 'zod';

export const CanvasAccentSchema = z.enum(['slate', 'violet', 'sage', 'sky', 'amber', 'rose']);
export type CanvasAccent = z.infer<typeof CanvasAccentSchema>;

export const CanvasLayoutPresetSchema = z.enum(['grid-2x2', 'columns-2', 'grid-3col']);
export type CanvasLayoutPreset = z.infer<typeof CanvasLayoutPresetSchema>;

export const CanvasWindowLayoutSchema = z.object({
  taskId: z.string(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  accent: CanvasAccentSchema.default('slate'),
  minimized: z.boolean().default(false),
  zIndex: z.number().default(1)
});
export type CanvasWindowLayout = z.infer<typeof CanvasWindowLayoutSchema>;

export const CanvasPipelineEdgeSchema = z.object({
  id: z.string().min(1),
  sourceTaskId: z.string().min(1),
  targetTaskId: z.string().min(1),
  mode: z.literal('auto-pipe').default('auto-pipe'),
  promptPrefix: z.string().optional(),
  enabled: z.boolean().default(true),
  lastTriggeredRunId: z.string().nullable().optional(),
  lastTriggeredAt: z.number().nullable().optional()
});
export type CanvasPipelineEdge = z.infer<typeof CanvasPipelineEdgeSchema>;
