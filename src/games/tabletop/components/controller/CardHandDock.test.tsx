// @vitest-environment happy-dom
/** #2208: the hand on a phone can be read, scrolled and operated without a finger. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createInstance } from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CardWidget } from '../../logic/types';
import { wid } from '../../logic/__tests__/routineFixture';
import de from '../../../../../public/locales/de/translation.json';
import en from '../../../../../public/locales/en/translation.json';
import { CardHandDock } from './CardHandDock';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const card = (rank: number, over: Partial<CardWidget> = {}) =>
  wid(`c${rank}`, {
    type: 'card',
    label: `Spades ${rank}`,
    frontContent: { type: 'text', value: `♠ ${rank}` },
    backContent: { type: 'text', value: '' },
    faceUp: true,
    ...over,
  }) as CardWidget;
const hand = (count: number) => Array.from({ length: count }, (_, i) => card(i + 1));

let page: HTMLElement;
let root: Root;
const onSelect = vi.fn();
const onFlick = vi.fn();

async function show(cards: CardWidget[], lang = 'en', selected: string | null = null) {
  const i18n = createInstance();
  await i18n.use(initReactI18next).init({
    lng: lang,
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  act(() =>
    root.render(
      <I18nextProvider i18n={i18n}>
        <CardHandDock
          cards={cards}
          selectedCardId={selected}
          onSelectCard={onSelect}
          onFlickCard={onFlick}
          onPlaySelected={() => {}}
          onFlipCards={() => {}}
        />
      </I18nextProvider>,
    ),
  );
}

/** The element a finger on this card hits: the innermost one that shows its text. */
const face = (text: string) =>
  [...page.querySelectorAll('p')].find((p) => p.textContent === text) as HTMLElement;
const named = (name: string) => page.querySelector<HTMLElement>(`[aria-label="${name}"]`);
const fire = (el: Element, type: string, x: number, y: number) =>
  act(() => {
    const init = { bubbles: true, pointerId: 1, clientX: x, clientY: y };
    el.dispatchEvent(type === 'click' ? new MouseEvent(type, init) : new PointerEvent(type, init));
  });
/** Press, move and let go; like a mouse, the browser sends a click at the end. */
const drag = (el: Element, dx: number, dy: number) => {
  fire(el, 'pointerdown', 100, 100);
  if (dx || dy) fire(el, 'pointermove', 100 + dx, 100 + dy);
  fire(el, 'pointerup', 100 + dx, 100 + dy);
  fire(el, 'click', 100 + dx, 100 + dy);
};

beforeEach(() => {
  page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  vi.clearAllMocks();
});

describe('CardHandDock', () => {
  it('a tap selects the card once', async () => {
    await show(hand(3));
    drag(face('2'), 3, -4);
    expect(onSelect.mock.calls).toEqual([['c2']]);
    expect(onFlick).not.toHaveBeenCalled();
  });

  it.each([
    ['left', -120, 0],
    ['right', 120, 4],
    ['down', 0, 40],
  ])('a movement to the %s selects nothing', async (_, dx, dy) => {
    await show(hand(13));
    drag(face('5'), dx, dy);
    expect(onSelect).not.toHaveBeenCalled();
    expect(onFlick).not.toHaveBeenCalled();
  });

  it('a swipe up plays the card and does not select it', async () => {
    await show(hand(3));
    drag(face('2'), 0, -120);
    expect(onFlick.mock.calls).toEqual([['c2']]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('a swipe the browser takes over for scrolling leaves nothing behind', async () => {
    await show(hand(13));
    fire(face('5'), 'pointerdown', 100, 100);
    fire(face('5'), 'pointermove', 100, 40);
    expect(page.textContent).toContain('Swipe onto the table');
    fire(face('5'), 'pointercancel', 100, 40);
    expect(page.textContent).not.toContain('Swipe onto the table');
    fire(face('5'), 'pointermove', 100, 0);
    fire(face('5'), 'pointerup', 100, 0);
    expect(onFlick).not.toHaveBeenCalled();
    drag(face('5'), 0, 0);
    expect(onSelect.mock.calls).toEqual([['c5']]);
  });

  it.each([
    ['en', 'Swipe onto the table'],
    ['de', 'Auf den Tisch wischen'],
  ])('the swipe hint follows the language (%s)', async (lang, hint) => {
    await show(hand(3), lang);
    expect(page.textContent).not.toContain(hint);
    fire(face('2'), 'pointerdown', 100, 100);
    fire(face('2'), 'pointermove', 100, 60);
    expect(page.textContent).toContain(hint);
  });

  it('a card has a name, a state and works with the keyboard', async () => {
    await show(hand(3), 'en', 'c3');
    const second = named('Spades 2')!;
    expect(second.getAttribute('role')).toBe('button');
    expect(second.tabIndex).toBe(0);
    expect(second.getAttribute('aria-pressed')).toBe('false');
    expect(named('Spades 3')!.getAttribute('aria-pressed')).toBe('true');
    act(() => {
      second.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    });
    expect(onSelect.mock.calls).toEqual([['c2']]);
  });

  it('a key works after a swipe up that was let go too early (touch sends no click then)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      await show(hand(3));
      fire(face('2'), 'pointerdown', 100, 100);
      fire(face('2'), 'pointermove', 100, 60);
      fire(face('2'), 'pointerup', 100, 60);
      vi.advanceTimersByTime(1000);
      act(() => {
        named('Spades 2')!.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
        );
      });
    } finally {
      vi.useRealTimers();
    }
    expect(onFlick).not.toHaveBeenCalled();
    expect(onSelect.mock.calls).toEqual([['c2']]);
  });

  it('a face-down card is not named', async () => {
    await show([card(1), card(2, { faceUp: false })]);
    expect(named('Spades 2')).toBeNull();
    expect(named('Card back')).not.toBeNull();
  });

  it('shows the last card after drawing into a hand that scrolls', async () => {
    await show(hand(13));
    const row = page.querySelector<HTMLElement>('[data-testid="hand-row"]')!;
    Object.defineProperty(row, 'scrollWidth', { value: 500 });
    expect(row.scrollLeft).toBe(0);
    await show(hand(14));
    expect(row.scrollLeft).toBe(500);
    row.scrollLeft = 40;
    await show(hand(13));
    expect(row.scrollLeft).toBe(40);
  });

  it('a card with its own text has it in the corner that stays visible (#2255)', async () => {
    const own = (rank: number, value: string) =>
      card(rank, { label: '', frontContent: { type: 'text', value, color: '#b91c1c' } });
    await show([own(1, '+2'), own(2, 'Draw 4'), own(3, 'Go back to the start'), card(4)]);
    const corner = (name: string) =>
      [...(named(name)!.querySelector('[data-testid="card-index"]')?.children ?? [])].map(
        (line) => line.textContent,
      );
    expect(corner('+2')).toEqual(['+2']);
    expect(corner('Draw 4')).toEqual(['Dra', '4']);
    // A long text starts in the corner itself; a playing card has its own index.
    expect(corner('Go back to the start')).toEqual([]);
    expect(corner('Spades 4')).toEqual([]);
  });
});
