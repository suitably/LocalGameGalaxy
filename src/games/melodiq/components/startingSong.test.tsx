// @vitest-environment happy-dom
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { localeT } from '../../../lib/testing/localeT';
import { mountForTests } from '../../../lib/testing/mountForTests';
import type { SongMeta } from '../db';
import { markSongStarting, STARTING_SIGN_DELAY_MS } from '../hooks/startingSongStore';
import { LibrarySongRow } from './library/LibrarySongRow';
import { MiniPlayer } from './MiniPlayer';
import { SongCard } from './SongCard';
import { SongListItem } from './SongListItem';

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ t: localeT('en') }),
}));

const mount = mountForTests();
const noop = () => {};
const song = (id: string): SongMeta => ({ id, title: `Title ${id}`, artist: `Artist ${id}` });
const rings = () =>
  [...document.querySelectorAll('[role=progressbar][aria-label="Starting…"]')].map(
    (ring) => ring.closest('[data-song]')?.getAttribute('data-song') ?? 'none',
  );
const button = (name: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);

let end = noop;
const start = (id: string) =>
  act(() => {
    end = markSongStarting(song(id));
    vi.advanceTimersByTime(STARTING_SIGN_DELAY_MS);
  });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  act(() => end());
  vi.useRealTimers();
});

describe('the sign of a starting song (#2209)', () => {
  it('is a ring on the cover of that song only, in every list', async () => {
    const row = { isFavorite: () => false, onToggleFavorite: noop, onSelect: noop };
    await mount(
      <MemoryRouter>
        {['a', 'b'].map((id) => (
          <div key={id} data-song={id}>
            <SongCard song={song(id)} onClick={noop} />
            <SongListItem song={song(id)} onClick={noop} />
            <LibrarySongRow song={song(id)} {...row} onLongPress={noop} />
          </div>
        ))}
      </MemoryRouter>,
    );
    expect(rings()).toEqual([]);
    start('b');
    expect(rings()).toEqual(['b', 'b', 'b']);
    act(() => end());
    expect(rings()).toEqual([]);
  });

  it('is named in the mini player, which has nothing to open or play yet', async () => {
    const actions = { onTogglePlay: noop, onNext: noop, onMaximize: noop };
    await mount(
      <MiniPlayer song={null} isPlaying={false} progress={0} queueLength={1} {...actions} />,
    );
    expect(document.body.textContent).toContain('No song playing');
    start('a');
    expect(document.body.textContent).toContain('Title aStarting…');
    expect(button('Play')?.disabled).toBe(true);
    expect(button('Next')?.disabled).toBe(false);
    act(() => end());
    expect(document.body.textContent).toContain('No song playing');
    expect(button('Play')?.disabled).toBe(false);
  });
});
