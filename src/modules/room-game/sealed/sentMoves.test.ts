import { afterEach, describe, expect, it, vi } from 'vitest';
import { SENT_MOVE_MAX_AGE_MS, SentMoves } from './sentMoves';

const OLD = { host: 'h', epoch: 1, rev: 4 };
const NEW = { host: 's', epoch: 2, rev: 5 };

/** A guest that shows the views of `h` and then makes `actions`. */
function sent(...actions: string[]) {
  const moves = new SentMoves<string>();
  moves.show(OLD, []);
  return { moves, ids: actions.map((action) => moves.add(action)!) };
}
const actionsOf = (moves: readonly { action: string }[]) => moves.map((move) => move.action);

afterEach(() => vi.useRealTimers());

describe('SentMoves', () => {
  it('gives the next host what its game lacks, with the same id', () => {
    const { moves, ids } = sent('draw', 'pass');
    const again = moves.show(NEW, []);
    expect(actionsOf(again)).toEqual(['draw', 'pass']);
    expect(again.map((move) => move.ids[0])).toEqual(ids);
    // Once per host; one that follows it gets them too.
    expect(moves.show(NEW, [])).toEqual([]);
    expect(actionsOf(moves.show({ host: 'x', epoch: 3, rev: 6 }, [ids[0]]))).toEqual(['pass']);
  });

  it('knows a repeated tap by any of its ids', () => {
    for (const handled of [0, 1]) {
      const { moves, ids } = sent('pass', 'pass');
      expect(moves.show(NEW, [ids[handled]])).toEqual([]);
    }
    expect(sent('pass', 'pass').moves.show(NEW, [])).toHaveLength(1);
  });

  it('drops moves before a handled one', () => {
    const { moves, ids } = sent('a', 'b', 'c');
    expect(actionsOf(moves.show(NEW, [ids[1]]))).toEqual(['c']);
  });

  it('drops a move when its host goes on without it, but not when it repeats its views', () => {
    const repeated = sent('pass').moves;
    repeated.show(OLD, []);
    expect(repeated.show(NEW, [])).toHaveLength(1);
    const wentOn = sent('pass').moves;
    wentOn.show({ ...OLD, rev: 5 }, []);
    expect(wentOn.show({ ...NEW, rev: 6 }, [])).toEqual([]);
  });

  it('gives nothing to a host that names no ids, started again or runs another game', () => {
    expect(sent('pass').moves.show(NEW, undefined)).toEqual([]);
    expect(sent('pass').moves.show({ ...NEW, rev: 0 }, [])).toEqual([]);
    const { moves } = sent('pass');
    moves.show({ ...OLD, epoch: 2 }, []);
    expect(moves.show({ ...NEW, epoch: 3 }, [])).toEqual([]);
  });

  it('gives a move also to a new host whose game went on meanwhile: others voted', () => {
    expect(sent('vote').moves.show({ ...NEW, rev: 8 }, [])).toHaveLength(1);
  });

  it('gives no move that is too old', () => {
    vi.useFakeTimers();
    const { moves } = sent('pass');
    vi.advanceTimersByTime(SENT_MOVE_MAX_AGE_MS);
    moves.add('draw');
    expect(actionsOf(moves.show(NEW, []))).toEqual(['draw']);
  });

  it('keeps nothing before the first views', () => {
    const moves = new SentMoves<string>();
    expect(moves.add('pass')).toBeUndefined();
    expect(moves.take()).toEqual([]);
  });
});
