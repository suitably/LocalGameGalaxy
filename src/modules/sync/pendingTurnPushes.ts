/**
 * Turn pushes that wait until the move is out [ID: MODULES-SYNC-TURN-PUSHES] (#2166)
 *
 * For games over days: a move may be made without internet, and the app closed before it is back.
 * The push that tells the next player is therefore noted on this device, one per game. It is sent
 * when a broker took the state with that move, whoever published it (the move itself, the outbox
 * after an outage, `LastStatePublisher` on the next opening), and forgotten once it was delivered
 * or the stored game has moved on. A push that failed is tried again by the next `resume`, without
 * publishing the state again: the next player may have moved since, and the broker keeps that.
 */
import { storage, STORAGE_PREFIXES } from '../../lib/storage';
import type { LastStatePublisher } from './lastStatePublisher';
import type { MqttMailboxService } from './MqttMailboxService';

/** What is stored: names the move, plus what the state does not tell about its push. No content. */
interface PendingPush<P> {
  move: string;
  push: P;
  /** A broker took the state, only the push is left. */
  out?: true;
}

const isPendingPush = (value: unknown): value is PendingPush<unknown> =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as { move?: unknown }).move === 'string' &&
  'push' in value;

const keyOf = (gameId: string) => `${STORAGE_PREFIXES.PENDING_TURN_PUSH}${gameId}`;

export interface PendingTurnPushesOptions<T, P> {
  mailbox: Pick<MqttMailboxService<T>, 'onSent'>;
  publisher: Pick<LastStatePublisher<T>, 'request' | 'whenCaughtUp'>;
  /** The message with the game as it is stored now. */
  readStored: (gameId: string) => Promise<T>;
  /** Names the turn a state is at; another turn, another name. */
  moveOf: (message: T) => string;
  /** Tells the next player; `false`: did not work, try again later. `true` also if nobody is to be told. */
  send: (message: T, push: P) => Promise<boolean>;
}

export class PendingTurnPushes<T, P> {
  private readonly options: PendingTurnPushesOptions<T, P>;
  /** Game and turn of the pushes on their way: every broker reports the same state. */
  private readonly sending = new Set<string>();

  constructor(options: PendingTurnPushesOptions<T, P>) {
    this.options = options;
    options.mailbox.onSent((gameId, message) => void this.deliver(gameId, message));
  }

  has(gameId: string): boolean {
    return this.read(gameId) !== null;
  }

  /**
   * A move was stored here; call it before the state is published. `push`: whom to tell, or `null`
   * for a move nobody is told about. An older move's push is forgotten when the turn is over.
   */
  noteMove(gameId: string, message: T, push: P | null): void {
    const move = this.options.moveOf(message);
    if (push !== null) storage.setJson(keyOf(gameId), { move, push });
    else if (this.read(gameId)?.move !== move) this.forget(gameId);
  }

  forget(gameId: string): void {
    storage.remove(keyOf(gameId));
  }

  /** Sends the push that is still to be sent, after the state if no broker took that yet. */
  async resume(gameId: string): Promise<void> {
    if (!this.has(gameId)) return;
    try {
      const move = this.options.moveOf(await this.options.readStored(gameId));
      const pending = this.read(gameId);
      if (!pending) return;
      if (pending.move !== move) this.forget(gameId);
      else if (pending.out)
        this.options.publisher.whenCaughtUp(gameId, () => void this.deliverStored(gameId));
      else this.options.publisher.request(gameId);
    } catch (err) {
      console.warn('[PendingTurnPushes] Failed to read the game:', err);
    }
  }

  /** The game is on screen: resumes now and whenever the app is visible again. Returns the end. */
  watch(gameId: string): () => void {
    const resume = () => {
      if (document.visibilityState === 'visible') void this.resume(gameId);
    };
    void this.resume(gameId);
    document.addEventListener('visibilitychange', resume);
    return () => document.removeEventListener('visibilitychange', resume);
  }

  private read(gameId: string): PendingPush<P> | null {
    const stored = storage.getJson<unknown>(keyOf(gameId), null);
    return isPendingPush(stored) ? (stored as PendingPush<P>) : null;
  }

  /** The state went out earlier: read again, the next player may have moved meanwhile. */
  private async deliverStored(gameId: string): Promise<void> {
    try {
      await this.deliver(gameId, await this.options.readStored(gameId));
    } catch (err) {
      console.warn('[PendingTurnPushes] Failed to read the game:', err);
    }
  }

  /** A broker took this state. */
  private async deliver(gameId: string, message: T): Promise<void> {
    const pending = this.read(gameId);
    if (!pending || this.options.moveOf(message) !== pending.move) return;
    const sending = `${gameId}|${pending.move}`;
    if (this.sending.has(sending)) return;
    this.sending.add(sending);
    if (!pending.out) storage.setJson(keyOf(gameId), { ...pending, out: true });
    try {
      const done = await this.options.send(message, pending.push);
      // A newer move may have been noted meanwhile.
      if (done && this.read(gameId)?.move === pending.move) this.forget(gameId);
    } catch (err) {
      console.warn('[PendingTurnPushes] Failed to tell the next player:', err);
    } finally {
      this.sending.delete(sending);
    }
  }
}
