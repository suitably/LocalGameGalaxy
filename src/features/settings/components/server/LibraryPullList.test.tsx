// @vitest-environment happy-dom
/** #2366: the search in the other server's items says so when it finds nothing. */
import { ThemeProvider, createTheme } from '@mui/material';
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { libraryShareApi, type LyricsOffers } from '../../../../lib/companion/libraryShareApi';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { localeT } from '../../../../lib/testing/localeT';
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

vi.mock('../../../../lib/companion/libraryShareApi', () => ({
  libraryShareApi: { lyricsOffers: vi.fn() },
}));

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
const none: LyricsOffers = { checking: false, total: 0, checked: 0, failed: 0, offers: [] };
beforeEach(() => {
  vi.mocked(libraryShareApi.lyricsOffers).mockResolvedValue(none);
});

it('names the words without a match', async () => {
  const pull = {
    status: null,
    items: [item],
    list: { status: 'ready' },
    selected: new Set<string>(),
    selection: { items: [], bytes: 0 },
    busy: false,
  } as unknown as LibraryPullState;
  await mount(
    <ThemeProvider theme={createTheme()}>
      <LibraryPullList pull={pull} onStart={() => {}} onTakeLyrics={() => {}} />
    </ThemeProvider>,
  );
  const search = document.querySelector<HTMLInputElement>('input[type="text"]');
  await typeInto(search, 'band');
  expect(document.body.textContent).toContain('Band – Song');
  expect(document.body.textContent).not.toContain('Nothing found');
  await typeInto(search, 'zzz');
  expect(document.body.textContent).toContain('Nothing found for “zzz”.');
});

it.each(['de', 'en'] as const)('tells a running copy from a finished one (%s, #2528)', (lang) => {
  const label = (status: string) => localeT(lang)(`server.library_share.status.${status}`);
  const all = ['pending', 'running', 'done', 'differs', 'present', 'error', 'cancelled'].map(label);
  expect(new Set(all).size).toBe(all.length);
});

it('takes lyrics only when asked, per song or for all AI-synced ones', async () => {
  vi.mocked(libraryShareApi.lyricsOffers).mockResolvedValue({
    ...none,
    offers: [
      {
        id: 's1',
        title: 'Song',
        artist: 'Band',
        theirs: { changedAt: 1, aiSync: 'Big PC' },
        ours: { changedAt: 1, aiSync: null },
      },
    ],
  });
  const onTake = vi.fn();
  const pull = {
    status: null,
    items: [item],
    list: { status: 'ready' },
    selected: new Set<string>(),
    selection: { items: [], bytes: 0 },
    busy: false,
  } as unknown as LibraryPullState;
  await mount(
    <ThemeProvider theme={createTheme()}>
      <LibraryPullList pull={pull} onStart={() => {}} onTakeLyrics={onTake} />
    </ThemeProvider>,
  );
  expect(document.body.textContent).toContain('AI-synced on Big PC');
  expect(onTake).not.toHaveBeenCalled();
  const t = localeT('en');
  for (const label of [
    t('server.library_share.lyrics.take'),
    t('server.library_share.lyrics.take_all', { count: 1 }),
  ]) {
    await act(async () =>
      [...document.querySelectorAll('button')].find((b) => b.textContent === label)?.click(),
    );
  }
  const request = { kind: 'song', id: 's1', lyrics: true };
  expect(onTake.mock.calls).toEqual([[[request]], [[request]]]);
});
