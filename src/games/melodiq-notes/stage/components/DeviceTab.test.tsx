// @vitest-environment happy-dom
import { createTheme, ThemeProvider } from '@mui/material';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { typeInto } from '../../../../lib/testing/typeInto';
import { DeviceTab } from './DeviceTab';

vi.mock('react-i18next', async (importOriginal) => {
  const { localeT } = await import('../../../../lib/testing/localeT');
  const t = localeT('en');
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t }) };
});
const lib = vi.hoisted(() => ({
  librarySongs: [
    { id: 's1', title: 'In a folder', artist: '', fileName: 'a.xml', folderId: 'f1' },
    { id: 's2', title: 'Loose', artist: '', fileName: 'b.xml' },
  ],
  storedFolders: [],
  folders: [{ id: 'f1', name: 'Songs', songCount: 1 }],
  isSyncing: false,
  handleRemoveFolder: vi.fn(async () => {}),
  handleRemoveSong: vi.fn(async () => {}),
}));
vi.mock('../../hooks/useSongLibrary', () => ({ useSongLibrary: () => lib }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const root = { unmount: () => {} };
beforeEach(async () => {
  vi.clearAllMocks();
  const r = createRoot(document.body.appendChild(document.createElement('div')));
  root.unmount = () => r.unmount();
  await act(async () =>
    r.render(
      <ThemeProvider theme={createTheme()}>
        <DeviceTab onOpenFile={vi.fn()} onPlay={vi.fn()} onPlayBuiltIn={vi.fn()} />
      </ThemeProvider>,
    ),
  );
});
afterEach(() => act(async () => root.unmount()));

const buttons = () => [...document.querySelectorAll<HTMLElement>('button')];
const nameOf = (b: HTMLElement) => b.getAttribute('aria-label') ?? b.textContent;
const tap = (name: string) =>
  act(async () => {
    const button = buttons().find((b) => nameOf(b) === name);
    if (!button) throw new Error(`No button "${name}" in: ${buttons().map(nameOf).join(', ')}`);
    button.click();
  });

it('removes a folder only after the player confirms (#1629)', async () => {
  await tap('Remove "Songs"');
  expect(document.querySelector('[role="dialog"]')).not.toBeNull();
  expect(lib.handleRemoveFolder).not.toHaveBeenCalled();
  await tap('Remove');
  expect(lib.handleRemoveFolder).toHaveBeenCalledExactlyOnceWith('f1');
});

it('offers to remove a song only when it belongs to no folder (#1629)', async () => {
  expect(buttons().map(nameOf)).not.toContain('Remove "In a folder"');
  await tap('Remove "Loose"');
  await tap('Cancel');
  expect(lib.handleRemoveSong).not.toHaveBeenCalled();
  await tap('Remove "Loose"');
  await tap('Remove');
  expect(lib.handleRemoveSong).toHaveBeenCalledExactlyOnceWith('s2');
});

it('says so when no imported score matches the search (#2366)', async () => {
  const search = document.querySelector<HTMLInputElement>('input[type="search"]');
  await typeInto(search, 'loose');
  expect(document.body.textContent).not.toContain('Nothing found');
  await typeInto(search, 'zzz');
  expect(document.body.textContent).toContain('Nothing found for “zzz”.');
});
