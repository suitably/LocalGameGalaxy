// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotifyContext } from '../../../hooks/notifyContextCore';
import { createFavoritesServer } from '../../../modules/song-library/testing/favoritesServer';
import { SongLibraryProvider } from './SongLibraryProvider';
import { useSongLibrary, type SongLibraryState } from './useSongLibrary';

vi.mock('../../../lib/companion/companionSettings', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  isHelperActive: () => true,
  getHelperUrl: () => 'http://server',
  getHelperToken: () => 'token',
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let root: Root;
let library: SongLibraryState;
const notify = vi.fn();
const Probe = ({ onLibrary }: { onLibrary: (value: SongLibraryState) => void }) => {
  const value = useSongLibrary();
  useEffect(() => {
    onLibrary(value);
  });
  return null;
};

const open = async (server: ReturnType<typeof createFavoritesServer>) => {
  vi.stubGlobal('fetch', server.fetch);
  root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <NotifyContext.Provider value={notify}>
        <SongLibraryProvider hasLocalFolder={false}>
          <Probe onLibrary={(value) => (library = value)} />
        </SongLibraryProvider>
      </NotifyContext.Provider>,
    ),
  );
};
const settle = () => act(async () => void (await vi.advanceTimersByTimeAsync(0)));
const tap = async (id: string) => {
  await act(async () => void library.toggleFavorite(id));
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  act(() => root.unmount());
  notify.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe.each([
  ['a current server', true],
  ['a server without the routes for one song', false],
])('favourites on %s (#1294)', (_, singleSong) => {
  const createServer = () =>
    Object.assign(createFavoritesServer(['a', 'b', 'c']), { singleSong, up: true });

  it('adds one song when the list could not be loaded before', async () => {
    const server = createServer();
    server.up = false;
    await open(server);
    server.up = true;
    await tap('d');
    expect(server.favorites).toEqual(['d', 'a', 'b', 'c']);
    expect(library.favorites).toEqual(['d', 'a', 'b', 'c']);
  });

  it('keeps a song that was a favourite already, though its heart looked empty', async () => {
    const server = createServer();
    server.up = false;
    await open(server);
    server.up = true;
    await tap('b');
    expect(server.favorites).toEqual(['a', 'b', 'c']);
  });

  it('adds one song during the first load, and the late answer does not undo it', async () => {
    const server = createServer();
    let answer = () => {};
    server.slowRead = new Promise((resolve) => (answer = resolve));
    await open(server);
    await tap('d');
    expect(library.isFavorite('d')).toBe(true);
    answer();
    await settle();
    expect(server.favorites).toEqual(['d', 'a', 'b', 'c']);
    expect(library.favorites).toEqual(['d', 'a', 'b', 'c']);
  });

  it('writes nothing while the server is away and says so', async () => {
    const server = createServer();
    server.up = false;
    await open(server);
    await tap('d');
    expect(library.favorites).toEqual([]);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(server.writes).toEqual([]);
  });

  it('keeps what another device added meanwhile', async () => {
    const server = createServer();
    await open(server);
    server.favorites = ['other', ...server.favorites];
    await tap('a');
    expect(server.favorites).toEqual(['other', 'b', 'c']);
    expect(library.favorites).toEqual(['other', 'b', 'c']);
  });

  it('keeps every one of several quick taps', async () => {
    const server = createServer();
    await open(server);
    await act(async () => {
      void library.toggleFavorite('d');
      void library.toggleFavorite('e');
    });
    await settle();
    expect(server.favorites).toEqual(['e', 'd', 'a', 'b', 'c']);
  });
});

describe.each([
  ['a current server', true],
  ['a server without the routes for one song', false],
])('playlists on %s (#1314)', (_, singleSong) => {
  const setup = async () => {
    const list = { id: 'p', name: 'Party', songs: ['a', 'b', 'c'], shared: false, mine: true };
    const server = Object.assign(createFavoritesServer([]), {
      singleSong,
      playlists: [{ ...list, updatedAt: 1 }],
    });
    await open(server);
    /** What another device stores while this one still shows the old list. */
    const elsewhere = (songs: string[]) => (server.playlists = [{ ...server.playlists[0], songs }]);
    const expectSongs = (songs: string[]) => {
      expect(server.playlists[0]?.songs).toEqual(songs);
      expect(library.playlists[0]?.songs).toEqual(songs);
    };
    return { server, elsewhere, expectSongs };
  };
  const change = async (...actions: (() => Promise<void>)[]) => {
    await act(async () => actions.forEach((action) => void action()));
    await settle();
  };

  it('keeps a song another device added when one is added or removed', async () => {
    const { elsewhere, expectSongs } = await setup();
    elsewhere(['a', 'b', 'c', 'other']);
    await change(() => library.addSongsToPlaylist('p', ['d']));
    expectSongs(['a', 'b', 'c', 'other', 'd']);
    elsewhere(['a', 'b', 'c', 'other', 'd', 'more']);
    await change(() => library.removeSongFromPlaylist('p', 'a'));
    expectSongs(['b', 'c', 'other', 'd', 'more']);
  });

  it('moves a song without undoing what another device did', async () => {
    const { elsewhere, expectSongs } = await setup();
    elsewhere(['b', 'c', 'other']);
    await change(() => library.moveSongInPlaylist('p', 'c', { before: 'b' }));
    expectSongs(['c', 'b', 'other']);
  });

  it('does not bring back a song another device removed when it is moved', async () => {
    const { elsewhere, expectSongs } = await setup();
    elsewhere(['b', 'c']);
    await change(() => library.moveSongInPlaylist('p', 'a', { after: 'b' }));
    expectSongs(['b', 'c']);
  });

  it('keeps every one of several quick changes', async () => {
    const { server, expectSongs } = await setup();
    await change(
      () => library.addSongsToPlaylist('p', ['d']),
      () => library.addSongsToPlaylist('p', ['e']),
      () => library.renamePlaylist('p', 'Ours'),
      () => library.removeSongFromPlaylist('p', 'b'),
    );
    expectSongs(['a', 'c', 'd', 'e']);
    expect(server.playlists[0].name).toBe('Ours');
    expect(library.playlists[0].name).toBe('Ours');
  });

  it('takes a playlist away that another device deleted', async () => {
    const { server } = await setup();
    server.playlists = [];
    await change(() => library.addSongsToPlaylist('p', ['d']));
    expect(server.playlists).toEqual([]);
    expect(library.playlists).toEqual([]);
  });
});

describe('loading again (#1294)', () => {
  it('shows the favourites once the server is back', async () => {
    const server = createFavoritesServer(['a']);
    server.up = false;
    await open(server);
    expect(library.favorites).toEqual([]);
    server.up = true;
    await act(async () => void (await vi.advanceTimersByTimeAsync(60_000)));
    expect(library.favorites).toEqual(['a']);
  });

  it('does so at once when the device is online again', async () => {
    const server = createFavoritesServer(['a']);
    server.up = false;
    await open(server);
    server.up = true;
    await act(async () => void window.dispatchEvent(new Event('online')));
    await settle();
    expect(library.favorites).toEqual(['a']);
  });
});
