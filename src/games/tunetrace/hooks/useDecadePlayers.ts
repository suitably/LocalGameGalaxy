import { useState } from 'react';
import type { UseLobbyPlayersResult } from '../../../modules/player-management';

/**
 * The players for whom the right decade is enough. Kept by name, for as long as the timeline game
 * is open; the list of players itself is shared with other games and knows nothing of it.
 */
export function useDecadePlayers({ players, renamePlayer }: UseLobbyPlayersResult) {
  const [marked, setMarked] = useState<readonly string[]>([]);

  const has = (name: string) => marked.includes(name);
  const toggle = (name: string) =>
    setMarked((now) => (now.includes(name) ? now.filter((n) => n !== name) : [...now, name]));
  /** The same players in the same order with other names; the marks move along. */
  const rename = (names: readonly string[]) =>
    setMarked(players.flatMap(({ name }, i) => (has(name) ? [names[i] ?? name] : [])));

  return {
    has,
    toggle,
    rename,
    /** Renames one player of the setup, with the mark. */
    renamePlayer: (index: number, name: string) => {
      const isRenamed = renamePlayer(index, name);
      if (isRenamed) rename(players.map((p, i) => (i === index ? name.trim() : p.name)));
      return isRenamed;
    },
  };
}

export type DecadePlayers = ReturnType<typeof useDecadePlayers>;
