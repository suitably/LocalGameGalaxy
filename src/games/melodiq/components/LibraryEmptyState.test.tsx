// @vitest-environment happy-dom
/** #2598: an empty library speaks of a failed connection only when there is a server. */
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setHelperServer } from '../../../lib/companion/companionSettings';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { LibraryEmptyState } from './LibraryEmptyState';

const folder = vi.hoisted(() => ({ current: {} as object }));
vi.mock('react-i18next', async (importOriginal) => {
  const { localeT } = await import('../../../lib/testing/localeT');
  const t = localeT('en');
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t }) };
});
vi.mock('../hooks/useSongsCore', () => ({
  useSongs: () => ({ localLibrary: folder.current }),
}));

const show = mountForTests();
const buttons = () => [...document.querySelectorAll('button')].map((b) => b.textContent);
const open = (hasConnectionError = false) =>
  show(
    <MemoryRouter>
      <LibraryEmptyState
        hasConnectionError={hasConnectionError}
        isLoading={false}
        songsLength={0}
        isOnlineSearch={false}
        refreshSongs={() => {}}
      />
    </MemoryRouter>,
  );

beforeEach(() => {
  folder.current = { isSupported: true };
});
afterEach(() => localStorage.clear());

it('offers a folder and the server setup without a server', async () => {
  await open();
  expect(document.body.textContent).toContain('Your library is empty');
  expect(buttons()).toEqual(['Open local folder', 'Set up a server']);
});

it('offers the server setup in a browser that opens no folders', async () => {
  folder.current = { isSupported: false };
  await open();
  expect(buttons()).toEqual(['Set up a server']);
});

it('asks for the access a picked folder lost', async () => {
  folder.current = { isSupported: true, hasFolder: true, permissionStatus: 'prompt' };
  await open();
  expect(buttons()).toEqual(['Grant access', 'Set up a server']);
});

it('offers only the folder when the server has no songs', async () => {
  setHelperServer('http://server:3000', 'token');
  await open();
  expect(buttons()).toEqual(['Open local folder']);
});

it('keeps "Cannot connect" and "Retry" for a server that was set up', async () => {
  setHelperServer('http://server:3000', 'token');
  await open(true);
  expect(document.body.textContent).toContain('Cannot connect to the Nexumia server');
  expect(buttons()).toContain('Retry connection');
});
