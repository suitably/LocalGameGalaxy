// @vitest-environment happy-dom
/** The song search says so when it finds nothing (#2366); its label is not cut off (#2391). */
import { ThemeProvider, createTheme } from '@mui/material';
import { expect, it, vi } from 'vitest';
import { listLibrarySongs, type CompanionSong } from '../../../../lib/companion/songScoresApi';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { spaceAboveLabel } from '../../../../lib/testing/spaceAboveLabel';
import { typeInto } from '../../../../lib/testing/typeInto';
import { SongChoiceDialog } from './SongChoiceDialog';

vi.mock('react-i18next', async (importOriginal) => {
  const { localeT } = await import('../../../../lib/testing/localeT');
  const t = localeT('en');
  return { ...(await importOriginal<object>()), useTranslation: () => ({ t }) };
});
vi.mock('../../../../lib/companion/songScoresApi', () => ({ listLibrarySongs: vi.fn() }));

const SONG = { id: 's1', title: 'Song', artist: 'Band' } as CompanionSong;
const mount = mountForTests();
const show = (mode: 'save' | 'move') =>
  mount(
    <ThemeProvider theme={createTheme()}>
      <SongChoiceDialog
        mode={mode}
        score={{ title: 'Score', artist: '' }}
        onChoose={() => {}}
        onCancel={() => {}}
      />
    </ThemeProvider>,
  );
const text = () => document.body.textContent;
const type = (value: string) => typeInto(document.querySelector('input'), value);

it.each(['move', 'save'] as const)('%s: names the words without a match', async (mode) => {
  vi.mocked(listLibrarySongs).mockResolvedValue([SONG]);
  await show(mode);
  await type('band');
  expect(text()).not.toContain('Nothing found');
  await type(' zzz ');
  expect(text()).toContain('Nothing found for “zzz”.');
  // saving as a new song stays possible
  expect(text()?.includes('New song')).toBe(mode === 'save');
});

it('says nothing about matches while the songs load', async () => {
  vi.mocked(listLibrarySongs).mockReturnValue(new Promise(() => {}));
  await show('move');
  await type('zzz');
  expect(text()).not.toContain('Nothing found');
});

it.each(['move', 'save'] as const)('%s: leaves room for the label of the search', async (mode) => {
  vi.mocked(listLibrarySongs).mockResolvedValue([SONG]);
  await show(mode);
  expect(spaceAboveLabel('Search artist or title')).toBeGreaterThanOrEqual(8);
});
