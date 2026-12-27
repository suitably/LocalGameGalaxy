// @vitest-environment happy-dom
/** #2227: the song menu offers another video or recording only to a server key that may change songs. */
import { ThemeProvider, createTheme } from '@mui/material';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { ALL_SERVER_RIGHTS, useServerRights } from '../../../lib/companion/useServerRights';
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
async function menu(allowSongEditing: boolean, phoneRole?: string): Promise<string> {
  vi.mocked(useServerRights).mockReturnValue({ ...ALL_SERVER_RIGHTS, allowSongEditing });
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <ThemeProvider theme={createTheme()}>
        <SongActionDialogs
          selectedSongForQueue={{ id: 's', title: 'Song', artist: 'Band' }}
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
