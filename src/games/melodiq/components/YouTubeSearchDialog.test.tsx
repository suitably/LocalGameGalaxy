// @vitest-environment happy-dom
/** #2366: a search that finds nothing says so, unlike a dialog that has not searched yet. */
import { ThemeProvider, createTheme } from '@mui/material';
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { typeInto } from '../../../lib/testing/typeInto';
import { melodiqFetch } from '../api/melodiqFetch';
import { YouTubeSearchDialog } from './YouTubeSearchDialog';

vi.mock('react-i18next', async (importOriginal) => {
  const { localeT } = await import('../../../lib/testing/localeT');
  const t = localeT('en');
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t }) };
});
vi.mock('../api/melodiqFetch', () => ({ melodiqFetch: vi.fn() }));

const NOTHING = 'Nothing found for “zzz”. You can also paste a YouTube link.';
const VIDEO = { id: 'v', title: 'A video', uploader: 'Someone', duration_string: '3:00', url: 'u' };

const mount = mountForTests();
beforeEach(() => vi.mocked(melodiqFetch).mockReset().mockResolvedValue([]));

const open = (initialQuery: string) =>
  mount(
    <ThemeProvider theme={createTheme()}>
      <YouTubeSearchDialog
        open
        initialQuery={initialQuery}
        onClose={() => {}}
        onSelectUrl={() => {}}
      />
    </ThemeProvider>,
  );
const text = () => document.body.textContent;
const type = (value: string) =>
  typeInto(document.querySelector<HTMLInputElement>('input[type="text"]'), value);
const search = () =>
  act(async () => document.querySelector<HTMLElement>('[aria-label="Search"]')?.click());

it('names the words YouTube found nothing for, also while new ones are typed', async () => {
  await open('zzz');
  expect(text()).toContain(NOTHING);
  await type('zzz top');
  expect(text()).toContain(NOTHING);
  vi.mocked(melodiqFetch).mockResolvedValue([VIDEO]);
  await search();
  expect(text()).toContain('A video');
  expect(text()).not.toContain('Nothing found');
});

it('says nothing about results before the first search', async () => {
  await open('');
  await type('zzz');
  expect(text()).not.toContain('Nothing found');
  await search();
  expect(text()).toContain(NOTHING);
});

it('a pasted link takes the place of the message', async () => {
  await open('zzz');
  await type('https://youtu.be/x');
  expect(text()).toContain('Valid URL detected');
  expect(text()).not.toContain('Nothing found');
});
