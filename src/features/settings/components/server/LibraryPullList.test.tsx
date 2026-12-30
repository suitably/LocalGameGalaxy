// @vitest-environment happy-dom
/** #2366: the search in the other server's items says so when it finds nothing. */
import { ThemeProvider, createTheme } from '@mui/material';
import { expect, it, vi } from 'vitest';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { typeInto } from '../../../../lib/testing/typeInto';
import { LibraryPullList } from './LibraryPullList';
import type { LibraryPullState } from './useLibraryPull';

vi.mock('react-i18next', async (importOriginal) => {
  const { localeT } = await import('../../../../lib/testing/localeT');
  const t = localeT('en');
  return {
    ...(await importOriginal<object>()),
    useTranslation: () => ({ t, i18n: { language: 'en' } }),
  };
});

const item = {
  kind: 'song',
  id: 's1',
  title: 'Song',
  creator: 'Band',
  folder: 'Band - Song',
  files: 1,
  bytes: 1,
  folderExists: false,
} as const;
const mount = mountForTests();

it('names the words without a match', async () => {
  const pull = {
    status: null,
    items: [item],
    selected: new Set<string>(),
    selection: { items: [], bytes: 0 },
    busy: false,
  } as unknown as LibraryPullState;
  await mount(
    <ThemeProvider theme={createTheme()}>
      <LibraryPullList pull={pull} onStart={() => {}} />
    </ThemeProvider>,
  );
  const search = document.querySelector<HTMLInputElement>('input[type="text"]');
  await typeInto(search, 'band');
  expect(document.body.textContent).toContain('Band – Song');
  expect(document.body.textContent).not.toContain('Nothing found');
  await typeInto(search, 'zzz');
  expect(document.body.textContent).toContain('Nothing found for “zzz”.');
});
