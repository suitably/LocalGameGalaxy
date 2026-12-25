import { afterEach, describe, expect, it, vi } from 'vitest';
import { handleTurn } from '../../../cloudflare/turn';

const env = { TURN_KEY_ID: 'kid', TURN_KEY_API_TOKEN: 'tok' };
const get = () => new Request('https://nexumia.de/api/turn');
const upstream = {
  iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478'] },
    { urls: ['turn:turn.cloudflare.com:3478?transport=udp'], username: 'u', credential: 'c' },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('GET /api/turn', () => {
  it('asks Cloudflare for credentials and returns only entries with credentials', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(upstream), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const before = Date.now();
    const res = await handleTurn(get(), env);
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const body = (await res.json()) as { iceServers: unknown[]; expiresAt: number };
    expect(body.iceServers).toEqual([upstream.iceServers[1]]);
    expect(body.expiresAt).toBeGreaterThanOrEqual(before + 4 * 3_600_000);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(
      'https://rtc.live.cloudflare.com/v1/turn/keys/kid/credentials/generate-ice-servers',
    );
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"ttl":14400}');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer tok' });
  });

  it('limits the requests of one client (#1778)', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(upstream), { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    const limit = vi.fn(async ({ key }: { key: string }) => ({ success: key !== '203.0.113.7' }));
    const from = (address: string) =>
      handleTurn(
        new Request('https://nexumia.de/api/turn', { headers: { 'CF-Connecting-IP': address } }),
        { ...env, TURN_RATE_LIMITER: { limit } },
      );
    expect((await from('203.0.113.7')).status).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await from('203.0.113.8')).status).toBe(200);
    // one IPv6 connection counts once, whichever address of its /64 it uses
    await from('2001:db8:1:2:aaaa::1');
    await from('2001:db8:1:2:bbbb:0:0:2');
    await from('2001:db8::1');
    const keys = limit.mock.calls.map(([options]) => options.key);
    expect(keys.slice(2)).toEqual(['2001:db8:1:2', '2001:db8:1:2', '2001:db8:0:0']);
  });

  it('answers 503 without secrets and does not call upstream', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await handleTurn(get(), {})).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('answers 502 when upstream fails or is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('no', { status: 401 })),
    );
    expect((await handleTurn(get(), env)).status).toBe(502);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const down = new Error('down');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(down));
    expect((await handleTurn(get(), env)).status).toBe(502);
    expect(log.mock.calls).toEqual([['[turn]', down]]);
  });

  it('rejects other methods and answers preflight', async () => {
    expect((await handleTurn(new Request(get(), { method: 'POST' }), env)).status).toBe(405);
    expect((await handleTurn(new Request(get(), { method: 'OPTIONS' }), env)).status).toBe(204);
  });
});
