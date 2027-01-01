import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildSharedWorkspaceBrief } from '../index.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('buildSharedWorkspaceBrief', () => {
  it('summarizes monorepo stack, scripts, workspace modules, and git state while skipping heavy build/vendor dirs', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-ws-brief-'));
    tempDirs.push(root);

    fs.writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({
        name: 'demo-workbench',
        packageManager: 'pnpm@10.0.0',
        scripts: { build: 'pnpm -r build', test: 'vitest run', lint: 'biome lint' }
      }),
      'utf8'
    );
    fs.writeFileSync(path.join(root, 'tsconfig.json'), '{}', 'utf8');
    fs.writeFileSync(path.join(root, 'AGENTS.md'), '# Guide\n', 'utf8');
    fs.mkdirSync(path.join(root, 'packages', 'core'), { recursive: true });
    fs.mkdirSync(path.join(root, 'apps', 'daemon'), { recursive: true });
    fs.mkdirSync(path.join(root, 'node_modules', 'some-pkg'), { recursive: true });
    fs.mkdirSync(path.join(root, 'dist'), { recursive: true });

    execFileSync('git', ['init', '-b', 'main'], { cwd: root, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.email', 'test@phasor.local'], { cwd: root, stdio: 'pipe' });
    execFileSync('git', ['config', 'user.name', 'Phasor Test'], { cwd: root, stdio: 'pipe' });
    execFileSync('git', ['add', '-A'], { cwd: root, stdio: 'pipe' });
    execFileSync('git', ['commit', '-m', 'feat: bootstrap monorepo'], { cwd: root, stdio: 'pipe' });

    fs.writeFileSync(path.join(root, 'AGENTS.md'), '# Updated Guide\n', 'utf8');

    const brief = buildSharedWorkspaceBrief(root);
    expect(brief).not.toBeNull();
    expect(brief).toContain('[Phasor Shared Workspace Brief]');
    expect(brief).toContain('demo-workbench (pnpm)');
    expect(brief).toContain('TypeScript');
    expect(brief).toContain('Scripts: build, test, lint');
    expect(brief).toContain('packages/core');
    expect(brief).toContain('apps/daemon');
    expect(brief).not.toContain('node_modules');
    expect(brief).not.toContain('dist/');
    expect(brief).toContain('branch `main`');
    expect(brief).toContain('AGENTS.md');
    expect(brief).toContain('feat: bootstrap monorepo');
  });
});
