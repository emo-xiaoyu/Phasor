import { AdoptArenaWinnerInputSchema, CreateArenaInputSchema } from '@phasor/protocol';
import type { Hono } from 'hono';
import type { ArenaManager } from '../services/arena.js';

export function registerArenaRoutes(app: Hono, arenaManager: ArenaManager): void {
  app.get('/api/arenas', async (c) => {
    const arenas = await arenaManager.listArenas();
    return c.json({ arenas });
  });

  app.post('/api/arenas', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const parsed = CreateArenaInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const arena = arenaManager.createArena(parsed.data);
      return c.json(arena, 201);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.get('/api/arenas/:id', async (c) => {
    const includeDiff = c.req.query('diff') !== '0';
    const arena = await arenaManager.getArena(c.req.param('id'), includeDiff);
    if (!arena) return c.json({ error: 'Arena not found' }, 404);
    return c.json(arena);
  });

  app.post('/api/arenas/:id/test', async (c) => {
    const arenaId = c.req.param('id');
    let taskId: string | undefined;
    try {
      const body = (await c.req.json()) as { taskId?: string };
      if (typeof body.taskId === 'string' && body.taskId.trim()) {
        taskId = body.taskId.trim();
      }
    } catch {
      // Optional body
    }

    const existing = await arenaManager.getArena(arenaId, false);
    if (!existing) return c.json({ error: 'Arena not found' }, 404);
    if (!existing.testCommand) {
      return c.json({ error: 'No verification test command configured for this arena.' }, 400);
    }

    const targets = taskId
      ? existing.contestants.filter((item) => item.taskId === taskId)
      : existing.contestants.filter((item) => item.status !== 'discarded');

    if (targets.length === 0) {
      return c.json({ error: 'No matching contestant found.' }, 404);
    }

    await Promise.all(
      targets.map((item) => arenaManager.executeContestantTest(arenaId, item.taskId))
    );
    const updated = await arenaManager.getArena(arenaId, true);
    return c.json(updated);
  });

  app.post('/api/arenas/:id/adopt', async (c) => {
    let rawBody: unknown;
    try {
      rawBody = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON body' }, 400);
    }
    const parsed = AdoptArenaWinnerInputSchema.safeParse(rawBody);
    if (!parsed.success) {
      return c.json({ error: parsed.error.flatten() }, 400);
    }
    try {
      const result = await arenaManager.adoptWinner(c.req.param('id'), parsed.data);
      return c.json(result);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : String(err) }, 400);
    }
  });

  app.delete('/api/arenas/:id', async (c) => {
    const removed = await arenaManager.deleteArena(c.req.param('id'));
    if (!removed) return c.json({ error: 'Arena not found' }, 404);
    return c.json({ ok: true });
  });
}
