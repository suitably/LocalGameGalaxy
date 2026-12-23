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
