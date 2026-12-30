// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Button } from '@mui/material';
import { contrastOf, renderLight } from '../../../lib/testing/lightContrast';
import type { SchwimmenHistoryEntry } from '../logic/savedCardGame';
import { SchwimmenBlitzDialog, SchwimmenHistoryDialog } from './SchwimmenDialogs';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const entry = (round: number, isBlitz: boolean): SchwimmenHistoryEntry => ({
  round,
  description: 'Ada',
  losers: ['p1'],
  isBlitz,
  snapshot: [],
});

let cleanUp = () => {};
afterEach(() => cleanUp());

describe('SchwimmenHistoryDialog in light mode (#2368)', () => {
  const rounds = () => {
    cleanUp = renderLight(
      <SchwimmenHistoryDialog
        open
        entries={[entry(2, true), entry(1, false)]}
        onClose={() => {}}
      />,
    );
    return [...document.querySelectorAll('.MuiDialogContent-root .MuiTypography-subtitle2')];
  };

  it('every round title is readable', () => {
    const titles = rounds();
    expect(titles).toHaveLength(2);
    for (const title of titles) expect(contrastOf(title)).toBeGreaterThanOrEqual(4.5);
  });

  it('a bolt, not the colour, marks the round that ended with Feuer', () => {
    expect(rounds().map((title) => title.querySelectorAll('svg').length)).toEqual([1, 0]);
  });
});

describe('SchwimmenBlitzDialog (#2374)', () => {
  it('confirms with the primary button of the theme, without a colour of its own', () => {
    const ada = { id: 'p1', name: 'Ada', lives: 3, isSwimming: false, isEliminated: false };
    cleanUp = renderLight(
      <>
        <Button id="plain" variant="contained" />
        <SchwimmenBlitzDialog
          player={{ ...ada, score: 0, roundScores: [], bids: [], tricksWon: [] }}
          onCancel={() => {}}
          onConfirm={() => {}}
        />
      </>,
    );
    const look = (selector: string) => {
      const { backgroundColor, color } = getComputedStyle(document.querySelector(selector)!);
      return { backgroundColor, color };
    };
    expect(look('.MuiDialogActions-root .MuiButton-contained')).toEqual(look('#plain'));
  });
});
