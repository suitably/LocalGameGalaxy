/**
 * Host-run room game where each device sees only its own view [ID: MODULE-ROOM-SEALED-PEER]
 *
 * Replaces `useRoomReducer` for games with secrets (hands, roles, words). The host runs the
 * reducer and keeps the only copy of the state. Guests send `hello` (with their public key) and
 * `action`; the host answers with `views`: the public view in clear and, per player, that
 * player's view sealed with the key it shares with that device (`SealChannel`). Without WebCrypto
 * (plain-HTTP origins) a player's view goes unsealed, still only its own.
 *
 * Host change (ADR-0015): the host also sends its whole state (`mirror`) to the one device it
 * decided on (`RoomRole.mirrorTo`: the standby device its player chose, or the device it hands the
 * room to), sealed with that device's known key, never unsealed. The standby takes a mirror only
 * if the known key of the room's host opens it (`mirrorFrom`), keeps it in memory only and drops it
 * when it is no longer the standby. When the party makes it host, its peer goes on from the mirror
 * with a newer run, and the old host's peer, if it is still there, becomes a guest.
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
import { EarlyMoves, HandledMoves, type EarlyMove } from './earlyMoves';
import { SealChannel, isSealingSupported } from './sealChannel';
import { SeatSealer } from './seatSealer';
import { helpBoxes, openHelp, ownHelpedViews } from './sealedHelp';
import { openView, seatView } from './sealedMessages';
import type {
  Mirror,
  SealedGame,
  SealedMessageOf as Message,
  SealedPeerOptions,
  SealedRoomMessage,
} from './sealedMessages';

export type { SealedGame, SealedPeerOptions, SealedRoomMessage } from './sealedMessages';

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
  private readonly early = new EarlyMoves<A>();
  /** Host: the early moves of a new host that this device made in its game. */
  private readonly handled = new HandledMoves();
  private rev = 0;
  /** Host: this run's epoch (above every run this device saw). Guest: the epoch of the shown view. */
  private epoch: number | undefined;
  private view: V | null = null;
  private readonly channel: SealChannel;
  /** Mirrors use the device's lasting key, views a key of this peer only. */
  private readonly mirrorChannel: SealChannel;
  private readonly sealing: boolean;
  /** Host: the keys the guests sent with their `hello`. */
  private readonly seats: SeatSealer;
  /** The views this device may see as a helper, by helped player id. */
  private helpedViews: Record<string, V> = {};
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
    this.seats = new SeatSealer(this.channel, this.sealing);
    this.mirrorChannel = new SealChannel(this.sealing, opts.keyPair);
    for (const id of opts.initialHandled ?? []) this.handled.note(id);
    if (opts.isHost) {
      this.view = this.ownView();
      this.helpedViews = ownHelpedViews(this.game, this.state, this.opts.playerId);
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

  /** Other players' views this device was asked to help with, by their player id. */
  get helped(): Readonly<Record<string, V>> {
    return this.helpedViews;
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
      this.early.clear();
      await this.hostFrom(this.opts.initialState, 0);
    });
  }

  update(opts: Partial<Pick<SealedPeerOptions<S, V>, 'onChange' | 'onState'>>): void {
    this.opts = { ...this.opts, ...opts };
  }

  setRoomRole(role: RoomRole): void {
    this.role = role;
    this.hostsRoomSince = this.hostsRoom ? (this.hostsRoomSince ?? Date.now()) : null;
    if (!this.hostsRoom) {
      this.sendEarly();
      this.early.clear();
    }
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
    this.early.clear();
  }

  async hello(): Promise<void> {
    // Those sent before may not have arrived.
    this.sendEarly();
    this.send({ kind: 'hello', from: this.opts.playerId, key: await this.channel.publicKey() });
  }

  dispatch(action: A): void {
    if (this.hosting) this.enqueue(() => this.applyAsHost(action, this.opts.playerId));
    else if (this.hostsRoom) this.sendEarly(this.early.add(action));
    else this.send({ kind: 'action', from: this.opts.playerId, action });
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
      if (!this.hosting && this.mayHoldMirror && !this.mirror && this.unsubscribe) {
        await this.hello();
      }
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
    const { state, rev, epoch, handled } = this.mirror;
    // First: `hostFrom` sends the game on, and a late copy of a move must not count there either.
    for (const id of handled ?? []) this.handled.note(id);
    await this.hostFrom(adoptHost(state, this.opts.playerId), rev + 1, epoch);
    for (const { id, action } of this.early.take()) {
      if (this.handled.note(id)) await this.applyAsHost(action, this.opts.playerId);
    }
  }

  /** The moves kept for the takeover also go to the old host, which may still run the game. */
  private sendEarly(moves: readonly EarlyMove<A>[] = this.early.toRepeat): void {
    const from = this.opts.playerId;
    for (const { id, action } of moves) this.send({ kind: 'action', from, action, id });
  }

  private async hostFrom(state: S, rev: number, epoch = 0): Promise<void> {
    this.hosting = true;
    this.mirror = null;
    this.seatMissing = false;
    this.state = state;
    this.rev = rev;
    this.epoch = nextHostEpoch(Date.now(), Math.max(epoch, this.epoch ?? 0));
    this.view = this.ownView();
    this.helpedViews = ownHelpedViews(this.game, this.state, this.opts.playerId);
    this.opts.onState?.(this.state, this.handled.list);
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
    this.seats.clear();
    this.handled.clear();
    this.mirrored = '';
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

  /** The state, sealed for the device this host decided on. */
  private async publishMirror(): Promise<void> {
    const to = this.role?.mirrorTo;
    if (!this.sealing || !to || to.id === this.opts.playerId) return;
    const { rev, epoch, state } = this;
    const sent = `${epoch}|${rev}|${to.id}|${to.key}`;
    if (this.mirrored === sent) return;
    const { playerId: from, channel } = this.opts;
    const copy = { rev, epoch, state, handled: this.handled.list };
    const mirror: Mirror<S> = { from, to: to.id, channel, ...copy };
    const box = await this.mirrorChannel.sealForDevice(to.key, mirror);
    // The choice can change while sealing.
    if (!box || this.role?.mirrorTo?.key !== to.key) return;
    this.mirrored = sent;
    this.send({ kind: 'mirror', from, to: to.id, box });
  }

  private async receiveMirror(msg: Message<'mirror', A, V>): Promise<void> {
    const { playerId, channel } = this.opts;
    const from = this.role?.mirrorFrom;
    if (!from || msg.from !== from.id || msg.to !== playerId || !this.mayHoldMirror) return;
    const mirror = await this.mirrorChannel.openFromDevice<Mirror<S>>(from.key, msg.box);
    if (!mirror || mirror.from !== from.id || mirror.to !== playerId) return;
    if (mirror.channel !== channel) return;
    if (this.mirror && revisionOrder(this.mirror, mirror) < 0) return;
    // The role can end, or this peer stop, while the box is opened.
    if (!this.mayHoldMirror || !this.unsubscribe) return;
    this.mirror = mirror;
    // A handover can be faster than the last mirror.
    if (this.hostsRoom) await this.takeOver();
  }

  /** The host's own picture: its seat if it has one, else the table. */
  private ownView(): V {
    return seatView(this.game, this.state, this.opts.playerId);
  }

  private async applyAsHost(action: A, from: string): Promise<void> {
    if (!this.game.allows(this.state, action, from, this.opts.playerId)) return;
    const next = this.game.reducer(this.state, action);
    if (next === this.state) return;
    this.state = next;
    this.rev += 1;
    this.opts.onState?.(next, this.handled.list);
    this.view = this.ownView();
    this.helpedViews = ownHelpedViews(this.game, this.state, this.opts.playerId);
    this.opts.onChange(this.view, this.rev);
    await this.publish();
  }

  private async publish(): Promise<void> {
    // First, so a host lost in between never leaves views newer than the mirror.
    await this.publishMirror();
    const help = await helpBoxes(this.game, this.state, this.opts.playerId, this.seats);
    this.send({
      kind: 'views',
      from: this.opts.playerId,
      rev: this.rev,
      epoch: this.epoch,
      hostKey: await this.channel.publicKey(),
      table: this.game.viewFor(this.state, null),
      seats: await this.seats.sealViews(this.game, this.state, this.opts.playerId),
      handled: this.handled.list,
      ...(help ? { help } : {}),
    });
  }

  private async receive(msg: SealedRoomMessage<A, V> | null | undefined): Promise<void> {
    if (!msg || msg.from === this.opts.playerId) return;
    if (this.hosting && !(msg.kind === 'views' && (await this.meetRival(msg)))) {
      if (msg.kind === 'hello') {
        if (msg.key) this.seats.learn(msg.from, msg.key);
        // It asks because it lacks something: send its mirror again too.
        if (msg.from === this.role?.mirrorTo?.id) this.mirrored = '';
        await this.publish();
      } else if (msg.kind === 'action') {
        if (this.handled.note(msg.id)) await this.applyAsHost(msg.action, msg.from);
      }
      return;
    }
    if (msg.kind === 'mirror') await this.receiveMirror(msg);
    if (msg.kind !== 'views') return;
    this.early.noteHandled(msg.handled);
    if (revisionOrder({ rev: this.rev, epoch: this.epoch }, msg) < 0) return;
    await this.channel.acceptHostKey(msg.hostKey);
    const view = await openView(msg, this.opts.playerId, this.channel);
    const { helped, missing } = await openHelp(msg, this.opts.playerId, this.channel);
    this.seatMissing = !view || missing;
    if (this.seatMissing && this.askedRev !== msg.rev) {
      // Seated or helping without a box this device can open: the host lacks its key.
      this.askedRev = msg.rev;
      await this.hello();
    }
    if (!view) return;
    if (!missing) this.askedRev = -1;
    this.helpedViews = helped;
    if (msg.epoch !== undefined) this.epoch = msg.epoch;
    noteSeenEpoch(msg.epoch);
    this.rev = msg.rev;
    this.view = view;
    this.opts.onChange(view, msg.rev);
  }
}
