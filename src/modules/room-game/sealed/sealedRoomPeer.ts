/**
 * Host-run room game where each device sees only its own view [ID: MODULE-ROOM-SEALED-PEER]
 *
 * Replaces `useRoomReducer` for games with secrets (hands, roles, words). The host runs the
 * reducer and keeps the only copy of the state. A guest sends `hello` and `action`; the host
 * answers with `views`: the public view in clear and, for every player whose device it knows, that
 * player's view sealed for that device.
 *
 * Nothing is believed because of the `from` it carries (#1228, `deviceSeals.ts`):
 * - A view is sealed with the key the party knows for the player, never with one from a `hello`. So
 *   a device that says hello as someone else gets nothing it can open.
 * - An action counts only in a box from the known device of `from`, for this host run, and once.
 * - A guest that knows the host's key shows only views from a box of that device, and follows only
 *   the party's host, the one before it or the device whose game it already follows.
 * Without WebCrypto (plain-HTTP origins) nothing of this is possible: the host then sends each
 * player's view in clear, still only under its own id, and believes the sender.
 *
 * Host change (ADR-0015): the host also sends its whole state (`mirror`) to the one device it
 * decided on (`RoomRole.mirrorTo`: the standby device its player chose, or the device it hands the
 * room to), sealed for that device's known key, never unsealed. The standby takes a mirror only
 * if the known key of the room's host opens it (`mirrorFrom`), keeps it in memory only, shows
 * nothing of it and drops it when it is no longer the standby. When the party makes it host, its
 * peer goes on from the mirror with a newer run, and the old host's peer, if it is still there,
 * becomes a guest.
 */
import {
  RIVAL_ANSWER_MS,
  nextHostEpoch,
  noteSeenEpoch,
  revisionOrder,
  rivalRun,
} from '../roomSync';
import { localId } from '../../../lib/secureRandom';
import type { RoomRole } from '../roomPeerRegistry';
import { adoptHost } from '../roomSnapshot';
import type { RoomTransport } from '../roomTransport';
import { SealChannel, isSealingSupported } from './sealChannel';
import { DeviceSeals } from './deviceSeals';
import { isSeated } from './sealedMessages';
import type {
  DeviceViews,
  Mirror,
  SealedAction,
  SealedGame,
  SealedMessageOf as Message,
  SealedRoomMessage,
  SealedViews,
} from './sealedMessages';

export type { SealedGame, SealedRoomMessage } from './sealedMessages';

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
  /** This device's lasting key pair, the one the room knows it by (`deviceSealKeys`). */
  keyPair?: Promise<CryptoKeyPair | null>;
  /** A device announced this key for a player; the party decides whether it counts. */
  onKey?: (id: string, key: string) => void;
  /** A TV that is no player: shows the public table, unproven, and announces no key. */
  watchOnly?: boolean;
}

export class SealedRoomPeer<S, A, V> {
  private opts: SealedPeerOptions<S, V>;
  private readonly game: SealedGame<S, A, V>;
  private state: S;
  private hosting: boolean;
  /** Who hosts the party room; unknown outside a party. */
  private role: RoomRole | null = null;
  /** Guest: the newest copy of the host's state sent to this device. */
  private mirror: Mirror<S> | null = null;
  /** Host: what was sent last as a mirror (run, rev and receiver), so repeats are skipped. */
  private mirrored = '';
  private rivalAnsweredAt = 0;
  private hostsRoomSince: number | null = null;
  /** New host: moves of its own player made before the game arrived from the old host. */
  private early: A[] = [];
  private rev = 0;
  /** Host: this run's epoch (above every run this device saw). Guest: the epoch of the shown view. */
  private epoch: number | undefined;
  private view: V | null = null;
  /** The views this device may see as a helper, by helped player id. */
  private helpedViews: Record<string, V> = {};
  private readonly seals: SealChannel;
  private readonly devices: DeviceSeals;
  private readonly sealing: boolean;
  /** Guest: the device whose views it shows. */
  private runner: string | null = null;
  /** Host: the first epoch of this run; actions meant for an older run do not count. */
  private runStart = 0;
  /** Host: ids of the actions of this run, so a repeated box does nothing. */
  private readonly taken = new Set<string>();
  private unsubscribe: (() => void) | null = null;
  private chain: Promise<void> = Promise.resolve();
  /** Guest: seated in the last views, but nothing in them this device could open. */
  private seatMissing = false;
  /** Guest: the rev it last asked about since its last view (one ask per rev, the hook retries). */
  private askedRev = -1;
  private refused = false;

  constructor(game: SealedGame<S, A, V>, opts: SealedPeerOptions<S, V>) {
    this.game = game;
    this.opts = opts;
    this.state = opts.initialState;
    this.hosting = opts.isHost;
    this.sealing = opts.supported ?? isSealingSupported();
    this.seals = new SealChannel(this.sealing, opts.keyPair);
    const { playerId: myId, channel, onKey } = opts;
    this.devices = new DeviceSeals({ seals: this.seals, myId, channel, onKey });
    if (opts.isHost) {
      this.showOwn();
      this.epoch = nextHostEpoch();
      this.runStart = this.epoch;
    }
  }

  get current(): V | null {
    return this.view;
  }

  /** Other players' views this device was asked to help with, by their player id. */
  get helped(): Readonly<Record<string, V>> {
    return this.helpedViews;
  }

  /**
   * Guest: the host seals this player's view for another device, i.e. it does not accept this one
   * as that player (its key was lost, or another device was here first).
   */
  get isRefused(): boolean {
    return !this.hosting && this.refused;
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
   * its key (its first hello went out before the host listened, or the host restarted), or this
   * device hosts the room now and still waits for the game.
   */
  get needsHello(): boolean {
    return !this.hosting && (this.view === null || this.seatMissing || this.hostsRoom);
  }

  /** A new host without the game does not start one by itself: the old host may still run it. */
  get waitingSince(): number | null {
    return this.hosting ? null : this.hostsRoomSince;
  }

  /** This device hosts the room and its player gave up on the running game. */
  startAgain(): void {
    this.enqueue(async () => {
      if (this.hosting || !this.hostsRoom) return;
      this.early = [];
      await this.hostFrom(this.opts.initialState, 0);
    });
  }

  update(opts: Partial<Pick<SealedPeerOptions<S, V>, 'onChange' | 'onState'>>): void {
    this.opts = { ...this.opts, ...opts };
  }

  /** The party's word on which key belongs to which player. */
  setKnownKeys(keys: Readonly<Record<string, string>>): void {
    if (this.opts.watchOnly) return;
    this.devices.setKnownKeys(keys);
    if (!this.unsubscribe) return;
    this.enqueue(() => (this.hosting ? this.publish() : this.hello()));
  }

  setRoomRole(role: RoomRole): void {
    // Followed while the party had not said yet who hosts, and it was somebody else.
    const wrong = !this.role && this.runner && !roomHosts(role).includes(this.runner);
    this.role = role;
    if (wrong && !this.hosting) this.forgetRun();
    this.hostsRoomSince = this.hostsRoom ? (this.hostsRoomSince ?? Date.now()) : null;
    // Otherwise they go to the new host with its first views.
    if (role.hostId === this.runner) this.sendEarly();
    if (!this.mayHoldMirror) this.mirror = null;
    this.enqueue(() => this.followRoom());
  }

  start(): void {
    this.unsubscribe?.();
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
    this.mirror = null;
  }

  async hello(): Promise<void> {
    const key = this.opts.watchOnly ? undefined : await this.seals.packedPublicKey();
    this.send({ kind: 'hello', from: this.opts.playerId, key });
  }

  dispatch(action: A): void {
    if (this.hosting) this.enqueue(() => this.applyAsHost(action, this.opts.playerId));
    // The old host may have sent the game already, or be out of reach while the links change.
    else if (this.hostsRoom) this.early.push(action);
    else this.enqueue(() => this.sendAction(action));
  }

  /** Resolves when everything received or dispatched so far has been handled. */
  idle(): Promise<void> {
    return this.chain;
  }

  private enqueue(job: () => Promise<void>): void {
    this.chain = this.chain.then(job, job);
  }

  private send(msg: SealedRoomMessage<A, V>): void {
    this.opts.transport.publish(this.opts.channel, msg);
  }

  private async sendAction(action: A): Promise<void> {
    const { playerId: from } = this.opts;
    const host = this.runner;
    // Without the host's views there is nothing to act on.
    if (!host || this.epoch === undefined) return;
    if (!this.sealing || !this.devices.keyOf(host)) {
      this.send({ kind: 'action', from, action });
      return;
    }
    const body: SealedAction<A> = { action, epoch: this.epoch, id: localId(undefined, 16) };
    const box = await this.devices.seal('action', host, body);
    if (box) this.send({ kind: 'action', from, box });
  }

  private async receiveAction(msg: Message<'action', A, V>): Promise<void> {
    if (!this.sealing) {
      if (msg.action !== undefined) await this.applyAsHost(msg.action, msg.from);
      return;
    }
    const sent = await this.devices.open<SealedAction<A>>('action', msg.from, msg.box);
    if (!sent || sent.epoch < this.runStart || this.taken.has(sent.id)) return;
    this.taken.add(sent.id);
    await this.applyAsHost(sent.action, msg.from);
  }

  private get hostsRoom(): boolean {
    return this.role?.hostId === this.opts.playerId;
  }

  /** The chosen standby, or the room's new host waiting for the game. */
  private get mayHoldMirror(): boolean {
    return this.hostsRoom || this.role?.standbyId === this.opts.playerId;
  }

  /** The room's host or its standby host changed. */
  private async followRoom(): Promise<void> {
    if (!this.hosting) {
      if (this.hostsRoom) await this.takeOver();
      // A mirror sent before this device knew its role was refused: the host sends it again.
      // So were the views of a new host the party had not named yet.
      const lacksMirror = this.mayHoldMirror && !this.mirror;
      const newHost = !this.hostsRoom && this.role?.hostId !== this.runner;
      if (!this.hosting && this.unsubscribe && (lacksMirror || newHost)) await this.hello();
      return;
    }
    if (!this.unsubscribe) return;
    // Another device hosts the room: ask whether it runs the game already.
    if (!this.hostsRoom) await this.hello();
    await this.publishMirror();
  }

  /** Goes on from the mirror as the game's host. */
  private async takeOver(): Promise<void> {
    if (this.hosting || !this.mirror || !this.canContinue) return;
    const { state, rev, epoch } = this.mirror;
    await this.hostFrom(adoptHost(state, this.opts.playerId), rev + 1, epoch);
    for (const action of this.early.splice(0)) await this.applyAsHost(action, this.opts.playerId);
  }

  /** Another device still runs the game: the moves kept for the takeover go there. */
  private sendEarly(): void {
    for (const action of this.early.splice(0)) this.enqueue(() => this.sendAction(action));
  }

  private async hostFrom(state: S, rev: number, epoch = 0): Promise<void> {
    this.hosting = true;
    this.mirror = null;
    this.seatMissing = false;
    this.state = state;
    this.rev = rev;
    this.epoch = nextHostEpoch(Date.now(), Math.max(epoch, this.epoch ?? 0));
    this.runStart = this.epoch;
    this.taken.clear();
    this.runner = null;
    this.refused = false;
    const view = this.showOwn();
    this.opts.onState?.(this.state);
    this.opts.onChange(view, this.rev);
    if (this.unsubscribe) await this.publish();
  }

  /** Another device runs the game now: this one follows it as a guest. */
  private stepDown(): void {
    this.hosting = false;
    this.state = this.opts.initialState;
    this.forgetRun();
    this.mirrored = '';
    if (this.view !== null) this.opts.onChange(this.view, this.rev);
  }

  /** Guest: the next views count, whatever run they are from. */
  private forgetRun(): void {
    this.runner = null;
    this.rev = 0;
    this.epoch = undefined;
    this.askedRev = -1;
  }

  /** Host: proven views of another run. Returns true when this device now follows that run. */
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

  /** The state, sealed for the device this host decided on. */
  private async publishMirror(): Promise<void> {
    const to = this.role?.mirrorTo;
    if (!this.sealing || !to || to.id === this.opts.playerId) return;
    const { rev, epoch, state } = this;
    const sent = `${epoch}|${rev}|${to.id}|${to.key}`;
    if (this.mirrored === sent) return;
    const { playerId: from } = this.opts;
    const mirror: Mirror<S> = { rev, epoch, state };
    const box = await this.devices.seal('mirror', to.id, mirror, to.key);
    // The choice can change while sealing.
    if (!box || this.role?.mirrorTo?.key !== to.key) return;
    this.mirrored = sent;
    this.send({ kind: 'mirror', from, to: to.id, box });
  }

  private async receiveMirror(msg: Message<'mirror', A, V>): Promise<void> {
    const from = this.role?.mirrorFrom;
    if (!from || msg.from !== from.id || !this.mayHoldMirror) return;
    const mirror = await this.devices.open<Mirror<S>>('mirror', from.id, msg.box, from.key);
    if (!mirror) return;
    if (this.mirror && revisionOrder(this.mirror, mirror) < 0) return;
    // The role can end, or this peer stop, while the box is opened.
    if (!this.mayHoldMirror || !this.unsubscribe) return;
    this.mirror = mirror;
    // A handover can be faster than the last mirror.
    if (this.hostsRoom) await this.takeOver();
  }

  /** What player `id` may see: its seat if it has one, else the table, and whom it helps. */
  private viewsOf(id: string): DeviceViews<V> {
    const ids = this.game.playerIds(this.state);
    const seat = ids.indexOf(id);
    const help: Record<string, V> = {};
    for (const [helped, by] of Object.entries(this.game.helpersOf?.(this.state) ?? {})) {
      const helpedSeat = ids.indexOf(helped);
      if (by === id && helpedSeat >= 0) help[helped] = this.game.viewFor(this.state, helpedSeat);
    }
    const view = this.game.viewFor(this.state, seat >= 0 ? seat : null);
    return Object.keys(help).length > 0 ? { view, help } : { view };
  }

  /** Host: shows this device its own picture. */
  private showOwn(): V {
    const { view, help } = this.viewsOf(this.opts.playerId);
    this.view = view;
    this.helpedViews = help ?? {};
    return view;
  }

  private async applyAsHost(action: A, from: string): Promise<void> {
    if (!this.game.allows(this.state, action, from, this.opts.playerId)) return;
    const next = this.game.reducer(this.state, action);
    if (next === this.state) return;
    this.state = next;
    this.rev += 1;
    this.opts.onState?.(next);
    this.opts.onChange(this.showOwn(), this.rev);
    await this.publish();
  }

  private async publish(): Promise<void> {
    // First, so a host lost in between never leaves views newer than the mirror.
    await this.publishMirror();
    const seats: Message<'views', A, V>['seats'] = {};
    const { rev, epoch } = this;
    const others = this.sealing ? this.devices.others() : this.clearReceivers();
    for (const id of others) {
      const views = this.viewsOf(id);
      if (!this.sealing) {
        seats[id] = { clear: views };
        continue;
      }
      const body: SealedViews<V> = { ...views, rev, epoch };
      const box = await this.devices.seal('views', id, body);
      if (box) seats[id] = { sealed: box };
    }
    this.send({
      kind: 'views',
      from: this.opts.playerId,
      rev,
      epoch,
      hostKey: await this.seals.packedPublicKey(),
      table: this.game.viewFor(this.state, null),
      seats,
    });
  }

  /** Without sealing: who gets more than the table. */
  private clearReceivers(): string[] {
    const { playerIds, helpersOf } = this.game;
    const ids = [...playerIds(this.state), ...Object.values(helpersOf?.(this.state) ?? {})];
    return [...new Set(ids)].filter((id) => id !== this.opts.playerId);
  }

  private async receive(msg: SealedRoomMessage<A, V> | null | undefined): Promise<void> {
    if (!msg || msg.from === this.opts.playerId) return;
    if (msg.kind === 'views') {
      await this.receiveViews(msg);
    } else if (!this.hosting) {
      if (msg.kind === 'mirror') await this.receiveMirror(msg);
    } else if (msg.kind === 'hello') {
      this.devices.heard(msg.from, msg.key);
      // It asks because it lacks something: send its mirror again too.
      if (msg.from === this.role?.mirrorTo?.id) this.mirrored = '';
      await this.publish();
    } else if (msg.kind === 'action') {
      await this.receiveAction(msg);
    }
  }

  /** Whether a game run by player `id` may be followed: the party says who hosts. */
  private mayRun(id: string): boolean {
    return !this.role || id === this.runner || roomHosts(this.role).includes(id);
  }

  private async receiveViews(msg: Message<'views', A, V>): Promise<void> {
    if (!this.mayRun(msg.from)) return;
    if (!this.opts.watchOnly) this.devices.heard(msg.from, msg.hostKey);
    if (!this.hosting && this.isOld(msg)) return;
    const mine = await this.openViews(msg);
    if (this.hosting && !(mine && (await this.meetRival(msg)))) return;
    this.seatMissing = !mine;
    if (!mine) {
      // The host has no box for this device, or one it cannot open: say hello again.
      if (this.askedRev !== msg.rev) {
        this.askedRev = msg.rev;
        await this.hello();
      }
      return;
    }
    // Another host, or this device's role, can have come in while the box was opened.
    if (!this.mayRun(msg.from) || this.isOld(msg)) return;
    this.runner = msg.from;
    this.askedRev = -1;
    this.refused = false;
    if (msg.epoch !== undefined) this.epoch = msg.epoch;
    noteSeenEpoch(msg.epoch);
    this.rev = msg.rev;
    this.view = mine.view;
    this.helpedViews = mine.help ?? {};
    this.opts.onChange(mine.view, msg.rev);
    // The old host sends the game before its views, so it kept the game and is in reach.
    this.sendEarly();
  }

  private isOld(msg: Message<'views', A, V>): boolean {
    return revisionOrder({ rev: this.rev, epoch: this.epoch }, msg) < 0;
  }

  /** What `msg` shows this device, or `null` if that is missing or not proven. */
  private async openViews(msg: Message<'views', A, V>): Promise<DeviceViews<V> | null> {
    const mine = Object.hasOwn(msg.seats, this.opts.playerId)
      ? msg.seats[this.opts.playerId]
      : undefined;
    const hostKey = this.sealing && !this.opts.watchOnly && this.devices.keyOf(msg.from);
    if (!hostKey) {
      // Nothing to check it with: the host, or this device, has no key.
      if (mine) return 'clear' in mine ? mine.clear : null;
      return isSeated(msg, this.opts.playerId) ? null : { view: msg.table };
    }
    if (!mine || !('sealed' in mine)) return null;
    const views = await this.devices.open<SealedViews<V>>('views', msg.from, mine.sealed);
    if (views) return views.rev === msg.rev && views.epoch === msg.epoch ? views : null;
    // The known host sealed it, but for another device that is this player to it.
    this.refused = msg.hostKey === hostKey;
    return null;
  }
}

/** The devices a guest may follow by the party's word. */
const roomHosts = (role: RoomRole): (string | null | undefined)[] => [role.hostId, role.hostBefore];
