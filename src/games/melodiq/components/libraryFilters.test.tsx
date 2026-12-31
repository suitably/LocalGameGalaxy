// @vitest-environment happy-dom
import React, { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SongMeta } from '../db';
import { melodiqFetch } from '../api/melodiqFetch';
import { useSearchFilters } from '../hooks/useSearchFilters';
import { MelodiqHomeView } from './MelodiqHomeView';

vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: vi.fn() }));
vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({
    t: (key: string, values?: object) =>
      values ? `${key}(${Object.values(values).join(',')})` : key,
  }),
}));
vi.mock('../hooks/useSongsCore', () => ({ useSongs: () => ({ localLibrary: {} }) }));
// Virtuoso draws no rows without a layout
vi.mock('./SongBrowseList', () => ({
  SongBrowseList: (props: { totalCount: number; renderRow: (i: number) => React.ReactNode }) =>
    Array.from({ length: props.totalCount }, (_, i) => <p key={i}>{props.renderRow(i)}</p>),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const song = (id: string, title: string, genre: string, language: string): SongMeta => ({
  id,
  title,
  artist: 'Someone',
  bpm: 100,
  duration: 1,
  year: '',
  genre,
  language,
  edition: '',
});
const SONGS = [
  song('1', 'Blitzkrieg Bop', 'Punk', 'English'),
  song('2', 'Waterloo', 'Pop', 'English'),
  song('3', '99 Luftballons', 'Pop', 'German'),
];
const unused = () => {};
let search: ReturnType<typeof useSearchFilters>;
let root: Root;
let container: HTMLElement;

function Home() {
  const state = useSearchFilters(SONGS);
  useEffect(() => {
    search = state;
  });
  return (
    <MelodiqHomeView
      visible
      searchFilterState={state}
      songs={SONGS}
      jobs={[]}
      isLoading={false}
      hasConnectionError={false}
      refreshSongs={async () => undefined}
      isClient={false}
      isGuest={false}
      canDownload
      viewMode="list"
      handleSelectSong={unused}
      handleSongLongPress={unused}
      handleDownloadAndQueue={unused}
      handleDownloadOnly={unused}
      onOpenPlaylist={unused}
    />
  );
}

const text = () => container.textContent;
const click = (element: Element | null | undefined) =>
  act(async () => {
    expect(element).toBeTruthy();
    element?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
const filterButton = () => container.querySelector('button[aria-label^="melodiq.a11y.filters"]');
const chip = (value: string) =>
  container.querySelector(`[aria-label="melodiq.a11y.remove_filter(${value})"]`);
const only = (filters: Partial<typeof search.activeFilters>) =>
  act(async () => search.setActiveFilters((prev) => ({ ...prev, ...filters })));

beforeEach(async () => {
  container = document.body.appendChild(document.createElement('div'));
  root = createRoot(container);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Home />
      </MemoryRouter>,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.useRealTimers();
});

describe('the filters of the song library (#2362)', () => {
  it('shows what is filtered while the panel is closed, and takes a filter off again', async () => {
    await only({ genre: ['Punk'], language: ['English'] });
    expect(text()).not.toContain('Waterloo');
    expect(filterButton()?.getAttribute('aria-label')).toBe('melodiq.a11y.filters_on(2)');
    expect(container.querySelector('.MuiBadge-badge')?.textContent).toBe('2');
    expect(text()).toContain('melodiq.songs_count(1,3)');
    expect(chip('Punk')?.textContent).toBe('Punk');

    await click(chip('Punk'));
    expect(text()).toContain('Waterloo');
    expect(chip('Punk')).toBeNull();
    await click(chip('English'));
    expect(text()).toContain('99 Luftballons');
    expect(filterButton()?.getAttribute('aria-label')).toBe('melodiq.a11y.filters');
  });

  it('says whether the panel is open', async () => {
    expect(filterButton()?.getAttribute('aria-expanded')).toBe('false');
    await click(filterButton());
    expect(filterButton()?.getAttribute('aria-expanded')).toBe('true');
    expect(text()).toContain('melodiq.language');
  });

  it('leaves online results alone and comes back with the filters', async () => {
    vi.useFakeTimers();
    vi.mocked(melodiqFetch).mockResolvedValue({
      songs: [{ usdbId: 1, title: 'Bohemian Rhapsody', artist: 'Queen' }],
    });
    await only({ genre: ['Punk'] });
    await act(async () => search.setIsOnlineSearch(true));
    await act(async () => search.setSearchQuery('queen'));
    await act(async () => vi.advanceTimersByTimeAsync(1000));
    expect(text()).toContain('Bohemian Rhapsody');
    expect(filterButton()).toBeNull();
    expect(chip('Punk')).toBeNull();

    await act(async () => search.setIsOnlineSearch(false));
    expect(chip('Punk')).not.toBeNull();
  });
});
