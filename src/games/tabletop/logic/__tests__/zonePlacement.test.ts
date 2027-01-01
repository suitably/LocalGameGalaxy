import { describe, expect, it } from 'vitest';
import type { HiddenZone } from '../types';
import { isZonePlaceFree, keepsZonesApart } from '../zonePlacement';

const rect = (x: number, width = 100) => ({ x, y: 0, width, height: 100 });
const zone = (id: string, ownerSeat: number | undefined, x: number, revealed = false) =>
  ({ id, ownerSeat, revealed, ...rect(x) }) as HiddenZone;
const record = (...zones: HiddenZone[]) => Object.fromEntries(zones.map((z) => [z.id, z]));

describe('isZonePlaceFree (#2490)', () => {
  it.each<[string, HiddenZone, HiddenZone, boolean]>([
    ['a covered zone of another seat', zone('a', 0, 0), zone('b', 1, 500), false],
    ['a shown zone of another seat', zone('a', 0, 0), zone('b', 1, 500, true), false],
    ['a covered zone without an owner', zone('a', 0, 0), zone('b', undefined, 500), false],
    ['a shown zone without an owner', zone('a', 0, 0), zone('b', undefined, 500, true), true],
    ['another zone of the same seat', zone('a', 0, 0), zone('b', 0, 500), true],
    ['a player, as a cover without an owner', zone('a', undefined, 0), zone('b', 1, 500), false],
  ])('over %s', (_name, a, b, free) => {
    expect(isZonePlaceFree(record(a, b), a, rect(450))).toBe(free);
    expect(isZonePlaceFree(record(b), { ...a, id: 'new' }, rect(450))).toBe(free);
  });

  it('beside another zone, edge to edge, is free', () => {
    const [a, b] = [zone('a', 0, 0), zone('b', 1, 500)];
    expect(isZonePlaceFree(record(a, b), a, rect(400))).toBe(true);
    expect(isZonePlaceFree(record(a, b), a, rect(401))).toBe(false);
  });

  it('zones that overlap already may be taken apart, also step by step, but not go deeper', () => {
    const [a, b] = [zone('a', 0, 450), zone('b', 1, 500)];
    expect(isZonePlaceFree(record(a, b), a, rect(430))).toBe(true);
    expect(isZonePlaceFree(record(a, b), a, rect(0))).toBe(true);
    expect(isZonePlaceFree(record(a, b), a, rect(470))).toBe(false);
    // Off the one, onto the next.
    expect(isZonePlaceFree(record(a, b, zone('c', 2, 0)), a, rect(50))).toBe(false);
  });
});

describe('keepsZonesApart', () => {
  const table = { width: 600, height: 100 };
  const hiddenZones = record(zone('a', 0, 0), zone('b', 1, 500));

  it('checks the place the zone really gets, clamped to the table', () => {
    const move = (dx: number) =>
      keepsZonesApart(
        { type: 'MOVE_HIDDEN_ZONE', payload: { id: 'a', dx, dy: 0 } },
        { table, hiddenZones },
      );
    expect(move(400)).toBe(true);
    expect(move(9000)).toBe(false);
    expect(
      keepsZonesApart(
        { type: 'RESIZE_HIDDEN_ZONE', payload: { id: 'a', ...rect(9000) } },
        { table, hiddenZones },
      ),
    ).toBe(false);
  });

  it('has nothing to say about other actions or unknown zones', () => {
    const toggle = { type: 'TOGGLE_ZONE_REVEAL', payload: { id: 'a' } } as const;
    expect(keepsZonesApart(toggle, { table, hiddenZones })).toBe(true);
    const gone = { type: 'MOVE_HIDDEN_ZONE', payload: { id: 'x', dx: 1, dy: 1 } } as const;
    expect(keepsZonesApart(gone, { table })).toBe(true);
  });
});
