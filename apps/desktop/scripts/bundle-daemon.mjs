import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const desktopDir = path.resolve(scriptDir, '..');
const desktopPkg = JSON.parse(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf8'));
const bundledVersion = String(desktopPkg.version || '4.2.0').trim();

const commonOptions = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  define: {
    'process.env.PHASOR_BUNDLED_VERSION': JSON.stringify(bundledVersion)
  }
};

await esbuild.build({
  ...commonOptions,
  entryPoints: [path.resolve(desktopDir, '../daemon/src/index.ts')],
  outfile: path.resolve(desktopDir, '../daemon/dist/bundle/index.js')
});

await esbuild.build({
  ...commonOptions,
  entryPoints: [path.resolve(desktopDir, '../daemon/src/mcp-stdio.ts')],
  outfile: path.resolve(desktopDir, '../daemon/dist/bundle/mcp-stdio.js')
});

console.log(`[bundle-daemon] Bundled Phasor daemon v${bundledVersion}`);
await import('./stage-native.mjs');
