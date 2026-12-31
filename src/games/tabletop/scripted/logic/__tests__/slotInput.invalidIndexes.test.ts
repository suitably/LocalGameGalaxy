import { describe, expect, it } from 'vitest';
import { seededRng } from '../../../logic/rng';
import { cabo } from '../cabo';
import { golf } from '../golf';

describe('LH-1 non-integer slot indexes from a peer', () => {
  it('Cabo: swapping the drawn card into slot 1.5 changes nothing', () => {
    const s0 = cabo.start(2, seededRng(1));
    const s = { ...s0, phase: 'drawn' as const, turn: 0, drawn: { card: 'H5', fromStock: true } };
    const next = cabo.move(s, 0, { kind: 'slot', seat: 0, slot: 1.5 }, seededRng(2));
    // The drawn card must neither vanish nor push `undefined` onto the discard pile.
    expect(next.discard.some((c) => c === undefined)).toBe(false);
    expect(next).toBe(s);
  });

  it('Cabo: NaN slot is rejected as well', () => {
    const s0 = cabo.start(2, seededRng(1));
    const s = { ...s0, phase: 'drawn' as const, turn: 0, drawn: { card: 'H5', fromStock: true } };
    const next = cabo.move(s, 0, { kind: 'slot', seat: 0, slot: NaN }, seededRng(2));
    expect(next).toBe(s);
  });

  it('Golf: placing the drawn card on slot 2.5 changes nothing', () => {
    const s0 = golf.start(2, seededRng(1));
    const s = { ...s0, phase: 'drawn' as const, turn: 0, drawn: { card: 'H5', fromStock: true } };
    const next = golf.move(s, 0, { kind: 'slot', seat: 0, slot: 2.5 }, seededRng(2));
    expect(next.discard.some((c) => c === undefined)).toBe(false);
    expect(next).toBe(s);
  });

  it('Golf: a start flip on slot 0.5 does not count as a flip', () => {
    const s = golf.start(2, seededRng(1));
    const next = golf.move(s, s.turn, { kind: 'slot', seat: s.turn, slot: 0.5 }, seededRng(2));
    expect(next.startFlips).toBe(0);
    expect(next).toBe(s);
  });
});
