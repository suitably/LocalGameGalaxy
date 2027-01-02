import { useState } from 'react';
import { giveDecade } from '../logic/teams';
import type { TimelineSide } from '../logic/types';

/**
 * The players for whom the right decade is enough, beginning with `first`. Kept by name: the list
 * of players itself is shared with other games and knows nothing of it.
 */
export function useDecadePlayers(first: readonly string[]) {
  const [marked, setMarked] = useState(first);

  return {
    marked,
    has: (name: string) => marked.includes(name),
    toggle: (name: string) =>
      setMarked((now) => (now.includes(name) ? now.filter((n) => n !== name) : [...now, name])),
    /**
     * Moves the marks to `players` and gives them to the `sides` they play in. `before` holds the
     * old name of each player, undefined for a new one.
     */
    follow: (
      sides: readonly TimelineSide[],
      players: readonly string[],
      before: readonly (string | undefined)[] = players,
    ) => {
      const next = players.filter((_name, index) => marked.some((name) => name === before[index]));
      setMarked(next);
      return giveDecade(sides, next);
    },
  };
}

export type DecadePlayers = ReturnType<typeof useDecadePlayers>;
