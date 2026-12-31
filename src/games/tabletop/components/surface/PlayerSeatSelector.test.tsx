// @vitest-environment happy-dom
/** #2440: what a seat chip is called (tooltip and screen reader name), in both app languages. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { afterEach, beforeEach, expect, it } from 'vitest';
import de from '../../../../../public/locales/de/translation.json';
import en from '../../../../../public/locales/en/translation.json';
import type { SeatWidget } from '../../logic/types';
import { PlayerSeatSelector } from './PlayerSeatSelector';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const seat = (index: number, extra: Partial<SeatWidget> = {}) =>
  ({ id: `s${index}`, type: 'seat', index, color: '#123456', ...extra }) as SeatWidget;
const seats = [seat(0), seat(1), seat(2, { player: 'Ada & Bo' }), seat(3, { label: 'North' })];

let page: HTMLElement;
let root: Root;
beforeEach(() => {
  page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

async function chipNames(lng: 'de' | 'en', onSelectSeat?: () => void): Promise<string[]> {
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({
    lng,
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  await act(async () =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <PlayerSeatSelector seats={seats} currentSeatId="s0" onSelectSeat={onSelectSeat} />
      </I18nextProvider>,
    ),
  );
  return [...page.querySelectorAll('[aria-label]')]
    .map((chip) => chip.getAttribute('aria-label') ?? '')
    .slice(0, seats.length);
}

it.each([
  [
    'en',
    [
      'Player 1 (you)',
      'Player 2 – tap to sit down',
      'Player 3 (Ada & Bo)',
      'North – tap to sit down',
    ],
  ],
  [
    'de',
    [
      'Spieler 1 (du)',
      'Spieler 2 – zum Hinsetzen antippen',
      'Spieler 3 (Ada & Bo)',
      'North – zum Hinsetzen antippen',
    ],
  ],
] as const)('names the seat chips in %s', async (lng, names) => {
  expect(await chipNames(lng, () => {})).toEqual(names);
});

it('does not offer a seat that cannot be taken', async () => {
  expect(await chipNames('en')).toEqual([
    'Player 1 (you)',
    'Player 2',
    'Player 3 (Ada & Bo)',
    'North',
  ]);
});
