export interface CanvasRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CanvasWindowGeometry extends CanvasRect {
  taskId: string;
  minimized?: boolean;
}

export function getContainedTaskIdsInSection(
  section: CanvasRect,
  canvasItems: CanvasWindowGeometry[]
): string[] {
  return canvasItems
    .filter((item) => {
      const cx = item.x + item.width / 2;
      const cy = item.y + (item.minimized ? 23 : item.height / 2);
      return (
        cx >= section.x &&
        cx <= section.x + section.width &&
        cy >= section.y &&
        cy <= section.y + section.height
      );
    })
    .map((item) => item.taskId);
}

export interface SnapAlignmentResult {
  snappedX: number;
  snappedY: number;
  verticalGuides: number[];
  horizontalGuides: number[];
}

export function computeSnapAlignment(
  moving: CanvasRect,
  others: CanvasRect[],
  threshold = 12
): SnapAlignmentResult {
  let snappedX = moving.x;
  let snappedY = moving.y;
  let bestDx = threshold + 1;
  let bestDy = threshold + 1;
  let bestGuideX: number | null = null;
  let bestGuideY: number | null = null;

  const mLeft = moving.x;
  const mCenterX = moving.x + moving.width / 2;
  const mRight = moving.x + moving.width;
  const mTop = moving.y;
  const mCenterY = moving.y + moving.height / 2;
  const mBottom = moving.y + moving.height;

  for (const other of others) {
    const oLeft = other.x;
    const oCenterX = other.x + other.width / 2;
    const oRight = other.x + other.width;
    const xCandidates: Array<{ movingVal: number; targetVal: number; offset: number }> = [
      { movingVal: mLeft, targetVal: oLeft, offset: 0 },
      { movingVal: mLeft, targetVal: oRight, offset: 0 },
      { movingVal: mRight, targetVal: oLeft, offset: moving.width },
      { movingVal: mRight, targetVal: oRight, offset: moving.width },
      { movingVal: mCenterX, targetVal: oCenterX, offset: moving.width / 2 }
    ];
    for (const c of xCandidates) {
      const dist = Math.abs(c.movingVal - c.targetVal);
      if (dist <= threshold && dist < bestDx) {
        bestDx = dist;
        snappedX = c.targetVal - c.offset;
        bestGuideX = c.targetVal;
      }
    }

    const oTop = other.y;
    const oCenterY = other.y + other.height / 2;
    const oBottom = other.y + other.height;
    const yCandidates: Array<{ movingVal: number; targetVal: number; offset: number }> = [
      { movingVal: mTop, targetVal: oTop, offset: 0 },
      { movingVal: mTop, targetVal: oBottom, offset: 0 },
      { movingVal: mBottom, targetVal: oTop, offset: moving.height },
      { movingVal: mBottom, targetVal: oBottom, offset: moving.height },
      { movingVal: mCenterY, targetVal: oCenterY, offset: moving.height / 2 }
    ];
    for (const c of yCandidates) {
      const dist = Math.abs(c.movingVal - c.targetVal);
      if (dist <= threshold && dist < bestDy) {
        bestDy = dist;
        snappedY = c.targetVal - c.offset;
        bestGuideY = c.targetVal;
      }
    }
  }

  return {
    snappedX: Math.round(snappedX),
    snappedY: Math.round(snappedY),
    verticalGuides: bestGuideX !== null ? [Math.round(bestGuideX)] : [],
    horizontalGuides: bestGuideY !== null ? [Math.round(bestGuideY)] : []
  };
}

export function formatPipelinePrompt(
  sourceTitle: string,
  promptPrefix: string | undefined,
  conclusion: string
): string {
  const cleanPrefix = promptPrefix?.trim();
  const header = cleanPrefix
    ? `${cleanPrefix}\n\n[Upstream: ${sourceTitle}]\n\n`
    : `[Canvas Pipeline ← ${sourceTitle}]\n\n`;
  const cleanBody = conclusion.trim().slice(0, 6000);
  return cleanBody
    ? `${header}${cleanBody}`
    : `${header}Upstream task "${sourceTitle}" completed. Please review and proceed.`;
}

export interface CanvasQuickJumpItem {
  id: string;
  kind:
    | 'session'
    | 'off-canvas-session'
    | 'section'
    | 'sticky'
    | 'preview'
    | 'file-diff'
    | 'browser';
  title: string;
  subtitle?: string;
  bounds?: CanvasRect;
  taskId?: string;
}

export function filterCanvasQuickJumpItems(
  rawQuery: string,
  items: CanvasQuickJumpItem[]
): CanvasQuickJumpItem[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return items;
  const terms = q.split(/\s+/).filter(Boolean);
  return items
    .map((item) => {
      const hay = `${item.title} ${item.subtitle ?? ''} ${item.kind}`.toLowerCase();
      if (!terms.every((t) => hay.includes(t))) return null;
      const titleLower = item.title.toLowerCase();
      const score = titleLower.startsWith(q) ? 3 : titleLower.includes(q) ? 2 : 1;
      return { item, score };
    })
    .filter((entry): entry is { item: CanvasQuickJumpItem; score: number } => Boolean(entry))
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);
}

export interface ViewportRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export function isRectCenteredInViewport(cardRect: ViewportRect, paneRect: ViewportRect): boolean {
  if (paneRect.width <= 0 || paneRect.height <= 0) return false;
  const margin = 12;
  const fullyVisible =
    cardRect.left >= paneRect.left + margin &&
    cardRect.right <= paneRect.right - margin &&
    cardRect.top >= paneRect.top + margin &&
    cardRect.bottom <= paneRect.bottom - margin;
  if (!fullyVisible) return false;

  const cardCx = cardRect.left + cardRect.width / 2;
  const cardCy = cardRect.top + cardRect.height / 2;
  const paneCx = paneRect.left + paneRect.width / 2;
  const paneCy = paneRect.top + paneRect.height / 2;
  const nearCenter =
    Math.abs(cardCx - paneCx) <= Math.min(56, paneRect.width * 0.06) &&
    Math.abs(cardCy - paneCy) <= Math.min(56, paneRect.height * 0.06);
  const comfortableScale =
    cardRect.width >= paneRect.width * 0.4 || cardRect.height >= paneRect.height * 0.5;
  return nearCenter && comfortableScale;
}
