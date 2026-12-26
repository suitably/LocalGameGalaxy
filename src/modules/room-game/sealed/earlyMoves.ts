/**
 * Moves a new host's player makes before the running game has arrived [ID: MODULE-ROOM-EARLY-MOVES]
 *
 * The old host may have sent the game already, still run it, or be out of reach. So each move is
 * sent there with an id and also kept. The old host notes the ids it handled (`HandledMoves`) and
 * sends them with the game: the new host then makes only the moves the game does not contain, so
 * none is lost and none counts twice. The moves of a guest that go to a lost host use the same ids
 * (`sentMoves.ts`).
 */
import { localId } from '../../../lib/secureRandom';
import type { SentMove } from './sentMoves';

/** Moves kept at most; more taps while nothing answers are dropped. */
export const MAX_EARLY_MOVES = 20;
/** Handled ids an old host remembers: more than a new host keeps. */
const MAX_HANDLED = 3 * MAX_EARLY_MOVES;

/** Handled ids by the player who made the moves. */
export type HandledIds = Readonly<Record<string, readonly string[]>>;

/** For ids read back from a storage. */
export const isHandledIds = (value: unknown): value is HandledIds =>
  typeof value === 'object' &&
  value !== null &&
  Object.values(value).every(
    (ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string'),
  );

export interface EarlyMove<A> {
  id: string;
  /** Made as a guest: the ids of repeated taps, any of which the old host may have handled. */
  taps?: readonly string[];
  action: A;
  /** The old host handled it. It is kept, because an older copy of the game may still arrive. */
  handled: boolean;
}

/** New host: its own player's moves until the game arrives. */
export class EarlyMoves<A> {
  private moves: EarlyMove<A>[] = [];
  /** The host's last views named the handled ids. */
  private hostNotesIds = false;

  /** The moves the old host has not handled yet, as far as this device knows. */
  get open(): readonly EarlyMove<A>[] {
    return this.moves.filter((move) => !move.handled);
  }

  /** The open moves to send again: only to a host that tells repeated ones apart. */
  get toRepeat(): readonly EarlyMove<A>[] {
    return this.hostNotesIds ? this.open : [];
  }

  /** Keeps a move and returns what to send: nothing if the move does not count. */
  add(action: A): readonly EarlyMove<A>[] {
    const { open } = this;
    // The view does not change before a move is handled, so the same move again is a repeated tap.
    if (open.length > 0 && JSON.stringify(open.at(-1)?.action) === JSON.stringify(action))
      return [];
    if (open.length >= MAX_EARLY_MOVES) return [];
    const added = { id: localId(), action, handled: false };
    const kept = [...this.moves, added];
    // Too many: the oldest handled one goes. There is one, because the open ones are fewer.
    const oldest = kept.length > MAX_EARLY_MOVES ? kept.findIndex((move) => move.handled) : -1;
    this.moves = kept.filter((_, i) => i !== oldest);
    return [added];
  }

  /** Keeps the moves this device sent as a guest, before it was the new host. */
  addSent(sent: readonly SentMove<A>[]): void {
    const moves = sent.map(({ ids: [id, ...taps], action }) => ({
      id,
      taps,
      action,
      handled: false,
    }));
    this.moves = [...this.moves, ...moves].slice(-MAX_EARLY_MOVES);
  }

  /**
   * The ids in the host's views. Without them (a public table without sealing) nobody can tell
   * whether a move arrived: there each move is sent once and then counts as handled.
   */
  noteHandled(ids: readonly string[] | undefined): void {
    this.hostNotesIds = ids !== undefined;
    const isHandled = ({ id, taps = [] }: EarlyMove<A>) =>
      !ids || [id, ...taps].some((sent) => ids.includes(sent));
    this.moves = this.moves.map((m) => (isHandled(m) ? { ...m, handled: true } : m));
  }

  /** Takes all moves out, also handled ones: the game that arrived may be older than they are. */
  take(): readonly EarlyMove<A>[] {
    const { moves } = this;
    this.moves = [];
    return moves;
  }

  clear(): void {
    this.moves = [];
  }
}

/**
 * Host: the ids of the moves its game contains, also refused ones, by the player who made them, so
 * no player can use up or push out the ids of another. They go with the game.
 */
export class HandledMoves {
  private byPlayer = new Map<string, readonly string[]>();

  /**
   * For a message to player `from`, also when empty: this host tells repeated moves apart. Only
   * the last ones, because a device keeps no more moves than that.
   */
  by(from: string): readonly string[] {
    return this.known(from).slice(-MAX_EARLY_MOVES);
  }

  private known(from: string): readonly string[] {
    return this.byPlayer.get(from) ?? [];
  }

  /** Those of all players, for the device that may go on with the game. */
  get all(): HandledIds {
    return Object.fromEntries(this.byPlayer);
  }

  /** The game of another host arrived, with the ids it contains. */
  adopt(all: HandledIds = {}): void {
    this.byPlayer = new Map(Object.entries(all));
  }

  /**
   * Notes `id`; false when it, or one of the `taps` of the same move, was handled before. A move
   * without an id always counts.
   */
  note(from: string, id: string | undefined, taps: readonly string[] = []): boolean {
    if (id === undefined) return true;
    const known = this.known(from);
    if ([id, ...taps].some((sent) => known.includes(sent))) return false;
    this.byPlayer.set(from, [...known, id].slice(-MAX_HANDLED));
    return true;
  }

  clear(): void {
    this.byPlayer.clear();
  }
}
