import type { ComponentProps } from 'react';
import { beforeAll, describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { ThemeProvider } from '@mui/material/styles';
import en from '../../../../public/locales/en/translation.json';
import { baseTheme } from '../../../lib/theme';
import { INITIAL_KNIFFEL_STATE } from '../logic/kniffelReducer';
import { evaluatePossibleScores } from '../logic/kniffelScoring';
import { KniffelBoard } from './KniffelBoard';
import { KniffelScoreInput } from './KniffelScoreInput';

const noop = () => {};

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { translation: en } } });
});

const board = (props: Partial<ComponentProps<typeof KniffelBoard>> = {}) =>
  renderToStaticMarkup(
    <ThemeProvider theme={baseTheme}>
      <KniffelBoard
        players={INITIAL_KNIFFEL_STATE.players}
        activePlayerIndex={0}
        possibleScores={evaluatePossibleScores([5, 5, 5, 2, 2])}
        rollCount={1}
        onScoreCategory={noop}
        onSwitchPlayer={noop}
        showDice
        {...props}
      />
    </ThemeProvider>,
  );

/** Text of the active player's cell of a category. */
const cell = (html: string, category: string) =>
  new RegExp(`data-room-target="kniffel\\.score\\.${category}\\.0"[^>]*>([^<]*)<`).exec(html)?.[1];

describe('Five Dice after a roll (#1289)', () => {
  it('says "1 point possible", not "1 points" (#2442)', () => {
    const html = board({ possibleScores: evaluatePossibleScores([1, 2, 2, 3, 6]) });
    expect(html).toContain(': 1 point possible"');
    expect(html).toContain(': 4 points possible"');
  });

  it('shows the points in the fields that can be scored', () => {
    const html = board();
    expect(cell(html, 'fives')).toBe('15');
    expect(cell(html, 'full_house')).toBe('25');
    expect(cell(html, 'chance')).toBe('19');
    expect(html).toContain('15 points possible');
  });

  it('keeps the dash where the dice are worth nothing', () => {
    expect(cell(board(), 'ones')).toBe('–');
  });

  it('shows no points before the first roll or when it is not your turn', () => {
    expect(cell(board({ rollCount: 0 }), 'fives')).toBe('–');
    expect(cell(board({ disabled: true }), 'fives')).toBe('–');
  });
});

describe('Five Dice score dialog (#1289)', () => {
  const input = (calculatedScore: number) =>
    renderToStaticMarkup(
      <KniffelScoreInput
        category="ones"
        showDice
        calculatedScore={calculatedScore}
        onConfirm={noop}
        onCancel={noop}
      />,
    );

  it('names the points, and still lets the player strike the field', () => {
    expect(input(15)).toContain('Score 15 points');
    expect(input(1)).toContain('Score 1 point<');
    expect(input(15)).toContain('Strike (0)');
  });

  it('offers only the strike when the dice are worth nothing', () => {
    expect(input(0)).toContain('Strike (0)');
    expect(input(0)).not.toMatch(/0 points|0 Score/);
  });
});
