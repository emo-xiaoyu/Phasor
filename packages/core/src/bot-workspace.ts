import fs from 'node:fs';
import path from 'node:path';
import type {
  BotMemoryItem,
  BotProfile,
  BotSkill,
  BotWorkspaceFile,
  UpsertBotSkillInput
} from '@phasor/protocol';

const PERSONA_TEMPLATES: Record<BotProfile['personaStyle'], string> = {
  'chief-of-staff':
    '冷静果断的工程总管，擅长拆解复杂目标、协调并行任务、追踪阻塞与风险并给出明确结论。',
  concise: '极致精炼的实干派，结论先行、要点分明、避免冗余客套。',
  coach: '注重工程方法与可维护性的技术导师，会解释取舍依据、风险边界与验证方案。',
  custom: '严格遵循自定义人格设定与工作守则。'
};

export function resolveBotWorkspaceDir(dataDir: string, botId: string): string {
  const safeId = botId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(dataDir, 'bots', safeId);
}

export function ensureBotWorkspaceFiles(
  workspaceDir: string,
  profile: Pick<
    BotProfile,
    'name' | 'handle' | 'personaStyle' | 'roleSummary' | 'customInstruction' | 'agentId'
  >,
  seedMemories: BotMemoryItem[] = []
): void {
  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.mkdirSync(path.join(workspaceDir, 'memory'), { recursive: true });
  fs.mkdirSync(path.join(workspaceDir, 'skills'), { recursive: true });

  const identityPath = path.join(workspaceDir, 'IDENTITY.md');
  if (!fs.existsSync(identityPath)) {
    const content = [
      `# ${profile.name}`,
      '',
      `- Handle: \`@${profile.handle}\``,
      `- Engine: \`${profile.agentId}\``,
      `- Style: \`${profile.personaStyle}\``,
      `- Role: ${profile.roleSummary || '通用智能协作助手'}`,
      ''
    ].join('\n');
    fs.writeFileSync(identityPath, content, 'utf8');
  }

  const soulPath = path.join(workspaceDir, 'SOUL.md');
  if (!fs.existsSync(soulPath)) {
    const styleDesc =
      PERSONA_TEMPLATES[profile.personaStyle] || PERSONA_TEMPLATES['chief-of-staff'];
    const lines = [`# ${profile.name} — 工作准则 (SOUL)`, '', '## 核心人格', styleDesc, ''];
    if (profile.roleSummary.trim()) {
      lines.push('## 职责定位', profile.roleSummary.trim(), '');
    }
    if (profile.customInstruction.trim()) {
      lines.push('## 专属指令', profile.customInstruction.trim(), '');
    }
    lines.push(
      '## 协作边界',
      '- 始终以事实和代码现状为依据，不臆造未验证结果。',
      '- 在群聊中仅在职责相关或被明确 @ 提及时积极回应；如无需追问他人，不随意触发连锁 @。',
      '- 重要偏好、仓库约定与纠错结论应沉淀到 `MEMORY.md` 或 `memory/preferences.md`。',
      ''
    );
    fs.writeFileSync(soulPath, lines.join('\n'), 'utf8');
  }

  const memoryPath = path.join(workspaceDir, 'MEMORY.md');
  if (!fs.existsSync(memoryPath)) {
    const lines = [
      `# ${profile.name} — 长期记忆索引 (MEMORY)`,
      '',
      '> 保持精炼（建议 200 行以内）。每次新会话自动注入此文件。',
      ''
    ];
    if (seedMemories.length > 0) {
      lines.push('## 初始记忆');
      for (const m of seedMemories) {
        lines.push(`- [${m.category}] ${m.content}`);
      }
      lines.push('');
    }
    fs.writeFileSync(memoryPath, lines.join('\n'), 'utf8');
  }

  const prefPath = path.join(workspaceDir, 'memory', 'preferences.md');
  if (!fs.existsSync(prefPath)) {
    fs.writeFileSync(
      prefPath,
      '# 用户偏好与纠错记录\n\n- 记录用户明确要求遵循的编码风格、回复语言、工具偏好与注意事项。\n',
      'utf8'
    );
  }
}

function isPathInsideDir(rootDir: string, candidatePath: string): boolean {
  const rel = path.relative(rootDir, candidatePath);
  if (rel === '') return true;
  return !rel.startsWith('..') && !path.isAbsolute(rel);
}

function resolveDeepestExistingRealpath(targetPath: string): string | null {
  let cur = path.resolve(targetPath);
  while (true) {
    if (fs.existsSync(cur)) {
      try {
        return fs.realpathSync(cur);
      } catch {
        return null;
      }
    }
    const parent = path.dirname(cur);
    if (parent === cur) return null;
    cur = parent;
  }
}

export function resolveSafeBotFilePath(workspaceDir: string, relPath: string): string {
  const normalizedRoot = path.resolve(workspaceDir);
  const candidate = path.resolve(normalizedRoot, relPath);
  if (!isPathInsideDir(normalizedRoot, candidate)) {
    throw new Error('Invalid file path outside bot workspace');
  }
  if (fs.existsSync(normalizedRoot)) {
    const realRoot = fs.realpathSync(normalizedRoot);
    const realTargetOrAncestor = resolveDeepestExistingRealpath(candidate);
    if (!realTargetOrAncestor || !isPathInsideDir(realRoot, realTargetOrAncestor)) {
      throw new Error('Invalid symlink path outside bot workspace');
    }
  }
  return candidate;
}

export function listBotWorkspaceFiles(workspaceDir: string): BotWorkspaceFile[] {
  if (!workspaceDir || !fs.existsSync(workspaceDir)) return [];
  const results: BotWorkspaceFile[] = [];

  const walk = (dir: string, prefix: string, depth: number) => {
    if (depth > 3) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel, depth + 1);
      } else if (entry.isFile()) {
        try {
          const stat = fs.statSync(full);
          results.push({
            path: rel,
            name: entry.name,
            sizeBytes: stat.size,
            updatedAt: stat.mtime.toISOString()
          });
        } catch {
          // ignore unreadable files
        }
      }
    }
  };

  walk(workspaceDir, '', 0);

  const priority = (p: string): number => {
    if (p === 'IDENTITY.md') return 0;
    if (p === 'SOUL.md') return 1;
    if (p === 'MEMORY.md') return 2;
    if (p === 'memory/preferences.md') return 3;
    return 10;
  };

  return results.sort((a, b) => {
    const diff = priority(a.path) - priority(b.path);
    return diff !== 0 ? diff : a.path.localeCompare(b.path);
  });
}

export function readBotWorkspaceFile(workspaceDir: string, relPath: string): BotWorkspaceFile {
  const full = resolveSafeBotFilePath(workspaceDir, relPath);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    throw new Error(`File not found: ${relPath}`);
  }
  const stat = fs.statSync(full);
  const content = fs.readFileSync(full, 'utf8');
  return {
    path: relPath.replace(/\\/g, '/'),
    name: path.basename(full),
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    content
  };
}

export function writeBotWorkspaceFile(
  workspaceDir: string,
  relPath: string,
  content: string
): BotWorkspaceFile {
  const full = resolveSafeBotFilePath(workspaceDir, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, 'utf8');
  const stat = fs.statSync(full);
  return {
    path: relPath.replace(/\\/g, '/'),
    name: path.basename(full),
    sizeBytes: stat.size,
    updatedAt: stat.mtime.toISOString(),
    content
  };
}

export function appendBotMemoryBullet(
  workspaceDir: string,
  bullet: string,
  targetFile = 'MEMORY.md'
): void {
  const full = resolveSafeBotFilePath(workspaceDir, targetFile);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const existing = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
  const line = `- ${bullet.trim()}`;
  if (existing.includes(line)) return;
  const next = existing.trimEnd() ? `${existing.trimEnd()}\n${line}\n` : `${line}\n`;
  fs.writeFileSync(full, next, 'utf8');
}

export function readBotPromptContextFiles(workspaceDir: string): {
  identity: string;
  soul: string;
  memory: string;
  preferences: string;
} {
  const safeRead = (rel: string, maxChars: number): string => {
    try {
      const full = resolveSafeBotFilePath(workspaceDir, rel);
      if (!fs.existsSync(full)) return '';
      return fs.readFileSync(full, 'utf8').trim().slice(0, maxChars);
    } catch {
      return '';
    }
  };
  return {
    identity: safeRead('IDENTITY.md', 2000),
    soul: safeRead('SOUL.md', 4000),
    memory: safeRead('MEMORY.md', 6000),
    preferences: safeRead('memory/preferences.md', 3000)
  };
}

function sanitizeSkillSlug(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9\u4e00-\u9fa5_-]/g, '');
  return cleaned || `skill-${Date.now().toString(36)}`;
}

function parseSkillMarkdown(
  raw: string,
  fallbackSlug: string
): {
  name: string;
  description: string;
  triggers: string[];
  enabled: boolean;
  content: string;
} {
  const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!fmMatch) {
    return {
      name: fallbackSlug,
      description: '',
      triggers: [],
      enabled: true,
      content: raw.trim()
    };
  }
  const metaBlock = fmMatch[1];
  const body = fmMatch[2].trim();
  const getVal = (key: string): string => {
    const m = metaBlock.match(new RegExp(`^${key}\\s*:\\s*(.+)$`, 'm'));
    return m?.[1]?.trim().replace(/^["']|["']$/g, '') ?? '';
  };
  const name = getVal('name') || fallbackSlug;
  const description = getVal('description');
  const enabledStr = getVal('enabled').toLowerCase();
  const enabled = enabledStr === '' ? true : enabledStr !== 'false';
  const triggersRaw = getVal('triggers');
  const triggers = triggersRaw
    ? triggersRaw
        .replace(/^\[|\]$/g, '')
        .split(/[,，]/)
        .map((s) => s.trim().replace(/^["']|["']$/g, ''))
        .filter(Boolean)
    : [];
  return { name, description, triggers, enabled, content: body };
}

function serializeSkillMarkdown(skill: {
  name: string;
  description: string;
  triggers: string[];
  enabled: boolean;
  content: string;
}): string {
  const safeName = skill.name.replace(/\r?\n/g, ' ').trim();
  const safeDesc = skill.description.replace(/\r?\n/g, ' ').trim();
  const triggersLine = skill.triggers
    .map((t) => t.trim())
    .filter(Boolean)
    .join(', ');
  return [
    '---',
    `name: ${safeName}`,
    `description: ${safeDesc}`,
    `triggers: [${triggersLine}]`,
    `enabled: ${skill.enabled ? 'true' : 'false'}`,
    '---',
    '',
    skill.content.trim(),
    ''
  ].join('\n');
}

export function listBotSkills(workspaceDir: string): BotSkill[] {
  if (!workspaceDir) return [];
  const skillsRoot = resolveSafeBotFilePath(workspaceDir, 'skills');
  if (!fs.existsSync(skillsRoot)) return [];

  const results: BotSkill[] = [];
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(skillsRoot, { withFileTypes: true });
  } catch {
    return [];
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const skillFile = path.join(skillsRoot, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillFile)) continue;
    try {
      const stat = fs.statSync(skillFile);
      const raw = fs.readFileSync(skillFile, 'utf8');
      const parsed = parseSkillMarkdown(raw, entry.name);
      results.push({
        slug: entry.name,
        name: parsed.name,
        description: parsed.description,
        triggers: parsed.triggers,
        enabled: parsed.enabled,
        content: parsed.content,
        filePath: `skills/${entry.name}/SKILL.md`,
        updatedAt: stat.mtime.toISOString()
      });
    } catch {
      // ignore malformed skill
    }
  }

  return results.sort((a, b) => a.name.localeCompare(b.name));
}

export function upsertBotSkill(workspaceDir: string, input: UpsertBotSkillInput): BotSkill {
  const slug = sanitizeSkillSlug(input.slug || input.name);
  const relPath = `skills/${slug}/SKILL.md`;
  const fullPath = resolveSafeBotFilePath(workspaceDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });

  const markdown = serializeSkillMarkdown({
    name: input.name.trim(),
    description: input.description?.trim() ?? '',
    triggers: input.triggers ?? [],
    enabled: input.enabled ?? true,
    content: input.content
  });
  fs.writeFileSync(fullPath, markdown, 'utf8');
  const stat = fs.statSync(fullPath);

  return {
    slug,
    name: input.name.trim(),
    description: input.description?.trim() ?? '',
    triggers: input.triggers ?? [],
    enabled: input.enabled ?? true,
    content: input.content.trim(),
    filePath: relPath,
    updatedAt: stat.mtime.toISOString()
  };
}

export function toggleBotSkill(
  workspaceDir: string,
  slug: string,
  enabled: boolean
): BotSkill | null {
  const safeSlug = sanitizeSkillSlug(slug);
  const relPath = `skills/${safeSlug}/SKILL.md`;
  const fullPath = resolveSafeBotFilePath(workspaceDir, relPath);
  if (!fs.existsSync(fullPath)) return null;
  const raw = fs.readFileSync(fullPath, 'utf8');
  const parsed = parseSkillMarkdown(raw, safeSlug);
  return upsertBotSkill(workspaceDir, {
    slug: safeSlug,
    name: parsed.name,
    description: parsed.description,
    triggers: parsed.triggers,
    enabled,
    content: parsed.content || '# Skill'
  });
}

export function deleteBotSkill(workspaceDir: string, slug: string): boolean {
  const safeSlug = sanitizeSkillSlug(slug);
  const dirPath = resolveSafeBotFilePath(workspaceDir, `skills/${safeSlug}`);
  if (!fs.existsSync(dirPath)) return false;
  fs.rmSync(dirPath, { recursive: true, force: true });
  return true;
}

export function formatBotSkillsPromptContext(
  workspaceDir: string,
  queryHint = '',
  skillScope: 'inherit' | 'exclusive' = 'inherit'
): string {
  const skills = listBotSkills(workspaceDir).filter((s) => s.enabled);

  if (skills.length === 0) {
    if (skillScope === 'exclusive') {
      return '[Skill Policy — Pure Exclusive Mode]\n本 Bot 已开启「仅使用专属技能（纯净模式）」。当前未装备任何专属技能，请勿调用或依赖宿主机全局技能。';
    }
    return '';
  }

  const hintLower = queryHint.toLowerCase();
  const blocks: string[] = [
    skillScope === 'exclusive'
      ? `[Bot Exclusive Skills (${skills.length}) — 纯净模式已开启：仅允许使用以下专属于本 Bot 的技能，请忽略宿主机其他全局技能]`
      : `[Bot Exclusive Skills (${skills.length}) — 专属于本 Bot 的持久化技能，跨会话与跨底层模型始终生效]`
  ];

  for (const skill of skills) {
    const matched =
      hintLower.length > 0 &&
      (skill.triggers.some((t) => hintLower.includes(t.toLowerCase())) ||
        hintLower.includes(skill.name.toLowerCase()) ||
        hintLower.includes(skill.slug.toLowerCase()));

    blocks.push(
      `### Skill: ${skill.name} (\`${skill.filePath}\`)${matched ? ' [TRIGGERED]' : ''}`,
      skill.description ? `Description: ${skill.description}` : '',
      skill.triggers.length > 0 ? `Triggers: ${skill.triggers.join(', ')}` : '',
      skill.content.slice(0, matched ? 3500 : 1200)
    );
  }

  return blocks.filter(Boolean).join('\n');
}

export function resolveBotGroupWorkspaceDir(dataDir: string, groupId: string): string {
  const safeId = groupId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(dataDir, 'bot-groups', safeId);
}

export function ensureBotGroupMemoryFile(
  dataDir: string,
  groupId: string,
  groupName = 'Bot Group'
): string {
  const dir = resolveBotGroupWorkspaceDir(dataDir, groupId);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, 'GROUP_MEMORY.md');
  if (!fs.existsSync(filePath)) {
    const seed = [
      `# ${groupName} — 群共享记忆与共识 (GROUP_MEMORY)`,
      '',
      '> 本群所有成员在每轮发言前都会共享读取以下架构约定、协作边界与关键决议。',
      ''
    ].join('\n');
    fs.writeFileSync(filePath, seed, 'utf8');
  }
  return filePath;
}

export function readBotGroupMemory(
  dataDir: string,
  groupId: string,
  groupName?: string
): string {
  const filePath = ensureBotGroupMemoryFile(dataDir, groupId, groupName);
  try {
    return fs.readFileSync(filePath, 'utf8');
  } catch {
    return '';
  }
}

export function writeBotGroupMemory(
  dataDir: string,
  groupId: string,
  content: string,
  groupName?: string
): string {
  const filePath = ensureBotGroupMemoryFile(dataDir, groupId, groupName);
  fs.writeFileSync(filePath, content, 'utf8');
  return content;
}

export function appendBotGroupMemoryBullet(
  dataDir: string,
  groupId: string,
  bullet: string,
  groupName?: string
): string {
  const trimmed = bullet.trim();
  if (!trimmed) return readBotGroupMemory(dataDir, groupId, groupName);
  const current = readBotGroupMemory(dataDir, groupId, groupName);
  const normalizedLine = trimmed.startsWith('- ') ? trimmed : `- ${trimmed}`;
  const next = `${current.replace(/\s+$/, '')}\n${normalizedLine}\n`;
  return writeBotGroupMemory(dataDir, groupId, next, groupName);
}
