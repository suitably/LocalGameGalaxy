import { useCallback, useState } from 'react';
import { vibrate } from '../../../lib/haptics';
import { randomInt } from '../../../lib/secureRandom';
import { keepCorrection } from '../logic/library';
import { replaceSong } from '../logic/round';
import { nextTurn, placeSong, skipSong, startTimelineGame, verdictOf } from '../logic/timeline';
import type { Deck, Song, TimelineGame, TimelinePlayer, TimelineRules } from '../logic/types';

const RIGHT = 60;
const WRONG = [60, 80, 60];

/** The running game with timelines (null in the setup). `deck` is the playlist as it is now. */
export function useTimelineGame(deck: Deck) {
  const [game, setGame] = useState<TimelineGame | null>(null);
  /** Tells a game from the one before it, which can be at the same song count. */
  const [gameNumber, setGameNumber] = useState(0);

  const start = useCallback(
    (seats: readonly Omit<TimelinePlayer, 'id' | 'songs'>[], rules: TimelineRules) => {
      const players = seats.map((seat, index) => ({ ...seat, id: String(index) }));
      setGame(startTimelineGame(deck, players, rules, randomInt));
      setGameNumber((now) => now + 1);
    },
    [deck],
  );
  const place = useCallback(
    (gap: number) => {
      if (game?.phase !== 'placing') return;
      const placed = placeSong(game, gap);
      vibrate(verdictOf(placed) === 'right' ? RIGHT : WRONG);
      setGame(placed);
    },
    [game],
  );
  /** Shows the solution before a gap was chosen; the song does not count then. */
  const giveAway = useCallback(
    () => setGame((now) => (now?.phase === 'placing' ? placeSong(now, null) : now)),
    [],
  );
  const skip = useCallback(
    () => setGame((now) => (now?.phase === 'placing' ? skipSong(now, deck, randomInt) : now)),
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
    (names: readonly string[]) =>
      setGame((now) => {
        if (!now) return now;
        const named = <T extends { name: string }>(p: T, i: number) => ({
          ...p,
          name: names[i] ?? p.name,
        });
        return now.mode === 'versus'
          ? { ...now, players: now.players.map(named) }
          : { ...now, players: now.players.map(named) };
      }),
    [],
  );
  const leave = useCallback(() => setGame(null), []);

  return { game, gameNumber, start, place, giveAway, skip, next, correct, rename, leave };
}
