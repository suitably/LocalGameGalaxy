import { describe, expect, it } from 'vitest';
import {
  addChips,
  discardPile,
  hasFreeGap,
  placeVeto,
  resolveVetoes,
  takeBackVeto,
  takeDiscarded,
} from './chips';
import { timelineOf, verdictOf } from './gaps';
import { replaceSong } from './round';
import {
  nextTurn,
  placeLate,
  placeSong,
  playersAfter,
  showSolution as showAny,
  skipSong,
  startTimelineGame,
} from './timeline';
import type {
  DatedSong,
  Deck,
  PlacingTurn,
  RevealedTurn,
  TimelineGame,
  TimelineRules,
  Versus,
  VetoingTurn,
} from './types';

const song = (year: number, id = `id${year}`): DatedSong => ({
  title: `T${year}`,
  artist: 'A',
  year: String(year),
  youtubeId: id,
});
const deck: Deck = {
  id: 'd',
  cards: Object.fromEntries(
    Array.from({ length: 30 }, (_, i) => [String(i).padStart(5, '0'), song(1950 + i)]),
  ),
};
const first = () => 0;
const PLAYERS = ['a', 'b', 'c'].map((id) => ({ id, name: id.toUpperCase() }));

const rules = (startChips: number | null): TimelineRules => ({
  mode: 'versus',
  target: 7,
  startChips,
});
/** Chips are only in a game against each other. */
function versus<T extends TimelineGame>(game: T | null): Versus<T> {
  if (game?.mode !== 'versus') throw new Error('not against each other');
  return game as Versus<T>;
}
const showSolution = (turn: VetoingTurn) => versus(showAny(turn));
const chipsOf = (game: TimelineGame) => versus(game).chips;

/** Anna's turn with the song of `year`; she has 1970, 1980 and 1990, Ben and Cleo one song each. */
function turnWith(year: number, chips: number | null = 2): Versus<PlacingTurn> {
  const game = versus(startTimelineGame(deck, PLAYERS, rules(chips), first));
  const songs = [[song(1970), song(1980), song(1990)], [song(1960)], [song(1985)]];
  return {
    ...game,
    song: song(year, 'now'),
    players: game.players.map((player, i) => ({ ...player, songs: songs[i] })),
  };
}
const vetoing = (year: number, gap: number, chips = 2): VetoingTurn => {
  const turn = placeSong(turnWith(year, chips), gap);
  if (turn.phase !== 'vetoing') throw new Error(turn.phase);
  return turn;
};
const placing = (game: TimelineGame): Versus<PlacingTurn> => {
  if (game.phase !== 'placing') throw new Error(game.phase);
  return versus(game);
};
const yearsOf = (turn: Versus<RevealedTurn>) =>
  playersAfter(turn).map(({ songs }) => songs.map(({ year }) => Number(year)));
const pileYears = (turn: Versus<PlacingTurn | RevealedTurn>) =>
  discardPile(turn).map(({ year }) => Number(year));

describe('the chip counter', () => {
  it('deals everybody the same and changes by hand, down to none', () => {
    const turn = turnWith(1985);
    expect(turn.chips?.held).toEqual({ a: 2, b: 2, c: 2 });
    expect(chipsOf(addChips(turn, 'b', 1))?.held).toEqual({ a: 2, b: 3, c: 2 });
    expect(chipsOf(addChips(turn, 'b', -3))?.held.b).toBe(0);
  });

  it('counts in every phase and not without chips', () => {
    const shown = showSolution(vetoing(1985, 2));
    expect(chipsOf(addChips(shown, 'a', 1))?.held.a).toBe(3);
    const finished: TimelineGame = { ...turnWith(1985), phase: 'finished' };
    expect(chipsOf(addChips(finished, 'a', 1))?.held.a).toBe(3);
    const plain = turnWith(1985, null);
    expect(addChips(plain, 'a', 1)).toBe(plain);
  });
});

describe('a veto', () => {
  it('follows the choice only with chips and somebody to object', () => {
    expect(placeSong(turnWith(1985, null), 0).phase).toBe('revealed');
    expect(placeSong(turnWith(1985, 0), 0).phase).toBe('vetoing');
    const solo = versus(startTimelineGame(deck, [PLAYERS[0]], rules(2), first));
    expect(placeSong(solo, 0).phase).toBe('revealed');
  });

  it('moves one chip to a free gap and back', () => {
    const turn = placeVeto(vetoing(1985, 0), 'b', 2);
    expect(turn.vetoes).toEqual([{ playerId: 'b', gap: 2 }]);
    expect(turn.chips.held).toEqual({ a: 2, b: 1, c: 2 });
    const back = takeBackVeto(turn, 2);
    expect(back.vetoes).toEqual([]);
    expect(back.chips.held.b).toBe(2);
    expect(takeBackVeto(turn, 1)).toBe(turn);
  });

  it('needs a chip and a gap nobody has', () => {
    const turn = placeVeto(vetoing(1985, 0, 1), 'b', 2);
    expect(placeVeto(turn, 'b', 1)).toBe(turn);
    expect(placeVeto(turn, 'c', 2)).toBe(turn);
    expect(placeVeto(turn, 'c', 0)).toBe(turn);
    const two = placeVeto(turn, 'c', 1);
    expect(hasFreeGap(two)).toBe(true);
    expect(hasFreeGap(placeVeto(addChips(two, 'c', 1) as VetoingTurn, 'c', 3))).toBe(false);
  });

  it('is spent when the player on turn was right, who keeps the song', () => {
    const shown = showSolution(placeVeto(vetoing(1985, 2), 'b', 1));
    expect(resolveVetoes(shown)).toBe('a');
    expect(yearsOf(shown)).toEqual([[1970, 1980, 1985, 1990], [1960], [1985]]);
    expect(chipsOf(nextTurn(shown, deck, first))).toEqual({
      held: { a: 2, b: 1, c: 2 },
      discarded: [],
    });
  });

  it('gives the song to whoever marked the right gap, sorted into their own timeline', () => {
    const shown = showSolution(placeVeto(placeVeto(vetoing(1985, 0), 'c', 1), 'b', 2));
    expect(verdictOf(shown)).toBe('wrong');
    expect(resolveVetoes(shown)).toBe('b');
    expect(yearsOf(shown)).toEqual([[1970, 1980, 1990], [1960, 1985], [1985]]);
    expect(discardPile(shown)).toEqual([]);
    expect(chipsOf(nextTurn(shown, deck, first))?.held).toEqual({ a: 2, b: 1, c: 1 });
  });

  it('goes to the first one when two gaps are right', () => {
    const shown = showSolution(placeVeto(placeVeto(vetoing(1980, 0), 'c', 2), 'b', 1));
    expect(resolveVetoes(shown)).toBe('c');
  });

  it('goes by a year corrected after the solution', () => {
    const shown = showSolution(placeVeto(vetoing(1985, 0), 'b', 1));
    expect(resolveVetoes(shown)).toBeNull();
    expect(resolveVetoes(replaceSong(shown, song(1975)))).toBe('b');
    expect(resolveVetoes(replaceSong(shown, song(1965)))).toBe('a');
  });

  it('gives the chips back when the song does not count', () => {
    const turn = placeVeto(vetoing(1985, 0), 'b', 2);
    const skipped = placing(skipSong(turn, deck, first));
    expect(skipped).toMatchObject({ playerId: 'a', round: 1 });
    expect(skipped.chips).toEqual({ held: { a: 2, b: 2, c: 2 }, discarded: [] });
    const undated = { ...song(1985, 'now'), year: undefined };
    const shown = replaceSong(showSolution(turn), undated);
    expect(chipsOf(nextTurn(shown, deck, first))?.held.b).toBe(2);
  });
});

describe('a veto with the decade enough', () => {
  /** Anna chose `gap` for 1989 between 1970, 1980 and 1990; the right one is 2. */
  const marked = (ids: string[], gap: number): VetoingTurn => {
    const turn = vetoing(1989, gap);
    const players = turn.players.map((p) => ({ ...p, decadeIsEnough: ids.includes(p.id) }));
    return { ...turn, players };
  };

  it('is judged by the mark of whoever calls it', () => {
    const ben = (ids: string[]) => showSolution(placeVeto(marked(ids, 0), 'b', 1));
    expect(resolveVetoes(ben([]))).toBeNull();
    expect(resolveVetoes(ben(['a', 'c']))).toBeNull();
    expect(resolveVetoes(ben(['b']))).toBe('b');
    expect(yearsOf(ben(['b']))).toEqual([[1970, 1980, 1990], [1960, 1989], [1985]]);
    expect(discardPile(ben(['b']))).toEqual([]);
  });

  it('wins when called first, also before one on the very year', () => {
    const shown = showSolution(placeVeto(placeVeto(marked(['b'], 0), 'b', 1), 'c', 2));
    expect(resolveVetoes(shown)).toBe('b');
  });

  it('is spent when the decade is enough for the player on turn', () => {
    const shown = showSolution(placeVeto(marked(['a'], 1), 'b', 2));
    expect(resolveVetoes(shown)).toBe('a');
    expect(yearsOf(shown)).toEqual([[1970, 1980, 1989, 1990], [1960], [1985]]);
    expect(chipsOf(nextTurn(shown, deck, first))?.held.b).toBe(1);
  });
});

describe('the discard pile', () => {
  /** Anna was wrong with 1985 and nobody else was right. */
  const missed = () => showSolution(placeVeto(vetoing(1985, 0), 'b', 1));

  it('gets the songs nobody placed right, the newest on top', () => {
    expect(pileYears(missed())).toEqual([1985]);
    const ben = placing(nextTurn(missed(), deck, first));
    expect(ben.playerId).toBe('b');
    expect(pileYears(ben)).toEqual([1985]);
    const wrong = placeSong({ ...ben, song: song(1999) }, 0) as VetoingTurn;
    expect(pileYears(showSolution(wrong))).toEqual([1999, 1985]);
  });

  it('stays empty without chips', () => {
    const shown = versus(placeSong(turnWith(1985, null), 0) as RevealedTurn);
    expect(discardPile(shown)).toEqual([]);
    expect(chipsOf(nextTurn(shown, deck, first))).toBeNull();
  });

  it('gives a song to the player on turn before they place theirs', () => {
    const ben = placing(nextTurn(missed(), deck, first));
    const taken = takeDiscarded(ben, 'now');
    expect(timelineOf(taken, taken.playerId).map(({ year }) => year)).toEqual(['1960', '1985']);
    expect(discardPile(taken)).toEqual([]);
    expect(taken.chips?.held).toEqual(ben.chips?.held);
    expect(takeDiscarded(taken, 'now')).toBe(taken);
  });

  it('gives a song after the solution without changing who was right', () => {
    const turn = turnWith(1985);
    const pile = { ...turn.chips!, discarded: [song(1972), song(1995)] };
    const right = showSolution(placeSong({ ...turn, chips: pile }, 2) as VetoingTurn);
    const taken = takeDiscarded(right, 'id1972');
    expect(verdictOf(taken)).toBe('right');
    expect(yearsOf(taken)[0]).toEqual([1970, 1972, 1980, 1985, 1990]);
    expect(pileYears(taken)).toEqual([1995]);
    const next = versus(nextTurn(taken, deck, first));
    expect(next.players[0].songs).toHaveLength(5);
    expect(next.chips?.discarded).toEqual([song(1995)]);
  });

  it('never has a song twice when its year is corrected after it was taken', () => {
    const taken = takeDiscarded(missed(), 'now');
    expect(yearsOf(taken)[0]).toEqual([1970, 1980, 1985, 1990]);
    const other = replaceSong(taken, song(1986, 'other'));
    expect(yearsOf(other)[0]).toEqual([1970, 1980, 1986, 1990]);
    // Now Anna was right after all.
    const fixed = replaceSong(taken, song(1965, 'now'));
    expect(yearsOf(fixed)[0]).toEqual([1965, 1970, 1980, 1990]);
    expect(discardPile(fixed)).toEqual([]);
  });
});

it('puts a song on the discard pile without a veto when the time ran out', () => {
  const late = versus(placeLate(turnWith(1985)));
  expect(resolveVetoes(late)).toBeNull();
  expect(discardPile(late)).toEqual([song(1985, 'now')]);
  expect(playersAfter(late)).toEqual(late.players);
  const next = versus(nextTurn(late, deck, first));
  expect(next).toMatchObject({ phase: 'placing', playerId: 'b' });
  expect(next.chips).toEqual({ held: { a: 2, b: 2, c: 2 }, discarded: [song(1985, 'now')] });
});
