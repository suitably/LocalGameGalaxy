/**
 * Publishing a stored state without overwriting a newer one [ID: MODULES-SYNC-LAST-STATE]
 *
 * For games over days: the broker keeps only the last state of a game, so a device that publishes
 * its stored copy before it read the kept one wipes the moves made meanwhile (#1381). Changes that
 * are no move (a seat, a name, an answer to an old state) go through `request`: it publishes the
 * state as stored *then*, at once when this device is caught up, else as soon as it is.
 *
 * Caught up means: the game is on screen (`watch`), a broker is connected, and either the kept
 * state was imported (`received`) and nothing came for `SETTLE_MS` (brokers may hold different
 * states), or nothing arrived for `SILENT_MS` (the broker keeps none, or one already seen).
 * A request made while the game is not on screen waits until it is.
 *
 * A broker that was away when this device published gets the stored state too, never the one sent
 * then: another player may have moved since (#2274). As that broker may keep a newer state, this
 * device catches up again first; from a list of games as well, if the list hears the others. If the
 * game is left before that, the request waits for the next opening, unless no broker has the state at
 * all: the next player waits for it, so it goes out then (#2305).
 */
import type { MqttMailboxService } from './MqttMailboxService';

const TICK_MS = 250;
export const SETTLE_MS = 1000;
export const SILENT_MS = 4000;

interface Watch {
  /** Screens that show the game (the game itself, its share dialog). */
  viewers: number;
  /** Running while not caught up. */
  timer: ReturnType<typeof setInterval> | null;
  /** How long nothing arrived while a broker was connected. */
  quietMs: number;
  received: boolean;
}

export interface LastStatePublisherOptions<T> {
  mailbox: Pick<
    MqttMailboxService<T>,
    'publish' | 'disconnectedSince' | 'leaveMissedTo' | 'isSubscribed'
  >;
  /** The message with the game as it is stored now. */
  readStored: (channelId: string) => Promise<T>;
}

export class LastStatePublisher<T> {
  private readonly mailbox: LastStatePublisherOptions<T>['mailbox'];
  private readonly readStored: LastStatePublisherOptions<T>['readStored'];
  private readonly requested = new Set<string>();
  private readonly tasks = new Map<string, () => void>();
  private readonly watches = new Map<string, Watch>();
  /** Ends the watch opened for a broker that is back; it outlasts the one of a screen. */
  private readonly ownWatches = new Map<string, () => void>();
  /** Whether any broker confirmed the state that the one that is back did not get. */
  private readonly isOut = new Map<string, () => boolean>();

  constructor({ mailbox, readStored }: LastStatePublisherOptions<T>) {
    this.mailbox = mailbox;
    this.readStored = readStored;
    mailbox.leaveMissedTo((channelId, isOut) => this.brokerIsBack(channelId, isOut));
  }

  /**
   * The game is on screen and its channel subscribed; returns the end of it. Several screens may
   * watch one game: a later one joins, the last one ends it.
   */
  watch(channelId: string): () => void {
    const watch = this.watches.get(channelId) ?? this.startWatch(channelId);
    watch.viewers += 1;
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      watch.viewers -= 1;
      if (watch.viewers > 0) return;
      this.stopTimer(watch);
      this.watches.delete(channelId);
    };
  }

  /** A state from the mailbox was imported. */
  received(channelId: string): void {
    const watch = this.watches.get(channelId);
    if (!watch) return;
    watch.received = true;
    watch.quietMs = 0;
  }

  /** Publishes the stored state once this device is caught up. */
  request(channelId: string): void {
    this.requested.add(channelId);
    this.proceed(channelId);
  }

  /** Runs `task` once this device is caught up and publishes nothing; the newest per game counts. */
  whenCaughtUp(channelId: string, task: () => void): void {
    this.tasks.set(channelId, task);
    this.proceed(channelId);
  }

  /** A broker is back that did not get the last state published here. */
  private brokerIsBack(channelId: string, isOut: () => boolean): void {
    this.requested.add(channelId);
    this.isOut.set(channelId, isOut);
    const watch = this.watches.get(channelId);
    if (watch) {
      this.stopTimer(watch);
      this.catchUp(channelId, watch);
    }
    if (!this.ownWatches.has(channelId) && this.mailbox.isSubscribed(channelId)) {
      this.ownWatches.set(channelId, this.watch(channelId));
    }
  }

  private proceed(channelId: string): void {
    const watch = this.watches.get(channelId);
    if (!watch) return;
    // Offline moves of the others arrive with the next connection: catch up again first.
    if (!watch.timer && this.mailbox.disconnectedSince !== null) this.catchUp(channelId, watch);
    if (!watch.timer) this.caughtUp(channelId);
  }

  private startWatch(channelId: string): Watch {
    const watch: Watch = { viewers: 0, timer: null, quietMs: 0, received: false };
    this.watches.set(channelId, watch);
    this.catchUp(channelId, watch);
    return watch;
  }

  private catchUp(channelId: string, watch: Watch): void {
    watch.quietMs = 0;
    watch.received = false;
    watch.timer = setInterval(() => {
      // Only its own watch is left and nobody hears the others: the stored state may be old by now.
      if (watch.viewers === 1 && !this.mailbox.isSubscribed(channelId)) {
        const endOwnWatch = this.ownWatches.get(channelId);
        this.ownWatches.delete(channelId);
        if (typeof endOwnWatch === 'function') {
          endOwnWatch();
          const isOut = this.isOut.get(channelId);
          if (typeof isOut === 'function' && !isOut()) this.publishRequested(channelId);
          return; // else the request stays
        }
      }
      if (this.mailbox.disconnectedSince !== null) {
        watch.quietMs = 0;
        return;
      }
      watch.quietMs += TICK_MS;
      if (watch.quietMs < (watch.received ? SETTLE_MS : SILENT_MS)) return;
      this.stopTimer(watch);
      this.caughtUp(channelId);
    }, TICK_MS);
  }

  private caughtUp(channelId: string): void {
    this.publishRequested(channelId);
    const task = this.tasks.get(channelId);
    this.tasks.delete(channelId);
    // Checked by type: the game id may come from a link (CodeQL js/unvalidated-dynamic-method-call).
    if (typeof task === 'function') task();
    const endOwnWatch = this.ownWatches.get(channelId);
    this.ownWatches.delete(channelId);
    if (typeof endOwnWatch === 'function') endOwnWatch();
  }

  private publishRequested(channelId: string): void {
    this.isOut.delete(channelId);
    if (!this.requested.delete(channelId)) return;
    this.readStored(channelId)
      .then((state) => this.mailbox.publish(channelId, state))
      .catch((err) => console.warn('[LastStatePublisher] Failed to publish:', err));
  }

  private stopTimer(watch: Watch): void {
    if (watch.timer) clearInterval(watch.timer);
    watch.timer = null;
  }
}
