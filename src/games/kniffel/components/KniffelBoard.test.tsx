// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider } from '@mui/material/styles';
import { appTheme } from '../../../lib/theme';
import { createEmptyScores } from '../logic/kniffelReducer';
import { evaluatePossibleScores } from '../logic/kniffelScoring';
import { KniffelBoard } from './KniffelBoard';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('../../../lib/defaultPlayerName', () => ({ defaultPlayerName: (n: number) => `P${n}` }));

describe('KniffelBoard', () => {
  let root: Root;
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    root = createRoot(document.body.appendChild(document.createElement('div')));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
    vi.unstubAllGlobals();
  });

  const show = (showDice: boolean, rollCount: number) =>
    act(() =>
      root.render(
        <ThemeProvider theme={appTheme}>
          <KniffelBoard
            players={[{ id: 'a', name: 'Anna', scores: { ...createEmptyScores(), chance: 11 } }]}
            activePlayerIndex={0}
            possibleScores={evaluatePossibleScores([6, 6, 6, 6, 5])}
            rollCount={rollCount}
            onScoreCategory={() => {}}
            onSwitchPlayer={() => {}}
            showDice={showDice}
          />
        </ThemeProvider>,
      ),
    );
  const box = (category: string) =>
    document.querySelector<HTMLButtonElement>(`[data-room-target="kniffel.score.${category}.0"]`)!;

  it('offers only empty boxes for a roll', () => {
    show(true, 1);
    expect(box('chance').disabled).toBe(true);
    expect(box('sixes').disabled).toBe(false);
  });

  it('lets a typed-in score be corrected when the dice are hidden', () => {
    show(false, 0);
    expect(box('chance').disabled).toBe(false);
  });
});
