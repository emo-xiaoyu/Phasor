import { describe, expect, it } from 'vitest';
import { parseCodexResetCredits, redeemOfficialQuotaResetCard } from '../discovery.js';

describe('official quota reset cards', () => {
  it('parses empty codex reset credits payload', () => {
    const info = parseCodexResetCredits({ availableCount: 0, credits: [] });
    expect(info.supported).toBe(true);
    expect(info.availableCount).toBe(0);
    expect(info.canRedeemNow).toBe(false);
    expect(info.nextExpiresAt).toBeNull();
    expect(info.mode).toBe('direct_rpc');
    expect(info.manageUrl).toBe('https://chatgpt.com/codex/settings/usage');
  });

  it('parses available codex reset credits and picks earliest expiration', () => {
    const info = parseCodexResetCredits({
      availableCount: 2,
      credits: [
        { id: 'c2', expiresAt: 1_900_000_000_000 },
        { id: 'c1', expiresAt: 1_800_000_000 }
      ]
    });
    expect(info.supported).toBe(true);
    expect(info.availableCount).toBe(2);
    expect(info.canRedeemNow).toBe(true);
    expect(info.nextExpiresAt).toBe(1_800_000_000);
  });

  it('returns web console fallback for agents without direct reset API', async () => {
    const res = await redeemOfficialQuotaResetCard('antigravity');
    expect(res.ok).toBe(false);
    expect(res.requiresWebConsole).toBe(true);
    expect(res.manageUrl).toBe('https://one.google.com/ai');
  });
});
