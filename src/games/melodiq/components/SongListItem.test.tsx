// @vitest-environment happy-dom
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contrastOf, renderInMode } from '../../../lib/testing/lightContrast';
import { SongListItem } from './SongListItem';

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

let cleanUp = () => {};
afterEach(() => cleanUp());

describe('chip of a running AI job in the song list (#2396)', () => {
  it.each(['light', 'dark'] as const)('icon and label are readable in %s mode', (mode) => {
    cleanUp = renderInMode(
      mode,
      <MemoryRouter>
        <SongListItem
          song={{ id: 'a', title: 'Title', artist: 'Artist' }}
          onClick={() => {}}
          hasActiveJob
          activeJobType="separate"
        />
      </MemoryRouter>,
    );
    const chip = document.querySelector('.MuiChip-root')!;
    expect(contrastOf(chip.querySelector('svg')!)).toBeGreaterThanOrEqual(3);
    expect(contrastOf(chip.querySelector('.MuiChip-label')!)).toBeGreaterThanOrEqual(4.5);
  });
});
