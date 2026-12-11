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
