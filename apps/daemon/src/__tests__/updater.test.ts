import { describe, expect, it } from 'vitest';
import { compareSemver } from '../services/updater.js';

describe('semver updater comparator', () => {
  it('compares semantic versions accurately with optional v prefix and prerelease suffix', () => {
    expect(compareSemver('0.4.0', '0.4.0')).toBe(0);
    expect(compareSemver('v0.5.0', '0.4.0')).toBe(1);
    expect(compareSemver('0.4.1', '0.4.0')).toBe(1);
    expect(compareSemver('1.0.0', '0.9.9')).toBe(1);
    expect(compareSemver('0.3.9', '0.4.0')).toBe(-1);
    expect(compareSemver('v0.4.0-beta.1', '0.4.0')).toBe(0);
  });
});
