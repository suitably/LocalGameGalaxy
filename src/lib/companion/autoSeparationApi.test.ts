import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { autoSeparationApi } from './autoSeparationApi';

const fetchMock = vi.fn(async () => new Response(JSON.stringify({ count: 7 })));

/** Method, path and body of the one request that was sent. */
function sent() {
  expect(fetchMock).toHaveBeenCalledOnce();
  const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit | undefined];
  return {
    method: init?.method ?? 'GET',
    path: new URL(url, 'http://localhost').pathname,
    body: init?.body ? JSON.parse(String(init.body)) : undefined,
  };
}

describe('autoSeparationApi', () => {
  beforeEach(() => {
    fetchMock.mockClear();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads the status', async () => {
    await autoSeparationApi.status();
    expect(sent()).toEqual({ method: 'GET', path: '/api/share/pull/auto', body: undefined });
  });

  it('answers the backlog as a number', async () => {
    await expect(autoSeparationApi.backlog()).resolves.toBe(7);
    expect(sent().path).toBe('/api/share/pull/auto/backlog');
  });

  it('sends only the changed settings', async () => {
    await autoSeparationApi.configure({ paused: true });
    expect(sent()).toEqual({
      method: 'PUT',
      path: '/api/share/pull/auto',
      body: { paused: true },
    });
  });

  it('sends the play queue in its order', async () => {
    await autoSeparationApi.prioritize(['b', 'a']);
    expect(sent()).toEqual({
      method: 'PUT',
      path: '/api/share/pull/auto/priority',
      body: { songIds: ['b', 'a'] },
    });
  });

  it.each([
    ['remove', 'DELETE', '/api/share/pull/auto/items/a%2Fb%20c'],
    ['retry', 'POST', '/api/share/pull/auto/items/a%2Fb%20c/retry'],
  ] as const)('%s names the song in the path, escaped', async (call, method, path) => {
    await autoSeparationApi[call]('a/b c');
    expect(sent()).toMatchObject({ method, path });
  });
});
