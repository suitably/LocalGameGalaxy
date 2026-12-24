import { describe, expect, it, vi } from 'vitest';
import { probeServer } from './serverProbe';

/** Answers by path; everything else is a 404. */
const server = (answers: Record<string, () => Response>) =>
  vi.fn(async (input: RequestInfo | URL) => {
    const answer = answers[new URL(String(input)).pathname];
    return answer ? answer() : new Response('{}', { status: 404 });
  });
const json = (value: unknown) => () => new Response(JSON.stringify(value));

describe('probeServer', () => {
  it('counts the songs and sends the token', async () => {
    const fetchImpl = server({ '/api/status': json({ count: 214 }) });
    expect(await probeServer('http://nas:3000/', 'key', fetchImpl)).toEqual({
      status: 'connected',
      songs: 214,
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://nas:3000/api/status',
      expect.objectContaining({ headers: { Authorization: 'Bearer key' } }),
    );
  });

  it('accepts a server without the Melodiq plugin', async () => {
    const tabletop = server({ '/api/tabletop/status': json({ gameCount: 3 }) });
    expect(await probeServer('http://nas', '', tabletop)).toEqual({
      status: 'connected',
      songs: null,
    });
    const relayOnly = server({ '/health': json({ status: 'ok' }) });
    expect(await probeServer('http://nas', '', relayOnly)).toEqual({
      status: 'connected',
      songs: null,
    });
  });

  it('checks the token on a server without Melodiq and Tabletop', async () => {
    const drawpotOnly = (code: number) =>
      server({
        '/api/room-listener': () => new Response('{}', { status: code }),
        '/health': json({ status: 'ok' }),
      });
    const probe = (code: number) => probeServer('http://nas', 'key', drawpotOnly(code));
    expect(await probe(401)).toEqual({ status: 'unauthorized' });
    expect(await probe(200)).toEqual({ status: 'connected', songs: null });
    // A key without management rights is still a valid key.
    expect(await probe(403)).toEqual({ status: 'connected', songs: null });
  });

  it('tells a wrong token from other errors', async () => {
    const status = (code: number) =>
      server({ '/api/status': () => new Response('{}', { status: code }) });
    expect(await probeServer('http://nas', 'x', status(401))).toEqual({ status: 'unauthorized' });
    expect(await probeServer('http://nas', 'x', status(500))).toEqual({
      status: 'error',
      code: 500,
    });
    expect(await probeServer('http://nas', 'x', server({}))).toEqual({
      status: 'error',
      code: 404,
    });
  });

  it('does not take a web page for a server', async () => {
    const page = server({ '/api/status': () => new Response('<!doctype html>') });
    expect(await probeServer('http://router', '', page)).toEqual({ status: 'unreachable' });
  });

  it('reports a server that does not answer', async () => {
    const offline = async () => {
      throw new TypeError('Failed to fetch');
    };
    expect(await probeServer('http://nas', '', offline)).toEqual({ status: 'unreachable' });
  });
});
