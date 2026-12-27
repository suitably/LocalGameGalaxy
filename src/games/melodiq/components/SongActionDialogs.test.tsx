// @vitest-environment happy-dom
/** #2227, #2232: the song menu offers what changes a song only to a server key that may do so. */
import { ThemeProvider, createTheme } from '@mui/material';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ALL_SERVER_RIGHTS, useServerRights } from '../../../lib/companion/useServerRights';
import type { SongMeta } from '../db';
import { SongActionDialogs } from './SongActionDialogs';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key.split('.').at(-1) }),
}));
vi.mock('../../../lib/companion/useServerRights', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useServerRights: vi.fn(),
}));
vi.mock('../hooks/useDownloads', () => ({ useDownloads: () => ({ jobs: [] }) }));
vi.mock('../hooks/usePlaylists', () => ({ usePlaylists: () => ({ playlists: [] }) }));
vi.mock('../hooks/useSongLibrary', () => ({ useSongLibrary: () => ({ isFavorite: () => false }) }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let cleanup = () => {};
afterEach(() => cleanup());

/** The menu of a song on the server as text. */
async function menu(
  allowSongEditing: boolean,
  phoneRole?: string,
  song: Partial<SongMeta> = {},
): Promise<string> {
  vi.mocked(useServerRights).mockReturnValue({ ...ALL_SERVER_RIGHTS, allowSongEditing });
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <ThemeProvider theme={createTheme()}>
        <SongActionDialogs
          selectedSongForQueue={{ id: 's', title: 'Song', artist: 'Band', ...song }}
          queueDialogOpen
          setQueueDialogOpen={() => {}}
          isTVConnected={false}
          handleSelectSong={() => {}}
          addNext={() => {}}
          addToQueue={() => {}}
          refreshSongs={async () => {}}
          setFeedbackMessage={() => {}}
          isClient={phoneRole !== undefined}
          clientRole={phoneRole}
        />
      </ThemeProvider>,
    ),
  );
  cleanup = () => act(() => root.unmount());
  return document.body.textContent ?? '';
}

it('hides "change video" without the right to edit songs', async () => {
  const text = await menu(false);
  expect(text).not.toContain('change_video_title');
  expect(text).toContain('separate_vocals_title');
});

it('shows it with the right', async () => {
  expect(await menu(true)).toContain('change_video_title');
});

it('shows it to an admin phone, which asks through the host', async () => {
  expect(await menu(false, 'admin')).toContain('change_video_title');
});

const separated = { hasSeparation: true };

it('hides the AI sync without the right', async () => {
  expect(await menu(false)).not.toContain('full_sync_title');
});

it('hides a new separation too when the song has stems', async () => {
  const text = await menu(false, undefined, separated);
  expect(text).not.toContain('separate_vocals_title');
  expect(text).not.toContain('full_sync_title');
});

it.each([
  ['with the right', true, undefined],
  ['to an admin phone, which asks through the host', false, 'admin'],
])('shows both %s', async (_, allowSongEditing, phoneRole) => {
  const text = await menu(allowSongEditing, phoneRole, separated);
  expect(text).toContain('separate_vocals_title');
  expect(text).toContain('full_sync_title');
});
