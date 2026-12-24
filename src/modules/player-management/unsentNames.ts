/**
 * Names typed on this device that the other phones do not have yet [ID: MODULES-UNSENT-NAMES]
 *
 * For games over days: a changed name waits until this device has read the state the broker keeps
 * (`LastStatePublisher`).
 * That state may be newer and replace the stored game, names included; seats carry their own time
 * and survive this, names do not. They are therefore put into it again until they were sent.
 * Kept in memory only: a name typed just before the app closes can still lose against newer moves.
 */
interface NamedGame {
  /** Unique among the games of all kinds. */
  id: string;
  name?: string;
  updatedAt: string;
  players: { id: string; name: string }[];
}

interface UnsentNames {
  /** `null`: the game's name was not changed. */
  game: { name: string | undefined } | null;
  players: Map<string, string>;
}

const unsent = new Map<string, UnsentNames>();

export const unsentNames = {
  /** Remembers the names that differ between the stored game and its changed version. */
  note(before: NamedGame, after: NamedGame): void {
    const names = unsent.get(after.id) ?? { game: null, players: new Map<string, string>() };
    if (after.name !== before.name) names.game = { name: after.name };
    for (const player of after.players) {
      const old = before.players.find((p) => p.id === player.id);
      if (old && old.name !== player.name) names.players.set(player.id, player.name);
    }
    if (names.game || names.players.size > 0) unsent.set(after.id, names);
  },

  /** A received game with this device's unsent names; `game` itself when it has them already. */
  applyTo<G extends NamedGame>(game: G): G {
    const names = unsent.get(game.id);
    if (!names) return game;
    const name = names.game ? names.game.name : game.name;
    const players = game.players.map((p) => {
      const typed = names.players.get(p.id) ?? p.name;
      return typed === p.name ? p : { ...p, name: typed };
    });
    if (name === game.name && players.every((p, i) => p === game.players[i])) return game;
    return { ...game, name, players, updatedAt: new Date().toISOString() };
  },

  /** The stored game goes out now. */
  clear(gameId: string): void {
    unsent.delete(gameId);
  },
};
