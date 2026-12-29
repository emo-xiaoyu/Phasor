import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cliSelfOpensBrowser,
  ensureInteractiveTtyShim,
  getAgentLifecycleMeta,
  pickAuthLoginUrl,
  wrapNodeTargetWithTtyShim
} from '../lifecycle.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phasor-pi-login-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Pi OAuth login driver & URL picker', () => {
  it('exposes real Pi OAuth providers without legacy omp-only provider IDs', () => {
    const piMeta = getAgentLifecycleMeta('pi');
    const piIds = piMeta.oauthProviders.map((p) => p.id);
    expect(piIds).toContain('google-ai-ultra');
    expect(piIds).toContain('openai-codex');
    expect(piIds).toContain('anthropic');
    expect(piIds).toContain('github-copilot');
    expect(piIds).toContain('kimi-coding');
    expect(piIds).not.toContain('google-gemini-cli');
    expect(piIds).not.toContain('google-antigravity');

    const ompMeta = getAgentLifecycleMeta('omp');
    const ompIds = ompMeta.oauthProviders.map((p) => p.id);
    expect(ompIds).toContain('google-gemini-cli');
    expect(ompIds).toContain('google-antigravity');
  });

  it('picks real OAuth login URLs and ignores localhost callbacks and terms/privacy links', () => {
    expect(
      pickAuthLoginUrl([
        'http://127.0.0.1:53509/oauth2callback',
        'https://accounts.google.com/o/oauth2/v2/auth?client_id=abc&redirect_uri=http%3A%2F%2F127.0.0.1%3A53509%2Foauth2callback'
      ])
    ).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth?client_id=abc&redirect_uri=http%3A%2F%2F127.0.0.1%3A53509%2Foauth2callback'
    );

    expect(pickAuthLoginUrl(['https://ai.google.dev/gemini-api/terms#unpaid-services'])).toBeNull();
    expect(pickAuthLoginUrl(['https://example.com/privacy'])).toBeNull();
    expect(pickAuthLoginUrl(['http://localhost:8080/callback'])).toBeNull();
  });

  it('wraps Node targets with the interactive TTY shim so piped Pi login sees isTTY=true', () => {
    const tmp = makeTempDir();
    const shimPath = ensureInteractiveTtyShim(tmp);
    expect(fs.existsSync(shimPath)).toBe(true);

    const probeScript = path.join(tmp, 'probe-tty.mjs');
    fs.writeFileSync(
      probeScript,
      `if (process.stdin.isTTY !== true || process.stdout.isTTY !== true || typeof process.stdin.setRawMode !== 'function') {
        console.error('NOT_TTY');
        process.exit(1);
      }
      console.log('TTY_OK');
      `,
      'utf8'
    );

    const wrapped = wrapNodeTargetWithTtyShim(
      { command: process.execPath, args: [probeScript], shell: false },
      shimPath
    );
    expect(wrapped.args.slice(0, 2)).toEqual(['-r', shimPath]);

    const out = execFileSync(wrapped.command, wrapped.args, {
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'pipe']
    });
    expect(out.trim()).toBe('TTY_OK');
  });

  it('wraps POSIX #!/usr/bin/env node scripts with node -r shim and leaves non-node binaries untouched', () => {
    const tmp = makeTempDir();
    const shimPath = ensureInteractiveTtyShim(tmp);

    const nodeBin = path.join(tmp, 'pi');
    fs.writeFileSync(nodeBin, '#!/usr/bin/env node\nconsole.log("ok");\n', 'utf8');
    const wrappedNode = wrapNodeTargetWithTtyShim(
      { command: nodeBin, args: ['auth', 'login', 'google-ai-ultra'], shell: false },
      shimPath,
      process.execPath
    );
    expect(wrappedNode.command).toBe(process.execPath);
    expect(wrappedNode.args[0]).toBe('-r');
    expect(wrappedNode.args[1]).toBe(shimPath);
    expect(wrappedNode.args.slice(-3)).toEqual(['auth', 'login', 'google-ai-ultra']);

    const nativeBin = path.join(tmp, 'native-cli');
    fs.writeFileSync(nativeBin, '\x7fELFnative-binary', 'utf8');
    const untouched = wrapNodeTargetWithTtyShim(
      { command: nativeBin, args: ['login'], shell: false },
      shimPath,
      process.execPath
    );
    expect(untouched.command).toBe(nativeBin);
    expect(untouched.args).toEqual(['login']);
  });

  it('identifies CLIs that self-launch the system browser to prevent duplicate login tabs', () => {
    expect(cliSelfOpensBrowser('pi', 'browser_oauth')).toBe(true);
    expect(cliSelfOpensBrowser('omp', 'browser_oauth')).toBe(true);
    expect(cliSelfOpensBrowser('opencode', 'browser_oauth')).toBe(true);
    expect(cliSelfOpensBrowser('antigravity', 'browser_oauth')).toBe(true);

    // Device code / headless modes do not open a browser directly, so Phasor should open once
    expect(cliSelfOpensBrowser('pi', 'device_auth')).toBe(false);
    expect(cliSelfOpensBrowser('opencode', 'device_auth', 'chatgpt-headless')).toBe(false);
    expect(cliSelfOpensBrowser('opencode', 'browser_oauth', 'chatgpt-headless')).toBe(false);

    // Pure HTTP web OAuth flows always need Phasor to open the browser once
    expect(cliSelfOpensBrowser('codebuddy', 'browser_oauth')).toBe(false);
    expect(cliSelfOpensBrowser('workbuddy', 'browser_oauth')).toBe(false);
  });
});
