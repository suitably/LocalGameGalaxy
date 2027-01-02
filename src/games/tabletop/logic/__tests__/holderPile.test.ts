/** #2701: a holder with a pile puts every card it gets into that pile, drawn or dropped. */
import { describe, expect, it } from 'vitest';
import { normalizePcioWidgets } from '../pcioNormalizer';
import { tabletopReducer, type TabletopAction, type TabletopGameState } from '../tabletopReducer';
import type { CounterWidget, DeckWidget, HolderWidget, TabletopWidget } from '../types';
import { button, hand, run, table, wid } from './routineFixture';

const size = { width: 80, height: 120 };
const content = (value: string) => ({ type: 'text', value });
const card = (id: string, extra = {}) =>
  wid(id, { type: 'card', ...size, frontContent: content(id), ...extra });

/** Deck `d` (a, b), the holder `h` with the face-up pile `pile` (p) and the loose card `x`. */
const start = (pile: Record<string, unknown>, ...more: TabletopWidget[]) =>
  table([
    wid('d', { type: 'deck', ...size, cardIds: ['a', 'b'], cardCount: 2 }),
    card('a', { inPile: true, pileId: 'd' }),
    card('b', { inPile: true, pileId: 'd' }),
    wid('h', {
      type: 'holder',
      x: 400,
      ...size,
      childIds: [],
      layout: 'stack',
      hasPileChild: true,
    }),
    wid('pile', {
      type: 'deck',
      x: 400,
      ...size,
      cardIds: ['p'],
      cardCount: 1,
      isPile: true,
      faceUp: true,
      ...pile,
    }),
    card('p', { inPile: true, pileId: 'pile' }),
    card('x', { x: 200, y: 300 }),
    hand('hand', 0),
    ...more,
  ]);
const draw = (deckId = 'd', targetHolderId = 'h'): TabletopAction => ({
  type: 'DRAW_CARD',
  payload: { deckId, targetHolderId },
});
const drop = (widgetId: string, holderId = 'h'): TabletopAction => ({
  type: 'SNAP_TO_HOLDER',
  payload: { widgetId, holderId },
});
const cardIds = (s: TabletopGameState, id = 'pile') => (s.game.widgets[id] as DeckWidget).cardIds;
const childIds = (s: TabletopGameState, id = 'h') => (s.game.widgets[id] as HolderWidget).childIds;

describe.each([
  ['names the holder as parent', { parent: 'h' }],
  ['only lies on the holder, as imported', {}],
])('a pile that %s', (_, pile) => {
  it('takes a drawn and a dropped card alike', () => {
    const s = [draw(), drop('x')].reduce(tabletopReducer, start(pile));
    expect(cardIds(s)).toEqual(['p', 'b', 'x']);
    expect(cardIds(s, 'd')).toEqual(['a']);
    expect(childIds(s)).toEqual([]);
    expect(s.game.widgets.pile).toMatchObject({ cardCount: 3, frontContent: content('x') });
    for (const id of ['b', 'x']) {
      expect(s.game.widgets[id]).toMatchObject({ inPile: true, pileId: 'pile', faceUp: true });
      expect(s.game.widgets[id].parent).toBeUndefined();
    }
  });

  it('keeps its cards when it is drawn into its own holder', () => {
    const before = start(pile);
    expect(tabletopReducer(before, draw('pile')).game.widgets).toEqual(before.game.widgets);
  });
});

describe('a holder with a pile', () => {
  it('takes drawn cards as its own once the pile is gone', () => {
    const before = start({ x: 700 });
    expect(childIds(tabletopReducer(before, draw()))).toEqual(['b']);
  });

  it('does not hide a card in the pile of another holder that lies on it', () => {
    // A mat under the whole table: its own pile, and the holder `h` with its pile on top.
    const mat = { type: 'holder', width: 900, height: 900, childIds: [], hasPileChild: true };
    const own = { type: 'deck', x: 600, y: 600, ...size, cardIds: [], isPile: true };
    const both = tabletopReducer(start({}, wid('mat', mat), wid('own', own)), drop('x', 'mat'));
    expect([cardIds(both, 'own'), cardIds(both)]).toEqual([['x'], ['p']]);
    const onlyTheirs = tabletopReducer(start({}, wid('mat', mat)), drop('x', 'mat'));
    expect([childIds(onlyTheirs, 'mat'), cardIds(onlyTheirs)]).toEqual([['x'], ['p']]);
  });

  it('keeps a card loose when several piles lie on it and none is named', () => {
    const second = wid('second', { type: 'deck', x: 410, ...size, cardIds: [], isPile: true });
    const after = [draw(), drop('x')].reduce(tabletopReducer, start({}, second));
    expect(childIds(after)).toEqual(['b', 'x']);
  });

  it('leaves a card drawn from its pile into a hand or onto the table alone', () => {
    const s = start({});
    expect(childIds(tabletopReducer(s, draw('pile', 'hand')), 'hand')).toEqual(['p']);
    const loose = tabletopReducer(s, {
      type: 'DRAW_CARD',
      payload: { deckId: 'pile', targetHolderId: 'h', position: { x: 5, y: 6 } },
    });
    expect(loose.game.widgets.p).toMatchObject({ x: 5, y: 6, inPile: false });
  });

  it('a hand shows its cards instead of hiding them in a pile', () => {
    const s = start({ parent: 'hand', x: 0 });
    s.game.widgets.hand = { ...s.game.widgets.hand, hasPileChild: true } as HolderWidget;
    const after = [draw('d', 'hand'), drop('x', 'hand')].reduce(tabletopReducer, s);
    expect(childIds(after, 'hand')).toEqual(['b', 'x']);
  });

  it('still counts its cards and fires its drop trigger', () => {
    const add = [{ op: 'COUNTER', counter: 'n', delta: 1 }];
    const s = start(
      {},
      wid('n', { type: 'counter', value: 0 }),
      wid('full', { type: 'counter', value: 0 }),
      button('go', [
        { op: 'DRAW', deck: 'd', to: 'h' },
        {
          op: 'IF',
          if: { left: { of: 'count', widget: 'h' }, cmp: '==', right: 2 },
          then: [{ op: 'COUNTER', counter: 'full', delta: 1 }],
        },
      ]),
      button('onDrop', add, [{ on: 'onDrop', holder: 'h' }]),
    );
    const value = (t: TabletopGameState, id: string) => (t.game.widgets[id] as CounterWidget).value;
    const after = tabletopReducer(s, run('go'));
    expect([value(after, 'n'), value(after, 'full')]).toEqual([1, 1]);
    // Cards taken from the pile, or another deck carried across the holder, are no drop.
    const taken = tabletopReducer(after, draw('pile', 'hand'));
    const across = tabletopReducer(taken, {
      type: 'MOVE_WIDGET',
      payload: { id: 'd', x: 400, y: 0 },
    });
    expect(value(across, 'n')).toBe(1);
  });
});

it('an imported button moves cards from the draw pile to the discard pile and back', () => {
  const move = (from: string, to: string) => ({
    type: 'button',
    x: 0,
    y: 300,
    clickRoutine: [{ func: 'MOVE', from, to, count: 1 }],
  });
  const widgets = normalizePcioWidgets({
    stock: { type: 'holder', x: 0, y: 0, ...size },
    stockPile: { type: 'pile', parent: 'stock', x: 0, y: 0 },
    c1: { type: 'card', parent: 'stockPile', x: 0, y: 0 },
    c2: { type: 'card', parent: 'stockPile', x: 0, y: 0 },
    discard: { type: 'holder', x: 300, y: 0, ...size },
    discardPile: { type: 'pile', parent: 'discard', x: 0, y: 0 },
    c3: { type: 'card', parent: 'discardPile', x: 0, y: 0 },
    play: move('stock', 'discard'),
    back: move('discard', 'stock'),
  });
  const played = tabletopReducer(table(Object.values(widgets)), run('play'));
  expect(cardIds(played, 'discardPile')).toEqual(['c3', 'c2']);
  expect(childIds(played, 'discard')).toEqual([]);
  const back = tabletopReducer(played, run('back'));
  expect(cardIds(back, 'stockPile')).toEqual(['c1', 'c2']);
});
