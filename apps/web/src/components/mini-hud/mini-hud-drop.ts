import type { EventNode, SavedProject, Task } from '@phasor/protocol';

const TEXT_FILE_EXT_RE =
  /\.(ts|tsx|js|jsx|mjs|cjs|json|md|txt|log|py|go|rs|java|c|cpp|h|css|scss|html|xml|yml|yaml|toml|sh|ps1|sql|diff|patch)$/i;

const IMAGE_FILE_EXT_RE = /\.(png|jpe?g|gif|webp|bmp|svg|avif|ico)$/i;

const MAX_INLINE_TEXT_BYTES = 24_576;
const MAX_UPLOAD_FILE_BYTES = 15 * 1024 * 1024;

export interface DroppedHudPayload {
  text: string;
  files: File[];
}

export function isImageLikeFile(file: Pick<File, 'name' | 'type'>): boolean {
  return file.type.startsWith('image/') || IMAGE_FILE_EXT_RE.test(file.name || '');
}

export async function extractDroppedHudPayload(dt: DataTransfer): Promise<DroppedHudPayload> {
  const textParts: string[] = [];
  const uploadFiles: File[] = [];

  const plain = dt.getData('text/plain')?.trim();
  const uri = dt.getData('text/uri-list')?.trim();
  if (plain) {
    textParts.push(plain);
  } else if (uri) {
    textParts.push(uri);
  }

  const droppedFiles = Array.from(dt.files ?? []);
  for (const file of droppedFiles.slice(0, 6)) {
    if (file.size > MAX_UPLOAD_FILE_BYTES) continue;

    if (isImageLikeFile(file)) {
      uploadFiles.push(file);
      continue;
    }

    const filePath = (file as File & { path?: string }).path || file.name;
    const isReadableSmallText =
      file.size <= MAX_INLINE_TEXT_BYTES &&
      (file.type.startsWith('text/') ||
        file.type === 'application/json' ||
        TEXT_FILE_EXT_RE.test(file.name));

    if (isReadableSmallText && typeof file.text === 'function') {
      try {
        const content = (await file.text()).trim();
        if (content) {
          textParts.push(`File: ${filePath}\n\`\`\`\n${content.slice(0, 8000)}\n\`\`\``);
          continue;
        }
      } catch {
        // Fall through to attachment upload below
      }
    }

    uploadFiles.push(file);
  }

  return {
    text: textParts.join('\n\n').trim(),
    files: uploadFiles
  };
}

export interface MiniHudTranscriptEntry {
  id: string;
  role: 'user' | 'assistant' | 'thought' | 'tool' | 'error' | 'collab';
  text: string;
  target?: string;
  additions: number;
  deletions: number;
  createdAt: string;
}

function cleanCompactText(raw: string, maxLen: number): string {
  const cleaned = raw
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/^\[Attached (?:Image|File): ([^\]]+)\]\s+\S+/gm, '[$1]')
    .replace(/[#>*_`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen).trim()}…`;
}

function extractShortTarget(node: EventNode): string | undefined {
  const meta = node.meta ?? {};
  const locations = Array.isArray(meta.locations)
    ? (meta.locations as Array<{ path?: string; line?: number }>)
    : [];
  const loc = locations.find((item) => typeof item?.path === 'string' && item.path);
  const rawInput =
    meta.rawInput && typeof meta.rawInput === 'object'
      ? (meta.rawInput as Record<string, unknown>)
      : {};
  const rawPath =
    loc?.path ||
    (typeof rawInput.file_path === 'string' ? rawInput.file_path : '') ||
    (typeof rawInput.filePath === 'string' ? rawInput.filePath : '') ||
    (typeof rawInput.path === 'string' ? rawInput.path : '');
  if (rawPath) {
    const parts = rawPath.replace(/\\/g, '/').split('/').filter(Boolean);
    const base = parts[parts.length - 1] || rawPath;
    return typeof loc?.line === 'number' && loc.line > 0 ? `${base}#L${loc.line}` : base;
  }
  const cmd =
    (typeof rawInput.command === 'string' ? rawInput.command : '') ||
    (typeof rawInput.CommandLine === 'string' ? rawInput.CommandLine : '');
  if (cmd.trim()) {
    return cmd.replace(/\s+/g, ' ').trim().slice(0, 32);
  }
  return undefined;
}

export function buildRecentTranscriptEntries(
  nodes: EventNode[],
  maxEntries = 6
): MiniHudTranscriptEntry[] {
  if (!nodes || nodes.length === 0) return [];
  const entries: MiniHudTranscriptEntry[] = [];

  for (const node of nodes) {
    // Never surface internal subagent child steps into the top-level mini transcript
    if (node.meta?.parentToolUseId) continue;

    if (node.type === 'prompt') {
      const text = cleanCompactText(node.content || node.title, 140);
      if (!text) continue;
      entries.push({
        id: node.id,
        role: 'user',
        text,
        additions: 0,
        deletions: 0,
        createdAt: node.createdAt
      });
      continue;
    }

    if (node.type === 'message') {
      const text = cleanCompactText(node.content || node.title, 220);
      if (!text) continue;
      entries.push({
        id: node.id,
        role: 'assistant',
        text,
        additions: 0,
        deletions: 0,
        createdAt: node.createdAt
      });
      continue;
    }

    if (node.type === 'error') {
      const text = cleanCompactText(node.content || node.title, 140);
      if (!text) continue;
      entries.push({
        id: node.id,
        role: 'error',
        text,
        additions: 0,
        deletions: 0,
        createdAt: node.createdAt
      });
      continue;
    }

    if (node.type === 'delegation' || node.type === 'handover') {
      const text = cleanCompactText(node.title || node.content, 110);
      if (!text) continue;
      entries.push({
        id: node.id,
        role: 'collab',
        text,
        additions: 0,
        deletions: 0,
        createdAt: node.createdAt
      });
      continue;
    }

    if (node.type === 'tool_call') {
      const target = extractShortTarget(node);
      const label = cleanCompactText(node.title || String(node.meta?.toolName ?? ''), 72);
      const add =
        typeof node.meta?.additions === 'number'
          ? Math.max(0, node.meta.additions)
          : typeof node.meta?.linesAdded === 'number'
            ? Math.max(0, node.meta.linesAdded)
            : 0;
      const del =
        typeof node.meta?.deletions === 'number'
          ? Math.max(0, node.meta.deletions)
          : typeof node.meta?.linesRemoved === 'number'
            ? Math.max(0, node.meta.linesRemoved)
            : 0;
      if (!label && !target) continue;
      entries.push({
        id: node.id,
        role: 'tool',
        text: label || target || 'Tool',
        target,
        additions: add,
        deletions: del,
        createdAt: node.createdAt
      });
      continue;
    }

    if (node.type === 'thought') {
      const text = cleanCompactText(node.content || node.title, 110);
      if (!text) continue;
      // Coalesce consecutive thought nodes so the transcript stays concise
      const prev = entries[entries.length - 1];
      if (prev && prev.role === 'thought') {
        entries[entries.length - 1] = {
          ...prev,
          id: node.id,
          text,
          createdAt: node.createdAt
        };
      } else {
        entries.push({
          id: node.id,
          role: 'thought',
          text,
          additions: 0,
          deletions: 0,
          createdAt: node.createdAt
        });
      }
    }
  }

  return entries.slice(-Math.max(1, maxEntries));
}

export interface MiniHudProjectOption {
  repoPath: string;
  label: string;
}

export function basenameOfRepoPath(repoPath: string): string {
  const normalized = repoPath.replace(/\\/g, '/').replace(/\/+$/, '').trim();
  if (!normalized) return '';
  const parts = normalized.split('/').filter(Boolean);
  return parts[parts.length - 1] || normalized;
}

export function buildMiniHudProjectOptions(
  savedProjects: SavedProject[],
  tasks: Task[]
): MiniHudProjectOption[] {
  const seen = new Set<string>();
  const options: MiniHudProjectOption[] = [];

  const pushPath = (rawPath: string | null | undefined, explicitName?: string) => {
    const clean = (rawPath ?? '').trim();
    if (!clean) return;
    const key = clean.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    options.push({
      repoPath: clean,
      label: explicitName?.trim() || basenameOfRepoPath(clean) || clean
    });
  };

  for (const proj of savedProjects) {
    pushPath(proj.repoPath, proj.name);
  }
  const sortedTasks = [...tasks]
    .filter((t) => !t.archived && t.repoPath)
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0));
  for (const task of sortedTasks) {
    pushPath(task.repoPath);
    if (options.length >= 10) break;
  }

  return options;
}
