// @vitest-environment happy-dom
import { act } from 'react';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';
import { StageOverlay } from './components/StageOverlay';
import type { StageEngine } from './engine/StageEngine';
import type { StagePlayer } from './engine/types';
import { STAGE_INSTRUMENTS } from './logic/instruments';
import type { Ctx, StageTexts } from './render/common';
import { drawDrums } from './render/drumsView';
import type { ViewContext } from './render/view';
import { useStageTexts } from './useStage';

const PADS = [0, 1, 2, 3, 4, 5, 6, 7];

/** Everything written on the drum pads of the highlighted player. */
function padTexts(texts: StageTexts): string[] {
  const drawn: string[] = [];
  const g = new Proxy(
    {},
    {
      get: (_, key) => (key === 'fillText' ? (text: string) => drawn.push(text) : () => {}),
      set: () => true,
    },
  ) as Ctx;
  const p = {
    notes: [],
    pending: [],
    maxDur: 1,
    pressed: new Set<number>(),
    drumKit: { pads: PADS, mergeToms: false, shown: [] },
  } as unknown as StagePlayer;
  drawDrums({
    g,
    p,
    texts,
    song: { measureStarts: [] },
    w: 800,
    h: 200,
    beat: 0,
    isFocus: true,
    keyLetters: true,
  } as unknown as ViewContext);
  return drawn;
}

const drummer = { no: 1, instrument: STAGE_INSTRUMENTS.drums, part: { name: 'Drums' } };
const engine = {
  state: 'idle',
  mode: 'learn',
  song: { measureStarts: [0] },
  players: [drummer],
  focus: drummer,
} as unknown as StageEngine;

describe('the computer keys named for the drums (#2438)', () => {
  let root: Root;
  let box: HTMLElement;
  let texts: StageTexts;

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    box = document.createElement('div');
    root = createRoot(box);
  });
  afterEach(() => {
    act(() => root.unmount());
    Reflect.deleteProperty(navigator, 'keyboard');
    vi.unstubAllGlobals();
  });

  function Stage() {
    const own = useStageTexts();
    return (
      <button onClick={() => (texts = own)}>
        <StageOverlay engine={engine} onStart={() => {}} onPractise={() => {}} />
      </button>
    );
  }

  /** The letters on the pads and the help line of the start card. */
  async function open(lng: 'de' | 'en', getLayoutMap?: () => Promise<Map<string, string>>) {
    if (getLayoutMap)
      Object.defineProperty(navigator, 'keyboard', { value: { getLayoutMap }, configurable: true });
    const i18n = createInstance();
    await i18n.use(initReactI18next).init({
      lng,
      resources: { de: { translation: de }, en: { translation: en } },
      interpolation: { escapeValue: false }, // as in lib/i18n.ts
    });
    await act(async () =>
      root.render(
        <I18nextProvider i18n={i18n}>
          <Stage />
        </I18nextProvider>,
      ),
    );
    act(() => box.querySelector('button')!.click());
    return { pads: padTexts(texts).slice(0, PADS.length).join(' '), help: box.textContent };
  }

  it('are Ö and Ä in the German app', async () => {
    const { pads, help } = await open('de');
    expect(pads).toBe('D F J K L Ö Ä G');
    expect(help).toContain(
      'D Becken · F Hi-Hat · J Snare · K L Ö Ä Toms (von links) · G Percussion · Leertaste Kick',
    );
  });

  it("are ; and ' in the English app", async () => {
    const { pads, help } = await open('en');
    expect(pads).toBe("D F J K L ; ' G");
    expect(help).toContain(
      "D cymbal · F hi-hat · J snare · K L ; ' toms (from the left) · G percussion · Space kick",
    );
  });

  it('are those of the keyboard where the browser knows it, whatever the app language', async () => {
    const german = new Map([
      ['Semicolon', 'ö'],
      ['Quote', 'ä'],
    ]);
    const { pads, help } = await open('en', () => Promise.resolve(german));
    expect(pads).toBe('D F J K L Ö Ä G');
    expect(help).toContain('K L Ö Ä toms');
  });

  it('follow the app language where the browser refuses to tell the layout', async () => {
    const refused = () => Promise.reject(new DOMException('', 'SecurityError'));
    expect((await open('de', refused)).pads).toBe('D F J K L Ö Ä G');
  });
});
