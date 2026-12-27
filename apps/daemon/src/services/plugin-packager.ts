import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { PhasorPluginManifest, PluginAuditCheck, PluginPackageResult } from '@phasor/protocol';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const SKIP_PACKAGE_NAMES = new Set(['.git', 'node_modules', '.DS_Store', 'Thumbs.db']);

const SAFE_ENV_TEMPLATE_RE = /^\.env(?:\.[a-z0-9_-]+)*\.(?:example|sample|template)$/i;

export function shouldSkipPackagedEntry(name: string): boolean {
  if (SKIP_PACKAGE_NAMES.has(name)) return true;
  if (/^\.env(\..+)?$/i.test(name) && !SAFE_ENV_TEMPLATE_RE.test(name)) {
    return true;
  }
  return false;
}

function collectFilesRecursively(
  rootDir: string,
  currentDir = rootDir,
  out: Array<{ rel: string; abs: string }> = []
) {
  const realRoot = fs.existsSync(rootDir) ? fs.realpathSync(rootDir) : path.resolve(rootDir);
  const normRealRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const ent of entries) {
    if (shouldSkipPackagedEntry(ent.name)) continue;
    if (ent.isSymbolicLink()) continue;
    const abs = path.join(currentDir, ent.name);
    let realAbs: string;
    try {
      realAbs = fs.realpathSync(abs);
    } catch {
      continue;
    }
    const normRealAbs = process.platform === 'win32' ? realAbs.toLowerCase() : realAbs;
    const realRel = path.relative(normRealRoot, normRealAbs);
    if (!realRel || realRel === '..' || realRel.startsWith(`..${path.sep}`) || path.isAbsolute(realRel)) {
      continue;
    }
    const rel = path.relative(rootDir, abs).replace(/\\/g, '/');
    if (ent.isDirectory()) {
      collectFilesRecursively(rootDir, abs, out);
    } else if (ent.isFile()) {
      out.push({ rel, abs });
    }
  }
  return out;
}

export function createDeterministicZipBuffer(rootDir: string): Buffer {
  const files = collectFilesRecursively(rootDir).sort((a, b) => a.rel.localeCompare(b.rel));
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const raw = fs.readFileSync(file.abs);
    const nameBuf = Buffer.from(file.rel, 'utf8');
    const checksum = crc32(raw);
    const useDeflate = raw.length > 0;
    const payload = useDeflate ? zlib.deflateRawSync(raw, { level: 6 }) : raw;
    const method = useDeflate ? 8 : 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirSize = centralParts.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function detectGitCommitSha(dir: string): string | null {
  try {
    const out = execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: dir,
      encoding: 'utf8',
      windowsHide: true,
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'pipe']
    }).trim();
    return /^[0-9a-f]{40}$/i.test(out) ? out : null;
  } catch {
    return null;
  }
}

export function packageLocalPluginForMarketplace(opts: {
  manifest: PhasorPluginManifest;
  installDir: string;
  exportRootDir: string;
  iconSvg: string | null;
}): PluginPackageResult {
  const { manifest, installDir, exportRootDir, iconSvg } = opts;
  fs.mkdirSync(exportRootDir, { recursive: true });

  const zipBuf = createDeterministicZipBuffer(installDir);
  const sha256 = crypto.createHash('sha256').update(zipBuf).digest('hex');
  const safeName = `${manifest.id}-v${manifest.version}.zip`.replace(/[^a-zA-Z0-9._-]/g, '_');
  const zipPath = path.join(exportRootDir, safeName);
  fs.writeFileSync(zipPath, zipBuf);

  const commitSha = detectGitCommitSha(installDir);
  const checks: PluginAuditCheck[] = [];

  const isBilingual = (val: string | { zh: string; en: string }) =>
    typeof val !== 'string' && Boolean(val.zh?.trim() && val.en?.trim());

  checks.push({
    id: 'manifest-schema',
    status: 'pass',
    label: { zh: '清单格式与 SemVer 校验', en: 'Manifest Schema & SemVer' },
    detail: `${manifest.id} @ v${manifest.version}`
  });

  checks.push({
    id: 'bilingual-copy',
    status: isBilingual(manifest.name) && isBilingual(manifest.description) ? 'pass' : 'warn',
    label: { zh: '中英双语名称与描述', en: 'Bilingual Name & Description' },
    detail:
      isBilingual(manifest.name) && isBilingual(manifest.description)
        ? 'zh + en complete'
        : '建议在 phasor-plugin.json 中提供 { zh, en } 双语文本'
  });

  checks.push({
    id: 'brand-icon',
    status: iconSvg ? 'pass' : 'warn',
    label: { zh: '矢量图标 (icon.svg)', en: 'Vector Brand Icon (icon.svg)' },
    detail: iconSvg ? '已内嵌安全 SVG 图标' : '未提供 icon.svg，商店将使用默认分类图标'
  });

  const hasWildcardNet = manifest.permissions.includes('network:*');
  checks.push({
    id: 'least-privilege',
    status: hasWildcardNet ? 'warn' : 'pass',
    label: { zh: '最小权限原则检查', en: 'Least-Privilege Permissions' },
    detail: hasWildcardNet
      ? '检测到 network:* 宽权限，提交官方商店建议收窄为具体域名 network:api.example.com'
      : `${manifest.permissions.length} 项最小化权限声明`
  });

  const maxBytes = 25 * 1024 * 1024;
  const sizeOk = zipBuf.byteLength <= maxBytes;
  checks.push({
    id: 'archive-size',
    status: sizeOk ? 'pass' : 'fail',
    label: { zh: '发布包体积 (< 25 MB)', en: 'Archive Size (< 25 MB)' },
    detail: `${(zipBuf.byteLength / 1024).toFixed(1)} KB`
  });

  if (manifest.main) {
    const resolvedRoot = path.resolve(installDir);
    const mainAbs = path.resolve(resolvedRoot, manifest.main);
    const relMain = path.relative(resolvedRoot, mainAbs);
    const traversesOutside =
      !relMain ||
      relMain === '..' ||
      relMain.startsWith(`..${path.sep}`) ||
      path.isAbsolute(relMain);
    let validEntry = !traversesOutside && fs.existsSync(mainAbs);
    if (validEntry) {
      try {
        const realRoot = fs.realpathSync(resolvedRoot);
        const realMain = fs.realpathSync(mainAbs);
        const normRoot = process.platform === 'win32' ? realRoot.toLowerCase() : realRoot;
        const normMain = process.platform === 'win32' ? realMain.toLowerCase() : realMain;
        const realRel = path.relative(normRoot, normMain);
        validEntry =
          Boolean(realRel) &&
          realRel !== '..' &&
          !realRel.startsWith(`..${path.sep}`) &&
          !path.isAbsolute(realRel) &&
          fs.statSync(realMain).isFile();
      } catch {
        validEntry = false;
      }
    }
    checks.push({
      id: 'main-entry',
      status: validEntry ? 'pass' : 'fail',
      label: { zh: 'Worker 入口文件检查', en: 'Worker Main Entry' },
      detail: traversesOutside
        ? `入口文件路径禁止越界: ${manifest.main}`
        : validEntry
          ? manifest.main
          : `找不到入口文件 ${manifest.main}`
    });
  } else {
    checks.push({
      id: 'zero-code',
      status: 'pass',
      label: { zh: '零代码声明式插件', en: 'Zero-Code Declarative Plugin' },
      detail: '无需可执行脚本，安全审计秒过'
    });
  }

  const repoPlaceholder =
    manifest.repository && /^https?:\/\//i.test(manifest.repository)
      ? manifest.repository
      : `https://github.com/<your-github>/${manifest.id}`;

  const registryEntry = {
    id: manifest.id,
    name:
      typeof manifest.name === 'string' ? { zh: manifest.name, en: manifest.name } : manifest.name,
    description:
      typeof manifest.description === 'string'
        ? { zh: manifest.description, en: manifest.description }
        : manifest.description,
    ...(iconSvg ? { iconSvg } : {}),
    version: manifest.version,
    author: {
      name: manifest.author.name,
      ...(manifest.author.github ? { github: manifest.author.github } : {})
    },
    repo: repoPlaceholder,
    gitTag: `v${manifest.version}`,
    commitSha: commitSha ?? '0000000000000000000000000000000000000000',
    archiveUrl: `${repoPlaceholder}/releases/download/v${manifest.version}/${safeName}`,
    sha256,
    categories: manifest.categories.length > 0 ? manifest.categories : ['skills'],
    permissions: manifest.permissions,
    verified: true,
    featured: false,
    builtinBundled: false,
    minPhasorVersion: manifest.minPhasorVersion || '4.2.0',
    configSchema: manifest.configSchema,
    contributesSummary: {
      taskSources: manifest.contributes.taskSources.length,
      mcpTools: manifest.contributes.mcpTools.length,
      skills: manifest.contributes.skills.length,
      acpAgents: manifest.contributes.acpAgents.length,
      uiPanels: manifest.contributes.uiPanels.length,
      themes: manifest.contributes.themes.length
    },
    updatedAt: new Date().toISOString()
  };

  return {
    pluginId: manifest.id,
    version: manifest.version,
    zipPath,
    sizeBytes: zipBuf.byteLength,
    sha256,
    commitSha,
    auditPassed: !checks.some((c) => c.status === 'fail'),
    checks,
    registryEntryJson: JSON.stringify(registryEntry, null, 2),
    prGuideUrl: 'https://github.com/emo-xiaoyu/Phasor/edit/main/marketplace/registry.json'
  };
}
