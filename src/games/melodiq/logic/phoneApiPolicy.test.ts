import { describe, expect, it } from 'vitest';
import type { ClientRole } from '../types';
import { phoneApiRequest } from './phoneApiPolicy';

const pathFor = (role: ClientRole, path: unknown, options?: unknown) =>
  phoneApiRequest(role, path, options)?.path ?? null;

const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) });
const LIBRARY = '/api/melodiq/library';

describe('phoneApiRequest', () => {
  it.each([
    ['/api/songs', undefined],
    ['/api/songs?all=1', undefined],
    ['/api/songs/abc', undefined],
    [`${LIBRARY}/favorites`, undefined],
    [`${LIBRARY}/favorites/a%2Fb`, { method: 'PUT' }],
    [`${LIBRARY}/playlists/p/songs`, post({ songs: ['a'] })],
    ['/api/usdb/search?q=a%20b', undefined],
    ['/api/usdb/jobs', undefined],
    ['/api/separator/jobs', undefined],
  ])('passes %s for every phone', (path, options) => {
    expect(pathFor('guest', path, options)).toBe(path);
  });

  it.each([
    ['/api/config/apikeys', undefined],
    ['/api/config/usdb-credentials', undefined],
    ['/api/config/directories', { method: 'POST' }],
    ['/api/pair/code', { method: 'POST' }],
    ['/api/browse?path=/', undefined],
    ['/api/auth/me', undefined],
    ['/api/songs/refresh', { method: 'POST' }],
    ['/api/songs/a/txt', { method: 'PUT' }],
    [`${LIBRARY}/playlists/p`, { method: 'DELETE' }],
    ['/api/usdb/jobs', { method: 'DELETE' }],
    ['/api/songs', { method: 'PATCH' }],
    // no route, but close to one
    ['', undefined],
    [undefined, undefined],
    [{ toString: (): string => '/api/songs' }, undefined],
    ['api/songs', undefined],
    ['.evil.example/api/songs', undefined],
    ['@evil.example/api/songs', undefined],
    ['//evil.example/api/songs', undefined],
    ['/api//songs', undefined],
    ['/api/songs#x', undefined],
    ['/api/songs/../config/apikeys', { method: 'DELETE' }],
    ['/api/songs/..', undefined],
    ['/api/songs/%2e%2e', { method: 'DELETE' }],
    [`${LIBRARY}/playlists/../songs`, { method: 'POST' }],
  ])('refuses %s even for an admin phone', (path, options) => {
    expect(pathFor('admin', path, options)).toBeNull();
  });

  it('tells a request for the cover from one for the song (#1735)', () => {
    const cover = phoneApiRequest('guest', '/api/songs/A%2Fb.txt?cover=1', undefined);
    expect(cover).toMatchObject({ songId: 'A/b.txt', coverOnly: true });
    expect(phoneApiRequest('guest', '/api/songs/abc', undefined)?.coverOnly).toBeUndefined();
    expect(phoneApiRequest('guest', '/api/songs/abc?txt=0', undefined)).toBeNull();
  });

  it('keeps an id in its own segment', () => {
    expect(pathFor('guest', '/api/songs/../config/apikeys')).toBe(
      '/api/songs/..%2Fconfig%2Fapikeys',
    );
    expect(pathFor('guest', '/api/songs/..\\config')).toBe('/api/songs/..%5Cconfig');
    expect(pathFor('guest', '/api/songs/100%')).toBe('/api/songs/100%25');
  });

  it('needs the role that sees the action in the phone UI', () => {
    const allowed = (path: string, options: unknown) =>
      (['admin', 'queue_manager', 'queue_contributor', 'guest'] as const).filter((role) =>
        pathFor(role, path, options),
      );
    const song = { usdbId: 1, artist: 'A', title: 'B', videoMode: 'stream' };
    expect(allowed('/api/songs/a', { method: 'DELETE' })).toEqual(['admin']);
    expect(allowed('/api/separator/job', post([{ songId: 'a', type: 'separate' }]))).toEqual([
      'admin',
    ]);
    expect(allowed('/api/youtube/search?q=x', undefined)).toEqual(['admin']);
    expect(allowed('/api/usdb/download', post(song))).toEqual(['admin', 'queue_manager']);
    expect(allowed('/api/usdb/download', post([{ ...song, songId: 'a' }]))).toEqual(['admin']);
  });

  it('marks the downloads of a phone that may not manage songs as new songs only (#2233)', () => {
    const song = { usdbId: '1', artist: 'A', title: 'B', videoMode: 'stream' };
    const bodyFor = (role: ClientRole, body: unknown): unknown => {
      const request = phoneApiRequest(role, '/api/usdb/download', post(body));
      return request && JSON.parse(String(request.options.body));
    };
    const marked = { ...song, newSongsOnly: true };
    expect(bodyFor('queue_manager', song)).toEqual([marked]);
    expect(bodyFor('queue_manager', [song, song])).toEqual([marked, marked]);
    expect(bodyFor('admin', song)).toEqual(song);
    // the mark is the host's: a phone cannot send its own
    expect(bodyFor('queue_manager', { ...song, newSongsOnly: false })).toBeNull();
  });

  it('takes only method, text body and time limit from the options', () => {
    const options = {
      method: 'put',
      body: '{}',
      timeoutMs: 5,
      headers: { Authorization: 'x' },
      redirect: 'follow',
    };
    expect(phoneApiRequest('guest', `${LIBRARY}/favorites`, options)?.options).toEqual({
      method: 'PUT',
      body: '{}',
      timeoutMs: 5,
    });
  });
});
