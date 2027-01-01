import { lanAddresses } from '../../../core/lanAddresses';
import type { ProcessRunner } from '../process/runner';
import { isEnded, type ProcessTask } from '../process/tasks';
import { targetDevice, type AutoBlock } from './device';
import { AutoIntake } from './intake';
import { backlog, hasStems, separatingHere, songById } from './library';
import { afterFailure, askedAgain, nextItem, type AutoItem } from './logic';
import { AutoStore, type AutoState } from './store';
import { autoView, type AutoView } from './view';

export interface AutoOptions {
  runner: ProcessRunner;
  store?: AutoStore;
  /** How often a followed request is looked at (default 3 s, no network). */
  pollMs?: number;
  /** Time before a device that could not take a song is asked again (default 60 s). */
  retryMs?: number;
  /** How often this server's own addresses are compared while it waits (default 10 s). */
  watchMs?: number;
  addresses?: () => string[];
  now?: () => number;
}

/**
 * Sends the songs without stems to a device that can separate them, one at a time, through the
 * requests of `process/runner`. The queue waits here: an absent or busy device costs no song a
 * try. Nothing runs while nothing waits.
 */
export class AutoSeparation {
  private readonly runner: ProcessRunner;
  private readonly store: AutoStore;
  private readonly now: () => number;
  private timer: NodeJS.Timeout | null = null;
  private working: Promise<void> | null = null;
  private readonly intake: AutoIntake;
  private again = false;
  private stopped = true;
  private blocked: AutoBlock | null = null;
  private askAfter = 0;
  private network = '';
  private playQueue: string[] = [];
  /**
   * Failed requests not yet counted: they count only if the device still takes requests at the
   * next look, so that a removed permission costs no song a try.
   */
  private readonly failures = new Map<string, { hostId: string; error: string }>();

  constructor(private readonly options: AutoOptions) {
    this.runner = options.runner;
    this.store = options.store ?? new AutoStore();
    this.now = options.now ?? Date.now;
    this.intake = new AutoIntake(this.store, this.now, (added) => {
      if (added) this.askAfter = 0;
      // also without a new song: one may have got its stems
      this.kick();
    });
  }

  /** Once the library is read. Songs that arrived meanwhile are queued, and every later one. */
  start(): void {
    this.stopped = false;
    this.intake.start();
    this.kick();
  }

  stop(): void {
    this.stopped = true;
    this.intake.stop();
    this.clearTimer();
  }

  view(): AutoView {
    return autoView(this.store.read(), this.runner, this.blocked, this.playQueue);
  }

  /** How many songs turning the setting on would queue. */
  async backlogCount(): Promise<number> {
    const { enabled, items, excluded } = this.store.read();
    // off, the queue holds only what was given up; on, what it holds counts too
    const held = enabled ? items.filter((i) => i.failed) : items;
    return (await backlog(held, excluded)).length;
  }

  async configure(change: {
    enabled?: boolean;
    paused?: boolean;
    hostId?: string | null;
  }): Promise<AutoView> {
    const before = this.store.read();
    const songs =
      change.enabled && !before.enabled ? await backlog(before.items, before.excluded) : [];
    this.store.update((state) => {
      const next = { ...state, ...change };
      if (!next.enabled) {
        // what was given up stays known, so that turning on again does not retry it
        return { ...next, paused: false, items: state.items.filter((i) => i.failed) };
      }
      return {
        ...next,
        items: this.intake.withSongs(state, songs, 'backlog'),
      };
    });
    if (change.enabled === false) this.stopSending(before);
    this.askNow();
    return this.view();
  }

  /** A download ended: one that wants no stems leaves its new song out, another asks for them. */
  downloaded(songId: string, wantsStems: boolean): void {
    if (!wantsStems) return this.cancelled(songId);
    this.asked(songId);
  }

  /** Somebody asked for this song's stems: it may be queued again. */
  asked(songId: string): void {
    this.intake.include(songId);
  }

  /** The songs of the play queue, next first: they are sent before the others. */
  prioritize(songIds: string[]): void {
    this.playQueue = songIds.map((id) => songById(id)?.id ?? id);
    this.kick();
  }

  /** Takes a song out of the queue; a request under way is cancelled. */
  remove(songId: string): AutoView {
    const item = this.store.read().items.find((i) => i.songId === songId);
    this.leaveOut(songId);
    if (item?.sent) this.cancelRequest(songId);
    this.kick();
    return this.view();
  }

  retry(songId: string): AutoView {
    this.change(songId, askedAgain);
    this.failures.delete(songId);
    this.askNow();
    return this.view();
  }

  /** The owner cancelled the request elsewhere: the song is not sent again. */
  cancelled(songId: string): void {
    this.leaveOut(songId);
    this.kick();
  }

  private leaveOut(songId: string): void {
    this.drop(songId);
    this.store.update((state) => ({ excluded: [...new Set([...state.excluded, songId])] }));
  }

  private change(songId: string, change: (item: AutoItem) => AutoItem): void {
    this.store.update((state) => ({
      items: state.items.map((item) => (item.songId === songId ? change(item) : item)),
    }));
  }

  private drop(songId: string): void {
    this.failures.delete(songId);
    this.store.update((state) => ({ items: state.items.filter((i) => i.songId !== songId) }));
  }

  private cancelRequest(songId: string): void {
    const task = this.task(songId);
    if (task && !isEnded(task)) this.runner.cancel(songId);
  }

  /** Turned off: an upload under way stops; a job the device already has ends and is fetched. */
  private stopSending(before: AutoState): void {
    for (const item of before.items) {
      if (item.sent && this.task(item.songId)?.state === 'sending') {
        this.cancelRequest(item.songId);
      }
    }
  }

  private task(songId: string): ProcessTask | undefined {
    return this.runner.list().find((t) => t.songId === songId);
  }

  private askNow(): void {
    this.askAfter = 0;
    this.runner.wake();
    this.kick();
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private sleep(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => this.kick(), ms);
    this.timer.unref();
  }

  /** One pass at a time; a change during a pass gives another one. */
  private kick(): void {
    if (this.stopped) return;
    if (this.working) {
      this.again = true;
      return;
    }
    this.clearTimer();
    this.working = this.pass()
      .catch((e: unknown) => {
        console.warn('[Share] Automatic separation:', e instanceof Error ? e.message : e);
        this.sleep(this.options.retryMs ?? 60_000);
      })
      .finally(() => {
        this.working = null;
        if (this.again) {
          this.again = false;
          this.kick();
        }
      });
  }

  /** Takes over what happened to the sent songs; true while one is still under way. */
  private follow(): boolean {
    let open = false;
    for (const item of this.store.read().items) {
      const task = this.task(item.songId);
      if (task && !isEnded(task)) {
        // also one asked for by hand, or sent just before a restart
        if (!item.sent) this.change(item.songId, (i) => ({ ...i, sent: true, failed: false }));
        open = true;
      } else if (item.sent) {
        this.settle(item, task);
      }
    }
    return open;
  }

  private settle(item: AutoItem, task: ProcessTask | undefined): void {
    if (task?.state === 'done') return this.drop(item.songId);
    // the list of requests was lost, or it was only refused for want of room
    if (!task || task.busy) {
      this.change(item.songId, (i) => ({ ...i, sent: false }));
      if (task) {
        this.blocked = 'busy';
        this.askAfter = this.now() + (this.options.retryMs ?? 60_000);
        this.runner.forget(item.songId);
      }
      return;
    }
    const error = task.error ?? 'The separation was cancelled on the other device.';
    this.change(item.songId, (i) => ({ ...i, sent: false, error }));
    this.failures.set(item.songId, { hostId: task.hostId, error });
  }

  /** Songs that are gone, or got their stems otherwise, leave the queue. */
  private prune(): void {
    for (const { songId, sent } of this.store.read().items) {
      const song = songById(songId);
      if (sent || (song && !hasStems(song))) continue;
      this.drop(songId);
    }
  }

  private async pass(): Promise<void> {
    const open = this.follow();
    this.prune();
    const state = this.store.read();
    const waiting = state.items.some((i) => !i.failed && !i.sent);
    const active = state.enabled && !state.paused;
    if (open) return this.sleep(this.options.pollMs ?? 3000);
    if (!active || !waiting) {
      this.blocked = null;
      this.askAfter = 0;
      return;
    }
    this.watchNetwork();
    // one this server separates itself right now does not hold back the others
    const free = state.items.filter((i) => {
      const song = songById(i.songId);
      return !song || !separatingHere(song);
    });
    const due = nextItem(free, this.playQueue, this.now());
    if (due && this.now() >= this.askAfter) return this.send(due.songId, state.hostId);
    this.sleep(this.options.watchMs ?? 10_000);
  }

  /** A new address of this server often means the other device is reachable again. */
  private watchNetwork(): void {
    const network = (this.options.addresses ?? lanAddresses)().join();
    if (network !== this.network) {
      this.network = network;
      this.askAfter = 0;
    }
  }

  /** Those of another device than the one that answers now are dropped uncounted. */
  private countFailures(hostId: string): void {
    for (const [songId, failure] of this.failures) {
      if (failure.hostId === hostId) {
        this.change(songId, (i) => afterFailure(i, failure.error, this.now()));
      }
    }
    this.failures.clear();
  }

  private async send(songId: string, chosen: string | null): Promise<void> {
    const target = await targetDevice(this.runner.hosts, chosen);
    this.blocked = target.blocked;
    if (!target.host) {
      // the device cannot take songs: what failed just before was not the songs' fault
      this.failures.clear();
      this.askAfter = this.now() + (this.options.retryMs ?? 60_000);
      return this.sleep(this.options.watchMs ?? 10_000);
    }
    if (this.failures.size > 0) {
      this.countFailures(target.host.hostId);
      this.again = true;
      return;
    }
    const state = this.store.read();
    const item = state.items.find((i) => i.songId === songId);
    const song = songById(songId);
    if (this.stopped || !state.enabled || state.paused || !item || item.failed || !song) return;
    this.change(songId, (i) => ({ ...i, sent: true, error: null }));
    try {
      await this.runner.start(songId, target.host.hostId);
    } catch (e: unknown) {
      const error = e instanceof Error ? e.message : 'The request failed.';
      this.change(songId, (i) => afterFailure(i, error, this.now()));
      this.again = true;
      return;
    }
    // removed or turned off while it was being prepared
    const now = this.store.read();
    if (!now.enabled || !now.items.some((i) => i.songId === songId)) this.cancelRequest(songId);
    this.sleep(this.options.pollMs ?? 3000);
  }
}
