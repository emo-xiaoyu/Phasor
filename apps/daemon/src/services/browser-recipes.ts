import fs from 'node:fs';
import path from 'node:path';
import type { BrowserRecipeSummary } from '@phasor/protocol';
import type { RecordedBrowserStep } from './browser-bridge.js';

const RECIPE_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

export function sanitizeRecipeName(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '');
  if (!cleaned || !RECIPE_NAME_RE.test(cleaned)) {
    throw new Error(
      `INVALID_RECIPE_NAME: Recipe name "${raw}" must start with alphanumeric and contain only a-z, 0-9, -, _.`
    );
  }
  return cleaned;
}

function parseRecipeHeader(source: string): { description: string; variables: string[] } {
  let description = '';
  const variables: string[] = [];
  const head = source.slice(0, 1200);
  const descMatch = /@description\s+([^\r\n]+)/i.exec(head);
  if (descMatch?.[1]) {
    description = descMatch[1].trim();
  }
  const varsMatch = /@vars\s+([^\r\n]+)/i.exec(head);
  if (varsMatch?.[1]) {
    for (const v of varsMatch[1].split(/[,\s]+/)) {
      const cleaned = v.trim();
      if (cleaned && !variables.includes(cleaned)) {
        variables.push(cleaned);
      }
    }
  }
  // Also auto-detect `vars.foo` / `vars['foo']` references
  const refMatches = source.matchAll(/\bvars\.([a-zA-Z_$][a-zA-Z0-9_$]*)/g);
  for (const m of refMatches) {
    if (m[1] && !variables.includes(m[1])) {
      variables.push(m[1]);
    }
  }
  return { description, variables };
}

export function generateRecipeScriptFromTrace(params: {
  name: string;
  description?: string;
  steps: RecordedBrowserStep[];
}): { code: string; variables: string[] } {
  const lines: string[] = [];
  const variables: string[] = [];

  for (const step of params.steps) {
    const p = step.params;
    if (step.action === 'navigate' && typeof p.url === 'string') {
      lines.push(`await page.goto(${JSON.stringify(p.url)});`);
    } else if (step.action === 'click') {
      const target =
        typeof p.selector === 'string' && p.selector.trim()
          ? p.selector.trim()
          : typeof p.ref === 'string' && p.ref.trim()
            ? `@${p.ref.replace(/^@/, '')}`
            : null;
      if (target) {
        lines.push(`await page.click(${JSON.stringify(target)});`);
      }
    } else if (step.action === 'type') {
      const target =
        typeof p.selector === 'string' && p.selector.trim()
          ? p.selector.trim()
          : typeof p.ref === 'string' && p.ref.trim()
            ? `@${p.ref.replace(/^@/, '')}`
            : null;
      const text = typeof p.text === 'string' ? p.text : '';
      if (target) {
        const looksSensitive = /password|secret|token|key/i.test(target);
        if (looksSensitive) {
          const varName = 'secretInput';
          if (!variables.includes(varName)) variables.push(varName);
          lines.push(
            `await page.fill(${JSON.stringify(target)}, String(vars.${varName} ?? ""), { pressEnter: ${Boolean(p.pressEnter)} });`
          );
        } else {
          lines.push(
            `await page.fill(${JSON.stringify(target)}, ${JSON.stringify(text)}, { pressEnter: ${Boolean(p.pressEnter)} });`
          );
        }
      }
    } else if (step.action === 'select') {
      const target =
        typeof p.selector === 'string' && p.selector.trim()
          ? p.selector.trim()
          : typeof p.ref === 'string' && p.ref.trim()
            ? `@${p.ref.replace(/^@/, '')}`
            : null;
      if (target) {
        const opt = {
          ...(typeof p.value === 'string' ? { value: p.value } : {}),
          ...(typeof p.label === 'string' ? { label: p.label } : {}),
          ...(typeof p.index === 'number' ? { index: p.index } : {})
        };
        lines.push(`await page.select(${JSON.stringify(target)}, ${JSON.stringify(opt)});`);
      }
    } else if (step.action === 'wait') {
      if (typeof p.url === 'string' && p.url.trim()) {
        lines.push(`await page.waitForURL(${JSON.stringify(p.url.trim())});`);
      } else if (typeof p.selector === 'string' && p.selector.trim()) {
        lines.push(
          `await page.waitForSelector(${JSON.stringify(p.selector.trim())}, { state: ${JSON.stringify(p.state === 'hidden' ? 'hidden' : 'visible')} });`
        );
      } else if (typeof p.text === 'string' && p.text.trim()) {
        lines.push(`await page.waitForText(${JSON.stringify(p.text.trim())});`);
      } else if (typeof p.networkIdleMs === 'number' && p.networkIdleMs > 0) {
        lines.push(`await page.waitForNetworkIdle(${p.networkIdleMs});`);
      }
    } else if (step.action === 'press_key' && typeof p.key === 'string') {
      lines.push(
        `await page.press(${JSON.stringify(p.key)}, ${JSON.stringify(Array.isArray(p.modifiers) ? p.modifiers : [])});`
      );
    }
  }

  lines.push('const snap = await page.snapshot({ scope: "viewport" });');
  lines.push('return { url: snap.url, title: snap.title, elementCount: snap.elementCount };');

  return {
    code: lines.join('\n'),
    variables
  };
}

export class BrowserRecipeStore {
  private readonly globalDir: string;

  constructor(dataDir: string) {
    this.globalDir = path.join(dataDir, 'browser-recipes');
  }

  private resolveTargetDir(worktreePath?: string | null): string {
    if (worktreePath && worktreePath.trim() && fs.existsSync(worktreePath.trim())) {
      return path.join(worktreePath.trim(), '.phasor', 'browser-recipes');
    }
    return this.globalDir;
  }

  private scanDir(dir: string): BrowserRecipeSummary[] {
    if (!fs.existsSync(dir)) return [];
    const results: BrowserRecipeSummary[] = [];
    for (const entry of fs.readdirSync(dir)) {
      if (!entry.endsWith('.mjs')) continue;
      const fullPath = path.join(dir, entry);
      try {
        const stat = fs.statSync(fullPath);
        if (!stat.isFile()) continue;
        const source = fs.readFileSync(fullPath, 'utf8');
        const meta = parseRecipeHeader(source);
        results.push({
          name: entry.replace(/\.mjs$/i, ''),
          description: meta.description,
          filePath: fullPath,
          variables: meta.variables,
          createdAt: stat.birthtime.toISOString(),
          updatedAt: stat.mtime.toISOString()
        });
      } catch {
        // Ignore unreadable files
      }
    }
    return results;
  }

  listRecipes(worktreePath?: string | null): BrowserRecipeSummary[] {
    const byName = new Map<string, BrowserRecipeSummary>();
    for (const r of this.scanDir(this.globalDir)) {
      byName.set(r.name, r);
    }
    if (worktreePath && worktreePath.trim()) {
      for (const r of this.scanDir(this.resolveTargetDir(worktreePath))) {
        byName.set(r.name, r);
      }
    }
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  }

  saveRecipe(params: {
    name: string;
    description?: string;
    code: string;
    variables?: string[];
    worktreePath?: string | null;
  }): BrowserRecipeSummary {
    const slug = sanitizeRecipeName(params.name);
    const dir = this.resolveTargetDir(params.worktreePath);
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, `${slug}.mjs`);

    const varsList = Array.from(
      new Set((params.variables ?? []).map((v) => v.trim()).filter(Boolean))
    );
    const headerLines = [
      '/**',
      ` * Phasor Browser Recipe: ${slug}`,
      ...(params.description?.trim() ? [` * @description ${params.description.trim()}`] : []),
      ...(varsList.length > 0 ? [` * @vars ${varsList.join(', ')}`] : []),
      ' */'
    ];
    const hasHeader = /^\s*\/\*\*[\s\S]*?\*\//.test(params.code);
    const content = hasHeader ? params.code : `${headerLines.join('\n')}\n\n${params.code.trim()}\n`;

    fs.writeFileSync(filePath, content, 'utf8');
    const stat = fs.statSync(filePath);
    const parsed = parseRecipeHeader(content);
    return {
      name: slug,
      description: params.description?.trim() || parsed.description,
      filePath,
      variables: parsed.variables.length > 0 ? parsed.variables : varsList,
      createdAt: stat.birthtime.toISOString(),
      updatedAt: stat.mtime.toISOString()
    };
  }

  readRecipe(name: string, worktreePath?: string | null): { summary: BrowserRecipeSummary; code: string } {
    const slug = sanitizeRecipeName(name);
    const candidates = [
      ...(worktreePath ? [path.join(this.resolveTargetDir(worktreePath), `${slug}.mjs`)] : []),
      path.join(this.globalDir, `${slug}.mjs`)
    ];
    for (const filePath of candidates) {
      if (fs.existsSync(filePath)) {
        const code = fs.readFileSync(filePath, 'utf8');
        const stat = fs.statSync(filePath);
        const parsed = parseRecipeHeader(code);
        return {
          summary: {
            name: slug,
            description: parsed.description,
            filePath,
            variables: parsed.variables,
            createdAt: stat.birthtime.toISOString(),
            updatedAt: stat.mtime.toISOString()
          },
          code
        };
      }
    }
    throw new Error(`BROWSER_RECIPE_NOT_FOUND: Recipe "${slug}" does not exist.`);
  }
}
