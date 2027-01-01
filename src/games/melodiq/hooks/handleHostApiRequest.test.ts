import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_REASON } from '../../../lib/companion/companionRequest';
import { createPhoneHostLink, type PhoneApiResponse } from '../../../lib/companion/phoneHostLink';
import { createCompanionLibraryStore } from '../../../modules/song-library';
import {
  createFavoritesServer,
  noAnswer,
} from '../../../modules/song-library/testing/favoritesServer';
import type { Song, SongMeta } from '../db';
import { PHONE_REQUEST_REFUSED } from '../logic/phoneApiPolicy';
import type { ClientRole } from '../types';
import { handleHostApiRequest } from './handleHostApiRequest';

const host = vi.hoisted(() => ({ hasServer: true }));
vi.mock('../../../lib/companion/companionSettings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  companionConnection: () => (host.hasServer ? { url: 'http://server', token: 'token' } : null),
  getHelperBaseUrl: () => 'http://server',
  getHelperToken: () => 'token',
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  host.hasServer = true;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** What a host from before #1340 sends for the same answer. */
const asOldHost = (answer: PhoneApiResponse): PhoneApiResponse =>
  answer.status === 200 ? answer : { ...answer, status: 500, error: answer.error ?? NO_REASON };

/** A phone's song library over the real link and the real host handler, on a test server. */
const openPhone = (oldHost: boolean) => {
  const list = { name: 'List', songs: ['a'], shared: false, mine: true, updatedAt: 1 };
  const server = Object.assign(createFavoritesServer(['a']), { playlists: [{ ...list, id: 'p' }] });
  vi.stubGlobal('fetch', server.fetch);
  const link = createPhoneHostLink();
  link.setConnected(true);
  link.setSender((message) => {
    let text = '';
    const sendToPeer = (_: string, data: unknown) => {
      const { chunk, index, total } = data as { chunk: string; index: number; total: number };
      text += chunk;
      if (index < total - 1) return true;
      const answer = JSON.parse(text) as PhoneApiResponse;
      link.deliverResponse(oldHost ? asOldHost(answer) : answer);
      return true;
    };
    void handleHostApiRequest({
      manager: { sendToPeer, bufferedAmount: () => 0 },
      peerId: 'phone',
      role: 'guest',
      // The data channel carries JSON only
      data: JSON.parse(JSON.stringify(message)) as typeof message,
      songs: [],
      getSongById: async () => undefined,
    });
  });
  const fetcher = <T>(path: string, init: RequestInit = {}) =>
    link.request(path, init) as Promise<T>;
  return { server, store: createCompanionLibraryStore(fetcher) };
};

const add = { type: 'add', songIds: ['d'] } as const;

describe.each([
  ['a current host', false],
  ['a host from before #1340', true],
])('the song library of a phone on %s', (_, oldHost) => {
  it('changes the lists of a server without the routes for one song', async () => {
    const { server, store } = openPhone(oldHost);
    server.singleSong = false;
    expect(await store.setFavorite('d', true)).toEqual(['d', 'a']);
    expect((await store.changePlaylistSongs('p', add))?.songs).toEqual(['a', 'd']);
  });

  it.each<[string, () => Promise<Response>]>([
    ['a dropped network', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['an error of the server', async () => new Response('{"error":"Internal"}', { status: 500 })],
  ])('sends no whole list after %s', async (_name, failure) => {
    const { server, store } = openPhone(oldHost);
    server.instead = (request) => (/favorites\/|\/songs/.test(request) ? failure() : undefined);
    await expect(store.setFavorite('d', true)).rejects.toThrow();
    await expect(store.changePlaylistSongs('p', add)).rejects.toThrow();
    expect(server.writes).toEqual([]);
  });

  it('gives up on a server that does not answer', async () => {
    const { server, store } = openPhone(oldHost);
    server.instead = (_request, init) => noAnswer(init);
    const failed = expect(store.changePlaylistSongs('p', add)).rejects.toThrow('Timeout');
    await vi.advanceTimersByTimeAsync(15_000);
    await failed;
  });
});

describe('a current host', () => {
  it("does not take a proxy's error page for a missing route", async () => {
    const { server, store } = openPhone(false);
    server.instead = (request) =>
      /favorites\//.test(request)
        ? Promise.resolve(new Response('<html>Bad Gateway</html>', { status: 502 }))
        : undefined;
    await expect(store.setFavorite('d', true)).rejects.toThrow(NO_REASON);
    expect(server.writes).toEqual([]);
  });

  it('tells a deleted playlist from a missing route', async () => {
    const { server, store } = openPhone(false);
    server.playlists = [];
    expect(await store.changePlaylistSongs('p', add)).toBeNull();
    expect(await store.updatePlaylist('p', { name: 'x' })).toBeNull();
    expect(server.writes).toEqual(['POST /playlists/p/songs', 'PUT /playlists/p']);
  });
});

describe('what a phone may ask for', () => {
  const songs = [{ id: 'local:A/b.txt', title: 'B', artist: 'A' }] as SongMeta[];
  const ask = async (role: ClientRole, path: unknown, options?: unknown) => {
    const calls: [string, RequestInit][] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      calls.push([url, init]);
      return new Response('{"success":true}');
    });
    let answer = {} as PhoneApiResponse;
    await handleHostApiRequest({
      manager: {
        sendToPeer: (_, data) => {
          answer = JSON.parse((data as { chunk: string }).chunk);
          return true;
        },
        bufferedAmount: () => 0,
      },
      peerId: 'phone',
      role,
      data: { type: 'api_request', path, options, reqId: '1' },
      songs,
      getSongById: async (id) => songs.find((s) => s.id === id) as Song | undefined,
    });
    return { calls, answer };
  };

  it("refuses the server's keys without asking the server", async () => {
    const { calls, answer } = await ask('admin', '/api/config/apikeys');
    expect(calls).toEqual([]);
    expect(answer).toMatchObject({ status: 403, error: PHONE_REQUEST_REFUSED });
  });

  it('refuses a path that would change the host of the URL', async () => {
    const { calls, answer } = await ask('admin', '.evil.example/api/songs');
    expect(calls).toEqual([]);
    expect(answer.status).toBe(403);
  });

  it('drops the headers of the phone', async () => {
    const { calls } = await ask('guest', '/api/usdb/search?q=x', {
      headers: { Authorization: 'Bearer other' },
    });
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe('http://server/api/usdb/search?q=x');
    expect(new Headers(calls[0][1].headers).get('Authorization')).toBe('Bearer token');
  });

  it('tells the server that a queue manager may only download new songs (#2233)', async () => {
    const song = { usdbId: '1', artist: 'A', title: 'B', videoMode: 'stream' };
    const options = { method: 'POST', body: JSON.stringify(song) };
    const { calls } = await ask('queue_manager', '/api/usdb/download', options);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(String(calls[0][1].body))).toEqual([{ ...song, newSongsOnly: true }]);
  });

  it('finds a song of the local folder by its file path', async () => {
    const { calls, answer } = await ask('guest', '/api/songs/local:A/b.txt');
    expect(calls).toEqual([]);
    expect(answer.data).toMatchObject({ id: 'local:A/b.txt' });
  });

  it('sends a delete to the server, also for a song the host knows', async () => {
    const { calls } = await ask('admin', `/api/songs/${encodeURIComponent(songs[0].id)}`, {
      method: 'DELETE',
    });
    expect(calls.map(([url, init]) => [url, init.method])).toEqual([
      ['http://server/api/songs/local%3AA%2Fb.txt', 'DELETE'],
    ]);
  });

  it.each<[string, string, string]>([
    ['deleting a song', 'DELETE', `/api/songs/${encodeURIComponent(songs[0].id)}`],
    ['a new playlist', 'POST', '/api/melodiq/library/playlists'],
    ['a search', 'GET', '/api/usdb/search?q=x'],
  ])('says that %s failed on a host without a server (#2598)', async (_name, method, path) => {
    host.hasServer = false;
    const { calls, answer } = await ask('admin', path, { method });
    expect(calls).toEqual([]);
    expect(answer.status).toBe(503);
  });

  it('lists the songs of a host without a server (#2598)', async () => {
    host.hasServer = false;
    const { calls, answer } = await ask('guest', '/api/songs');
    expect(calls).toEqual([]);
    expect(answer).toMatchObject({ status: 200, data: [{ id: 'local:A/b.txt' }] });
  });
});

describe("the host's key in media URLs (#1735)", () => {
  const KEY = 'token=secret';
  const raw = (path: string) => `/media?path=${path}&${KEY}`;
  const listed = {
    id: 's1',
    title: 'T',
    artist: 'A',
    hasCover: true,
    cover: `http://server${raw('cover.jpg')}`,
    video: `http://server${raw('video.mp4')}`,
  } as SongMeta;
  /** The same song as the server sends it. */
  const served = {
    id: 's1',
    title: 'T',
    artist: 'A',
    cover: raw('cover.jpg'),
    background: raw('bg.jpg'),
    video: raw('video.mp4'),
    audio: raw('a.mp3'),
    scores: [{ file: 'a.mxl', url: raw('a.mxl'), hasMarks: false }],
    recordings: [{ file: 'r.mp3', url: raw('r.mp3') }],
  };

  const ask = async (path: string, songs: SongMeta[], song?: Song) => {
    vi.stubGlobal('fetch', async (url: string) =>
      url.includes('/media')
        ? new Response('no image', { status: 404 })
        : new Response(JSON.stringify(url.includes('/api/songs/') ? served : [served])),
    );
    let text = '';
    await handleHostApiRequest({
      manager: {
        sendToPeer: (_, data) => {
          text += (data as { chunk: string }).chunk;
          return true;
        },
        bufferedAmount: () => 0,
      },
      peerId: 'phone',
      role: 'guest',
      data: { type: 'api_request', path, reqId: '1' },
      songs,
      getSongById: async () => song,
    });
    return { text, answer: JSON.parse(text) as PhoneApiResponse };
  };

  it.each<[string, string, SongMeta[], Song | undefined]>([
    ["the host's song list", '/api/songs', [listed], undefined],
    ["the server's song list", '/api/songs?all=1', [], undefined],
    ['a song the host has', '/api/songs/s1', [listed], listed as Song],
    ["a song in the server's form", '/api/songs/s1', [listed], served as unknown as Song],
    ['a song only the server has', '/api/songs/s1', [], undefined],
    ['a cover', '/api/songs/s1?cover=1', [listed], undefined],
  ])('is not in %s', async (_name, path, songs, song) => {
    const { text, answer } = await ask(path, songs, song);
    expect(answer.status).toBe(200);
    expect(text).not.toContain('secret');
  });

  it.each([
    ["the host's list", [listed]],
    ["the server's list", []],
  ])('still tells from %s that the song has a cover and a video', async (_name, songs) => {
    const { answer } = await ask('/api/songs', songs);
    expect(answer.data).toEqual([expect.objectContaining({ hasCover: true, hasVideo: true })]);
  });

  it('answers a cover request with the thumbnail', async () => {
    const coverThumbnail = 'data:image/jpeg;base64,AAAA';
    const { answer } = await ask('/api/songs/s1?cover=1', [{ ...listed, coverThumbnail }]);
    expect(answer.data).toEqual({ cover: coverThumbnail });
  });

  it('lists a song without its thumbnail, but says that it has a cover (#2270)', async () => {
    const coverThumbnail = 'data:image/jpeg;base64,AAAA';
    const local = { ...listed, hasCover: undefined, cover: 'blob:x', coverThumbnail };
    const { text, answer } = await ask('/api/songs', [local]);
    expect(answer.data).toEqual([expect.objectContaining({ id: 's1', hasCover: true })]);
    expect(text).not.toContain('data:image');
  });

  it('lists the public address of a cover', async () => {
    const cover = 'https://img.example/a.jpg';
    const { answer } = await ask('/api/songs', [{ ...listed, cover }]);
    expect(answer.data).toEqual([expect.objectContaining({ cover })]);
  });

  it('answers a cover request without a cover for a song it does not have', async () => {
    const { answer } = await ask('/api/songs/other?cover=1', [listed]);
    expect(answer).toMatchObject({ status: 200, data: { cover: null } });
  });
});
