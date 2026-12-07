import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  DirectoryEntryItem,
  DirectoryListingResponse,
  DirectoryRootItem,
  PhasorSettings,
  PickFolderResponse
} from '@phasor/protocol';

const EXCLUDED_DIR_NAMES = new Set([
  '$recycle.bin',
  'system volume information',
  'recovery',
  'node_modules',
  '.git'
]);

export function listLocalDirectories(
  projects: PhasorSettings['projects'],
  requestedPath?: string
): DirectoryListingResponse {
  const roots: DirectoryRootItem[] = [];
  const seenRootPaths = new Set<string>();
  const pushRoot = (item: DirectoryRootItem) => {
    const normalized = path.resolve(item.path);
    if (seenRootPaths.has(normalized.toLowerCase())) return;
    if (!fs.existsSync(normalized)) return;
    seenRootPaths.add(normalized.toLowerCase());
    roots.push({ ...item, path: normalized });
  };

  if (process.platform === 'win32') {
    for (let code = 67; code <= 90; code++) {
      const letter = String.fromCharCode(code);
      const drivePath = `${letter}:\\`;
      try {
        if (fs.existsSync(drivePath)) {
          pushRoot({ label: drivePath, path: drivePath, kind: 'drive' });
        }
      } catch {
        // Ignore inaccessible drives
      }
    }
  } else {
    pushRoot({ label: '/', path: '/', kind: 'drive' });
  }

  const homeDir = os.homedir();
  pushRoot({ label: 'Home', path: homeDir, kind: 'home' });
  pushRoot({ label: 'Desktop', path: path.join(homeDir, 'Desktop'), kind: 'desktop' });
  pushRoot({ label: 'Documents', path: path.join(homeDir, 'Documents'), kind: 'documents' });

  for (const proj of projects) {
    pushRoot({ label: proj.name, path: proj.repoPath, kind: 'project' });
  }

  let targetPath = '';
  if (requestedPath && requestedPath.trim()) {
    const candidate = path.resolve(requestedPath.trim());
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        targetPath = candidate;
      }
    } catch {
      // Fall back to cwd / home
    }
  }

  if (!targetPath) {
    const cwd = process.cwd();
    try {
      targetPath = fs.existsSync(cwd) && fs.statSync(cwd).isDirectory() ? cwd : homeDir;
    } catch {
      targetPath = homeDir;
    }
  }

  const parentCandidate = path.dirname(targetPath);
  const parentPath = parentCandidate && parentCandidate !== targetPath ? parentCandidate : null;

  let isGitRepo = false;
  try {
    isGitRepo = fs.existsSync(path.join(targetPath, '.git'));
  } catch {
    isGitRepo = false;
  }

  const directories: DirectoryEntryItem[] = [];
  try {
    const entries = fs.readdirSync(targetPath, { withFileTypes: true });
    for (const entry of entries) {
      if (EXCLUDED_DIR_NAMES.has(entry.name.toLowerCase())) continue;
      const fullPath = path.join(targetPath, entry.name);
      let isDir = entry.isDirectory();
      if (!isDir && entry.isSymbolicLink()) {
        try {
          isDir = fs.statSync(fullPath).isDirectory();
        } catch {
          isDir = false;
        }
      }
      if (!isDir) continue;
      let entryIsGit = false;
      try {
        entryIsGit = fs.existsSync(path.join(fullPath, '.git'));
      } catch {
        entryIsGit = false;
      }
      directories.push({
        name: entry.name,
        path: fullPath,
        isGitRepo: entryIsGit
      });
    }
  } catch {
    // Return empty directory list for restricted folders
  }

  directories.sort((a, b) => {
    if (a.isGitRepo !== b.isGitRepo) return a.isGitRepo ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
  });

  return {
    currentPath: targetPath,
    parentPath,
    isGitRepo,
    roots,
    directories: directories.slice(0, 300)
  };
}

export async function pickLocalFolderDialog(initialPath?: string): Promise<PickFolderResponse> {
  let startDir = os.homedir();
  if (initialPath && initialPath.trim()) {
    const candidate = path.resolve(initialPath.trim());
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        startDir = candidate;
      } else {
        const parent = path.dirname(candidate);
        if (fs.existsSync(parent) && fs.statSync(parent).isDirectory()) {
          startDir = parent;
        }
      }
    } catch {
      // Keep homeDir fallback
    }
  }

  if (process.platform === 'win32') {
    const psScript = [
      "$ProgressPreference = 'SilentlyContinue'",
      '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
      '$initDir = $env:PHASOR_INIT_DIR',
      'try {',
      "  Add-Type -TypeDefinition @'",
      'using System;',
      'using System.Runtime.InteropServices;',
      'namespace PhasorNative {',
      '  [ComImport, Guid("DC1C5A9C-E88A-4dde-A5A1-60F82A20AEF7")] internal class FileOpenDialogRCW {}',
      '  [ComImport, Guid("42f85136-db7e-439c-85f1-e4075d135fc8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
      '  internal interface IFileOpenDialog {',
      '    [PreserveSig] int Show(IntPtr parent);',
      '    void SetFileTypes(uint cFileTypes, IntPtr rgFilterSpec);',
      '    void SetFileTypeIndex(uint iFileType);',
      '    void GetFileTypeIndex(out uint piFileType);',
      '    void Advise(IntPtr pfde, out uint pdwCookie);',
      '    void Unadvise(uint dwCookie);',
      '    void SetOptions(uint fos);',
      '    void GetOptions(out uint pfos);',
      '    void SetDefaultFolder(IShellItem psi);',
      '    void SetFolder(IShellItem psi);',
      '    void GetFolder(out IShellItem ppsi);',
      '    void GetCurrentSelection(out IShellItem ppsi);',
      '    void SetFileName([MarshalAs(UnmanagedType.LPWStr)] string pszName);',
      '    void GetFileName([MarshalAs(UnmanagedType.LPWStr)] out string pszName);',
      '    void SetTitle([MarshalAs(UnmanagedType.LPWStr)] string pszTitle);',
      '    void SetOkButtonLabel([MarshalAs(UnmanagedType.LPWStr)] string pszText);',
      '    void SetFileNameLabel([MarshalAs(UnmanagedType.LPWStr)] string pszLabel);',
      '    void GetResult(out IShellItem ppsi);',
      '  }',
      '  [ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]',
      '  internal interface IShellItem {',
      '    void BindToHandler(IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid bhid, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, out IntPtr ppv);',
      '    void GetParent(out IShellItem ppsi);',
      '    void GetDisplayName(uint sigdnName, [MarshalAs(UnmanagedType.LPWStr)] out string ppszName);',
      '    void GetAttributes(uint sfgaoMask, out uint psfgaoAttribs);',
      '    void Compare(IShellItem psi, uint hint, out int piOrder);',
      '  }',
      '  public static class FolderPicker {',
      '    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]',
      '    private static extern void SHCreateItemFromParsingName([MarshalAs(UnmanagedType.LPWStr)] string pszPath, IntPtr pbc, [MarshalAs(UnmanagedType.LPStruct)] Guid riid, out IShellItem ppv);',
      '    [DllImport("user32.dll")]',
      '    private static extern IntPtr GetForegroundWindow();',
      '    public static string Pick(string initialPath) {',
      '      var dlg = (IFileOpenDialog)(new FileOpenDialogRCW());',
      '      uint opts;',
      '      dlg.GetOptions(out opts);',
      '      dlg.SetOptions(opts | 0x20u | 0x40u);',
      '      if (!string.IsNullOrEmpty(initialPath)) {',
      '        try {',
      '          IShellItem item;',
      '          SHCreateItemFromParsingName(initialPath, IntPtr.Zero, typeof(IShellItem).GUID, out item);',
      '          dlg.SetFolder(item);',
      '        } catch {}',
      '      }',
      '      int hr = dlg.Show(GetForegroundWindow());',
      '      if (hr != 0) return null;',
      '      IShellItem result;',
      '      dlg.GetResult(out result);',
      '      string path;',
      '      result.GetDisplayName(0x80058000u, out path);',
      '      return path;',
      '    }',
      '  }',
      '}',
      "'@",
      '  $picked = [PhasorNative.FolderPicker]::Pick($initDir)',
      "  if ($picked) { Write-Output ('PHASOR_PICKED:' + $picked) } else { Write-Output 'PHASOR_CANCELED' }",
      '} catch {',
      '  Add-Type -AssemblyName System.Windows.Forms',
      '  $owner = New-Object System.Windows.Forms.Form',
      '  $owner.TopMost = $true',
      '  $dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
      '  if ($initDir) { $dlg.SelectedPath = $initDir }',
      '  if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {',
      "    Write-Output ('PHASOR_PICKED:' + $dlg.SelectedPath)",
      '  } else {',
      "    Write-Output 'PHASOR_CANCELED'",
      '  }',
      '  $owner.Dispose()',
      '}'
    ].join('\n');

    const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
    return await new Promise<PickFolderResponse>((resolve) => {
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', encoded],
        {
          windowsHide: true,
          timeout: 120_000,
          env: { ...process.env, PHASOR_INIT_DIR: startDir }
        },
        (err, stdout) => {
          if (err) {
            resolve({ path: null, canceled: false, supported: false });
            return;
          }
          const match = stdout.match(/^PHASOR_PICKED:(.+)$/m);
          if (match?.[1]) {
            resolve({ path: match[1].trim(), canceled: false, supported: true });
            return;
          }
          if (/^PHASOR_CANCELED$/m.test(stdout)) {
            resolve({ path: null, canceled: true, supported: true });
            return;
          }
          resolve({ path: null, canceled: false, supported: false });
        }
      );
    });
  }

  if (process.platform === 'darwin') {
    return await new Promise<PickFolderResponse>((resolve) => {
      execFile(
        'osascript',
        [
          '-e',
          'POSIX path of (choose folder default location (POSIX file (system attribute "PHASOR_INIT_DIR")))'
        ],
        {
          timeout: 120_000,
          env: { ...process.env, PHASOR_INIT_DIR: startDir }
        },
        (err, stdout) => {
          if (err) {
            const canceled = /User canceled|-128/i.test(err.message);
            resolve({ path: null, canceled, supported: true });
            return;
          }
          const picked = stdout.trim().replace(/\/+$/, '') || '/';
          resolve({ path: picked, canceled: false, supported: true });
        }
      );
    });
  }

  return await new Promise<PickFolderResponse>((resolve) => {
    execFile(
      'zenity',
      ['--file-selection', '--directory', `--filename=${startDir}/`],
      { timeout: 120_000 },
      (err, stdout) => {
        if (!err && stdout.trim()) {
          resolve({ path: stdout.trim(), canceled: false, supported: true });
          return;
        }
        if (err && (err as NodeJS.ErrnoException).code !== 'ENOENT') {
          resolve({ path: null, canceled: true, supported: true });
          return;
        }
        execFile(
          'kdialog',
          ['--getexistingdirectory', startDir],
          { timeout: 120_000 },
          (kErr, kOut) => {
            if (!kErr && kOut.trim()) {
              resolve({ path: kOut.trim(), canceled: false, supported: true });
              return;
            }
            if (kErr && (kErr as NodeJS.ErrnoException).code === 'ENOENT') {
              resolve({ path: null, canceled: false, supported: false });
              return;
            }
            resolve({ path: null, canceled: true, supported: true });
          }
        );
      }
    );
  });
}
