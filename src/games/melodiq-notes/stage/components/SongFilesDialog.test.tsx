// @vitest-environment happy-dom
/** #2196: "Manage files" offers renaming and moving a song only to a key that may do it. */
import { ThemeProvider, createTheme } from '@mui/material';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { CompanionSong } from '../../../../lib/companion/songScoresApi';
import { ALL_SERVER_RIGHTS, type ServerRights } from '../../../../lib/companion/useServerRights';
import { SongFilesDialog } from './SongFilesDialog';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').at(-1) }),
}));
vi.mock('../../../../lib/companion/notesLibraryApi', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSongMarks: () => Promise.resolve(null),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SONG = {
  id: 's1',
  title: 'Song',
  artist: 'Band',
  karaoke: false,
  scores: [{ file: 'score.mxl', url: '/score.mxl', hasMarks: false }],
} as unknown as CompanionSong;

let cleanup = () => {};
afterEach(() => cleanup());

/** The dialog's labels and buttons as one text. */
async function show(rights: Partial<ServerRights>, song = SONG): Promise<string> {
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <ThemeProvider theme={createTheme()}>
        <SongFilesDialog
          song={song}
          rights={{ ...ALL_SERVER_RIGHTS, ...rights }}
          onClose={() => {}}
        />
      </ThemeProvider>,
    ),
  );
  cleanup = () => act(() => root.unmount());
  return document.body.textContent ?? '';
}

it('with every right: title, artist and "move into another song"', async () => {
  const text = await show({});
  expect(text).toContain('files_song_title');
  expect(text).toContain('files_song_artist');
  expect(text).toContain('link_move_open');
  expect(text).not.toContain('files_meta_denied');
});

it('without the right to edit songs: says so instead of the two fields', async () => {
  const text = await show({ allowSongEditing: false });
  expect(text).not.toContain('files_song_title');
  expect(text).toContain('files_meta_denied');
  expect(text).toContain('link_move_open');
});

it('without the right to delete songs: no move, but names and adding files stay', async () => {
  const text = await show({ allowSongDeletion: false });
  expect(text).not.toContain('link_move_open');
  expect(text).toContain('files_song_title');
  expect(text).toContain('files_label');
  expect(text).toContain('files_add');
});

it('a karaoke song still points to Melodiq, whatever the key may do', async () => {
  const text = await show({ allowSongEditing: false }, { ...SONG, karaoke: true });
  expect(text).toContain('files_meta_locked');
  expect(text).not.toContain('files_meta_denied');
});
