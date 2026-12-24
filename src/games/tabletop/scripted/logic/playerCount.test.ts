import { beforeAll, expect, it } from 'vitest';
import i18next from 'i18next';
import en from '../../../../../public/locales/en/translation.json';
import { playersNeeded } from './playerCount';

beforeAll(async () => {
  await i18next.init({ lng: 'en', resources: { en: { translation: en } } });
});

it('names one number when only one fits, a range otherwise (#1289)', () => {
  expect(playersNeeded(i18next.t, { minPlayers: 3, maxPlayers: 3 })).toBe(
    'This game needs exactly 3 players.',
  );
  expect(playersNeeded(i18next.t, { minPlayers: 2, maxPlayers: 6 })).toBe(
    'This game needs 2 to 6 players.',
  );
});
