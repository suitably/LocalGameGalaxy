// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompanionSong } from '../../../../lib/companion/songScoresApi';
import type { LibraryPlaylist } from '../../../../modules/song-library';
import type { CatalogEntry } from '../logic/scoreCatalog';
import { useCatalogSearch, type CatalogSearchState } from '../useCatalogSearch';
import { ScoreLibraryList } from './ScoreLibraryList';

const library = vi.hoisted(() => ({
  favorites: [] as string[],
  playlists: [] as LibraryPlaylist[],
}));

vi.mock('react-i18next', async (importOriginal) => {
  const { localeT } = await import('../../../../lib/testing/localeT');
  const t = localeT('en');
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t }) };
});
vi.mock('../useNotesLibrary', () => ({
  useNotesLibrary: () => ({ ...library, isFavorite: () => false, toggleFavorite: () => {} }),
}));
vi.mock('../../../../lib/companion/useServerRights', () => ({ useServerRights: () => ({}) }));
vi.mock('./CatalogEntryCard', () => ({
  CatalogEntryCard: ({ match }: { match: { entry: CatalogEntry } }) => <p>{match.entry.title}</p>,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const entry = (key: string, title: string, artist: string): CatalogEntry => ({
  key,
  title,
  artist,
  genre: '',
  language: '',
  year: '',
  song: { id: key, title, artist } as CompanionSong,
  scores: [],
  karaoke: null,
  items: [{ kind: 'karaoke', song: {} as CompanionSong, format: 'txt', instruments: ['vocals'] }],
  recordings: 0,
});
const CATALOG = [entry('q', 'Bohemian Rhapsody', 'Queen'), entry('r', 'Blitzkrieg Bop', 'Ramones')];
const NO_MATCH = 'No song matches the search and filters.';
const NO_FAVORITES = 'No favourites yet';
const NO_PLAYLISTS = 'No playlist has a song that matches';
const NOTHING_SAVED = 'Nothing saved yet';

let search: CatalogSearchState;
let container: HTMLElement;
let cleanup = () => {};

function List({ entries }: { entries: CatalogEntry[] }) {
  const state = useCatalogSearch();
  useEffect(() => {
    search = state;
  });
  const server = {
    state: { status: 'ready' as const, entries },
    reload: async () => {},
    retry: () => {},
    usable: true,
  };
  return (
    <ScoreLibraryList server={server} search={state} onPlay={() => {}} onPlayKaraoke={() => {}} />
  );
}

const open = async (entries = CATALOG) => {
  container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  cleanup = () => {
    act(() => root.unmount());
    container.remove();
  };
  await act(async () => root.render(<List entries={entries} />));
};
const openTab = (label: string) =>
  act(async () =>
    [...container.querySelectorAll<HTMLElement>('[role="tab"]')]
      .find((tab) => tab.textContent === label)!
      .click(),
  );
const searchFor = (query: string) => act(async () => search.update({ query }));
/** `localeT` has no plurals: the search bar's number of songs is this key. */
const RESULT_COUNT = 'games.melodiq_notes.stage.results';
/** The messages on the page, one per empty state. */
const messages = () =>
  [...container.querySelectorAll('[role="status"]')]
    .map((status) => status.textContent)
    .filter((words) => words !== RESULT_COUNT);

beforeEach(() => {
  library.favorites = [];
  library.playlists = [];
});
afterEach(() => cleanup());

describe('a tab without a song says why, once (#2360)', () => {
  it.each(['All', 'Artists', 'Albums', 'Favourites', 'Playlists'])(
    '%s: nothing matches the search',
    async (tab) => {
      library.favorites = ['q'];
      library.playlists = [{ id: 'p', name: 'Party', songs: ['q'] } as unknown as LibraryPlaylist];
      await open();
      await openTab(tab);
      expect(messages()).toEqual([]);
      await searchFor('madonna');
      expect(messages()).toEqual([NO_MATCH]);
    },
  );

  it.each(['Favourites', 'Playlists'])('%s: only other songs match the search', async (tab) => {
    library.favorites = ['q'];
    library.playlists = [{ id: 'p', name: 'Party', songs: ['q'] } as unknown as LibraryPlaylist];
    await open();
    await openTab(tab);
    await searchFor('ramones');
    expect(messages()).toEqual([NO_MATCH]);
  });

  it.each([
    ['Favourites', NO_FAVORITES],
    ['Playlists', NO_PLAYLISTS],
  ])('%s: there are none', async (tab, words) => {
    await open();
    await openTab(tab);
    expect(messages()).toEqual([expect.stringContaining(words)]);
    await searchFor('madonna');
    expect(messages()).toEqual([expect.stringContaining(words)]);
  });

  it('nothing is in the library', async () => {
    await open([]);
    for (const tab of ['All', 'Artists', 'Favourites']) {
      await openTab(tab);
      expect(messages()).toEqual([expect.stringContaining(NOTHING_SAVED)]);
    }
  });
});
