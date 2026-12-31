import { describe, expect, it, vi } from 'vitest';
import {
  DrawPotObject,
  handleDrawPot,
  type DrawPotEnv,
  type DrawPotNamespace,
} from '../../../../../cloudflare/drawPot/routes';

const P1 = 'participant-1';

function fakeNamespace(): DrawPotNamespace {
  const objects = new Map<string, DrawPotObject>();
  return {
    idFromName: (name) => name,
    get: (id) => {
      const key = id as string;
      if (!objects.has(key)) {
        const data = new Map<string, unknown>();
        const storage = {
          get: async <T>(k: string) => data.get(k) as T | undefined,
          put: async <T>(k: string, v: T) => void data.set(k, structuredClone(v)),
          deleteAll: async () => data.clear(),
          setAlarm: async () => undefined,
          deleteAlarm: async () => undefined,
        };
        objects.set(key, new DrawPotObject({ storage }));
      }
      return objects.get(key) as DrawPotObject;
    },
  };
}

describe('handleDrawPot (HTTP)', () => {
  const base = 'https://games.nexumia.de/api/drawpot';

  it('answers 503 without the Durable Object binding', async () => {
    const res = await handleDrawPot(new Request(base, { method: 'POST', body: '{}' }), {});
    expect(res.status).toBe(503);
  });

  it('creates a pot, draws from it and checks the admin key', async () => {
    const env = { DRAW_POTS: fakeNamespace() };
    const created = await handleDrawPot(
      new Request(base, {
        method: 'POST',
        body: JSON.stringify({ title: 'Teams', entries: ['Rot', 'Blau'] }),
      }),
      env,
    );
    expect(created.status).toBe(201);
    expect(created.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const { id, adminKey } = (await created.json()) as { id: string; adminKey: string };

    const drawn = await handleDrawPot(
      new Request(`${base}/${id}/draw`, {
        method: 'POST',
        body: JSON.stringify({ participantId: P1 }),
      }),
      env,
    );
    expect(drawn.status).toBe(200);
    expect(await drawn.json()).toMatchObject({ pot: { remainingCount: 1, drawsLeft: 0 } });

    const forbidden = await handleDrawPot(new Request(`${base}/${id}/admin`), env);
    expect(forbidden.status).toBe(403);
    const admin = await handleDrawPot(
      new Request(`${base}/${id}/admin`, { headers: { 'X-Admin-Key': adminKey } }),
      env,
    );
    const adminBody = (await admin.json()) as { drawCount: number; entries: { taken: boolean }[] };
    expect(adminBody.drawCount).toBe(1);
    // the results of this pot are secret: the host sees the entries, not which one is gone (#2191)
    expect(adminBody.entries).toHaveLength(2);
    expect(adminBody.entries.filter((e) => e.taken)).toHaveLength(0);

    const del = await handleDrawPot(
      new Request(`${base}/${id}`, { method: 'DELETE', headers: { 'X-Admin-Key': adminKey } }),
      env,
    );
    expect(del.status).toBe(200);
    expect((await handleDrawPot(new Request(`${base}/${id}`), env)).status).toBe(404);
  });

  it('rejects invalid participant ids and pot ids', async () => {
    const env = { DRAW_POTS: fakeNamespace() };
    const bad = await handleDrawPot(
      new Request(`${base}/abcdef/draw`, {
        method: 'POST',
        body: JSON.stringify({ participantId: 'x' }),
      }),
      env,
    );
    expect(bad.status).toBe(400);
    expect((await handleDrawPot(new Request(`${base}/a!b`), env)).status).toBe(404);
  });

  describe('limit for new pots (#2197)', () => {
    const create = (env: DrawPotEnv, address: string, url = base) =>
      handleDrawPot(
        new Request(url, {
          method: 'POST',
          headers: { 'CF-Connecting-IP': address },
          body: JSON.stringify({ title: 'Teams', entries: ['Rot', 'Blau'] }),
        }),
        env,
      );

    /** Counts per key like the binding, without its time window. */
    function fakeLimiter(max: number) {
      const counts = new Map<string, number>();
      return vi.fn(async ({ key }: { key: string }) => {
        const count = (counts.get(key) ?? 0) + 1;
        counts.set(key, count);
        return { success: count <= max };
      });
    }

    it('answers 429 and stores nothing once an address has used up its limit', async () => {
      const DRAW_POTS = fakeNamespace();
      const stored = vi.spyOn(DRAW_POTS, 'get');
      const env = { DRAW_POTS, DRAWPOT_RATE_LIMITER: { limit: fakeLimiter(2) } };
      expect((await create(env, '203.0.113.7')).status).toBe(201);
      expect((await create(env, '203.0.113.7')).status).toBe(201);
      const refused = await create(env, '203.0.113.7');
      expect(refused.status).toBe(429);
      // the code the app shows as "try again later", readable for the Android app (CORS)
      expect(await refused.json()).toEqual({ error: 'unavailable' });
      expect(refused.headers.get('Access-Control-Allow-Origin')).toBe('*');
      // every spelling of the path that creates a pot counts
      expect((await create(env, '203.0.113.7', `${base}/`)).status).toBe(429);
      expect((await create(env, '203.0.113.7', `${base}//`)).status).toBe(429);
      expect(stored).toHaveBeenCalledTimes(2);
      expect((await create(env, '203.0.113.8')).status).toBe(201);
    });

    it('counts one IPv6 connection once', async () => {
      const limit = fakeLimiter(1);
      const env = { DRAW_POTS: fakeNamespace(), DRAWPOT_RATE_LIMITER: { limit } };
      expect((await create(env, '2001:db8:1:2:aaaa::1')).status).toBe(201);
      expect((await create(env, '2001:db8:1:2:bbbb::2')).status).toBe(429);
    });

    it('does not limit viewing, drawing and host actions', async () => {
      const limit = fakeLimiter(1);
      const env = { DRAW_POTS: fakeNamespace(), DRAWPOT_RATE_LIMITER: { limit } };
      const { id, adminKey } = (await (await create(env, '203.0.113.7')).json()) as {
        id: string;
        adminKey: string;
      };
      const send = (path: string, init: RequestInit = {}) =>
        handleDrawPot(
          new Request(`${base}/${id}${path}`, {
            ...init,
            headers: { 'CF-Connecting-IP': '203.0.113.7', 'X-Admin-Key': adminKey },
          }),
          env,
        );
      const body = JSON.stringify({ participantId: P1 });
      expect((await send('')).status).toBe(200);
      expect((await send('/draw', { method: 'POST', body })).status).toBe(200);
      expect((await send('/admin')).status).toBe(200);
      expect((await send('', { method: 'DELETE' })).status).toBe(200);
      expect(limit).toHaveBeenCalledTimes(1);
    });

    it('has no limit in a deployment without the binding', async () => {
      const env = { DRAW_POTS: fakeNamespace() };
      for (let i = 0; i < 20; i++) expect((await create(env, '203.0.113.7')).status).toBe(201);
    });
  });
});
