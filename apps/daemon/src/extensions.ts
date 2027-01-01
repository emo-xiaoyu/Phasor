import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import {
  AGENT_MCP_CONFIG_SPECS,
  AGENT_SKILL_TARGET_SPECS,
  type AgentMcpConfigFormat,
  killChildProcessTree,
  resolveSpawnTarget
} from '@phasor/adapters';
import type {
  ChannelWebhook,
  CreateSkillInput,
  CustomMcpServer,
  DiscoveredMcpServer,
  DiscoveredSkill,
  McpProbeResult,
  SkillSource,
  SkillsSettings,
  WslDistroInfo
} from '@phasor/protocol';

function getSkillRoots(
  dataDir: string,
  extraDirs: string[],
  pluginSkillDirs: string[] = []
): Array<{ source: SkillSource; dir: string }> {
  const home = os.homedir();
  const roots: Array<{ source: SkillSource; dir: string }> = [
    { source: 'phasor', dir: path.join(dataDir, 'skills') },
    ...AGENT_SKILL_TARGET_SPECS.filter((spec) => spec.id !== 'phasor-builtin').map((spec) => ({
      source: spec.skillSource,
      dir: path.join(home, ...spec.relRoot)
    }))
  ];
  for (const pluginDir of pluginSkillDirs) {
    if (pluginDir.trim()) {
      roots.push({ source: 'plugin', dir: path.resolve(pluginDir.trim()) });
    }
  }
  for (const extra of extraDirs) {
    if (extra.trim()) {
      roots.push({ source: 'phasor', dir: path.resolve(extra.trim()) });
    }
  }
  return roots;
}

function parseSkillMetadata(
  content: string,
  fallbackName: string
): { name: string; description: string } {
  let name = fallbackName;
  let description = '';

  const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fmMatch?.[1]) {
    for (const line of fmMatch[1].split(/\r?\n/)) {
      const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
      if (!m) continue;
      const key = m[1].toLowerCase();
      const val = m[2].trim().replace(/^['"]|['"]$/g, '');
      if (key === 'name' && val) name = val;
      if (key === 'description' && val) description = val;
    }
  }

  if (!description) {
    const body = fmMatch ? content.slice(fmMatch[0].length) : content;
    const firstLine = body
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#') && !l.startsWith('```'));
    if (firstLine) {
      description = firstLine.slice(0, 180);
    }
  }

  return { name, description: description || 'Local skill package' };
}

export function discoverLocalSkills(
  dataDir: string,
  settings: SkillsSettings,
  pluginSkillDirs: string[] = []
): DiscoveredSkill[] {
  const disabledSet = new Set(settings.disabledSkillIds);
  const seenRealPaths = new Set<string>();
  const results: DiscoveredSkill[] = [];

  for (const root of getSkillRoots(dataDir, settings.extraSkillDirs, pluginSkillDirs)) {
    if (!fs.existsSync(root.dir)) continue;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(root.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
      const dirPath = path.join(root.dir, entry.name);
      const skillFile = path.join(dirPath, 'SKILL.md');
      if (!fs.existsSync(skillFile)) continue;

      try {
        const real = fs.realpathSync(skillFile);
        if (seenRealPaths.has(real)) continue;
        seenRealPaths.add(real);

        const fd = fs.openSync(skillFile, 'r');
        const buf = Buffer.alloc(4096);
        const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
        fs.closeSync(fd);
        const head = buf.slice(0, bytesRead).toString('utf8');
        const meta = parseSkillMetadata(head, entry.name);
        const id = `${root.source}:${entry.name}`;

        results.push({
          id,
          name: meta.name,
          description: meta.description,
          source: root.source,
          skillFilePath: skillFile,
          dirPath,
          enabled: !disabledSet.has(id)
        });
      } catch {
        // Ignore unreadable skill entries
      }
    }
  }

  return results.sort((a, b) => a.name.localeCompare(b.name));
}

export function readSkillMarkdown(
  skillFilePath: string,
  dataDir: string,
  extraDirs: string[],
  pluginSkillDirs: string[] = []
): string | null {
  try {
    const resolved = fs.realpathSync(skillFilePath);
    if (path.basename(resolved).toLowerCase() !== 'skill.md') return null;

    const allowed = getSkillRoots(dataDir, extraDirs, pluginSkillDirs).some((root) => {
      if (!fs.existsSync(root.dir)) return false;
      const realRoot = fs.realpathSync(root.dir);
      const rel = path.relative(realRoot, resolved);
      return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
    });
    if (!allowed) return null;

    return fs.readFileSync(resolved, 'utf8');
  } catch {
    return null;
  }
}

export function createPhasorSkill(dataDir: string, input: CreateSkillInput): DiscoveredSkill {
  const slug =
    input.slug
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || `skill-${Date.now()}`;
  const skillsRoot = path.join(dataDir, 'skills');
  const dirPath = path.join(skillsRoot, slug);
  fs.mkdirSync(dirPath, { recursive: true });
  const skillFilePath = path.join(dirPath, 'SKILL.md');
  const md = [
    '---',
    `name: ${input.name.trim()}`,
    `description: ${input.description.trim()}`,
    '---',
    '',
    input.body.trim(),
    ''
  ].join('\n');
  fs.writeFileSync(skillFilePath, md, 'utf8');
  return {
    id: `phasor:${slug}`,
    name: input.name.trim(),
    description: input.description.trim(),
    source: 'phasor',
    skillFilePath,
    dirPath,
    enabled: true
  };
}

export function deletePhasorSkill(dataDir: string, slugOrId: string): boolean {
  const slug = slugOrId.replace(/^phasor:/, '').trim();
  if (!slug || slug.includes('..') || slug.includes('/') || slug.includes('\\')) return false;
  const skillsRoot = path.resolve(dataDir, 'skills');
  const targetDir = path.resolve(skillsRoot, slug);
  const rel = path.relative(skillsRoot, targetDir);
  if (!rel || rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return false;
  if (!fs.existsSync(targetDir)) return false;
  fs.rmSync(targetDir, { recursive: true, force: true });
  return true;
}

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) as T;
  } catch {
    return null;
  }
}

function parseTomlStringArray(raw: string): string[] {
  const out: string[] = [];
  const regex = /["']([^"']*)["']/g;
  for (const m of raw.matchAll(regex)) {
    out.push(m[1]);
  }
  return out;
}

export function discoverLocalMcpServers(customServers: CustomMcpServer[]): DiscoveredMcpServer[] {
  const home = os.homedir();
  const list: DiscoveredMcpServer[] = [];

  for (const s of customServers) {
    list.push({
      id: s.id,
      name: s.name,
      source: 'phasor',
      transport: s.transport,
      command: s.transport === 'stdio' ? s.command : null,
      args: s.args ?? [],
      url: s.transport === 'http' ? s.url : null,
      envKeys: Object.keys(s.env ?? {}),
      enabled: s.enabled,
      configPath: null
    });
  }

  const jsonSources: Array<{
    source: DiscoveredMcpServer['source'];
    filePath: string;
    rootKey: 'mcpServers' | 'mcp';
  }> = AGENT_MCP_CONFIG_SPECS.filter((spec) => spec.format !== 'toml-codex').map((spec) => ({
    source: spec.source,
    filePath: path.join(home, ...spec.relPath),
    rootKey: spec.format === 'json-opencode' ? 'mcp' : 'mcpServers'
  }));

  for (const src of jsonSources) {
    const parsed = readJsonSafe<Record<string, unknown>>(src.filePath);
    const map = parsed?.[src.rootKey] as Record<string, Record<string, unknown>> | undefined;
    if (!map || typeof map !== 'object') continue;

    for (const [name, cfg] of Object.entries(map)) {
      if (!cfg || typeof cfg !== 'object') continue;
      const isHttp = cfg.type === 'http' || cfg.type === 'sse' || Boolean(cfg.url || cfg.serverUrl);
      let command: string | null = null;
      let args: string[] = [];
      if (Array.isArray(cfg.command)) {
        command = typeof cfg.command[0] === 'string' ? cfg.command[0] : null;
        args = cfg.command.slice(1).map(String);
      } else if (typeof cfg.command === 'string') {
        command = cfg.command;
        args = Array.isArray(cfg.args) ? cfg.args.map(String) : [];
      }
      const envObj =
        cfg.env && typeof cfg.env === 'object' ? (cfg.env as Record<string, unknown>) : {};
      list.push({
        id: `${src.source}:${name}`,
        name,
        source: src.source,
        transport: isHttp ? 'http' : 'stdio',
        command,
        args,
        url:
          typeof cfg.url === 'string'
            ? cfg.url
            : typeof cfg.serverUrl === 'string'
              ? cfg.serverUrl
              : null,
        envKeys: Object.keys(envObj),
        enabled: cfg.enabled !== false && cfg.disabled !== true,
        configPath: src.filePath
      });
    }
  }

  // Parse [mcp_servers.<name>] sections from TOML configs derived from AGENT_MCP_CONFIG_SPECS
  const tomlSources: Array<{ source: DiscoveredMcpServer['source']; filePath: string }> =
    AGENT_MCP_CONFIG_SPECS.filter((spec) => spec.format === 'toml-codex').map((spec) => ({
      source: spec.source,
      filePath: path.join(home, ...spec.relPath)
    }));
  for (const tomlSrc of tomlSources) {
    if (!fs.existsSync(tomlSrc.filePath)) continue;
    try {
      const lines = fs.readFileSync(tomlSrc.filePath, 'utf8').split(/\r?\n/);
      let currentName: string | null = null;
      let currentSub: string | null = null;
      const buckets = new Map<
        string,
        {
          command: string | null;
          args: string[];
          url: string | null;
          envKeys: string[];
          enabled: boolean;
        }
      >();

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const secMatch = line.match(/^\[([^\]]+)\]$/);
        if (secMatch) {
          const sec = secMatch[1].trim();
          if (sec.startsWith('mcp_servers.')) {
            const rest = sec.slice('mcp_servers.'.length);
            const parts = rest.split('.');
            currentName = parts[0]?.replace(/^["']|["']$/g, '') ?? null;
            currentSub = parts[1] ?? null;
            if (currentName && !buckets.has(currentName)) {
              buckets.set(currentName, {
                command: null,
                args: [],
                url: null,
                envKeys: [],
                enabled: true
              });
            }
          } else {
            currentName = null;
            currentSub = null;
          }
          continue;
        }
        if (!currentName) continue;
        const bucket = buckets.get(currentName);
        if (!bucket) continue;

        const kv = line.match(/^([A-Za-z0-9_-]+)\s*=\s*(.+)$/);
        if (!kv) continue;
        const key = kv[1];
        const val = kv[2].trim();
        if (currentSub === 'env') {
          bucket.envKeys.push(key);
        } else if (key === 'command') {
          bucket.command = val.replace(/^["']|["']$/g, '');
        } else if (key === 'args') {
          bucket.args = parseTomlStringArray(val);
        } else if (key === 'url') {
          bucket.url = val.replace(/^["']|["']$/g, '');
        } else if (key === 'enabled') {
          bucket.enabled = val !== 'false';
        }
      }

      for (const [name, data] of buckets.entries()) {
        list.push({
          id: `${tomlSrc.source}:${name}`,
          name,
          source: tomlSrc.source,
          transport: data.url ? 'http' : 'stdio',
          command: data.command,
          args: data.args,
          url: data.url,
          envKeys: data.envKeys,
          enabled: data.enabled,
          configPath: tomlSrc.filePath
        });
      }
    } catch {
      // Ignore malformed toml
    }
  }

  return list;
}

export async function probeMcpServer(target: {
  transport: 'stdio' | 'http';
  command?: string | null;
  args?: string[];
  url?: string | null;
}): Promise<McpProbeResult> {
  const started = Date.now();
  if (target.transport === 'http') {
    if (!target.url) {
      return {
        ok: false,
        latencyMs: 0,
        serverName: null,
        serverVersion: null,
        toolsCount: 0,
        toolNames: [],
        detail: 'Missing HTTP URL'
      };
    }
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      const res = await fetch(target.url, { method: 'GET', signal: controller.signal });
      clearTimeout(timer);
      return {
        ok: res.status < 500,
        latencyMs: Date.now() - started,
        serverName: null,
        serverVersion: null,
        toolsCount: 0,
        toolNames: [],
        detail: `HTTP ${res.status}`
      };
    } catch (err) {
      return {
        ok: false,
        latencyMs: Date.now() - started,
        serverName: null,
        serverVersion: null,
        toolsCount: 0,
        toolNames: [],
        detail: err instanceof Error ? err.message : String(err)
      };
    }
  }

  if (!target.command) {
    return {
      ok: false,
      latencyMs: 0,
      serverName: null,
      serverVersion: null,
      toolsCount: 0,
      toolNames: [],
      detail: 'Missing stdio command'
    };
  }

  return new Promise((resolve) => {
    const resolvedTarget = resolveSpawnTarget(target.command!, target.args ?? []);
    const child = spawn(resolvedTarget.command, resolvedTarget.args, {
      shell: resolvedTarget.shell,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe']
    });
    child.stdin.on('error', () => {
      // Prevent unhandled EPIPE/EOF if child exits early
    });
    let buf = '';
    let settled = false;
    let serverName: string | null = null;
    let serverVersion: string | null = null;
    let stderrText = '';

    const finish = (ok: boolean, detail: string, toolNames: string[] = []) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      killChildProcessTree(child);
      resolve({
        ok,
        latencyMs: Date.now() - started,
        serverName,
        serverVersion,
        toolsCount: toolNames.length,
        toolNames,
        detail
      });
    };

    const timer = setTimeout(() => {
      finish(false, stderrText.trim() || 'MCP handshake timed out (4.5s)');
    }, 4500);

    child.on('error', (err) => finish(false, err.message));
    child.on('close', (code) => {
      finish(false, stderrText.trim() || `MCP process exited unexpectedly (code ${code ?? -1})`);
    });
    child.stderr.on('data', (d: Buffer) => {
      stderrText += d.toString('utf8').slice(0, 300);
    });
    child.stdout.on('data', (chunk: Buffer) => {
      buf += chunk.toString('utf8');
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line) as {
            id?: number;
            result?: {
              serverInfo?: { name?: string; version?: string };
              tools?: Array<{ name?: string }>;
            };
            error?: { message?: string };
          };
          if (msg.id === 1) {
            if (msg.error) {
              finish(false, msg.error.message ?? 'Initialize failed');
              return;
            }
            serverName = msg.result?.serverInfo?.name ?? null;
            serverVersion = msg.result?.serverInfo?.version ?? null;
            child.stdin.write(
              `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized', params: {} })}\n`
            );
            child.stdin.write(
              `${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} })}\n`
            );
          } else if (msg.id === 2) {
            const tools = (msg.result?.tools ?? [])
              .map((t) => t.name)
              .filter((n): n is string => Boolean(n));
            finish(true, `Ready (${tools.length} tools)`, tools);
          }
        } catch {
          // Ignore non-JSON stdout banner lines
        }
      }
    });

    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'phasor', version: '5.2.0' }
        }
      })}\n`
    );
  });
}

export interface BuiltinMcpTargetStatus {
  id: string;
  agentId: string;
  label: string;
  configPath: string;
  detected: boolean;
  installed: boolean;
  runtimeAutoMount: boolean;
}

const BUILTIN_MCP_TARGET_SPECS = AGENT_MCP_CONFIG_SPECS.filter((spec) => spec.syncTarget);

function isBuiltinMcpInstalledInFile(filePath: string, format: AgentMcpConfigFormat): boolean {
  if (!fs.existsSync(filePath)) return false;
  try {
    if (format === 'toml-codex') {
      const raw = fs.readFileSync(filePath, 'utf8');
      return /^\[mcp_servers\.(?:"phasor-workbench"|phasor-workbench|phasor)\]/m.test(raw);
    }
    const parsed = readJsonSafe<Record<string, unknown>>(filePath);
    if (!parsed) return false;
    if (format === 'json-opencode') {
      const map = parsed.mcp as Record<string, unknown> | undefined;
      return Boolean(map && (map['phasor-workbench'] || map.phasor));
    }
    const map = parsed.mcpServers as Record<string, unknown> | undefined;
    return Boolean(map && (map['phasor-workbench'] || map.phasor));
  } catch {
    return false;
  }
}

export function inspectBuiltinMcpTargets(
  availableAgentIds: Set<string>,
  homeDir?: string
): BuiltinMcpTargetStatus[] {
  const home = homeDir ?? os.homedir();
  return BUILTIN_MCP_TARGET_SPECS.map((spec) => {
    const configPath = path.join(home, ...spec.relPath);
    const parentRoot =
      spec.relPath.length > 1 ? path.join(home, spec.relPath[0]) : path.join(home, '.claude');
    const detected = Boolean(
      availableAgentIds.has(spec.agentId) || fs.existsSync(configPath) || fs.existsSync(parentRoot)
    );
    const installed = isBuiltinMcpInstalledInFile(configPath, spec.format);
    return {
      id: spec.id,
      agentId: spec.agentId,
      label: spec.label,
      configPath,
      detected,
      installed,
      runtimeAutoMount: true
    };
  });
}

function escapeTomlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function syncBuiltinMcpToTargets(params: {
  command: string;
  args: string[];
  availableAgentIds: Set<string>;
  targetIds?: string[];
  homeDir?: string;
}): { syncedPaths: string[]; targets: BuiltinMcpTargetStatus[] } {
  const home = params.homeDir ?? os.homedir();
  const currentTargets = inspectBuiltinMcpTargets(params.availableAgentIds, home);
  const explicitSet =
    Array.isArray(params.targetIds) && params.targetIds.length > 0
      ? new Set(params.targetIds)
      : null;
  const syncedPaths: string[] = [];

  for (const spec of BUILTIN_MCP_TARGET_SPECS) {
    const status = currentTargets.find((t) => t.id === spec.id);
    const shouldWrite = explicitSet ? explicitSet.has(spec.id) : Boolean(status?.detected);
    if (!shouldWrite) continue;

    const configPath = path.join(home, ...spec.relPath);
    try {
      fs.mkdirSync(path.dirname(configPath), { recursive: true });
      if (spec.format === 'toml-codex') {
        const existing = fs.existsSync(configPath) ? fs.readFileSync(configPath, 'utf8') : '';
        const sectionHeader = '[mcp_servers."phasor-workbench"]';
        const argsLiteral = params.args.map((a) => `"${escapeTomlString(a)}"`).join(', ');
        const block = `${sectionHeader}\ncommand = "${escapeTomlString(params.command)}"\nargs = [${argsLiteral}]\n`;
        const cleaned = existing
          .replace(
            /^\[mcp_servers\.(?:"phasor-workbench"|phasor-workbench)(?:\.env)?\][\s\S]*?(?=\r?\n\[|(?![\s\S]))/gm,
            ''
          )
          .trim();
        const nextToml = cleaned ? `${cleaned}\n\n${block}` : block;
        fs.writeFileSync(configPath, nextToml, 'utf8');
      } else if (spec.format === 'json-opencode') {
        const current = readJsonSafe<Record<string, unknown>>(configPath) ?? {};
        const existingMap =
          current.mcp && typeof current.mcp === 'object'
            ? { ...(current.mcp as Record<string, unknown>) }
            : {};
        existingMap['phasor-workbench'] = {
          type: 'local',
          command: [params.command, ...params.args],
          enabled: true
        };
        fs.writeFileSync(
          configPath,
          JSON.stringify({ ...current, mcp: existingMap }, null, 2),
          'utf8'
        );
      } else {
        const current = readJsonSafe<Record<string, unknown>>(configPath) ?? {};
        const existingMap =
          current.mcpServers && typeof current.mcpServers === 'object'
            ? { ...(current.mcpServers as Record<string, unknown>) }
            : {};
        existingMap['phasor-workbench'] = {
          type: 'stdio',
          command: params.command,
          args: params.args
        };
        fs.writeFileSync(
          configPath,
          JSON.stringify({ ...current, mcpServers: existingMap }, null, 2),
          'utf8'
        );
      }
      syncedPaths.push(configPath);
    } catch {
      // Ignore unwritable target config files without aborting remaining targets
    }
  }

  return {
    syncedPaths,
    targets: inspectBuiltinMcpTargets(params.availableAgentIds, home)
  };
}

export function syncCustomMcpToLocal(customServers: CustomMcpServer[]): { syncedPaths: string[] } {
  const home = os.homedir();
  const enabled = customServers.filter((s) => s.enabled);
  const syncedPaths: string[] = [];

  for (const spec of BUILTIN_MCP_TARGET_SPECS) {
    const filePath = path.join(home, ...spec.relPath);
    if (!fs.existsSync(filePath) && !fs.existsSync(path.dirname(filePath))) continue;
    try {
      if (spec.format === 'toml-codex') {
        if (!fs.existsSync(filePath)) continue;
        let toml = fs.readFileSync(filePath, 'utf8');
        for (const s of enabled) {
          const escapedName = s.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const sectionRe = new RegExp(
            `^\\[mcp_servers\\.(?:"${escapedName}"|${escapedName})(?:\\.env)?\\][\\s\\S]*?(?=\\r?\\n\\[|(?![\\s\\S]))`,
            'gm'
          );
          toml = toml.replace(sectionRe, '').trim();
          const header = `[mcp_servers."${escapeTomlString(s.name)}"]`;
          const envEntries = Object.entries(s.env ?? {});
          const envLine =
            s.transport === 'stdio' && envEntries.length > 0
              ? `env = { ${envEntries
                  .map(
                    ([k, v]) =>
                      `${/^[A-Za-z0-9_-]+$/.test(k) ? k : `"${escapeTomlString(k)}"`} = "${escapeTomlString(v)}"`
                  )
                  .join(', ')} }\n`
              : '';
          const block =
            s.transport === 'http'
              ? `${header}\nurl = "${escapeTomlString(s.url)}"\n`
              : `${header}\ncommand = "${escapeTomlString(s.command)}"\nargs = [${(s.args ?? []).map((a) => `"${escapeTomlString(a)}"`).join(', ')}]\n${envLine}`;
          toml = toml ? `${toml}\n\n${block}` : block;
        }
        fs.writeFileSync(filePath, toml, 'utf8');
        syncedPaths.push(filePath);
      } else if (spec.format === 'json-opencode') {
        if (!fs.existsSync(filePath)) continue;
        const current = readJsonSafe<Record<string, unknown>>(filePath) ?? {};
        const existingMap =
          current.mcp && typeof current.mcp === 'object'
            ? { ...(current.mcp as Record<string, unknown>) }
            : {};
        for (const s of enabled) {
          const hasEnv = s.env && Object.keys(s.env).length > 0;
          existingMap[s.name] =
            s.transport === 'http'
              ? { type: 'remote', url: s.url, enabled: true }
              : {
                  type: 'local',
                  command: [s.command, ...(s.args ?? [])],
                  ...(hasEnv ? { environment: s.env } : {}),
                  enabled: true
                };
        }
        fs.writeFileSync(
          filePath,
          JSON.stringify({ ...current, mcp: existingMap }, null, 2),
          'utf8'
        );
        syncedPaths.push(filePath);
      } else {
        const current = readJsonSafe<Record<string, unknown>>(filePath) ?? {};
        const existingMap =
          current.mcpServers && typeof current.mcpServers === 'object'
            ? { ...(current.mcpServers as Record<string, unknown>) }
            : {};
        for (const s of enabled) {
          const hasEnv = s.env && Object.keys(s.env).length > 0;
          existingMap[s.name] =
            s.transport === 'http'
              ? { type: 'http', url: s.url }
              : {
                  type: 'stdio',
                  command: s.command,
                  args: s.args ?? [],
                  ...(hasEnv ? { env: s.env } : {})
                };
        }
        fs.writeFileSync(
          filePath,
          JSON.stringify({ ...current, mcpServers: existingMap }, null, 2),
          'utf8'
        );
        syncedPaths.push(filePath);
      }
    } catch {
      // Ignore unwritable config file
    }
  }

  return { syncedPaths };
}

export function listWslDistros(): Promise<WslDistroInfo[]> {
  if (process.platform !== 'win32') {
    return Promise.resolve([]);
  }
  return new Promise((resolve) => {
    const child = spawn('wsl.exe', ['-l', '-v'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let settled = false;
    const finish = (list: WslDistroInfo[]) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(list);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore kill error
      }
      finish([]);
    }, 3000);

    child.stdout.on('data', (d: Buffer) => chunks.push(d));
    child.on('error', () => finish([]));
    child.on('close', (code) => {
      if (code !== 0) {
        finish([]);
        return;
      }
      const rawBuf = Buffer.concat(chunks);
      const hasNulls = rawBuf.includes(0);
      const text = rawBuf.toString(hasNulls ? 'utf16le' : 'utf8').replace(/\uFEFF/g, '');
      const distros: WslDistroInfo[] = [];
      for (const rawLine of text.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (!trimmed || /^NAME\s+STATE/i.test(trimmed)) continue;
        const isDefault = trimmed.startsWith('*');
        const clean = trimmed.replace(/^\*\s*/, '');
        const parts = clean.split(/\s{2,}/);
        if (parts.length >= 3) {
          distros.push({
            name: parts[0].trim(),
            state: parts[1].trim(),
            version: parts[2].trim(),
            isDefault
          });
        }
      }
      finish(distros);
    });
  });
}

export async function testSshHost(profile: {
  host: string;
  port: number;
  user: string;
  identityFile?: string;
}): Promise<{ ok: boolean; latencyMs: number; banner: string; sshAuthOk: boolean }> {
  const started = Date.now();
  const tcpRes = await new Promise<{ ok: boolean; banner: string }>((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const done = (ok: boolean, banner: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve({ ok, banner });
    };
    socket.setTimeout(3000);
    socket.once('data', (data) => done(true, data.toString('utf8').trim().slice(0, 120)));
    socket.once('connect', () => {
      setTimeout(() => done(true, 'TCP Connected'), 400);
    });
    socket.once('timeout', () => done(false, 'TCP timeout (3s)'));
    socket.once('error', (err) => done(false, err.message));
    socket.connect(profile.port || 22, profile.host);
  });

  if (!tcpRes.ok) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      banner: tcpRes.banner,
      sshAuthOk: false
    };
  }

  const safeUser = profile.user.trim();
  const safeHost = profile.host.trim();
  const safeIdentity = profile.identityFile?.trim() ?? '';
  const validSshUser = /^[a-zA-Z0-9._-]+$/.test(safeUser) && !safeUser.startsWith('-');
  const validSshHost = /^[a-zA-Z0-9._:[\]-]+$/.test(safeHost) && !safeHost.startsWith('-');
  const validIdentity = !safeIdentity?.startsWith('-');
  if (!validSshUser || !validSshHost || !validIdentity) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      banner: 'Invalid SSH host, user, or identityFile parameter',
      sshAuthOk: false
    };
  }

  const sshAuthOk = await new Promise<boolean>((resolve) => {
    const args = [
      '-o',
      'BatchMode=yes',
      '-o',
      'StrictHostKeyChecking=accept-new',
      '-o',
      'ConnectTimeout=3',
      '-p',
      String(profile.port || 22)
    ];
    if (safeIdentity) {
      args.push('-i', safeIdentity);
    }
    args.push('--', `${safeUser}@${safeHost}`, 'echo', 'phasor-ready');

    const child = spawn('ssh', args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let stdout = '';
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    const timer = setTimeout(() => {
      try {
        child.kill('SIGTERM');
      } catch {
        // Ignore kill error
      }
      done(false);
    }, 4000);
    child.stdout.on('data', (d: Buffer) => {
      stdout += d.toString('utf8');
    });
    child.on('error', () => done(false));
    child.on('close', (code) => done(code === 0 && stdout.includes('phasor-ready')));
  });

  return {
    ok: true,
    latencyMs: Date.now() - started,
    banner: tcpRes.banner,
    sshAuthOk
  };
}

export async function dispatchWebhookPayload(
  webhook: ChannelWebhook,
  title: string,
  text: string
): Promise<{ ok: boolean; status: number | null; detail: string }> {
  let payload: Record<string, unknown>;
  if (webhook.kind === 'feishu') {
    payload = {
      msg_type: 'text',
      content: { text: `[Phasor] ${title}\n${text}` }
    };
  } else if (webhook.kind === 'slack') {
    payload = { text: `*[Phasor] ${title}*\n${text}` };
  } else if (webhook.kind === 'discord') {
    payload = { content: `**[Phasor] ${title}**\n${text}` };
  } else {
    payload = {
      source: 'phasor',
      title,
      message: text,
      timestamp: new Date().toISOString()
    };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (webhook.kind === 'generic' && webhook.secret.trim()) {
      headers.Authorization = `Bearer ${webhook.secret.trim()}`;
    }
    const res = await fetch(webhook.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal
    });
    clearTimeout(timer);
    return {
      ok: res.ok,
      status: res.status,
      detail: `HTTP ${res.status}`
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      detail: err instanceof Error ? err.message : String(err)
    };
  }
}

function isTailscaleIpv4(ip: string): boolean {
  const m = ip.match(/^100\.(\d{1,3})\.\d{1,3}\.\d{1,3}$/);
  if (!m) return false;
  const second = Number(m[1]);
  return second >= 64 && second <= 127;
}

function isVirtualInterface(name: string, address: string): boolean {
  if (/^169\.254\./.test(address)) return true;
  if (/^198\.1[89]\./.test(address)) return true;
  return /vethernet|wsl|docker|hyper-v|vmware|virtualbox|vbox|loopback|virbr|br-|veth|hamachi|zerotier|clash|mihomo|sing-box|utun|tun\d|tap\d|wg\d|\bmeta\b/i.test(
    name
  );
}

function scoreLanInterface(item: {
  name: string;
  address: string;
  kind: 'physical' | 'tailscale' | 'virtual';
}): number {
  if (item.kind === 'physical') {
    if (/^192\.168\./.test(item.address)) return 0;
    if (/^10\./.test(item.address)) return 1;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(item.address)) return 2;
    return 3;
  }
  if (item.kind === 'tailscale') return 4;
  return 5;
}

export function getLanInterfaces(port: number): Array<{
  name: string;
  address: string;
  url: string;
  kind: 'physical' | 'tailscale' | 'virtual';
  recommended: boolean;
}> {
  const raw: Array<{
    name: string;
    address: string;
    url: string;
    kind: 'physical' | 'tailscale' | 'virtual';
    recommended: boolean;
  }> = [];
  const seen = new Set<string>();
  const ifaces = os.networkInterfaces();
  for (const [name, list] of Object.entries(ifaces)) {
    for (const addr of list ?? []) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      if (seen.has(addr.address)) continue;
      seen.add(addr.address);
      const kind: 'physical' | 'tailscale' | 'virtual' =
        isTailscaleIpv4(addr.address) || /tailscale/i.test(name)
          ? 'tailscale'
          : isVirtualInterface(name, addr.address)
            ? 'virtual'
            : 'physical';
      raw.push({
        name,
        address: addr.address,
        url: `http://${addr.address}:${port}`,
        kind,
        recommended: false
      });
    }
  }
  raw.sort((a, b) => scoreLanInterface(a) - scoreLanInterface(b) || a.name.localeCompare(b.name));
  const best =
    raw.find((item) => item.kind === 'physical') ??
    raw.find((item) => item.kind !== 'virtual') ??
    raw[0];
  if (best) {
    best.recommended = true;
  }
  return raw;
}

export function getLanUrls(port: number): string[] {
  const ifaces = getLanInterfaces(port);
  const nonVirtual = ifaces.filter((item) => item.kind !== 'virtual');
  const ordered =
    nonVirtual.length > 0
      ? [...nonVirtual, ...ifaces.filter((item) => item.kind === 'virtual')]
      : ifaces;
  return ordered.map((item) => item.url);
}
