// @vitest-environment happy-dom
/** #2232: the song menu offers AI jobs that change a song only to a server key that may do so. */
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

const noop = () => {};

/** The AI entries in the menu of a song on the server. */
async function aiEntries(
  allowSongEditing: boolean,
  song: Partial<SongMeta>,
  phoneRole?: string,
): Promise<string[]> {
  vi.mocked(useServerRights).mockReturnValue({ ...ALL_SERVER_RIGHTS, allowSongEditing });
  const root = createRoot(document.createElement('div'));
  await act(async () =>
    root.render(
      <ThemeProvider theme={createTheme()}>
        <SongActionDialogs
          selectedSongForQueue={{ id: 's', title: 'Song', artist: 'Band', ...song }}
          queueDialogOpen
          setQueueDialogOpen={noop}
          isTVConnected={false}
          handleSelectSong={noop}
          addNext={noop}
          addToQueue={noop}
          refreshSongs={async () => {}}
          setFeedbackMessage={noop}
          isClient={phoneRole !== undefined}
          clientRole={phoneRole}
        />
      </ThemeProvider>,
    ),
  );
  cleanup = () => act(() => root.unmount());
  const text = document.body.textContent ?? '';
  return ['separate_vocals_title', 'full_sync_title'].filter((entry) => text.includes(entry));
}

const separated = { hasSeparation: true };
const both = ['separate_vocals_title', 'full_sync_title'];

it('offers only the first separation without the right to edit songs', async () => {
  expect(await aiEntries(false, {})).toEqual(['separate_vocals_title']);
});

it('offers nothing for a song with stems without the right', async () => {
  expect(await aiEntries(false, separated)).toEqual([]);
});

it('offers both with the right', async () => {
  expect(await aiEntries(true, separated)).toEqual(both);
});

it('offers both to an admin phone, which asks through the host', async () => {
  expect(await aiEntries(false, separated, 'admin')).toEqual(both);
});
