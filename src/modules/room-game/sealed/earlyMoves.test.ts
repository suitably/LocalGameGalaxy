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
    expect(early.take().map((m) => m.action)).toEqual(
      [...Array(MAX_EARLY_MOVES).keys(), 99].slice(1),
    );
  });

  it('hands out all moves once, also handled ones', () => {
    const early = new EarlyMoves<string>();
    for (const move of ['a', 'b']) early.add(move);
    early.noteHandled([early.open[0].id]);
    expect(early.take().map((m) => m.action)).toEqual(['a', 'b']);
    expect(early.take()).toEqual([]);
  });

  it('repeats moves only for a host that names the handled ids', () => {
    const early = new EarlyMoves<string>();
    expect(early.add('draw')).toHaveLength(1);
    expect(early.toRepeat).toEqual([]);
    early.noteHandled([]);
    expect(early.toRepeat).toHaveLength(1);
    // Views that name none: the move counts as handled, so the next equal one is sent again.
    early.noteHandled(undefined);
    expect(early.toRepeat).toEqual([]);
    expect(early.add('draw')).toHaveLength(1);
  });
});

it('HandledMoves counts an id of a player once, and a move without one always', () => {
  const handled = new HandledMoves();
  expect(handled.by('a')).toEqual([]);
  expect(['x', 'x', undefined].map((id) => handled.note('a', id))).toEqual([true, false, true]);
  // Another player can neither use up the id nor push it out.
  for (let i = 0; i < 100; i++) handled.note('b', `${i}`);
  expect(handled.note('b', 'x')).toBe(true);
  expect(handled.by('a')).toEqual(['x']);

  const next = new HandledMoves();
  next.adopt(handled.all);
  expect([next.note('a', 'x'), next.note('b', 'x'), next.note('a', 'y')]).toEqual([
    false,
    false,
    true,
  ]);
});
