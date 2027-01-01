// @vitest-environment happy-dom
import React, { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { VirtuosoMockContext } from 'react-virtuoso';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setHelperServer } from '../../../lib/companion/companionSettings';
import type { SongMeta } from '../db';
import { useSearchFilters } from '../hooks/useSearchFilters';
import { MelodiqHomeView } from './MelodiqHomeView';

const library = vi.hoisted(() => ({ favorites: [] as string[] }));

vi.mock('react-i18next', async (importOriginal) => {
  const { localeT } = await import('../../../lib/testing/localeT');
  const t = localeT('en');
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t }) };
});
vi.mock('../hooks/useSongsCore', () => ({
  useSongs: () => ({ localLibrary: { isSupported: true } }),
}));
vi.mock('../hooks/useSongLibrary', () => ({
  useSongLibrary: () => ({
    favorites: library.favorites,
    isFavorite: (id: string) => library.favorites.includes(id),
  }),
}));
vi.mock('./MelodiqPlaylists', () => ({ MelodiqPlaylists: () => <p>the playlists</p> }));
// Virtuoso draws no rows without a layout
vi.mock('./SongBrowseList', () => ({
  SongBrowseList: ({ totalCount }: { totalCount: number }) => <p>{totalCount} songs shown</p>,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SONGS = [
  { id: 'q', title: 'Bohemian Rhapsody', artist: 'Queen', genre: 'Rock' },
  { id: 'r', title: 'Blitzkrieg Bop', artist: 'Ramones', genre: 'Punk' },
] as SongMeta[];
/** The test page has no layout, without which Virtuoso draws no rows. */
const LAYOUT = { viewportHeight: 600, itemHeight: 60 };
const NO_MATCH = 'No songs match your search.';
const EMPTY = 'Your library is empty';
const PHONE_EMPTY = 'No songs available from host';
const NO_FAVORITES = 'No favourites yet';
const CLEAR = 'Clear search and filters';
const ONLINE = 'Search online';

type HomeProps = Partial<React.ComponentProps<typeof MelodiqHomeView>>;
const unused = () => {};
let search: ReturnType<typeof useSearchFilters>;
let container: HTMLElement;
let cleanup = unused;

function Home(props: HomeProps) {
  const songs = props.songs ?? SONGS;
  const state = useSearchFilters(songs);
  useEffect(() => {
    search = state;
  });
  return (
    <MelodiqHomeView
      visible
      searchFilterState={state}
      jobs={[]}
      isLoading={false}
      hasConnectionError={false}
      refreshSongs={async () => undefined}
      isClient={false}
      isGuest={false}
      canDownload={false}
      viewMode="list"
      handleSelectSong={unused}
      handleSongLongPress={unused}
      handleDownloadAndQueue={unused}
      handleDownloadOnly={unused}
      onOpenPlaylist={unused}
      {...props}
      songs={songs}
    />
  );
}

const open = async (props: HomeProps = {}) => {
  container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  await act(async () =>
    root.render(
      <MemoryRouter>
        <VirtuosoMockContext.Provider value={LAYOUT}>
          <Home {...props} />
        </VirtuosoMockContext.Provider>
      </MemoryRouter>,
    ),
  );
};
const text = () => container.textContent;
/** A button with these words; the search bar's icon buttons have none. */
const button = (label: string) =>
  [...container.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === label);
const tap = (label: string) => act(async () => button(label)!.click());
const searchFor = (words: string) => act(async () => search.setSearchQuery(words));
const pickGenre = (genre: string) =>
  act(async () => search.setActiveFilters((filters) => ({ ...filters, genre: [genre] })));

beforeEach(() => {
  library.favorites = [];
  setHelperServer('http://server:3000', 'token');
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('a search without a match (#2360)', () => {
  it.each([
    ['host', false],
    ['phone', true],
  ])('does not call the full library empty: %s', async (_, isClient) => {
    await open({ isClient });
    await searchFor('madonna');
    expect(text()).toContain(NO_MATCH);
    expect(text()).not.toContain(EMPTY);
    expect(text()).not.toContain(PHONE_EMPTY);
    expect(button('Open local folder')).toBeUndefined();
    expect(button('Retry connection')).toBeUndefined();
  });

  it('shows the songs again after "Clear search and filters"', async () => {
    await open();
    await pickGenre('Punk');
    await searchFor('queen');
    expect(text()).toContain(NO_MATCH);
    await tap(CLEAR);
    expect(text()).toContain('2 songs shown');
    expect(text()).not.toContain(NO_MATCH);
  });

  it('goes on online with the same words and keeps the filters for the library (#2362)', async () => {
    await open();
    await pickGenre('Punk');
    await searchFor('queen');
    await tap(ONLINE);
    expect(search.isOnlineSearch).toBe(true);
    expect(search.searchQuery).toBe('queen');
    expect(search.activeFilters.genre).toEqual(['Punk']);
  });

  it('offers the online search only with words and a connection', async () => {
    const withEditions = SONGS.map((song) => ({ ...song, edition: song.id }));
    await open({ songs: withEditions });
    await pickGenre('Punk');
    await act(async () => search.setActiveFilters((f) => ({ ...f, edition: ['q'] })));
    expect(text()).toContain(NO_MATCH);
    expect(button(ONLINE)).toBeUndefined();
    cleanup();
    await open({ hasConnectionError: true });
    await searchFor('madonna');
    expect(text()).toContain(NO_MATCH);
    expect(button(ONLINE)).toBeUndefined();
  });

  it('says so in the Artists tab, with the way back', async () => {
    await open();
    await tap('Artists');
    await searchFor('madonna');
    expect(text()).toContain(NO_MATCH);
    await tap(CLEAR);
    expect(text()).toContain('Queen');
  });
});

describe('the favourites tab (#2360)', () => {
  it('says that a stored favourite does not match', async () => {
    library.favorites = ['q'];
    await open();
    await tap('Favourites');
    expect(text()).toContain('Bohemian Rhapsody');
    await searchFor('ramones');
    expect(text()).toContain(NO_MATCH);
    expect(text()).not.toContain(NO_FAVORITES);
    await tap(CLEAR);
    expect(text()).toContain('Bohemian Rhapsody');
  });

  it('says that there are none yet, with or without a search', async () => {
    await open();
    await tap('Favourites');
    expect(text()).toContain(NO_FAVORITES);
    await searchFor('queen');
    expect(text()).toContain(NO_FAVORITES);
    expect(text()).not.toContain(NO_MATCH);
  });
});

describe('an empty library', () => {
  it.each([
    ['host', false, EMPTY],
    ['phone', true, PHONE_EMPTY],
  ])('is called empty in every song tab, also with a search: %s', async (_, isClient, words) => {
    library.favorites = ['q'];
    await open({ isClient, songs: [] });
    for (const tab of ['All', 'Artists', 'Albums', 'Favourites']) {
      await tap(tab);
      expect(text()).toContain(words);
    }
    await searchFor('madonna');
    expect(text()).toContain(words);
    expect(text()).not.toContain(NO_MATCH);
    expect(text()).not.toContain(NO_FAVORITES);
  });
});

it('the Playlists tab has no search field, which would not search there (#2360)', async () => {
  await open();
  await searchFor('queen');
  await tap('Playlists');
  expect(text()).toContain('the playlists');
  expect(container.querySelector('input')).toBeNull();
  await tap('All');
  expect(container.querySelector('input')?.value).toBe('queen');
});

it('offers no online search to a host without a server; a phone asks its host (#2598)', async () => {
  localStorage.clear();
  await open();
  await searchFor('madonna');
  expect(text()).toContain(NO_MATCH);
  expect(button(ONLINE)).toBeUndefined();
  cleanup();
  await open({ isClient: true });
  await searchFor('madonna');
  expect(button(ONLINE)).toBeDefined();
});
