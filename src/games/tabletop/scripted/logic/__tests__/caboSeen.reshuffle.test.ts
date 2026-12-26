import { describe, expect, it } from 'vitest';
import { seededRng } from '../../../logic/rng';
import { cabo } from '../cabo';

describe('LH-2 Cabo memoryAid shows stale seen cards after a reshuffle', () => {
  it('seat 0 once saw H5; after H5 is reshuffled and drawn blind by seat 1 it stays hidden for seat 0', () => {
    const s0 = cabo.start(2, seededRng(1), { memoryAid: true });
    const s = {
      ...s0,
      phase: 'turn' as const,
      turn: 1,
      stock: [],
      // H5 lies under the top card: it is reshuffled into the stock and drawn (only card).
      discard: ['H5', 'D2'],
      seen: [['H5'], []],
      hands: [
        s0.hands[0].map((c) => (c === 'H5' ? 'S9' : c)),
        s0.hands[1].map((c) => (c === 'H5' ? 'S9' : c)),
      ],
    };
    const drawn = cabo.move(s, 1, { kind: 'action', id: 'drawStock' }, seededRng(3));
    expect(drawn.drawn?.card).toBe('H5');
    const placed = cabo.move(drawn, 1, { kind: 'slot', seat: 1, slot: 0 }, seededRng(4));
    expect(placed.hands[1][0]).toBe('H5');
    const view = cabo.view(placed, 0);
    // Seat 0 cannot know where a blind stock draw went.
    expect(view.seats[1].slots?.[0]).toBeNull();
  });
});
