import { describe, expect, it } from 'vitest';
import { EarlyMoves, HandledMoves, MAX_EARLY_MOVES } from './earlyMoves';

describe('EarlyMoves', () => {
  it('takes a repeated tap once, but the same move again after it was handled', () => {
    const early = new EarlyMoves<{ card: number }>();
    early.add({ card: 1 });
    early.add({ card: 1 });
    expect(early.open).toHaveLength(1);
    early.add({ card: 2 });
    early.add({ card: 1 });
    expect(early.open.map((m) => m.action.card)).toEqual([1, 2, 1]);

    early.noteHandled(early.open.map((m) => m.id));
    expect(early.open).toEqual([]);
    early.add({ card: 1 });
    expect(early.open).toHaveLength(1);
  });

  it('keeps a limited number, and drops handled ones first', () => {
    const early = new EarlyMoves<number>();
    for (let i = 0; i < MAX_EARLY_MOVES + 5; i++) early.add(i);
    expect(early.open.map((m) => m.action)).toEqual([...Array(MAX_EARLY_MOVES).keys()]);
    early.noteHandled(early.open.slice(0, 1).map((m) => m.id));
    early.add(99);
    expect(early.takeMissing()).toEqual([...Array(MAX_EARLY_MOVES).keys(), 99].slice(1));
  });

  it('returns only the moves the arriving game does not contain, also handled ones', () => {
    const early = new EarlyMoves<string>();
    for (const move of ['a', 'b', 'c']) early.add(move);
    const [a, b] = early.open.map((m) => m.id);
    // The old host handled both, but the game that arrives is from before the second one.
    early.noteHandled([a, b]);
    expect(early.takeMissing([a])).toEqual(['b', 'c']);
    expect(early.takeMissing()).toEqual([]);
  });
});

it('HandledMoves counts an id of a player once, and a move without one always', () => {
  const handled = new HandledMoves();
  expect(handled.by('a')).toBeUndefined();
  expect(['x', 'x', undefined].map((id) => handled.note('a', id))).toEqual([true, false, true]);
  expect(handled.by('a')).toEqual(['x']);
  // Another player can neither use up the id nor push it out.
  for (let i = 0; i < 100; i++) handled.note('b', `${i}`);
  expect(handled.note('b', 'x')).toBe(true);
  expect(handled.by('a')).toEqual(['x']);
});
