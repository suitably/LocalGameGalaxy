/** #2708: of several drop targets under a piece, the one on top takes it, not the first in the file. */
import { describe, expect, it } from 'vitest';
import { usesPlayerLock } from '../playerLocks';
import { findSnapTargetAt } from '../snapTarget';
import { tabletopReducer, type TabletopAction } from '../tabletopReducer';
import type { DeckWidget, TabletopWidget } from '../types';
import { hand, table, wid } from './routineFixture';

const size = { width: 80, height: 120 };
const holder = (id: string, extra: object) =>
  wid(id, { type: 'holder', childIds: [], layout: 'stack', ...extra });
const pile = (id: string, extra: object) =>
  wid(id, { type: 'deck', ...size, cardIds: [], cardCount: 0, isPile: true, ...extra });

/** A mat with its own pile at the left; the discard holder with its pile lies on it at x 500. */
const MAT = holder('mat', { width: 1100, height: 500, hasPileChild: true });
const MAT_PILE = pile('matPile', { x: 20, y: 20 });
const DISCARD = holder('discard', { x: 500, y: 100, ...size, hasPileChild: true });
const DISCARD_PILE = pile('discardPile', { x: 500, y: 100 });
const ALL = [MAT, MAT_PILE, DISCARD, DISCARD_PILE];

/** What a card (or `type`) at x/y with the size of a card hits. */
const at = (
  widgets: TabletopWidget[],
  x: number,
  y: number,
  type: TabletopWidget['type'] = 'card',
) => findSnapTargetAt(table(widgets).game.widgets, x, y, size.width, size.height, type);

describe('findSnapTargetAt', () => {
  it.each([
    ['the mat first', ALL],
    ['the mat last', [...ALL].reverse()],
  ])('takes the pile on the mat, with %s in the file', (_, widgets) => {
    expect(at(widgets, 500, 100)).toBe('discardPile');
    expect(at(widgets, 20, 20)).toBe('matPile');
    expect(at(widgets, 800, 300)).toBe('mat');
  });

  it('takes the smaller holder for a piece that no deck accepts', () => {
    expect(at(ALL, 500, 100, 'token')).toBe('discard');
  });

  it('goes by zIndex before the size of the frame', () => {
    expect(at([{ ...MAT, zIndex: 2 }, DISCARD], 500, 100)).toBe('mat');
    expect(at([{ ...DISCARD, zIndex: 2 }, MAT], 500, 100)).toBe('discard');
  });

  it('takes a deck before the holder it lies in, whatever their zIndex', () => {
    const raised = { ...DISCARD, zIndex: 9 };
    expect(at([MAT, raised, DISCARD_PILE], 500, 100)).toBe('discardPile');
  });

  it('takes the later one of two equal frames, which is drawn on top', () => {
    expect(at([DISCARD, { ...DISCARD, id: 'second' }], 500, 100)).toBe('second');
  });

  it('finds a single target and nothing next to it, as before', () => {
    expect(at([DISCARD], 500, 100)).toBe('discard');
    expect(at([DISCARD], 700, 100)).toBeNull();
    expect(at([DISCARD_PILE], 500, 100)).toBe('discardPile');
    expect(at([DISCARD_PILE], 500, 100, 'token')).toBeNull();
  });
});

describe('a hand card dropped on the discard pile', () => {
  const card = wid('c', { type: 'card', ...size, parent: 'hand' });
  const play: TabletopAction = {
    type: 'PLAY_CARD_FROM_HAND',
    payload: { cardId: 'c', position: { x: 500, y: 100 } },
  };
  const state = (...widgets: TabletopWidget[]) => table([...widgets, hand('hand', 0, ['c']), card]);

  it('joins that pile, not the one of the mat', () => {
    const { widgets } = tabletopReducer(state(...ALL), play).game;
    expect((widgets.discardPile as DeckWidget).cardIds).toEqual(['c']);
    expect((widgets.matPile as DeckWidget).cardIds).toEqual([]);
  });

  it('is refused while the host has locked the holder of the pile for players', () => {
    const locked = { ...DISCARD, lockedForPlayers: true };
    const drop: TabletopAction = {
      type: 'SNAP_TO_HOLDER',
      payload: { widgetId: 'c', holderId: 'discardPile' },
    };
    const { game } = state(MAT, MAT_PILE, locked, DISCARD_PILE);
    expect(usesPlayerLock(play, game)).toBe(true);
    expect(usesPlayerLock(drop, game)).toBe(true);
    const lockedMat = state({ ...MAT, lockedForPlayers: true }, MAT_PILE, DISCARD, DISCARD_PILE);
    expect(usesPlayerLock(play, lockedMat.game)).toBe(false);
    expect(usesPlayerLock(drop, lockedMat.game)).toBe(false);
  });
});
