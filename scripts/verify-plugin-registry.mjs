#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const registryPath = path.join(repoRoot, 'marketplace', 'registry.json');

const ALLOWED_CATEGORIES = new Set([
  'task-source',
  'mcp-tools',
  'agent-pack',
  'skills',
  'automation',
  'ui-panel',
  'theme'
]);

const PERMISSION_RE =
  /^(tasks:read|tasks:write|secrets:plugin|filesystem:worktree-read|process:acp|ui:panel|theme:tokens|network:(\*|[a-zA-Z0-9.-]+))$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(-[a-zA-Z0-9.-]+)?$/;
const PLUGIN_ID_RE = /^[a-z0-9][a-z0-9._-]*$/;
const COMMIT_SHA_RE = /^[0-9a-f]{40}$/i;
const SHA256_RE = /^[0-9a-f]{64}$/i;

function fail(message) {
  console.error(`[Plugin Marketplace Audit FAILED] ${message}`);
  process.exit(1);
}

if (!fs.existsSync(registryPath)) {
  fail(`Missing marketplace registry at ${registryPath}`);
}

let parsed;
try {
  parsed = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
} catch (err) {
  fail(`Invalid JSON in marketplace/registry.json: ${err.message}`);
}

if (parsed.registryVersion !== 1 || !Array.isArray(parsed.plugins)) {
  fail('marketplace/registry.json must have registryVersion: 1 and a plugins array');
}

const seenIds = new Set();
for (const [idx, entry] of parsed.plugins.entries()) {
  const label = entry?.id || `index #${idx}`;
  if (!entry?.id || !PLUGIN_ID_RE.test(entry.id)) {
    fail(`Plugin (${label}) has an invalid id "${entry?.id}"`);
  }
  if (seenIds.has(entry.id)) {
    fail(`Duplicate plugin id "${entry.id}" in marketplace/registry.json`);
  }
  seenIds.add(entry.id);

  const hasLocalized = (v) =>
    typeof v === 'string'
      ? v.trim().length > 0
      : Boolean(v && typeof v.zh === 'string' && v.zh.trim() && typeof v.en === 'string' && v.en.trim());

  if (!hasLocalized(entry.name)) {
    fail(`Plugin "${entry.id}" must provide bilingual name ({ zh, en })`);
  }
  if (!hasLocalized(entry.description)) {
    fail(`Plugin "${entry.id}" must provide bilingual description ({ zh, en })`);
  }
  if (!SEMVER_RE.test(entry.version ?? '')) {
    fail(`Plugin "${entry.id}" has invalid SemVer "${entry.version}"`);
  }
  if (!COMMIT_SHA_RE.test(entry.commitSha ?? '')) {
    fail(`Plugin "${entry.id}" must pin a 40-char commitSha (got "${entry.commitSha}")`);
  }
  if (!entry.builtinBundled) {
    if (!entry.archiveUrl || !/^https:\/\//i.test(entry.archiveUrl)) {
      fail(`External community plugin "${entry.id}" must provide an HTTPS archiveUrl`);
    }
    if (!SHA256_RE.test(entry.sha256 ?? '')) {
      fail(`External community plugin "${entry.id}" must pin a 64-char sha256 archive digest`);
    }
  }
  if (!Array.isArray(entry.categories) || entry.categories.length === 0) {
    fail(`Plugin "${entry.id}" must declare at least one category`);
  }
  for (const cat of entry.categories) {
    if (!ALLOWED_CATEGORIES.has(cat)) {
      fail(`Plugin "${entry.id}" uses unknown category "${cat}"`);
    }
  }
  for (const perm of entry.permissions ?? []) {
    if (!PERMISSION_RE.test(perm)) {
      fail(`Plugin "${entry.id}" declares invalid permission "${perm}"`);
    }
  }
  if (typeof entry.iconSvg === 'string') {
    if (/<script\b|on[a-z]+\s*=/i.test(entry.iconSvg)) {
      fail(`Plugin "${entry.id}" iconSvg contains forbidden script or inline event handler`);
    }
  }
}

console.log(
  `[Plugin Marketplace Audit OK] Verified ${parsed.plugins.length} plugin entries in marketplace/registry.json.`
);
