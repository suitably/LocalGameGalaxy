// @vitest-environment happy-dom
/** #2255: a covered card with its own text can be told apart in the hand on the table. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../../lib/storage';
import type { CardWidget } from '../../logic/types';
import { wid } from '../../logic/__tests__/routineFixture';
import { HEX_CLIP_PATH } from '../../logic/types';
import { HandFan } from './HandFan';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let page: HTMLElement;
let root: Root;

function show(cards: Partial<CardWidget>[]) {
  const slots = cards.map((over, i) => {
    const card = wid(`c${i}`, {
      type: 'card',
      label: '',
      backContent: { type: 'text', value: '' },
      faceUp: true,
      ...over,
    }) as CardWidget;
    return { key: card.id, card, count: 1 };
  });
  act(() => root.render(<HandFan slots={slots} onCardPointerDown={() => {}} />));
  return [...page.querySelectorAll<HTMLElement>('[data-testid="hand-fan-card"]')];
}
const own = (value: string, over: Partial<CardWidget> = {}): Partial<CardWidget> => ({
  frontContent: { type: 'text', value, color: '#b91c1c' },
  ...over,
});
const index = (card: HTMLElement) => card.querySelector('[data-testid="card-index"]');

beforeEach(() => {
  page = document.createElement('div');
  document.body.append(page);
  root = createRoot(page);
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
  storage.remove(STORAGE_KEYS.TEXT_SIZE);
});

describe('HandFan (#2255)', () => {
  it('shows the index at the same size on narrow, standard and wide cards', () => {
    const cards = show([
      own('+2', { width: 50, height: 75 }),
      own('+4', { width: 80, height: 120 }),
      own('Skip', { width: 200, height: 300 }),
    ]);
    expect(cards.map((card) => index(card)?.textContent)).toEqual(['+2', '+4', 'Ski']);
    const scales = cards.map((card) => {
      let el = index(card)?.parentElement;
      while (el && !getComputedStyle(el).transform.startsWith('scale')) el = el.parentElement;
      return el && getComputedStyle(el).transform;
    });
    expect(scales).toEqual(Array(3).fill('scale(0.9)'));
  });

  it('keeps the text of a card without corners in the middle', () => {
    const [hex] = show([own('+2', { width: 210, height: 182, clipPath: HEX_CLIP_PATH })]);
    expect(index(hex)).toBeNull();
    expect(hex.textContent).toBe('+2');
  });

  it('widens the strip with the text size', () => {
    const step = () => {
      const cards = show(Array.from({ length: 20 }, (_, i) => own(String(i))));
      return parseFloat(getComputedStyle(cards[1]).left);
    };
    expect(step()).toBe(22);
    storage.set(STORAGE_KEYS.TEXT_SIZE, 'xlarge');
    act(() => root.render(null));
    expect(step()).toBe(29);
  });
});
