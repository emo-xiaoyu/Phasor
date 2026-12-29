import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface SavedGeneratedImage {
  filePath: string;
  caption: string;
}

const IMAGE_TOOL_NAME_RE =
  /image[-_ ]?gen|generate[-_ ]?image|text[-_ ]?to[-_ ]?image|imagen|nanobanana|dall[-_ ]?e|t2i|draw[-_ ]?image|create[-_ ]?image|image-generator/i;

export function isImageGenerationToolName(toolName?: string | null): boolean {
  if (!toolName) return false;
  return IMAGE_TOOL_NAME_RE.test(toolName);
}

/**
 * Decodes a base64 image payload (raw base64 or `data:image/...;base64,...`) and saves it
 * into `<dataDir>/attachments/generated/<prefix>-<id>.<ext>` so Phasor's raw-media endpoint
 * can render it inline across every agent transport.
 */
export function saveBase64GeneratedImage(opts: {
  base64: string;
  mimeType?: string | null;
  prefix: string;
  idHint?: string | null;
  caption?: string | null;
  dataDir?: string;
}): SavedGeneratedImage | null {
  let rawB64 = opts.base64.trim();
  if (rawB64.length < 64) return null;

  let ext = '.png';
  const dataUriMatch = rawB64.match(/^data:image\/([a-z0-9+.-]+);base64,([\s\S]+)$/i);
  if (dataUriMatch) {
    const sub = dataUriMatch[1].toLowerCase();
    ext =
      sub === 'jpeg' || sub === 'jpg'
        ? '.jpg'
        : sub === 'webp'
          ? '.webp'
          : sub === 'gif'
            ? '.gif'
            : sub === 'svg+xml'
              ? '.svg'
              : '.png';
    rawB64 = dataUriMatch[2].trim();
  } else if (opts.mimeType) {
    const mt = opts.mimeType.toLowerCase();
    if (mt.includes('jpeg') || mt.includes('jpg')) ext = '.jpg';
    else if (mt.includes('webp')) ext = '.webp';
    else if (mt.includes('gif')) ext = '.gif';
    else if (mt.includes('svg')) ext = '.svg';
  } else {
    if (rawB64.startsWith('/9j/')) ext = '.jpg';
    else if (rawB64.startsWith('UklGR')) ext = '.webp';
    else if (rawB64.startsWith('R0lGOD')) ext = '.gif';
  }

  let buf: Buffer;
  try {
    buf = Buffer.from(rawB64, 'base64');
  } catch {
    return null;
  }
  if (buf.length < 64) return null;

  const baseDir = opts.dataDir || process.env.PHASOR_DATA_DIR || path.join(os.homedir(), '.phasor');
  const outDir = path.join(baseDir, 'attachments', 'generated');
  fs.mkdirSync(outDir, { recursive: true });

  const safePrefix = opts.prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20) || 'agent';
  const safeId = String(opts.idHint ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 40);
  const filePath = path.join(outDir, `${safePrefix}-${safeId || Date.now()}${ext}`);
  fs.writeFileSync(filePath, buf);

  const caption =
    (opts.caption ?? '')
      .replace(/[\r\n]+/g, ' ')
      .replace(/[[\]()]/g, '')
      .trim()
      .slice(0, 48) || 'Generated Image';

  return {
    filePath: filePath.replace(/\\/g, '/'),
    caption
  };
}

/**
 * Extracts and persists any base64 image blocks from ACP / Anthropic-style content blocks
 * (e.g. `{ type: 'image', data, mimeType }`, `{ type: 'image', source: { type: 'base64', data, media_type } }`,
 * `{ type: 'resource', resource: { blob, mimeType, uri } }`, or `{ type: 'resource_link', uri, mimeType }`).
 */
export function extractImagesFromContentBlocks(
  rawBlocks: unknown,
  opts: { prefix: string; captionFallback?: string; dataDir?: string }
): SavedGeneratedImage[] {
  const list = Array.isArray(rawBlocks) ? rawBlocks : rawBlocks && typeof rawBlocks === 'object' ? [rawBlocks] : [];
  const saved: SavedGeneratedImage[] = [];

  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const block = item as Record<string, unknown>;
    const bType = String(block.type ?? '').toLowerCase();

    // Unwrap ACP tool content wrapper: `{ type: 'content', content: { type: 'image', ... } }`
    if (bType === 'content' && block.content && typeof block.content === 'object') {
      saved.push(...extractImagesFromContentBlocks(block.content, opts));
      continue;
    }

    if (bType === 'image') {
      const source =
        block.source && typeof block.source === 'object'
          ? (block.source as Record<string, unknown>)
          : null;
      const b64 =
        typeof block.data === 'string'
          ? block.data
          : source && typeof source.data === 'string'
            ? source.data
            : '';
      const mimeType =
        typeof block.mimeType === 'string'
          ? block.mimeType
          : typeof block.mime_type === 'string'
            ? block.mime_type
            : source && typeof source.media_type === 'string'
              ? source.media_type
              : source && typeof source.mimeType === 'string'
                ? source.mimeType
                : null;
      if (b64.length >= 64) {
        const res = saveBase64GeneratedImage({
          base64: b64,
          mimeType,
          prefix: opts.prefix,
          idHint: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          caption: typeof block.alt === 'string' ? block.alt : opts.captionFallback,
          dataDir: opts.dataDir
        });
        if (res) saved.push(res);
      } else if (typeof block.uri === 'string' && block.uri.trim()) {
        const uri = block.uri.trim();
        if (/^(?:file:\/\/|\/|[a-zA-Z]:[\\/]|https?:\/\/)/i.test(uri)) {
          saved.push({
            filePath: uri.replace(/^file:\/\/\/?/i, '').replace(/\\/g, '/'),
            caption: opts.captionFallback || 'Generated Image'
          });
        }
      }
      continue;
    }

    if (bType === 'resource' && block.resource && typeof block.resource === 'object') {
      const resObj = block.resource as Record<string, unknown>;
      const mime = typeof resObj.mimeType === 'string' ? resObj.mimeType.toLowerCase() : '';
      const blob = typeof resObj.blob === 'string' ? resObj.blob : '';
      if (mime.startsWith('image/') && blob.length >= 64) {
        const res = saveBase64GeneratedImage({
          base64: blob,
          mimeType: mime,
          prefix: opts.prefix,
          idHint: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          caption: typeof resObj.name === 'string' ? resObj.name : opts.captionFallback,
          dataDir: opts.dataDir
        });
        if (res) saved.push(res);
      }
      continue;
    }

    if (bType === 'resource_link') {
      const uri = typeof block.uri === 'string' ? block.uri.trim() : '';
      const mime = typeof block.mimeType === 'string' ? block.mimeType.toLowerCase() : '';
      if (
        uri &&
        (mime.startsWith('image/') || /\.(?:png|jpe?g|webp|gif|svg|avif)(?:[?#].*)?$/i.test(uri))
      ) {
        const cleanPath = uri.replace(/^file:\/\/\/?/i, '').replace(/\\/g, '/');
        saved.push({
          filePath: cleanPath,
          caption:
            typeof block.title === 'string'
              ? block.title
              : typeof block.name === 'string'
                ? block.name
                : opts.captionFallback || 'Generated Image'
        });
      }
    }
  }

  return saved;
}
