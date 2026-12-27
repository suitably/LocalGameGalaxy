// @vitest-environment happy-dom
/** #1764: the board view of a room device deals into the hand of its own seat. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TabletopAction, TabletopGameState } from '../../logic/tabletopReducer';
import type { TabletopWidget } from '../../logic/types';
import { TabletopSurface } from './TabletopSurface';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const w = (id: string, extra: object) =>
  ({ id, x: 0, y: 0, width: 80, height: 120, zIndex: 1, ...extra }) as unknown as TabletopWidget;
const widgets = Object.fromEntries(
  [
    w('deck', { type: 'deck', cardIds: ['c'], backContent: { type: 'text', value: '' } }),
    w('c', { type: 'card', inPile: true, pileId: 'deck' }),
    ...[0, 1, 2].flatMap((i) => [
      w(`h${i}`, { type: 'holder', isHand: true, ownerSeat: i, childIds: [] }),
      w(`s${i}`, { type: 'seat', index: i, color: '#123456', label: `Seat ${i}`, hand: `h${i}` }),
    ]),
  ].map((x) => [x.id, x]),
);
const state = {
  game: { id: 'g', name: 'G', table: { width: 800, height: 600 }, widgets },
  flyingCards: [],
} as unknown as TabletopGameState;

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

const pointer = (type: string) =>
  new PointerEvent(type, { bubbles: true, isPrimary: true, button: 0, clientX: 5, clientY: 5 });

describe('board view of a room seat', () => {
  it('a tap on the deck deals into the own hand, and the seat chips cannot be pressed', async () => {
    const sent: TabletopAction[] = [];
    await act(async () =>
      root.render(<TabletopSurface state={state} dispatch={(a) => sent.push(a)} viewerSeat={2} />),
    );
    const deck = page.querySelector('[data-widget-id="deck"]')!;
    const target = deck.querySelector('*') ?? deck;
    await act(async () => target.dispatchEvent(pointer('pointerdown')));
    await act(async () => window.dispatchEvent(pointer('pointerup')));
    expect(sent.map((a) => a.type)).toEqual(['DRAW_CARD', 'SNAP_TO_HOLDER']);
    expect(sent[1].payload).toMatchObject({ widgetId: 'c', holderId: 'h2' });

    expect(page.querySelector('[aria-label="games.tabletop.spectator"]')).toBeNull();
    expect(page.querySelector('[role="button"]')).toBeNull();
  });
});
