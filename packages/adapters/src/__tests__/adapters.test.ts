import { describe, expect, it } from 'vitest';
import { getAdapter, listAdapters } from '../index.js';

describe('@phasor/adapters', () => {
  it('registers all expected adapters with valid metadata', () => {
    const adapters = listAdapters();
    const ids = adapters.map((a) => a.id);
    expect(ids).toContain('antigravity');
    expect(ids).toContain('claude');
    expect(ids).toContain('codex');
    expect(ids).toContain('simulator');

    for (const adapter of adapters) {
      expect(adapter.label.length).toBeGreaterThan(0);
      expect(typeof adapter.run).toBe('function');
    }
  });

  it('executes the builtin simulator adapter and emits normalized stream events', async () => {
    const sim = getAdapter('simulator');
    const events: string[] = [];
    const controller = new AbortController();

    await sim.run({
      cwd: process.cwd(),
      prompt: 'Quick smoke test',
      envOverrides: {},
      signal: controller.signal,
      emit: (evt) => {
        events.push(evt.type);
      }
    });

    expect(events.length).toBeGreaterThan(0);
    expect(events).toContain('message');
  });
});
