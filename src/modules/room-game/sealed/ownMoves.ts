/**
 * The moves of this device's player that the game may not contain yet [ID: MODULE-ROOM-OWN-MOVES]
 *
 * As a guest they wait for the host's views (`sentMoves.ts`), as the room's new host for the game
 * itself (`earlyMoves.ts`). Every method that returns moves returns the ones to send now.
 */
import { EarlyMoves, type EarlyMove } from './earlyMoves';
import { SentMoves, type Shown } from './sentMoves';

export interface MoveToSend<A> {
  action: A;
  /** Lets the host count the move once, however often it comes. */
  id?: string;
}

export class OwnMoves<A> {
  private readonly early = new EarlyMoves<A>();
  private readonly sent = new SentMoves<A>();
  /** Without sealing there is no mirror, so no other device goes on with a guest's game. */
  private readonly sealing: boolean;

  constructor(sealing: boolean) {
    this.sealing = sealing;
  }

  /** The player of a device that does not run the game makes a move. */
  add(action: A, hostsRoom: boolean): readonly MoveToSend<A>[] {
    if (hostsRoom) return this.early.add(action);
    return [{ action, id: this.sealing ? this.sent.add(action) : undefined }];
  }

  /** The party named the room's host. */
  setHostsRoom(hostsRoom: boolean): readonly MoveToSend<A>[] {
    if (hostsRoom) {
      this.early.addSent(this.sent.take());
      return [];
    }
    const { toRepeat } = this.early;
    this.early.clear();
    return toRepeat;
  }

  /** New views are shown; `handled`: the ids they name. */
  show(views: Shown, handled: readonly string[] | undefined): readonly MoveToSend<A>[] {
    this.early.noteHandled(handled);
    return this.sent.show(views, handled).map(({ action, ids }) => ({ action, id: ids[0] }));
  }

  /** The new host's moves so far; those sent before may not have arrived. */
  get toRepeat(): readonly MoveToSend<A>[] {
    return this.early.toRepeat;
  }

  /** The game arrived: the moves for it. */
  takeEarly(): readonly EarlyMove<A>[] {
    return this.early.take();
  }

  /** The guest follows nobody any more. */
  forgetHost(): void {
    this.sent.clear();
  }

  clear(): void {
    this.early.clear();
    this.sent.clear();
  }
}
