export interface DesktopWindowInfo {
  hwnd: number;
  pid: number;
  processName: string;
  title: string;
  bounds: { x: number; y: number; width: number; height: number };
  isForeground: boolean;
  isMinimized: boolean;
}

export interface ComputerUiNodeRef {
  ref: string;
  role: string;
  name: string;
  bounds: ComputerRegion;
}

export interface ComputerUiTreeResult {
  hwnd: number;
  windowTitle: string;
  nodeCount: number;
  treeText: string;
  nodes?: ComputerUiNodeRef[];
}

export interface ComputerScreenshotRaw {
  base64: string;
  width: number;
  height: number;
  scaleFactor?: number;
}

export interface ComputerRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ComputerDriver {
  readonly supported: boolean;
  readonly driverName?: string;
  listWindows(includeMinimized?: boolean): Promise<DesktopWindowInfo[]>;
  focusWindow(hwnd: number): Promise<boolean>;
  getUiTree(hwnd: number, maxDepth?: number, maxNodes?: number): Promise<ComputerUiTreeResult>;
  invokeAtPoint?(x: number, y: number): Promise<boolean>;
  setValueAtPoint?(x: number, y: number, value: string): Promise<boolean>;
  screenshot(opts?: { hwnd?: number; region?: ComputerRegion }): Promise<ComputerScreenshotRaw>;
  click(opts: {
    x: number;
    y: number;
    button?: 'left' | 'right' | 'middle';
    clickCount?: number;
  }): Promise<boolean>;
  drag?(opts: {
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    steps?: number;
  }): Promise<boolean>;
  clipboardGet?(): Promise<{ text: string }>;
  clipboardSet?(text: string): Promise<{ ok: boolean }>;
  type(text: string): Promise<boolean>;
  hotkey(keys: string[]): Promise<boolean>;
  scroll(opts: { x: number; y: number; deltaY: number }): Promise<boolean>;
  dispose(): void;
}
