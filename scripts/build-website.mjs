import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDocsHtml } from './website/docs-template.mjs';
import { buildLandingHtml } from './website/landing-template.mjs';
import {
  copyCuratedAssets,
  fetchReleaseHistory,
  resolveDirectDownloads
} from './website/shared.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT_DIR, 'website', 'dist');
const ASSETS_OUT = path.join(OUT_DIR, 'assets');
const DOCS_OUT = path.join(OUT_DIR, 'docs');

const pkgJson = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'package.json'), 'utf8'));
const APP_VERSION = pkgJson.version || '5.2.0';
const SITE_ORIGIN = process.env.PHASOR_SITE_ORIGIN || 'https://phasor.asia';

async function main() {
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(ASSETS_OUT, { recursive: true });
  fs.mkdirSync(DOCS_OUT, { recursive: true });

  const { mediaCount, brandCount } = copyCuratedAssets(ROOT_DIR, OUT_DIR, ASSETS_OUT);
  const releases = await fetchReleaseHistory(ROOT_DIR, APP_VERSION);
  const downloads = resolveDirectDownloads(releases, APP_VERSION);

  const landingHtml = buildLandingHtml({
    appVersion: APP_VERSION,
    siteOrigin: SITE_ORIGIN,
    downloads
  });
  const docsHtml = buildDocsHtml({ appVersion: APP_VERSION, rootDir: ROOT_DIR, releases });

  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), landingHtml, 'utf8');
  fs.writeFileSync(path.join(DOCS_OUT, 'index.html'), docsHtml, 'utf8');

  console.log(`[build-website] Built Phasor v${APP_VERSION} site in ${OUT_DIR}`);
  console.log(
    `[build-website] Landing: ${(Buffer.byteLength(landingHtml) / 1024).toFixed(1)} KB | Docs: ${(Buffer.byteLength(docsHtml) / 1024).toFixed(1)} KB | Media: ${mediaCount} | Brand SVGs: ${brandCount} | Releases: ${releases.length}`
  );
}

main().catch((err) => {
  console.error('[build-website] Failed:', err);
  process.exit(1);
});
