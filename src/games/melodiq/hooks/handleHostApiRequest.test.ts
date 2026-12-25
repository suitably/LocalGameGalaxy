import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NO_REASON } from '../../../lib/companion/companionRequest';
import { createPhoneHostLink, type PhoneApiResponse } from '../../../lib/companion/phoneHostLink';
import { createCompanionLibraryStore } from '../../../modules/song-library';
import {
  createFavoritesServer,
  noAnswer,
} from '../../../modules/song-library/testing/favoritesServer';
import { handleHostApiRequest } from './handleHostApiRequest';

vi.mock('../../../lib/companion/companionSettings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isHelperActive: () => true,
  getHelperUrl: () => 'http://server',
  getHelperToken: () => 'token',
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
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
      if (index < total - 1) return;
      const answer = JSON.parse(text) as PhoneApiResponse;
      link.deliverResponse(oldHost ? asOldHost(answer) : answer);
    };
    void handleHostApiRequest({
      manager: { sendToPeer },
      peerId: 'phone',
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
