/** Covers in a playlist on a phone: the host's song list comes without them (#2270). */
// @vitest-environment happy-dom
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { PlaylistDetails } from './PlaylistDetails';

const COVER = 'data:image/jpeg;base64,AAAA';
const ask = vi.hoisted(() => vi.fn());
vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: ask }));
vi.mock('../hooks/usePlaylists', () => ({
  usePlaylists: () => ({
    allPlaylists: [{ id: 'p1', name: 'Road trip', songs: ['s1'], mine: false }],
    storeKind: 'companion',
  }),
}));
vi.mock('../hooks/useSongsCore', () => ({
  useSongs: () => ({ songs: [{ id: 's1', title: 'Song', artist: 'Artist', hasCover: true }] }),
}));
vi.mock('../hooks/queueContext', () => ({ useQueue: () => ({}) }));

const show = mountForTests();

it('asks the host for the cover of a listed song', async () => {
  ask.mockResolvedValue({ cover: COVER });
  await show(
    <MemoryRouter initialEntries={['/games/melodiq?role=client']}>
      <PlaylistDetails playlistId="p1" />
    </MemoryRouter>,
  );
  await act(() => vi.waitFor(() => expect(ask).toHaveBeenCalledWith('/api/songs/s1?cover=1')));
  await vi.waitFor(() => expect(document.querySelector('img')?.src).toBe(COVER));
});
