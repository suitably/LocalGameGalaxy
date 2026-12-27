import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SudokuHeader } from './SudokuHeader';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, o?: { mistakes: number; max: number }) =>
      o ? `${key} ${o.mistakes}/${o.max}` : key,
  }),
}));

const header = (mistakes: number) =>
  renderToString(
    <SudokuHeader
      difficulty="easy"
      onChangeDifficulty={() => {}}
      mistakes={mistakes}
      maxMistakes={3}
      timeElapsed={0}
      isPaused={false}
      onTogglePause={() => {}}
    />,
  );

describe('Sudoku mistake announcement', () => {
  it('is empty without a mistake and names the count after one', () => {
    expect(header(0)).not.toContain('sudoku.wrong_announcement');
    expect(header(1)).toContain('sudoku.wrong_announcement 1/3');
  });
});
