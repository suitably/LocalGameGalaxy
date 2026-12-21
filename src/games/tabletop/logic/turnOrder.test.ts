import { describe, expect, it } from 'vitest';
import { moveTurn, seatHands, seatIndexOf, seatWidgetsOfType, turnSeatIndex } from './turnOrder';
import type { TabletopWidget } from './types';

const base = { x: 0, y: 0, width: 10, height: 10, zIndex: 0 };
const seat = (id: string, index: number, turn?: boolean) =>
  ({ ...base, id, type: 'seat', index, color: '#fff', turn }) as unknown as TabletopWidget;
const toMap = (ws: TabletopWidget[]) => Object.fromEntries(ws.map((w) => [w.id, w]));

const seats = () => toMap([seat('s0', 0), seat('s1', 1, true), seat('s2', 2)]);

describe('turnSeatIndex', () => {
  it('returns the seat with the turn', () => {
    expect(turnSeatIndex(seats())).toBe(1);
  });
  it('is undefined when nobody has the turn', () => {
    expect(turnSeatIndex(toMap([seat('s0', 0)]))).toBeUndefined();
  });
});

describe('seatIndexOf', () => {
  it('reads index from a seat widget and from an auto seat id', () => {
    expect(seatIndexOf(seats(), 's2')).toBe(2);
    expect(seatIndexOf({}, 'seat_auto_3')).toBe(3);
  });
  it('returns null for missing or foreign ids', () => {
    expect(seatIndexOf(seats(), undefined)).toBeNull();
    expect(seatIndexOf(seats(), 'other')).toBeNull();
  });
});

describe('moveTurn', () => {
  const turnOf = (w: Record<string, TabletopWidget>) => turnSeatIndex(w);
  it('advances and wraps around', () => {
    expect(turnOf(moveTurn(seats(), {}))).toBe(2);
    expect(turnOf(moveTurn(moveTurn(seats(), {}), {}))).toBe(0);
  });
  it('steps backwards and wraps', () => {
    const at0 = moveTurn(seats(), { seat: 0 });
    expect(turnOf(moveTurn(at0, { step: -1 }))).toBe(2);
  });
  it('gives the turn to a given seat and clears the old one', () => {
    const out = moveTurn(seats(), { seat: 0 });
    expect(out.s0 && (out.s0 as { turn?: boolean }).turn).toBe(true);
    expect((out.s1 as { turn?: boolean }).turn).toBe(false);
  });
  it('starts at the first seat (or last when stepping back) without a current turn', () => {
    const none = toMap([seat('s0', 0), seat('s1', 1), seat('s2', 2)]);
    expect(turnOf(moveTurn(none, {}))).toBe(0);
    expect(turnOf(moveTurn(none, { step: -1 }))).toBe(2);
  });
  it('leaves widgets untouched for an unknown seat or no seats', () => {
    const w = seats();
    expect(moveTurn(w, { seat: 9 })).toBe(w);
    const empty = {};
    expect(moveTurn(empty, {})).toBe(empty);
  });
});

describe('seat hands', () => {
  const widgets = toMap([
    { ...base, id: 'h0', type: 'holder', isHand: true, ownerSeat: 0, childIds: ['c1'] },
    { ...base, id: 'h1', type: 'holder', isHand: true, ownerSeat: 1, childIds: ['c2'] },
    { ...base, id: 'c1', type: 'card' },
    { ...base, id: 'c2', type: 'card' },
    { ...base, id: 'c3', type: 'card', ownerSeat: 0 },
    { ...base, id: 't1', type: 'token', ownerSeat: 0 },
  ] as unknown as TabletopWidget[]);

  it('seatHands returns only hands of that seat', () => {
    expect(seatHands(widgets, 1).map((h) => h.id)).toEqual(['h1']);
  });
  it('seatWidgetsOfType includes owned widgets and hand children', () => {
    expect(seatWidgetsOfType(widgets, 0, 'card').sort()).toEqual(['c1', 'c3']);
    expect(seatWidgetsOfType(widgets, 0, 'token')).toEqual(['t1']);
  });
});
