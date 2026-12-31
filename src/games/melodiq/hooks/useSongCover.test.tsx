// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { melodiqFetch } from '../api/melodiqFetch';
import { useSongCover } from './useSongCover';

vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: vi.fn() }));
const ask = vi.mocked(melodiqFetch);
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const DATA = 'data:image/jpeg;base64,AAAA';
const PHONE = '/games/melodiq?role=client';

/** A row that shows the song on the page at `url`. */
const showRow = (song: Parameters<typeof useSongCover>[0], url = PHONE) => {
  const row = { cover: null as string | null, remove: () => {} };
  function Row() {
    row.cover = useSongCover(song);
    return null;
  }
  const root = createRoot(document.createElement('div'));
  act(() =>
    root.render(
      <MemoryRouter initialEntries={[url]}>
        <Row />
      </MemoryRouter>,
    ),
  );
  row.remove = () => act(() => root.unmount());
  return row;
};
const settle = () => act(() => vi.advanceTimersByTimeAsync(300));

beforeEach(() => {
  vi.useFakeTimers();
  ask.mockReset().mockResolvedValue({ cover: DATA });
});
afterEach(() => vi.useRealTimers());

describe('useSongCover (#1735)', () => {
  it('asks the host once for a cover that is not in the list', async () => {
    const song = { id: 'local:A/b.txt', hasCover: true };
    const first = showRow(song);
    expect(first.cover).toBeNull();
    await settle();
    expect(first.cover).toBe(DATA);
    expect(ask).toHaveBeenCalledWith('/api/songs/local%3AA%2Fb.txt?cover=1');

    expect(showRow(song).cover).toBe(DATA);
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('asks for nothing when the row is gone at once', async () => {
    showRow({ id: 'gone', hasCover: true }).remove();
    await settle();
    expect(ask).not.toHaveBeenCalled();
  });

  it('keeps the icon when the host refuses, as an older one does', async () => {
    ask.mockRejectedValue(new Error('Not allowed for this phone'));
    const row = showRow({ id: 'old', hasCover: true });
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(row.cover).toBeNull();
  });

  it.each([
    ['a song with its cover', PHONE, { id: 'a', hasCover: true, cover: DATA }, DATA],
    ['a song without a cover', PHONE, { id: 'b', hasCover: false }, null],
    ['the host', '/games/melodiq', { id: 'c', hasCover: true }, null],
  ])('asks for nothing for %s', async (_name, url, song, cover) => {
    const row = showRow(song, url);
    await settle();
    expect(row.cover).toBe(cover);
    expect(ask).not.toHaveBeenCalled();
  });
});
