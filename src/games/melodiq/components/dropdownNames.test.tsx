/** A screen reader says what each dropdown of the settings and dialogs is for (#2432). */
// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';
import { dropdownNames } from '../../../lib/testing/dropdownNames';
import { fakeMicrophone } from '../../../lib/testing/fakeMicrophone';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { AddToPlaylistDialog } from './AddToPlaylistDialog';
import { AutoplaySettings } from './AutoplaySettings';
import { ClientSettings } from './ClientSettings';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key.split('.').pop()!, i18n: { language: 'en' } }),
}));

const show = mountForTests();
const nothing = () => {};
let mic: ReturnType<typeof fakeMicrophone> | undefined;
afterEach(() => {
  mic?.restore();
  mic = undefined;
});

it('microphone and display mode of a singer', async () => {
  mic = fakeMicrophone('granted');
  await show(<ClientSettings />);
  expect(dropdownNames()).toEqual(['microphone', 'display_mode']);
});

it('autoplay with and without singers', async () => {
  await show(
    <AutoplaySettings
      noPlayersDelay={0}
      withPlayersDelay={0}
      onNoPlayersDelayChange={nothing}
      onWithPlayersDelayChange={nothing}
    />,
  );
  expect(dropdownNames()).toEqual(['autoplay_no_singers', 'autoplay_singers']);
});

it('playlist a song goes to', async () => {
  await show(
    <AddToPlaylistDialog
      open
      playlists={[{ id: 'p', name: 'Party' }]}
      selectedPlaylistId="p"
      newPlaylistName=""
      onSelectPlaylist={nothing}
      onNameChange={nothing}
      onClose={nothing}
      onConfirm={nothing}
    />,
  );
  expect(dropdownNames()).toEqual(['add_to_playlist']);
});
