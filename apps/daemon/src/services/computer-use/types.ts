export interface DesktopWindowInfo {
  hwnd: number;
  pid: number;
  processName: string;
  title: string;
  bounds: { x: number; y: number; width: number; height: number };
  isForeground: boolean;
  isMinimized: boolean;
}

export interface ComputerUiTreeResult {
  hwnd: number;
  windowTitle: string;
  nodeCount: number;
  treeText: string;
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
  listWindows(includeMinimized?: boolean): Promise<DesktopWindowInfo[]>;
  focusWindow(hwnd: number): Promise<boolean>;
  getUiTree(hwnd: number, maxDepth?: number, maxNodes?: number): Promise<ComputerUiTreeResult>;
  screenshot(opts?: { hwnd?: number; region?: ComputerRegion }): Promise<ComputerScreenshotRaw>;
  click(opts: {
    x: number;
    y: number;
    button?: 'left' | 'right' | 'middle';
    clickCount?: number;
  }): Promise<boolean>;
  type(text: string): Promise<boolean>;
  hotkey(keys: string[]): Promise<boolean>;
  scroll(opts: { x: number; y: number; deltaY: number }): Promise<boolean>;
  dispose(): void;
}
