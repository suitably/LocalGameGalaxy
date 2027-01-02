import { useCallback, useState } from 'react';
import { vibrate } from '../../../lib/haptics';
import { randomInt } from '../../../lib/secureRandom';
import { verdictOf } from '../logic/gaps';
import { keepCorrection } from '../logic/library';
import { resumeTurn } from '../logic/resumeTurn';
import { replaceSong } from '../logic/round';
import { dropSavedTimeline, type SavedTimeline } from '../logic/savedTimeline';
import {
  nextTurn,
  placeLate,
  placeSong,
  showSolution,
  skipSong,
  startTimelineGame,
} from '../logic/timeline';
import type {
  Deck,
  PlacingTurn,
  RevealedTurn,
  Song,
  TimelineGame,
  TimelineRules,
  TimelineSide,
  VetoingTurn,
} from '../logic/types';
import { useChips } from './useChips';

const RIGHT = 60;
const WRONG = [60, 80, 60];
const feelVerdict = (turn: RevealedTurn) => vibrate(verdictOf(turn) === 'right' ? RIGHT : WRONG);

/** Whether the solution is still hidden. */
const isOpen = (game: TimelineGame): game is PlacingTurn | VetoingTurn =>
  game.phase === 'placing' || game.phase === 'vetoing';

/**
 * The running game with timelines (null in the setup), `saved` when that one goes on. `deck` is the
 * playlist as it is now.
 */
export function useTimelineGame(deck: Deck, saved?: SavedTimeline) {
  const [game, setGame] = useState<TimelineGame | null>(() =>
    saved ? resumeTurn(saved.turn, deck, randomInt) : null,
  );
  /** Tells a game from the one before it, which can be at the same song count. */
  const [gameNumber, setGameNumber] = useState(0);

  const start = useCallback(
    (players: readonly TimelineSide[], rules: TimelineRules) => {
      setGame(startTimelineGame(deck, players, rules, randomInt));
      setGameNumber((now) => now + 1);
    },
    [deck],
  );
  const place = useCallback(
    (gap: number) => {
      if (game?.phase !== 'placing') return;
      const placed = placeSong(game, gap);
      if (placed.phase === 'revealed') feelVerdict(placed);
      setGame(placed);
    },
    [game],
  );
  const timeUp = useCallback(() => {
    if (game?.phase !== 'placing') return;
    const late = placeLate(game);
    feelVerdict(late);
    setGame(late);
  }, [game]);
  /** Shows the solution. Before a gap was chosen that gives the song away: it does not count. */
  const show = useCallback(() => {
    if (!game || !isOpen(game)) return;
    const shown = showSolution(game);
    if (game.phase === 'vetoing') feelVerdict(shown);
    setGame(shown);
  }, [game]);
  const skip = useCallback(
    () => setGame((now) => (now && isOpen(now) ? skipSong(now, deck, randomInt) : now)),
    [deck],
  );
  const next = useCallback(
    () => setGame((now) => (now?.phase === 'revealed' ? nextTurn(now, deck, randomInt) : now)),
    [deck],
  );
  /** Keeps `fixed` as the song of this turn, now and later; null takes a correction back. */
  const correct = useCallback(
    async (fixed: Song | null) => {
      if (game?.phase !== 'revealed') return;
      const song = await keepCorrection(game.song, fixed);
      setGame((now) => (now?.phase === 'revealed' ? replaceSong(now, song) : now));
    },
    [game],
  );
  const rename = useCallback(
    (sides: readonly TimelineSide[]) =>
      setGame((now) => {
        if (!now) return now;
        const named = <T extends TimelineSide>(p: T, i: number): T => ({ ...p, ...sides[i] });
        return now.mode === 'versus'
          ? { ...now, players: now.players.map(named) }
          : { ...now, players: now.players.map(named) };
      }),
    [],
  );
  /** Gives the game up, also the one kept for a reload. */
  const leave = useCallback(() => {
    dropSavedTimeline();
    setGame(null);
  }, []);
  const chips = useChips(setGame);

  return {
    game,
    gameNumber,
    start,
    place,
    timeUp,
    show,
    skip,
    next,
    correct,
    rename,
    leave,
    chips,
  };
}
