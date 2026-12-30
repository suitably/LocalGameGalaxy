/** The question before a playlist is deleted says which one (#2203). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { openQuestion, pressNamed, realTexts } from '../../../lib/testing/deleteQuestion';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { MelodiqPlaylists } from './MelodiqPlaylists';

const deletePlaylist = vi.hoisted(() => vi.fn());
vi.mock('../hooks/usePlaylists', () => ({
  usePlaylists: () => ({
    playlists: [
      { id: 'p1', name: 'Road trip', songs: [], mine: true },
      { id: 'p2', name: 'Christmas', songs: [], mine: true },
    ],
    storeKind: 'local',
    deletePlaylist,
  }),
}));

const show = mountForTests();

it.each([
  ['en', 'Delete playlist', 'Do you really want to delete the playlist "Christmas"?', 'Delete'],
  ['de', 'Playlist löschen', 'Möchtest du die Playlist „Christmas“ wirklich löschen?', 'Löschen'],
] as const)('names the playlist (%s)', async (lng, title, text, button) => {
  deletePlaylist.mockClear();
  await realTexts(lng);
  await show(<MelodiqPlaylists onSelectPlaylist={vi.fn()} />);
  await pressNamed(button, 1);
  expect(openQuestion()).toMatchObject({ title, text });
  await pressNamed(button, 2);
  expect(deletePlaylist).toHaveBeenCalledExactlyOnceWith('p2');
});
