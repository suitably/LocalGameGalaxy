// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  createFavoritesServer,
  noAnswer,
} from '../../../modules/song-library/testing/favoritesServer';
import { openSongLibrary, settle } from './testing/openSongLibrary';
import type { SongLibraryState } from './useSongLibrary';

vi.mock('../../../lib/companion/companionSettings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isHelperActive: () => true,
  getHelperUrl: () => 'http://server',
  getHelperToken: () => 'token',
}));

let close = () => {};
let library: SongLibraryState;
const notify = vi.fn();

const open = async () => {
  const list = { name: 'List', songs: ['a'], shared: false, mine: true, updatedAt: 1 };
  const server = Object.assign(createFavoritesServer(['a']), {
    playlists: [
      { ...list, id: 'p' },
      { ...list, id: 'q' },
    ],
  });
  close = await openSongLibrary(server, (value) => (library = value), notify);
  const songs = (id: string) => server.playlists.find((p) => p.id === id)?.songs;
  const shown = (id: string) => library.playlists.find((p) => p.id === id)?.songs;
  return { server, songs, shown };
};
const run = async (...actions: (() => Promise<void>)[]) => {
  await act(async () => actions.forEach((action) => void action()));
  await settle();
};
const pass = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  close();
  notify.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it.each<[string, () => Promise<Response>]>([
  ['a dropped network', () => Promise.reject(new TypeError('Failed to fetch'))],
  ['an error of the server', async () => new Response('{"error":"Internal"}', { status: 500 })],
  ["a proxy's error page", async () => new Response('<html>Bad Gateway</html>', { status: 502 })],
  ["a proxy's sign-in page", async () => new Response('<html>Sign in</html>')],
])('sends no whole list after %s (#1340)', async (_, failure) => {
  const { server, songs, shown } = await open();
  let failures = 0;
  server.instead = (request) =>
    /^(PUT \/favorites\/|POST )/.test(request) && failures++ < 2 ? failure() : undefined;
  await run(
    () => library.toggleFavorite('d'),
    () => library.addSongsToPlaylist('p', ['d']),
  );
  expect(failures).toBe(2);
  expect(server.writes).toEqual([]);
  // What the server has is shown again, and the next change works
  expect(library.favorites).toEqual(['a']);
  expect(shown('p')).toEqual(['a']);
  // Both taps were shown as done, so both say that they were not
  expect(notify.mock.calls.map(([text]) => text).sort()).toEqual([
    'melodiq.library.favorite_not_saved',
    'melodiq.library.playlist_not_saved',
  ]);
  await run(
    () => library.toggleFavorite('d'),
    () => library.addSongsToPlaylist('p', ['d']),
  );
  expect(library.favorites).toEqual(['d', 'a']);
  expect(songs('p')).toEqual(['a', 'd']);
});

it('sends the next changes when a request gets no answer (#1340)', async () => {
  const { server, songs, shown } = await open();
  let hanging = 2;
  server.instead = (request, init) =>
    /^(PUT \/favorites\/|POST )/.test(request) && hanging-- > 0 ? noAnswer(init) : undefined;
  await run(
    () => library.toggleFavorite('lost'),
    () => library.addSongsToPlaylist('p', ['lost']),
    () => library.toggleFavorite('d'),
    () => library.addSongsToPlaylist('p', ['d']),
    () => library.addSongsToPlaylist('q', ['d']),
  );
  // Another playlist does not wait for this one
  expect(songs('q')).toEqual(['a', 'd']);
  expect(songs('p')).toEqual(['a']);
  await pass(15_000);
  expect(server.favorites).toEqual(['d', 'a']);
  expect(library.favorites).toEqual(['d', 'a']);
  expect(songs('p')).toEqual(['a', 'd']);
  expect(shown('p')).toEqual(['a', 'd']);
});

it('loads the lists again when the server answers after a load without an answer (#1340)', async () => {
  const { server } = await open();
  server.favorites = ['b'];
  server.instead = (_, init) => noAnswer(init);
  await run(() => library.refresh());
  await pass(15_000);
  server.instead = null;
  await pass(5_000);
  expect(library.favorites).toEqual(['b']);
});
