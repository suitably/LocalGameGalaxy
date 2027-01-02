import { describe, expect, it } from 'vitest';
import { placeVeto } from './chips';
import { resumeTurn, standing } from './resumeTurn';
import { placeSong, showSolution, startTimelineGame } from './timeline';
import type { DatedSong, Deck, PlacingTurn, TimelineRules, VetoingTurn } from './types';

const song = (year: number): DatedSong => ({
  title: `T${year}`,
  artist: 'A',
  year: String(year),
  youtubeId: `id${year}`,
});
const deckOf = (count: number): Deck => ({
  id: 'd',
  cards: Object.fromEntries(Array.from({ length: count }, (_, i) => [String(i), song(1950 + i)])),
});
/** Draws the songs in year order. */
const first = () => 0;
const PLAYERS = ['a', 'b'].map((id) => ({ id, name: id.toUpperCase() }));
const versus = (startChips: number | null, target = 5): TimelineRules => ({
  mode: 'versus',
  target,
  startChips,
});
const begin = (deck: Deck, rules: TimelineRules): PlacingTurn =>
  startTimelineGame(deck, PLAYERS, rules, first)!;

describe('a game with timelines after a reload', () => {
  it('gives the same player another song, and nobody loses one', () => {
    const deck = deckOf(20);
    const turn = begin(deck, versus(null));
    const resumed = resumeTurn(turn, deck, first);
    expect(resumed).toMatchObject({ phase: 'placing', playerId: 'a', round: 1 });
    expect(resumed.players).toEqual(turn.players);
    expect(resumed.played).toEqual([...turn.played, 'id1953']);
  });

  it('gives back the chips on gaps before the solution', () => {
    const deck = deckOf(20);
    const turn = begin(deck, versus(2));
    const placed = placeVeto(placeSong(turn, 0) as VetoingTurn, 'b', 1);
    expect(placed.chips.held).toEqual({ a: 2, b: 1 });
    expect(resumeTurn(placed, deck, first)).toMatchObject({
      phase: 'placing',
      playerId: 'a',
      song: song(1953),
      chips: { held: { a: 2, b: 2 }, discarded: [] },
    });
  });

  it('keeps the song when the round has none to spare for it', () => {
    // Two first songs, this one and one for the other player.
    const turn = begin(deckOf(10), versus(1));
    const few = deckOf(4);
    expect(resumeTurn(turn, few, first)).toEqual(turn);
    const placed = placeVeto(placeSong(turn, 0) as VetoingTurn, 'b', 1);
    expect(resumeTurn(placed, few, first)).toEqual(turn);
  });

  it('counts a turn whose solution was shown, and goes on with the next player', () => {
    const deck = deckOf(20);
    const shown = placeSong(begin(deck, versus(null)), 1);
    const { table, playerId } = standing(shown, deck);
    expect(playerId).toBe('b');
    const resumed = resumeTurn(shown, deck, first);
    expect(resumed).toMatchObject({ phase: 'placing', playerId: 'b' });
    expect(resumed.players).toEqual(table.players);
    expect(resumed.players[0]).toMatchObject({ songs: [song(1950), song(1952)] });
  });

  it('repeats a turn whose solution was asked for before a choice', () => {
    const deck = deckOf(20);
    const shown = showSolution(begin(deck, versus(null)));
    expect(standing(shown, deck).playerId).toBe('a');
    expect(resumeTurn(shown, deck, first)).toMatchObject({ phase: 'placing', playerId: 'a' });
  });

  it('has only the result left after the last life of a game together', () => {
    const deck = deckOf(20);
    const turn = { ...begin(deck, { mode: 'together' }), lives: 1 } as PlacingTurn;
    expect(standing(turn, deck)).toEqual({ table: turn, playerId: 'a' });
    const lost = placeSong(turn, 0);
    expect(standing(lost, deck)).toMatchObject({ table: { lives: 0 }, playerId: null });
    expect(resumeTurn(lost, deck, first)).toMatchObject({ phase: 'finished', lives: 0 });
  });
});
