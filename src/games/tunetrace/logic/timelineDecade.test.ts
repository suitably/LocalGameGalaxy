import { describe, expect, it } from 'vitest';
import { positionOf, timelineOf, verdictOf } from './gaps';
import { nextTurn, placeSong, startTimelineGame, tableAfter } from './timeline';
import type { DatedSong, RevealedTurn } from './types';

const song = (year: number): DatedSong => ({
  title: `T${year}`,
  artist: 'A',
  year: String(year),
  youtubeId: `id${year}`,
});
const ANNA = { id: 'a', name: 'Anna' };
const BEN = { id: 'b', name: 'Ben' };

describe('with the decade enough', () => {
  const turn = (
    year: number,
    gap: number | null,
    own = [1979, 1984, 1987, 1990],
  ): RevealedTurn => ({
    phase: 'revealed',
    mode: 'versus',
    target: 10,
    round: 1,
    played: [],
    players: [
      { ...ANNA, decadeIsEnough: true, songs: own.map(song) },
      { ...BEN, songs: own.map(song) },
    ],
    playerId: 'a',
    song: song(year),
    gap,
    chips: null,
    vetoes: [],
    taken: [],
  });
  const rightGaps = (year: number, playerId = 'a', own?: number[]) => {
    const inFirst = turn(year, 0, own);
    return Array.from({ length: timelineOf(inFirst, 'a').length + 1 }, (_, gap) => gap).filter(
      (gap) => verdictOf({ ...inFirst, gap, playerId }) === 'right',
    );
  };
  const yearsAfter = (revealed: RevealedTurn) =>
    timelineOf(tableAfter(revealed), 'a').map(({ year }) => Number(year));

  it('takes every gap next to a song of the decade, for the marked player only', () => {
    expect(rightGaps(1981)).toEqual([1, 2, 3]);
    expect(rightGaps(1981, 'b')).toEqual([1]);
  });

  it('draws the line between 1979 and 1980, and between 1989 and 1990', () => {
    expect(rightGaps(1980, 'a', [1979, 1989, 1990])).toEqual([1, 2]);
    expect(rightGaps(1970, 'a', [1979, 1989, 1990])).toEqual([0, 1]);
    expect(rightGaps(1999, 'a', [1979, 1989, 1990])).toEqual([2, 3]);
  });

  it('keeps the normal rule where no neighbour is from the decade', () => {
    expect(rightGaps(1965)).toEqual([0]);
    expect(rightGaps(2005)).toEqual([4]);
    expect(rightGaps(1985, 'a', [1970, 1999])).toEqual([1]);
  });

  it('puts the song at its year, so that the timeline stays in order', () => {
    expect(positionOf(turn(1981, 3))).toBe(1);
    expect(yearsAfter(turn(1981, 3))).toEqual([1979, 1981, 1984, 1987, 1990]);
    expect(yearsAfter(turn(1989, 1))).toEqual([1979, 1984, 1987, 1989, 1990]);
  });

  it('leaves a song in the chosen gap when the year is right there', () => {
    expect(positionOf(turn(1984, 1))).toBe(1);
    expect(positionOf(turn(1984, 2))).toBe(2);
  });

  it('gives no place to a wrong song or one without a choice', () => {
    expect(positionOf(turn(1981, 4))).toBeNull();
    expect(positionOf(turn(1981, null))).toBeNull();
    expect(verdictOf(turn(1981, null))).toBe('void');
  });

  it('keeps the mark of a player for the whole game', () => {
    const deck = {
      id: 'd',
      cards: Object.fromEntries([1, 2, 3, 4].map((n) => [n, song(2000 + n)])),
    };
    const players = [{ ...ANNA, decadeIsEnough: true }, BEN];
    const game = startTimelineGame(
      deck,
      players,
      { mode: 'versus', target: 2, startChips: null },
      () => 0,
    )!;
    const after = nextTurn(placeSong(game, 1) as RevealedTurn, deck, () => 0);
    expect(after.players.map(({ decadeIsEnough }) => !!decadeIsEnough)).toEqual([true, false]);
  });

  it('goes by the mark of the player on turn when all share one timeline', () => {
    const { players, ...rest } = turn(1981, 3);
    const songs = [1979, 1984, 1987, 1990].map(song);
    const shared: RevealedTurn = { ...rest, mode: 'together', players, songs, lives: 2 };
    expect(tableAfter(shared)).toMatchObject({ lives: 2 });
    expect(yearsAfter(shared)).toEqual([1979, 1981, 1984, 1987, 1990]);
    const unmarked = tableAfter({ ...shared, playerId: 'b' });
    expect(unmarked).toMatchObject({ lives: 1, songs });
  });
});
