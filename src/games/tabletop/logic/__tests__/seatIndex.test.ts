/** #1799: seats and owners count from 0 everywhere; only names count from 1. */
import { describe, expect, it } from 'vitest';
import { namesSeat, seatsFromZero } from '../seatIndex';
import { getPlayerStats, getPlayerSupplyPieces } from '../seatLogic';
import { findMatchingSupplyHolder, findPlayerHandHolder } from '../boardFilter';
import { normalizePcioWidgets } from '../pcioNormalizer';
import { validateAndSanitizeGame, type RawTabletopGameInput } from '../gameValidator';
import type { SeatWidget, TabletopWidget, TokenWidget } from '../types';
import { hand, wid } from './routineFixture';

type Widgets = Record<string, TabletopWidget>;
const map = (...list: TabletopWidget[]): Widgets => Object.fromEntries(list.map((w) => [w.id, w]));
const seat = (index: number) => wid(`s${index}`, { type: 'seat', index, color: '' }) as SeatWidget;
const cards = (...ids: string[]) => ids.map((id) => wid(id, { type: 'card' }));
const road = (id: string, extra: object) => wid(id, { type: 'token', label: 'Road', ...extra });

describe('neighbouring seats', () => {
  it('count only their own hand', () => {
    const widgets = map(
      seat(0),
      seat(1),
      seat(2),
      hand('h0', 0, ['a', 'b']),
      hand('h1', 1, ['c', 'd', 'e']),
      hand('h2', 2),
      ...cards('a', 'b', 'c', 'd', 'e'),
    );
    const counts = [0, 1, 2].map((i) => getPlayerStats(widgets, seat(i)).handCardCount);
    expect(counts).toEqual([2, 3, 0]);
  });

  it('see only their own supply, by owner or by name', () => {
    const widgets = map(
      wid('Player 1 - Roads', { type: 'holder', childIds: ['r1'] }),
      wid('Player 2 - Roads', { type: 'holder', childIds: ['r2'] }),
      wid('Player 10 - Roads', { type: 'holder', childIds: ['r10'] }),
      road('r1', { ownerSeat: 0, parent: 'Player 1 - Roads' }),
      road('r2', { parent: 'Player 2 - Roads' }),
      road('r10', { parent: 'Player 10 - Roads' }),
    );
    const own = (i: number) => getPlayerSupplyPieces(widgets, i).Road?.map((p) => p.id);
    expect([own(0), own(1), own(9)]).toEqual([['r1'], ['r2'], ['r10']]);
    const piece = road('loose', {}) as TokenWidget;
    expect(findMatchingSupplyHolder(piece, widgets, 1)?.id).toBe('Player 2 - Roads');
  });

  it('get their own hand by name when it has no owner', () => {
    const named = (id: string) => wid(id, { type: 'holder', isHand: true, childIds: [] });
    const widgets = map(named('Player 1 Hand'), named('Player 2 Hand'));
    expect(findPlayerHandHolder(widgets, 1)?.id).toBe('Player 2 Hand');
    expect(namesSeat('Player 12', 0)).toBe(false);
  });
});

describe('VirtualTabletop import', () => {
  it('gives seat, hand and pieces of player 1 the same number', () => {
    const out = normalizePcioWidgets(
      {
        'Player 1': { type: 'seat', index: 1 },
        'Player 2': { type: 'seat', index: 2 },
        hand_1: { type: 'hand' },
        road: { parent: 'Player 1', x: 0, y: 0 },
      } as never,
      {} as never,
    );
    expect((out['Player 1'] as SeatWidget).index).toBe(0);
    expect((out['Player 2'] as SeatWidget).index).toBe(1);
    expect(out.hand_1.ownerSeat).toBe(0);
    expect(out.road.ownerSeat).toBe(0);
  });
});

describe('seatsFromZero (tables saved before)', () => {
  const indexes = (widgets: Widgets) =>
    Object.values(widgets)
      .filter((w): w is SeatWidget => w.type === 'seat')
      .map((s) => s.index);

  it('moves imported seats and their pieces once, when a game is loaded', () => {
    const old = map(
      seat(1),
      seat(2),
      hand('h0', 0),
      hand('h1', 1),
      road('r', { ownerSeat: 2, parent: 'Player 2 - Roads' }),
      road('other', { ownerSeat: 1 }),
    );
    const load = (widgets: Widgets) =>
      validateAndSanitizeGame({ name: 'x', widgets } as RawTabletopGameInput).widgets;
    const loaded = load(old);
    expect(indexes(loaded)).toEqual([0, 1]);
    expect(loaded.r.ownerSeat).toBe(1);
    expect(loaded.other.ownerSeat).toBe(1);
    const again = load(loaded);
    expect(indexes(again)).toEqual([0, 1]);
    expect(again.r.ownerSeat).toBe(1);
  });

  it('also without hands, when the pieces show the old numbers', () => {
    const old = map(seat(1), seat(2), road('Player 1 road', { ownerSeat: 1 }));
    const moved = seatsFromZero(old);
    expect(indexes(moved)).toEqual([0, 1]);
    expect(moved['Player 1 road'].ownerSeat).toBe(0);
  });

  it('leaves tables alone whose numbers already agree', () => {
    const tables = [
      map(seat(0), seat(1), hand('h0', 0), hand('h1', 1)),
      map(seat(1), seat(2), hand('h1', 1), hand('h2', 2)),
      // Seat 0 was deleted in the editor, its hand stayed.
      map(seat(1), seat(2), hand('h0', 0), hand('h1', 1), hand('h2', 2)),
      map(seat(1), seat(2)),
    ];
    for (const widgets of tables) expect(seatsFromZero(widgets)).toBe(widgets);
  });
});
