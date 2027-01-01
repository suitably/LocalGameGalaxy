// @vitest-environment happy-dom
/** "Manage files" offers what changes a song only to a key that may do it (#2196, #2227). */
import { ThemeProvider, createTheme } from '@mui/material';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import type { CompanionSong } from '../../../../lib/companion/songScoresApi';
import { ALL_SERVER_RIGHTS, type ServerRights } from '../../../../lib/companion/useServerRights';
import * as saving from '../../../../lib/saveFile';
import { spaceAboveLabel } from '../../../../lib/testing/spaceAboveLabel';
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

it('leaves room for the label of the first field (#2391)', async () => {
  await show({});
  expect(spaceAboveLabel('files_song_artist')).toBeGreaterThanOrEqual(8);
});

/** happy-dom has no layout: this checks the rules, not the measured width. */
it('"Align all" does not shrink beside its hint (#2430)', async () => {
  await show({});
  const button = [...document.querySelectorAll('button')].find(
    (el) => el.textContent === 'files_align_all',
  )!;
  expect(getComputedStyle(button).flexShrink).toBe('0');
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

it('replaces a recording only with the right to edit songs (#2227)', async () => {
  const mixed = { ...SONG, karaoke: true, audio: '/mix.m4a' };
  const text = await show({ allowSongEditing: false }, mixed);
  expect(text).not.toContain('replace_open');
  expect(text).toContain('replace_denied');
  cleanup();
  expect(await show({}, mixed)).toContain('replace_open');
});

it('a song without a recording gets one with any key', async () => {
  expect(await show({ allowSongEditing: false })).toContain('replace_open');
  cleanup();
  const recorded = { ...SONG, recordings: [{ file: 'take.mp3', url: '/take.mp3' }] };
  expect(await show({ allowSongEditing: false }, recorded)).toContain('replace_denied');
});

it('saves a file and the folder in the Android app, where links do nothing (#2558)', async () => {
  const save = vi.spyOn(saving, 'saveFile').mockResolvedValue(true);
  vi.spyOn(saving, 'lacksDownloads').mockReturnValue(true);
  vi.stubGlobal('fetch', () => Promise.resolve(new Response('file')));
  await show({});
  for (const title of ['files_download', 'files_zip_hint']) {
    const link = document.querySelector<HTMLElement>(`a[title="${title}"]`)!;
    await act(async () => link.click());
  }
  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save.mock.calls.map(([name]) => name).sort()).toEqual(['Band - Song.zip', 'score.mxl']);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
