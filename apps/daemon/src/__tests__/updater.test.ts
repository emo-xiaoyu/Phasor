import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compareSemver, resolveCurrentVersion } from '../services/updater.js';

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('semver updater comparator & packaged desktop version resolution', () => {
  it('compares semantic versions accurately with optional v prefix and prerelease suffix', () => {
    expect(compareSemver('0.4.0', '0.4.0')).toBe(0);
    expect(compareSemver('4.1.0', '4.1.0')).toBe(0);
    expect(compareSemver('v4.2.0', '4.1.0')).toBe(1);
    expect(compareSemver('0.4.1', '0.4.0')).toBe(1);
    expect(compareSemver('1.0.0', '0.9.9')).toBe(1);
    expect(compareSemver('0.3.9', '0.4.0')).toBe(-1);
    expect(compareSemver('v0.4.0-beta.1', '0.4.0')).toBe(0);
  });

  it('resolves packaged app version from env, bundled version, or resources manifest without falling back to 0.2.1', () => {
    expect(
      resolveCurrentVersion({
        envVersion: 'v4.2.0',
        bundledVersion: '4.1.0',
        candidatePaths: []
      })
    ).toBe('4.2.0');

    expect(
      resolveCurrentVersion({
        envVersion: '',
        bundledVersion: '4.2.0',
        candidatePaths: []
      })
    ).toBe('4.2.0');

    const fakeResources = makeTempDir('phasor-pkg-ver-');
    const asarDir = path.join(fakeResources, 'app.asar');
    fs.mkdirSync(asarDir, { recursive: true });
    const manifestPath = path.join(asarDir, 'package.json');
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({ name: '@phasor/desktop', version: '4.2.0' }),
      'utf8'
    );

    expect(
      resolveCurrentVersion({
        envVersion: '',
        bundledVersion: '',
        candidatePaths: [path.join(fakeResources, 'missing.json'), manifestPath]
      })
    ).toBe('4.2.0');

    const fallback = resolveCurrentVersion({
      envVersion: '',
      bundledVersion: '',
      candidatePaths: []
    });
    expect(fallback).not.toBe('0.2.1');
    expect(compareSemver(fallback, '4.1.0')).toBeGreaterThanOrEqual(0);
  });
});
