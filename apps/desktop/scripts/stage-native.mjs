import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, '../../..');
const outDir = path.resolve(repoRoot, 'apps/daemon/dist/native');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const candidates = [
  {
    src: path.join(repoRoot, 'native/resource-monitor/target/release/phasor-resource-monitor.exe'),
    dest: 'phasor-resource-monitor.exe'
  },
  {
    src: path.join(repoRoot, 'native/resource-monitor/target/release/phasor-resource-monitor'),
    dest: 'phasor-resource-monitor'
  },
  {
    src: path.join(repoRoot, 'native/computer-use-win/target/release/phasor-computer-use-win.exe'),
    dest: 'phasor-computer-use-win.exe'
  },
  {
    src: path.join(repoRoot, 'native/computer-use-mac/.build/release/phasor-computer-use-mac'),
    dest: 'phasor-computer-use-mac'
  },
  {
    src: path.join(repoRoot, 'native/computer-use-linux/runtime.py'),
    dest: 'runtime.py'
  },
  {
    src: path.join(repoRoot, 'native/terminal-host/target/release/phasor-terminal-host.exe'),
    dest: 'phasor-terminal-host.exe'
  },
  {
    src: path.join(repoRoot, 'native/terminal-host/target/release/phasor-terminal-host'),
    dest: 'phasor-terminal-host'
  }
];

const staged = [];
for (const item of candidates) {
  if (fs.existsSync(item.src) && fs.statSync(item.src).isFile()) {
    fs.copyFileSync(item.src, path.join(outDir, item.dest));
    staged.push(item.dest);
  }
}

console.log(
  `[stage-native] Staged ${staged.length} native helper(s): ${staged.join(', ') || '(none)'}`
);
