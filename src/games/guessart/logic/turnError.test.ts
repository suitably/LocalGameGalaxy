import type { TFunction } from 'i18next';
import { expect, it } from 'vitest';
import { localeT } from '../../../lib/testing/localeT';
import { TurnError, turnErrorText } from './turnError';

const de = localeT('de') as unknown as TFunction;
const en = localeT('en') as unknown as TFunction;

it.each([
  [
    new TurnError('game_gone', 'Local game not found'),
    'This game is no longer on this device.',
    'Dieses Spiel gibt es auf diesem Gerät nicht mehr.',
  ],
  [
    new TurnError('turn_over', 'Hints only available during guessing phase'),
    'This turn has already been played. The game has moved on.',
    'Dieser Zug ist schon gespielt. Das Spiel ist weiter.',
  ],
  [
    new Error('Active round missing'),
    'That could not be saved. Try again.',
    'Das ließ sich nicht speichern. Versuch es noch einmal.',
  ],
  [
    'no Error at all',
    'That could not be saved. Try again.',
    'Das ließ sich nicht speichern. Versuch es noch einmal.',
  ],
])('%s has its sentence in both languages', (error, english, german) => {
  expect(turnErrorText(en, error)).toBe(english);
  expect(turnErrorText(de, error)).toBe(german);
});
