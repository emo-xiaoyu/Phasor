#!/usr/bin/env node
/**
 * Updates docs/altstore-source.json with a new release entry for AltStore / SideStore iOS users.
 * Usage:
 *   node scripts/update-altstore-source.mjs --version 4.0.1 --build 5 --notes "Bug fixes and improvements" [--size 4700000]
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
function getArg(name, fallback = '') {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback;
}

const version = getArg('version').replace(/^v/i, '').trim();
const buildVersion = getArg('build').trim();
const notes = getArg('notes', `Phasor v${version} release.`).trim();
const size = Number(getArg('size', '4700000')) || 4700000;
const date = getArg('date', new Date().toISOString().slice(0, 10));

if (!version) {
  console.error('Usage: node scripts/update-altstore-source.mjs --version X.Y.Z --build N [--notes "..."] [--size bytes]');
  process.exit(1);
}

const sourcePath = path.resolve(process.cwd(), 'docs/altstore-source.json');
const doc = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
const app = doc.apps?.[0];
if (!app) {
  console.error('Invalid docs/altstore-source.json: missing apps[0]');
  process.exit(1);
}

const nextBuild =
  buildVersion ||
  String(
    Math.max(0, ...(app.versions ?? []).map((v) => Number.parseInt(String(v.buildVersion ?? '0'), 10) || 0)) + 1
  );

const entry = {
  version,
  buildVersion: nextBuild,
  date,
  localizedDescription: notes,
  downloadURL: `https://github.com/emo-xiaoyu/Phasor/releases/download/v${version}/Phasor-${version}-ios-unsigned.ipa`,
  size,
  minOSVersion: '17.0'
};

app.versions = [entry, ...(app.versions ?? []).filter((v) => v.version !== version)];
fs.writeFileSync(sourcePath, `${JSON.stringify(doc, null, 2)}\n`, 'utf8');
console.log(`Updated docs/altstore-source.json for Phasor v${version} (build ${nextBuild})`);
