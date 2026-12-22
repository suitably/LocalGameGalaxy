/**
 * Host-run room game where each device sees only its own view [ID: MODULE-ROOM-SEALED-PEER]
 *
 * Replaces `useRoomReducer` for games with secrets (hands, roles, words). The host runs the
 * reducer and keeps the only copy of the state. Guests send `hello` (with their public key) and
 * `action`; the host answers with `views`: the public view in clear and, per player, that
 * player's view sealed with the key it shares with that device (`SealChannel`). Without WebCrypto
 * (plain-HTTP origins) a player's view goes unsealed, still only its own.
 *
 * Host change (ADR-0015): the host also sends its whole state to the devices that could take the
 * room (`RoomRole.standbyIds`, and the room's host if that is another device), each copy sealed
 * for that one device (`mirror`), never unsealed. The device keeps it in memory only and shows nothing of
 * it. When the party makes it host, its peer goes on from the mirror with a newer run, and the
 * old host's peer, if it is still there, becomes a guest.
 */
import {
  RIVAL_ANSWER_MS,
  nextHostEpoch,
  noteSeenEpoch,
  revisionOrder,
  rivalRun,
} from '../roomSync';
import type { RoomRole } from '../roomPeerRegistry';
import { adoptHost } from '../roomSnapshot';
import type { RoomTransport } from '../roomTransport';
import type { SealedBox } from './sealCrypto';
import { SealChannel, isSealingSupported } from './sealChannel';

/** What a game supplies: its rules and what each player (or the table, `null`) may see. */
export interface SealedGame<S, A, V> {
  reducer: (state: S, action: A) => S;
  /** Host-side rule; `hostId` is the device running the game. */
  allows: (state: S, action: A, from: string, hostId: string) => boolean;
  /** Player ids in seat order. */
  playerIds: (state: S) => string[];
  /** The view of one seat, or of the table (`null`: devices without a seat). */
  viewFor: (state: S, seat: number | null) => V;
}

export type SealedRoomMessage<A, V> =
  | { kind: 'hello'; from: string; key?: JsonWebKey }
  | { kind: 'action'; from: string; action: A }
  | {
      kind: 'views';
      from: string;
      rev: number;
      /** The host run (`roomSync.ts`); absent from older clients. */
      epoch?: number;
      hostKey?: JsonWebKey;
      table: V;
      /** By player id: sealed, or the view itself when sealing is unavailable. */
      seats: Record<string, { sealed: SealedBox } | { clear: V }>;
    }
  /** The host's whole state for the device `to` only, in case it has to take over. */
  | {
      kind: 'mirror';
      from: string;
      to: string;
      rev: number;
      epoch?: number;
      hostKey?: JsonWebKey;
      box: SealedBox;
    };

type Message<K, A, V> = Extract<SealedRoomMessage<A, V>, { kind: K }>;

export interface SealedPeerOptions<S, V> {
  transport: RoomTransport;
  channel: string;
  playerId: string;
  isHost: boolean;
  initialState: S;
  /** Every view this device shows (host: for its own seat or the table). */
  onChange: (view: V, rev: number) => void;
  /** Host only: called after each applied action and after taking over (persistence). */
  onState?: (state: S) => void;
  supported?: boolean;
}

export class SealedRoomPeer<S, A, V> {
  private opts: SealedPeerOptions<S, V>;
  private readonly game: SealedGame<S, A, V>;
  private state: S;
  private hosting: boolean;
  /** Who hosts the party room; unknown outside a party. */
  private role: RoomRole | null = null;
  /** Guest: the newest copy of the host's state sent to this device. */
  private mirror: { state: S; rev: number; epoch?: number } | null = null;
  /** Host: what each device was sent last as a mirror (rev and its key), so repeats are skipped. */
  private readonly mirrored = new Map<string, string>();
  private rivalAnsweredAt = 0;
  private rev = 0;
  /** Host: this run's epoch (above every run this device saw). Guest: the epoch of the shown view. */
  private epoch: number | undefined;
  private view: V | null = null;
  private readonly channel: SealChannel;
  private readonly sealing: boolean;
  private readonly keys = new Map<string, string>();
  private readonly registered = new Map<number, string>();
  private unsubscribe: (() => void) | null = null;
  private chain: Promise<void> = Promise.resolve();
  /** Guest: seated in the last views, but nothing in them this device could open. */
  private seatMissing = false;
  /** Guest: the rev it last asked about since its last view (one ask per rev, the hook retries). */
  private askedRev = -1;

  constructor(game: SealedGame<S, A, V>, opts: SealedPeerOptions<S, V>) {
    this.game = game;
    this.opts = opts;
    this.state = opts.initialState;
    this.hosting = opts.isHost;
    this.sealing = opts.supported ?? isSealingSupported();
    this.channel = new SealChannel(this.sealing);
    if (opts.isHost) {
      this.view = this.ownView();
      this.epoch = nextHostEpoch();
    }
  }

  get current(): V | null {
    return this.view;
  }

  /** Whether this device runs the game (it can change with the room's host). */
  get isHost(): boolean {
    return this.hosting;
  }

  /**
   * This device runs the game, or holds a mirror at most one step behind the view it shows (the
   * host may be lost between two messages). An older mirror would take back moves.
   */
  get canContinue(): boolean {
    if (this.hosting) return true;
    if (!this.mirror) return false;
    return (
      this.view === null ||
      revisionOrder({ rev: this.rev - 1, epoch: this.epoch }, this.mirror) >= 0
    );
  }

  get isSynced(): boolean {
    return this.view !== null;
  }

  /**
   * Guest: the host has to hear this device's `hello` — no view yet, or the host seated it without
   * its key (its first hello went out before the host listened, or the host restarted).
   */
  get needsHello(): boolean {
    return !this.hosting && (this.view === null || this.seatMissing);
  }

  update(opts: Partial<Pick<SealedPeerOptions<S, V>, 'onChange' | 'onState'>>): void {
    this.opts = { ...this.opts, ...opts };
  }

  setRoomRole(role: RoomRole): void {
    this.role = role;
    this.enqueue(() => this.followRoom());
  }

  start(): void {
    this.stop();
    const { transport, channel } = this.opts;
    this.unsubscribe = transport.subscribe(channel, (msg) =>
      this.enqueue(() => this.receive(msg as SealedRoomMessage<A, V>)),
    );
    if (this.hosting) this.enqueue(() => this.publish());
    else this.enqueue(() => this.hello());
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  async hello(): Promise<void> {
    this.send({ kind: 'hello', from: this.opts.playerId, key: await this.channel.publicKey() });
  }

  dispatch(action: A): void {
    if (this.hosting) this.enqueue(() => this.applyAsHost(action, this.opts.playerId));
    else this.send({ kind: 'action', from: this.opts.playerId, action });
  }

  /** Resolves when everything received or dispatched so far has been handled (tests). */
  idle(): Promise<void> {
    return this.chain;
  }

  private enqueue(job: () => Promise<void>): void {
    this.chain = this.chain.then(job, job);
  }

  private send(msg: SealedRoomMessage<A, V>): void {
    this.opts.transport.publish(this.opts.channel, msg);
  }

  private get hostsRoom(): boolean {
    return this.role?.hostId === this.opts.playerId;
  }

  /** The room's host or its standby hosts changed. */
  private async followRoom(): Promise<void> {
    if (!this.hosting) {
      if (this.hostsRoom) await this.takeOver();
      return;
    }
    if (!this.unsubscribe) return;
    // Another device hosts the room: ask whether it runs the game already.
    if (!this.hostsRoom) await this.hello();
    await this.publishMirrors();
  }

  /** Goes on from the mirror as the game's host. */
  private async takeOver(): Promise<void> {
    if (this.hosting || !this.mirror || !this.canContinue) return;
    const { state, rev, epoch } = this.mirror;
    this.hosting = true;
    this.mirror = null;
    this.seatMissing = false;
    this.state = adoptHost(state, this.opts.playerId);
    this.rev = rev + 1;
    this.epoch = nextHostEpoch(Date.now(), Math.max(epoch ?? 0, this.epoch ?? 0));
    this.view = this.ownView();
    this.opts.onState?.(this.state);
    this.opts.onChange(this.view, this.rev);
    if (this.unsubscribe) await this.publish();
  }

  /** Another device runs the game now: this one follows it as a guest. */
  private stepDown(): void {
    this.hosting = false;
    this.state = this.opts.initialState;
    this.rev = 0;
    this.epoch = undefined;
    this.askedRev = -1;
    this.keys.clear();
    this.registered.clear();
    this.mirrored.clear();
    if (this.view !== null) this.opts.onChange(this.view, this.rev);
  }

  /** Host: views of another run. Returns true when this device now follows that run. */
  private async meetRival(msg: Message<'views', A, V>): Promise<boolean> {
    if (!this.hostsRoom) {
      if (msg.from !== this.role?.hostId && (msg.epoch ?? 0) <= (this.epoch ?? 0)) return false;
      this.stepDown();
      return true;
    }
    const next = rivalRun(this.epoch, msg.epoch);
    if (next === null) return false;
    this.epoch = next;
    if (Date.now() - this.rivalAnsweredAt < RIVAL_ANSWER_MS) return false;
    this.rivalAnsweredAt = Date.now();
    await this.publish();
    return false;
  }

  /** The state, sealed for each device that could take over and whose key is known. */
  private async publishMirrors(): Promise<void> {
    if (!this.sealing || !this.role) return;
    for (const to of new Set([this.role.hostId, ...this.role.standbyIds])) {
      const jwk = to === this.opts.playerId ? undefined : this.keys.get(to);
      const sent = `${this.epoch}|${this.rev}|${jwk}`;
      if (!jwk || this.mirrored.get(to) === sent) continue;
      const { rev, epoch } = this;
      const box = await this.channel.sealForDevice(jwk, this.state);
      if (!box) continue;
      this.mirrored.set(to, sent);
      const hostKey = await this.channel.publicKey();
      this.send({ kind: 'mirror', from: this.opts.playerId, to, rev, epoch, hostKey, box });
    }
  }

  private async receiveMirror(msg: Message<'mirror', A, V>): Promise<void> {
    const older = this.mirror !== null && revisionOrder(this.mirror, msg) < 0;
    if (msg.to !== this.opts.playerId || older) return;
    await this.channel.acceptHostKey(msg.hostKey);
    const state = await this.channel.openFromHost<S>(msg.box);
    if (state === null) return;
    this.mirror = { state, rev: msg.rev, epoch: msg.epoch };
    // A handover can be faster than the last mirror.
    if (this.hostsRoom) await this.takeOver();
  }

  /** The host's own picture: its seat if it has one, else the table. */
  private ownView(): V {
    const seat = this.game.playerIds(this.state).indexOf(this.opts.playerId);
    return this.game.viewFor(this.state, seat >= 0 ? seat : null);
  }

  private async applyAsHost(action: A, from: string): Promise<void> {
    if (!this.game.allows(this.state, action, from, this.opts.playerId)) return;
    const next = this.game.reducer(this.state, action);
    if (next === this.state) return;
    this.state = next;
    this.rev += 1;
    this.opts.onState?.(next);
    this.view = this.ownView();
    this.opts.onChange(this.view, this.rev);
    await this.publish();
  }

  private async publish(): Promise<void> {
    // First, so a host lost in between never leaves views newer than the mirror.
    await this.publishMirrors();
    const seats: Message<'views', A, V>['seats'] = {};
    for (const [seat, id] of this.game.playerIds(this.state).entries()) {
      if (id === this.opts.playerId) continue;
      const mine = this.game.viewFor(this.state, seat);
      const box = await this.sealFor(seat, id, mine);
      if (box) seats[id] = { sealed: box };
      else if (!this.sealing) seats[id] = { clear: mine };
    }
    this.send({
      kind: 'views',
      from: this.opts.playerId,
      rev: this.rev,
      epoch: this.epoch,
      hostKey: await this.channel.publicKey(),
      table: this.game.viewFor(this.state, null),
      seats,
    });
  }

  private async sealFor(seat: number, id: string, view: V): Promise<SealedBox | undefined> {
    const jwk = this.keys.get(id);
    if (!jwk) return undefined;
    if (this.registered.get(seat) !== jwk) {
      await this.channel.registerSeat(seat, JSON.parse(jwk) as JsonWebKey);
      this.registered.set(seat, jwk);
    }
    return this.channel.sealFor(seat, view);
  }

  private async receive(msg: SealedRoomMessage<A, V> | null | undefined): Promise<void> {
    if (!msg || msg.from === this.opts.playerId) return;
    if (this.hosting && !(msg.kind === 'views' && (await this.meetRival(msg)))) {
      if (msg.kind === 'hello') {
        if (msg.key) this.keys.set(msg.from, JSON.stringify(msg.key));
        // It asks because it lacks something: send its mirror again too.
        this.mirrored.delete(msg.from);
        await this.publish();
      } else if (msg.kind === 'action') {
        await this.applyAsHost(msg.action, msg.from);
      }
      return;
    }
    if (msg.kind === 'mirror') await this.receiveMirror(msg);
    if (msg.kind !== 'views') return;
    if (revisionOrder({ rev: this.rev, epoch: this.epoch }, msg) < 0) return;
    await this.channel.acceptHostKey(msg.hostKey);
    const mine = msg.seats[this.opts.playerId];
    let view: V | null = null;
    if (mine && 'clear' in mine) view = mine.clear;
    else if (mine) view = await this.channel.openFromHost<V>(mine.sealed);
    else if (!this.isSeated(msg)) view = msg.table;
    this.seatMissing = !view;
    if (!view) {
      // Seated without a box this device can open: the host lacks its key, so say hello again.
      if (this.askedRev !== msg.rev) {
        this.askedRev = msg.rev;
        await this.hello();
      }
      return;
    }
    this.askedRev = -1;
    if (msg.epoch !== undefined) this.epoch = msg.epoch;
    noteSeenEpoch(msg.epoch);
    this.rev = msg.rev;
    this.view = view;
    this.opts.onChange(view, msg.rev);
  }

  /** A device whose id has a seat waits for its own view instead of showing the table. */
  private isSeated(msg: Message<'views', A, V>): boolean {
    return Object.hasOwn(msg.seats, this.opts.playerId) || this.seatedIn(msg.table);
  }

  private seatedIn(table: V): boolean {
    const players = (table as { players?: { id: string }[] } | null)?.players;
    return Array.isArray(players) && players.some((p) => p.id === this.opts.playerId);
  }
}
