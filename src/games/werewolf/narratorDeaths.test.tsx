// @vitest-environment happy-dom
/** The narrator tells who died in whole sentences, for one death and for several (#2446). */
import { act } from 'react';
import { createInstance } from 'i18next';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import de from '../../../public/locales/de/translation.json';
import en from '../../../public/locales/en/translation.json';
import { DayPhase } from './components/DayPhase';
import { narration } from './hooks/useWerewolfRoom';
import { roomNewsText } from './logic/roomNewsText';
import type { Player } from './logic/types';
import type { WerewolfRoomView } from './logic/werewolfRoomView';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const NAMES = ['Anna', 'Ben', 'Cleo'];
const players: Player[] = NAMES.map((name) => ({
  id: name,
  name,
  role: 'VILLAGER',
  isAlive: true,
  needsToAct: false,
  powerState: {},
}));

const i18nIn = (lng: 'de' | 'en') => {
  const i18n = createInstance();
  void i18n.use(initReactI18next).init({
    lng,
    initAsync: false,
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  return i18n;
};

/** What the browser is asked to read aloud. */
let spoken: string[] = [];
let root: Root | undefined;

beforeEach(() => {
  spoken = [];
  vi.stubGlobal(
    'SpeechSynthesisUtterance',
    class {
      text: string;
      constructor(text: string) {
        this.text = text;
      }
    },
  );
  vi.stubGlobal('speechSynthesis', {
    getVoices: () => [],
    cancel: () => {},
    speak: ({ text }: { text: string }) => spoken.push(text),
  });
});
afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('one device', () => {
  it.each([
    ['de', 0, 'Es ist ein neuer Tag. Niemand ist gestorben.'],
    ['de', 1, 'Es ist ein neuer Tag. Anna ist heute Nacht gestorben.'],
    ['de', 2, 'Es ist ein neuer Tag. Anna und Ben sind heute Nacht gestorben.'],
    ['de', 3, 'Es ist ein neuer Tag. Anna, Ben und Cleo sind heute Nacht gestorben.'],
    ['en', 0, 'It is a new day. No one died last night.'],
    ['en', 1, 'It is a new day. Anna died last night.'],
    ['en', 2, 'It is a new day. Anna and Ben died last night.'],
    ['en', 3, 'It is a new day. Anna, Ben, and Cleo died last night.'],
  ] as const)('%s, %i deaths', (lng, deaths, text) => {
    root = createRoot(document.body.appendChild(document.createElement('div')));
    act(() =>
      root!.render(
        <I18nextProvider i18n={i18nIn(lng)}>
          <DayPhase
            players={players}
            round={1}
            onNextPhase={() => {}}
            removedPlayerIds={NAMES.slice(0, deaths)}
            nightDecisions={[]}
          />
        </I18nextProvider>,
      ),
    );
    expect(new Set(spoken)).toEqual(new Set([text]));
  });
});

describe('party room', () => {
  const morning = (deaths: number) =>
    ({
      phase: 'DAY',
      players,
      victims: NAMES.slice(0, deaths),
      news: [],
    }) as unknown as WerewolfRoomView;

  it.each([
    ['de', 0, 'Es wird Morgen. Heute Nacht ist niemand gestorben.'],
    ['de', 1, 'Es wird Morgen. Anna ist heute Nacht gestorben.'],
    ['de', 2, 'Es wird Morgen. Anna und Ben sind heute Nacht gestorben.'],
    ['en', 0, 'Morning. Nobody died last night.'],
    ['en', 1, 'Morning. Anna died last night.'],
    ['en', 2, 'Morning. Anna and Ben died last night.'],
  ] as const)('%s, %i deaths in the morning', (lng, deaths, text) => {
    expect(narration(morning(deaths), i18nIn(lng).t)).toBe(text);
  });

  it.each([
    ['de', 2, 'Anna wurde vom Dorf hinausgewählt. Ben ist an gebrochenem Herzen gestorben.'],
    [
      'de',
      3,
      'Anna wurde vom Dorf hinausgewählt. Ben und Cleo sind an gebrochenem Herzen gestorben.',
    ],
    ['en', 2, 'Anna was voted out. Ben died of a broken heart.'],
    ['en', 3, 'Anna was voted out. Ben and Cleo died of a broken heart.'],
  ] as const)('%s, voted out with lovers, %i deaths', (lng, deaths, text) => {
    const news = { type: 'VOTE' as const, deaths: NAMES.slice(0, deaths) };
    expect(roomNewsText(news, morning(0), i18nIn(lng).t)).toBe(text);
  });
});
