/**
 * Moves a new host's player makes before the running game has arrived [ID: MODULE-ROOM-EARLY-MOVES]
 *
 * The old host may have sent the game already, still run it, or be out of reach. So each move is
 * sent there with an id and also kept. The old host notes the ids it handled (`HandledMoves`) and
 * sends them with the game: the new host then makes only the moves the game does not contain, so
 * none is lost and none counts twice.
 */
import { localId } from '../../../lib/secureRandom';

/** Moves kept at most; more taps while nothing answers are dropped. */
export const MAX_EARLY_MOVES = 20;
/** Handled ids an old host remembers: more than a new host keeps. */
const MAX_HANDLED = 3 * MAX_EARLY_MOVES;

interface EarlyMove<A> {
  id: string;
  action: A;
  /** The old host handled it. It is kept, because an older copy of the game may still arrive. */
  handled: boolean;
}

/** New host: its own player's moves until the game arrives. */
export class EarlyMoves<A> {
  private moves: EarlyMove<A>[] = [];

  /** The moves the old host has not handled yet, as far as this device knows. */
  get open(): readonly EarlyMove<A>[] {
    return this.moves.filter((move) => !move.handled);
  }

  /** The open moves as messages to the old host. */
  messages(from: string) {
    return this.open.map(({ id, action }) => ({ kind: 'action' as const, from, action, id }));
  }

  add(action: A): void {
    const { open } = this;
    // The view does not change before a move is handled, so the same move again is a repeated tap.
    if (open.length > 0 && JSON.stringify(open.at(-1)?.action) === JSON.stringify(action)) return;
    if (open.length >= MAX_EARLY_MOVES) return;
    const kept = [...this.moves, { id: localId(), action, handled: false }];
    // Too many: the oldest handled one goes. There is one, because the open ones are fewer.
    const oldest = kept.length > MAX_EARLY_MOVES ? kept.findIndex((move) => move.handled) : -1;
    this.moves = kept.filter((_, i) => i !== oldest);
  }

  noteHandled(ids: readonly string[] = []): void {
    this.moves = this.moves.map((m) => (ids.includes(m.id) ? { ...m, handled: true } : m));
  }

  /** Takes all moves out and returns those a game with these handled ids does not contain. */
  takeMissing(handledIds: readonly string[] = []): A[] {
    const missing = this.moves.filter((move) => !handledIds.includes(move.id));
    this.moves = [];
    return missing.map((move) => move.action);
  }

  clear(): void {
    this.moves = [];
  }
}

/** Old host: the ids of the early moves it handled, also refused ones. */
export class HandledMoves {
  private ids: string[] = [];

  /** For a message; absent while there are none. */
  get list(): string[] | undefined {
    return this.ids.length > 0 ? this.ids : undefined;
  }

  /** Notes `id`; false when it was handled before. A move without an id always counts. */
  note(id: string | undefined): boolean {
    if (id === undefined) return true;
    if (this.ids.includes(id)) return false;
    this.ids = [...this.ids, id].slice(-MAX_HANDLED);
    return true;
  }

  clear(): void {
    this.ids = [];
  }
}
