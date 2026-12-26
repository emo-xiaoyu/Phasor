import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import readline from 'node:readline';
import type {
  ComputerDriver,
  ComputerRegion,
  ComputerScreenshotRaw,
  ComputerUiTreeResult,
  DesktopWindowInfo
} from './types.js';

const PS_HOST_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$csharp = @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Windows.Automation;
using System.Windows.Forms;

public static class PhasorWin32Host {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  [StructLayout(LayoutKind.Sequential)]
  public struct INPUT {
    public uint type;
    public InputUnion U;
  }

  [StructLayout(LayoutKind.Explicit)]
  public struct InputUnion {
    [FieldOffset(0)] public MOUSEINPUT mi;
    [FieldOffset(0)] public KEYBDINPUT ki;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct MOUSEINPUT {
    public int dx;
    public int dy;
    public uint mouseData;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [StructLayout(LayoutKind.Sequential)]
  public struct KEYBDINPUT {
    public ushort wVk;
    public ushort wScan;
    public uint dwFlags;
    public uint time;
    public IntPtr dwExtraInfo;
  }

  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowTextLength(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll", SetLastError = true)] public static extern uint SendInput(uint nInputs, INPUT[] pInputs, int cbSize);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hWnd, IntPtr hdcBlt, uint nFlags);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();

  static PhasorWin32Host() {
    try { SetProcessDPIAware(); } catch {}
  }

  public static List<Dictionary<string, object>> ListWindows(bool includeMinimized) {
    var list = new List<Dictionary<string, object>>();
    IntPtr fg = GetForegroundWindow();
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd)) return true;
      bool minimized = IsIconic(hWnd);
      if (minimized && !includeMinimized) return true;
      int len = GetWindowTextLength(hWnd);
      if (len <= 0) return true;
      var sb = new StringBuilder(len + 1);
      GetWindowText(hWnd, sb, sb.Capacity);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title)) return true;
      RECT r;
      if (!GetWindowRect(hWnd, out r)) return true;
      int w = Math.Max(0, r.Right - r.Left);
      int h = Math.Max(0, r.Bottom - r.Top);
      if (!minimized && (w < 10 || h < 10)) return true;
      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      string procName = "";
      try { procName = Process.GetProcessById((int)pid).ProcessName; } catch {}
      var item = new Dictionary<string, object>();
      item["hwnd"] = hWnd.ToInt64();
      item["pid"] = (int)pid;
      item["processName"] = procName;
      item["title"] = title;
      item["isForeground"] = (hWnd == fg);
      item["isMinimized"] = minimized;
      var b = new Dictionary<string, object>();
      b["x"] = r.Left; b["y"] = r.Top; b["width"] = w; b["height"] = h;
      item["bounds"] = b;
      list.Add(item);
      return true;
    }, IntPtr.Zero);
    return list;
  }

  public static bool FocusWindow(long hwndVal) {
    IntPtr hWnd = new IntPtr(hwndVal);
    if (IsIconic(hWnd)) ShowWindow(hWnd, 9);
    return SetForegroundWindow(hWnd);
  }

  public static Dictionary<string, object> GetUiTree(long hwndVal, int maxDepth, int maxNodes) {
    IntPtr hWnd = new IntPtr(hwndVal);
    var root = AutomationElement.FromHandle(hWnd);
    if (root == null) throw new Exception("Window handle not found for UI Automation");
    var lines = new List<string>();
    int count = 0;
    WalkUia(root, 0, maxDepth, maxNodes, ref count, lines);
    var res = new Dictionary<string, object>();
    res["hwnd"] = hwndVal;
    res["windowTitle"] = root.Current.Name ?? "";
    res["nodeCount"] = count;
    res["treeText"] = string.Join("\n", lines);
    return res;
  }

  private static void WalkUia(AutomationElement el, int depth, int maxDepth, int maxNodes, ref int count, List<string> lines) {
    if (count >= maxNodes || depth > maxDepth) return;
    try {
      var cur = el.Current;
      if (cur.IsOffscreen) return;
      var rect = cur.BoundingRectangle;
      string ctype = cur.ControlType != null ? cur.ControlType.ProgrammaticName.Replace("ControlType.", "") : "Unknown";
      string name = (cur.Name ?? "").Replace("\r", " ").Replace("\n", " ").Trim();
      if (name.Length > 80) name = name.Substring(0, 80);
      count++;
      string indent = new string(' ', depth * 2);
      string coords = (!rect.IsEmpty && !double.IsInfinity(rect.Width))
        ? string.Format(" (x={0}, y={1}, {2}x{3})", (int)(rect.Left + rect.Width / 2), (int)(rect.Top + rect.Height / 2), (int)rect.Width, (int)rect.Height)
        : "";
      lines.Add(string.Format("{0}[u{1}] {2}{3}{4}", indent, count, ctype, string.IsNullOrEmpty(name) ? "" : " \"" + name + "\"", coords));
      if (depth >= maxDepth || count >= maxNodes) return;
      var walker = TreeWalker.ControlViewWalker;
      var child = walker.GetFirstChild(el);
      while (child != null && count < maxNodes) {
        WalkUia(child, depth + 1, maxDepth, maxNodes, ref count, lines);
        child = walker.GetNextSibling(child);
      }
    } catch {}
  }

  public static Dictionary<string, object> CaptureScreen(long hwndVal, bool hasRegion, int rx, int ry, int rw, int rh) {
    Bitmap bmp = null;
    if (hwndVal != 0) {
      IntPtr hWnd = new IntPtr(hwndVal);
      RECT r;
      if (!GetWindowRect(hWnd, out r)) throw new Exception("Unable to get window rectangle");
      int w = Math.Max(1, r.Right - r.Left);
      int h = Math.Max(1, r.Bottom - r.Top);
      bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
      using (Graphics g = Graphics.FromImage(bmp)) {
        IntPtr hdc = g.GetHdc();
        bool ok = PrintWindow(hWnd, hdc, 2);
        g.ReleaseHdc(hdc);
        if (!ok) {
          g.CopyFromScreen(r.Left, r.Top, 0, 0, new Size(w, h));
        }
      }
    } else if (hasRegion) {
      int w = Math.Max(1, rw);
      int h = Math.Max(1, rh);
      bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
      using (Graphics g = Graphics.FromImage(bmp)) {
        g.CopyFromScreen(rx, ry, 0, 0, new Size(w, h));
      }
    } else {
      Rectangle bounds = Screen.PrimaryScreen.Bounds;
      bmp = new Bitmap(bounds.Width, bounds.Height, PixelFormat.Format32bppArgb);
      using (Graphics g = Graphics.FromImage(bmp)) {
        g.CopyFromScreen(bounds.Left, bounds.Top, 0, 0, bounds.Size);
      }
    }
    using (bmp)
    using (var ms = new MemoryStream()) {
      bmp.Save(ms, ImageFormat.Png);
      var res = new Dictionary<string, object>();
      res["base64"] = Convert.ToBase64String(ms.ToArray());
      res["width"] = bmp.Width;
      res["height"] = bmp.Height;
      res["scaleFactor"] = 1;
      return res;
    }
  }

  public static bool Click(int x, int y, string button, int clickCount) {
    SetCursorPos(x, y);
    uint down = 0x0002; uint up = 0x0004;
    if (button == "right") { down = 0x0008; up = 0x0010; }
    else if (button == "middle") { down = 0x0020; up = 0x0040; }
    int reps = Math.Max(1, Math.Min(3, clickCount));
    var inputs = new List<INPUT>();
    for (int i = 0; i < reps; i++) {
      inputs.Add(new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = down } } });
      inputs.Add(new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = up } } });
    }
    SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
    return true;
  }

  public static bool Scroll(int x, int y, int deltaY) {
    SetCursorPos(x, y);
    var inputs = new INPUT[] {
      new INPUT { type = 0, U = new InputUnion { mi = new MOUSEINPUT { dwFlags = 0x0800, mouseData = unchecked((uint)(-deltaY)) } } }
    };
    SendInput(1, inputs, Marshal.SizeOf(typeof(INPUT)));
    return true;
  }

  public static bool TypeUnicode(string text) {
    if (string.IsNullOrEmpty(text)) return true;
    var inputs = new List<INPUT>();
    foreach (char ch in text) {
      inputs.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wScan = ch, dwFlags = 0x0004 } } });
      inputs.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wScan = ch, dwFlags = 0x0004 | 0x0002 } } });
    }
    SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
    return true;
  }

  private static ushort MapKey(string raw) {
    string k = (raw ?? "").Trim().ToLowerInvariant();
    switch (k) {
      case "ctrl": case "control": return 0x11;
      case "shift": return 0x10;
      case "alt": return 0x12;
      case "win": case "meta": case "cmd": return 0x5B;
      case "enter": case "return": return 0x0D;
      case "tab": return 0x09;
      case "esc": case "escape": return 0x1B;
      case "space": return 0x20;
      case "backspace": return 0x08;
      case "delete": case "del": return 0x2E;
      case "up": return 0x26;
      case "down": return 0x28;
      case "left": return 0x25;
      case "right": return 0x27;
      case "home": return 0x24;
      case "end": return 0x23;
      case "pageup": return 0x21;
      case "pagedown": return 0x22;
    }
    if (k.Length == 1) {
      char c = char.ToUpperInvariant(k[0]);
      if ((c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9')) return (ushort)c;
    }
    if (k.StartsWith("f")) {
      int fn;
      if (int.TryParse(k.Substring(1), out fn) && fn >= 1 && fn <= 12) return (ushort)(0x6F + fn);
    }
    throw new Exception("Unsupported hotkey token: " + raw);
  }

  public static bool SendHotkey(string[] keys) {
    if (keys == null || keys.Length == 0) return false;
    var vks = new List<ushort>();
    foreach (var k in keys) vks.Add(MapKey(k));
    var inputs = new List<INPUT>();
    foreach (var vk in vks) {
      inputs.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wVk = vk, dwFlags = 0 } } });
    }
    for (int i = vks.Count - 1; i >= 0; i--) {
      inputs.Add(new INPUT { type = 1, U = new InputUnion { ki = new KEYBDINPUT { wVk = vks[i], dwFlags = 0x0002 } } });
    }
    SendInput((uint)inputs.Count, inputs.ToArray(), Marshal.SizeOf(typeof(INPUT)));
    return true;
  }
}
"@

Add-Type -TypeDefinition $csharp -ReferencedAssemblies System.Drawing, System.Windows.Forms, UIAutomationClient, UIAutomationTypes

Write-Output '{"ready":true}'

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  $trimmed = $line.Trim()
  if (-not $trimmed) { continue }
  $reqId = ''
  try {
    $req = $trimmed | ConvertFrom-Json
    $reqId = [string]$req.id
    $op = [string]$req.op
    $p = $req.params
    $res = $null
    switch ($op) {
      'listWindows' {
        $inc = [bool]$p.includeMinimized
        $res = [PhasorWin32Host]::ListWindows($inc)
      }
      'focusWindow' {
        $res = [PhasorWin32Host]::FocusWindow([long]$p.hwnd)
      }
      'getUiTree' {
        $md = if ($p.maxDepth) { [int]$p.maxDepth } else { 5 }
        $mn = if ($p.maxNodes) { [int]$p.maxNodes } else { 250 }
        $res = [PhasorWin32Host]::GetUiTree([long]$p.hwnd, $md, $mn)
      }
      'screenshot' {
        $hw = if ($p.hwnd) { [long]$p.hwnd } else { 0 }
        $hasR = $null -ne $p.region
        $rx = if ($hasR) { [int]$p.region.x } else { 0 }
        $ry = if ($hasR) { [int]$p.region.y } else { 0 }
        $rw = if ($hasR) { [int]$p.region.width } else { 0 }
        $rh = if ($hasR) { [int]$p.region.height } else { 0 }
        $res = [PhasorWin32Host]::CaptureScreen($hw, $hasR, $rx, $ry, $rw, $rh)
      }
      'click' {
        $btn = if ($p.button) { [string]$p.button } else { 'left' }
        $cnt = if ($p.clickCount) { [int]$p.clickCount } else { 1 }
        $res = [PhasorWin32Host]::Click([int]$p.x, [int]$p.y, $btn, $cnt)
      }
      'type' {
        $res = [PhasorWin32Host]::TypeUnicode([string]$p.text)
      }
      'hotkey' {
        $arr = @($p.keys | ForEach-Object { [string]$_ })
        $res = [PhasorWin32Host]::SendHotkey([string[]]$arr)
      }
      'scroll' {
        $res = [PhasorWin32Host]::Scroll([int]$p.x, [int]$p.y, [int]$p.deltaY)
      }
      default {
        throw "Unknown computer-use op: $op"
      }
    }
    $out = @{ id = $reqId; ok = $true; result = $res } | ConvertTo-Json -Depth 10 -Compress
    Write-Output $out
  } catch {
    $errOut = @{ id = $reqId; ok = $false; error = $_.Exception.Message } | ConvertTo-Json -Depth 4 -Compress
    Write-Output $errOut
  }
}
`;

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: NodeJS.Timeout;
}

export class Win32UiaDriver implements ComputerDriver {
  readonly supported = process.platform === 'win32';
  private proc: ChildProcessWithoutNullStreams | null = null;
  private readyPromise: Promise<void> | null = null;
  private pending = new Map<string, PendingCall>();
  private idleTimer: NodeJS.Timeout | null = null;
  private readonly idleTimeoutMs = 5 * 60 * 1000;

  private touchIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.dispose();
    }, this.idleTimeoutMs);
  }

  private async ensureHost(): Promise<ChildProcessWithoutNullStreams> {
    if (!this.supported) {
      throw new Error('Win32UiaDriver is only supported on Windows.');
    }
    if (this.proc && !this.proc.killed && this.readyPromise) {
      await this.readyPromise;
      if (this.proc && !this.proc.killed) {
        this.touchIdleTimer();
        return this.proc;
      }
    }

    const encoded = Buffer.from(PS_HOST_SCRIPT, 'utf16le').toString('base64');
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );
    child.stdin.on('error', () => {});
    // Drain stderr so runtime warnings never fill the 64KB OS pipe buffer and deadlock PowerShell
    child.stderr.resume();
    this.proc = child;

    let resolveReady!: () => void;
    let rejectReady!: (err: Error) => void;
    this.readyPromise = new Promise<void>((res, rej) => {
      resolveReady = res;
      rejectReady = rej;
    });

    const rl = readline.createInterface({ input: child.stdout });
    let isReady = false;

    const readyTimer = setTimeout(() => {
      if (!isReady) {
        rejectReady(new Error('Windows computer-use helper timed out during startup'));
        this.dispose();
      }
    }, 15000);

    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      try {
        const msg = JSON.parse(trimmed) as {
          ready?: boolean;
          id?: string;
          ok?: boolean;
          result?: unknown;
          error?: string;
        };
        if (!isReady && msg.ready) {
          isReady = true;
          clearTimeout(readyTimer);
          resolveReady();
          return;
        }
        if (msg.id) {
          const item = this.pending.get(msg.id);
          if (!item) return;
          clearTimeout(item.timer);
          this.pending.delete(msg.id);
          if (msg.ok) {
            item.resolve(msg.result);
          } else {
            item.reject(new Error(msg.error || 'Computer-use helper returned error'));
          }
        }
      } catch {
        // Ignore non-JSON stderr/stdout noise
      }
    });

    const cleanupChild = (reason: string) => {
      clearTimeout(readyTimer);
      try {
        rl.close();
      } catch {
        // Ignore readline close error
      }
      if (!isReady) {
        rejectReady(new Error(reason));
      }
      for (const [id, item] of this.pending.entries()) {
        clearTimeout(item.timer);
        item.reject(new Error(reason));
        this.pending.delete(id);
      }
      if (this.proc === child) {
        this.proc = null;
        this.readyPromise = null;
      }
    };

    child.on('error', (err) => {
      cleanupChild(`Windows computer-use helper spawn error: ${err.message}`);
    });
    child.on('exit', () => {
      cleanupChild('Windows computer-use helper exited unexpectedly');
    });

    await this.readyPromise;
    this.touchIdleTimer();
    return child;
  }

  private async invoke<T>(
    op: string,
    params: Record<string, unknown> = {},
    timeoutMs = 15000
  ): Promise<T> {
    const child = await this.ensureHost();
    const id = `cu_${crypto.randomUUID().slice(0, 10)}`;
    return await new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Computer-use operation "${op}" timed out after ${timeoutMs}ms`));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: resolve as (v: unknown) => void,
        reject,
        timer
      });
      child.stdin.write(`${JSON.stringify({ id, op, params })}\n`, 'utf8');
    });
  }

  async listWindows(includeMinimized = false): Promise<DesktopWindowInfo[]> {
    const raw = await this.invoke<DesktopWindowInfo | DesktopWindowInfo[] | null>('listWindows', {
      includeMinimized
    });
    if (!raw) return [];
    return Array.isArray(raw) ? raw : [raw];
  }

  async focusWindow(hwnd: number): Promise<boolean> {
    return await this.invoke<boolean>('focusWindow', { hwnd });
  }

  async getUiTree(hwnd: number, maxDepth = 5, maxNodes = 250): Promise<ComputerUiTreeResult> {
    return await this.invoke<ComputerUiTreeResult>('getUiTree', { hwnd, maxDepth, maxNodes });
  }

  async screenshot(opts?: {
    hwnd?: number;
    region?: ComputerRegion;
  }): Promise<ComputerScreenshotRaw> {
    return await this.invoke<ComputerScreenshotRaw>('screenshot', {
      hwnd: opts?.hwnd ?? 0,
      region: opts?.region ?? null
    });
  }

  async click(opts: {
    x: number;
    y: number;
    button?: 'left' | 'right' | 'middle';
    clickCount?: number;
  }): Promise<boolean> {
    return await this.invoke<boolean>('click', opts);
  }

  async type(text: string): Promise<boolean> {
    return await this.invoke<boolean>('type', { text });
  }

  async hotkey(keys: string[]): Promise<boolean> {
    return await this.invoke<boolean>('hotkey', { keys });
  }

  async scroll(opts: { x: number; y: number; deltaY: number }): Promise<boolean> {
    return await this.invoke<boolean>('scroll', opts);
  }

  dispose(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    for (const [id, item] of this.pending.entries()) {
      clearTimeout(item.timer);
      item.reject(new Error('Win32UiaDriver disposed'));
      this.pending.delete(id);
    }
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        // Ignore
      }
      this.proc = null;
      this.readyPromise = null;
    }
  }
}
