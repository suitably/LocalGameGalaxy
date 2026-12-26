/**
 * A guest's moves until the host's views show them [ID: MODULE-ROOM-SENT-MOVES] (#2169)
 *
 * A move can go to a host that is lost already: the guest hears only later who runs the game now.
 * So each move carries an id and is kept, and goes once more to the next host if that one's game
 * does not contain it (`HandledMoves`). Only a move made on the picture the guest still sees counts
 * for that: when the game goes on without it, its player sees so and decides anew.
 */
import { localId } from '../../../lib/secureRandom';
import { MAX_EARLY_MOVES } from './earlyMoves';

/** Longer than a takeover takes (about a minute in a browser run); an older move is a surprise. */
export const SENT_MOVE_MAX_AGE_MS = 120_000;

export interface SentMove<A> {
  /** One per tap: the same move again before the picture changed is a repeated tap. */
  ids: readonly [string, ...string[]];
  action: A;
  /** The views it was made on. */
  rev: number;
  at: number;
}

/** Whose views the guest shows. */
export interface Shown {
  host: string;
  epoch?: number;
  rev: number;
}

export class SentMoves<A> {
  private moves: readonly SentMove<A>[] = [];
  private shown: Shown | null = null;

  /** Keeps a move and returns the id to send it with; without views there is nothing to act on. */
  add(action: A): string | undefined {
    if (!this.shown) return undefined;
    const id = localId();
    const last = this.moves.at(-1);
    if (last && JSON.stringify(last.action) === JSON.stringify(action)) {
      this.moves = [...this.moves.slice(0, -1), { ...last, ids: [...last.ids, id] }];
    } else {
      const added: SentMove<A> = { ids: [id], action, rev: this.shown.rev, at: Date.now() };
      this.moves = [...this.moves, added].slice(-MAX_EARLY_MOVES);
    }
    return id;
  }

  /**
   * The guest shows new views, which name the `handled` ids. Returns the moves to send to their
   * host: those the game of another host lacks. A host that names no ids gets none.
   */
  show(views: Shown, handled: readonly string[] | undefined): readonly SentMove<A>[] {
    const before = this.shown;
    this.shown = views;
    const { host, epoch, rev } = views;
    const otherHost = before !== null && before.host !== host;
    // A host that started again may not know which moves its game contains.
    const restarted = !otherHost && before?.epoch !== epoch;
    if (!handled || restarted) this.moves = [];
    // Moves arrive in order: those before a handled one were lost, and the player went on.
    const isHandled = (move: SentMove<A>) => move.ids.some((id) => handled?.includes(id));
    const open = this.moves.slice(this.moves.map(isHandled).lastIndexOf(true) + 1);
    if (!otherHost) {
      this.moves = open.filter((move) => move.rev >= rev);
      return [];
    }
    // A new host goes on at most one step behind; a lower rev is another game. It may be further on:
    // others can have voted before this guest followed it, and the game's rules refuse the rest.
    this.moves = recent(open)
      .filter((move) => move.rev <= rev)
      .map((move) => ({ ...move, rev }));
    return this.moves;
  }

  /** Takes the moves out, for a device that gets the game itself. */
  take(): readonly SentMove<A>[] {
    const { moves } = this;
    this.moves = [];
    return recent(moves);
  }

  /** The guest follows nobody any more. */
  clear(): void {
    this.moves = [];
    this.shown = null;
  }
}

const recent = <A>(moves: readonly SentMove<A>[]) =>
  moves.filter((move) => Date.now() - move.at < SENT_MOVE_MAX_AGE_MS);
