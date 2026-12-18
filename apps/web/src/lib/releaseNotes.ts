export type ReleaseSectionKind = 'added' | 'fixed' | 'changed' | 'other';

export interface ReleaseBulletItem {
  title: string;
  detail: string;
  children: Array<{ title: string; detail: string }>;
}

export interface ReleaseSection {
  kind: ReleaseSectionKind;
  title: string;
  items: ReleaseBulletItem[];
}

export interface ParsedReleaseNotes {
  headline: string | null;
  sections: ReleaseSection[];
  fallbackLines: string[];
}

const SKIP_SECTION_RE =
  /(多平台安装包|安装包下载|安装提示|社区交流群|交流群|multi-platform downloads|downloads|installation|community)/i;

function classifySectionKind(heading: string): ReleaseSectionKind {
  if (/新增|added|features?|新特性/i.test(heading)) return 'added';
  if (/修复|fixed|bug\s*fix/i.test(heading)) return 'fixed';
  if (/改动|优化|changed|improv|perf|refactor/i.test(heading)) return 'changed';
  return 'other';
}

function cleanHeadingLabel(heading: string, kind: ReleaseSectionKind, locale: 'zh' | 'en'): string {
  const stripped = heading
    .replace(/^#+\s*/, '')
    .replace(/(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]|\uFE0F)/gu, '')
    .trim();
  if (kind === 'added') return locale === 'zh' ? '新增功能' : 'Added';
  if (kind === 'fixed') return locale === 'zh' ? '问题修复' : 'Fixed';
  if (kind === 'changed') return locale === 'zh' ? '改动与优化' : 'Changed';
  return stripped;
}

function stripMarkdownLinks(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

function splitBoldTitleAndDetail(raw: string): { title: string; detail: string } {
  const normalized = stripMarkdownLinks(raw.trim());
  // Pattern: **Title**：detail  or  **Title**: detail  or  **Title** — detail
  const boldMatch = normalized.match(/^\*\*(.+?)\*\*\s*(?:[:：—-]\s*)?(.*)$/);
  if (boldMatch) {
    const title = boldMatch[1].replace(/\*\*/g, '').trim();
    const detail = boldMatch[2].replace(/\*\*/g, '').trim();
    return { title, detail };
  }
  const plain = normalized.replace(/\*\*/g, '').trim();
  const colonIdx = plain.search(/[:：]/);
  if (colonIdx > 0 && colonIdx <= 36) {
    return {
      title: plain.slice(0, colonIdx).trim(),
      detail: plain.slice(colonIdx + 1).trim()
    };
  }
  return { title: '', detail: plain };
}

function sliceLocaleBody(raw: string, locale: 'zh' | 'en'): string {
  const zhMatch = raw.match(/^##\s+.*(?:中文发布说明|中文更新说明|中文说明).*$/m);
  const enMatch = raw.match(/^##\s+.*(?:English Release Notes|English Changelog|English).*$/im);

  if (zhMatch && enMatch && zhMatch.index !== undefined && enMatch.index !== undefined) {
    if (locale === 'zh') {
      const start = zhMatch.index + zhMatch[0].length;
      return zhMatch.index < enMatch.index ? raw.slice(start, enMatch.index) : raw.slice(start);
    }
    const start = enMatch.index + enMatch[0].length;
    return enMatch.index < zhMatch.index ? raw.slice(start, zhMatch.index) : raw.slice(start);
  }

  if (locale === 'zh' && zhMatch && zhMatch.index !== undefined) {
    return raw.slice(zhMatch.index + zhMatch[0].length);
  }
  if (locale === 'en' && enMatch && enMatch.index !== undefined) {
    return raw.slice(enMatch.index + enMatch[0].length);
  }
  return raw;
}

export function parseReleaseNotes(raw: string | null | undefined, locale: 'zh' | 'en'): ParsedReleaseNotes {
  if (!raw || !raw.trim()) {
    return { headline: null, sections: [], fallbackLines: [] };
  }

  // Extract optional headline from top H1 like "# Phasor v0.2.2 — 光学实验室..."
  let headline: string | null = null;
  const h1Match = raw.match(/^#\s+(.+)$/m);
  if (h1Match?.[1]) {
    const h1 = h1Match[1].trim();
    const dashParts = h1.split(/\s*[—–-]\s+/);
    if (dashParts.length >= 2) {
      headline = dashParts.slice(1).join(' — ').trim();
    } else if (!/^phasor\s+v?\d/i.test(h1)) {
      headline = h1;
    }
  }

  const scoped = sliceLocaleBody(raw, locale);
  const lines = scoped.split(/\r?\n/);

  const sections: ReleaseSection[] = [];
  const fallbackLines: string[] = [];
  let currentSection: ReleaseSection | null = null;
  let skipping = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    // Skip horizontal rules, top-level H1, language switcher blockquotes, and markdown tables
    if (/^-{3,}$|^\*{3,}$|^_{3,}$/.test(trimmed)) continue;
    if (/^#\s+/.test(trimmed)) continue;
    if (/^>\s*\*\*\[.*\]\(#/.test(trimmed)) continue;
    if (/^\|.*\|$/.test(trimmed)) continue;

    // Heading (## or ###)
    const headingMatch = trimmed.match(/^#{2,4}\s+(.+)$/);
    if (headingMatch) {
      const headingText = headingMatch[1].trim();
      if (SKIP_SECTION_RE.test(headingText)) {
        skipping = true;
        currentSection = null;
        continue;
      }
      skipping = false;
      const kind = classifySectionKind(headingText);
      const label = cleanHeadingLabel(headingText, kind, locale);
      const existing = sections.find((s) => s.kind === kind && s.title === label);
      if (existing) {
        currentSection = existing;
      } else {
        currentSection = { kind, title: label, items: [] };
        sections.push(currentSection);
      }
      continue;
    }

    if (skipping) continue;
    if (/^>\s*/.test(trimmed)) {
      // Skip installation callouts or blockquotes inside release body
      if (/安装提示|macOS|Linux AppImage|xattr/i.test(trimmed)) continue;
    }

    // Bullet item (top-level or nested)
    const bulletMatch = rawLine.match(/^(\s*)[-*+]\s+(.+)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1].length;
      const content = bulletMatch[2].trim();
      const parsedItem = splitBoldTitleAndDetail(content);

      if (!currentSection) {
        currentSection = {
          kind: 'other',
          title: locale === 'zh' ? '更新内容' : 'Highlights',
          items: []
        };
        sections.push(currentSection);
      }

      if (indent >= 2 && currentSection.items.length > 0) {
        currentSection.items[currentSection.items.length - 1].children.push(parsedItem);
      } else {
        currentSection.items.push({
          ...parsedItem,
          children: []
        });
      }
      continue;
    }

    // Plain fallback text outside headings/bullets
    const cleaned = stripMarkdownLinks(trimmed.replace(/^>\s*/, '').replace(/\*\*/g, '')).trim();
    if (cleaned && !SKIP_SECTION_RE.test(cleaned)) {
      fallbackLines.push(cleaned);
    }
  }

  return {
    headline,
    sections: sections.filter((s) => s.items.length > 0),
    fallbackLines
  };
}
