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
import { nextHostEpoch, noteSeenEpoch, revisionOrder, rivalRun } from '../roomSync';
import { followChannel } from '../roomMessages';
import type { RoomRole } from '../roomPeerRegistry';
import { adoptHost } from '../roomSnapshot';
import { OwnMoves, type MoveToSend } from './ownMoves';
import { SealChannel, isSealingSupported } from './sealChannel';
import { DeviceSeals } from './deviceSeals';
import { ActionBoxes } from './actionBoxes';
import { MirrorBoxes } from './mirrorBoxes';
import { FollowedHost } from './followedHost';
import { isForOtherDevice, openViews, sealViews, viewsOf } from './deviceViews';
import type {
  SealedGame,
  SealedPeerOptions,
  SealedMessageOf as Message,
  SealedRoomMessage,
} from './sealedMessages';

export type { SealedGame, SealedPeerOptions, SealedRoomMessage } from './sealedMessages';

export class SealedRoomPeer<S, A, V> {
  private opts: SealedPeerOptions<S, V>;
  private readonly game: SealedGame<S, A, V>;
  private state: S;
  private hosting: boolean;
  private readonly room: FollowedHost;
  private readonly mirrors: MirrorBoxes<S>;
  /** Not hosting: moves of its own player that a host change could lose. */
  private readonly moves: OwnMoves<A>;
  private rev = 0;
  /** Host: this run's epoch (above every run this device saw). Guest: the epoch of the shown view. */
  private epoch: number | undefined;
  private view: V | null = null;
  /** The views this device may see as a helper, by helped player id. */
  private helpedViews: Record<string, V> = {};
  private readonly seals: SealChannel;
  private readonly devices: DeviceSeals;
  private readonly sealing: boolean;
  private readonly actions: ActionBoxes<A>;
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
    this.moves = new OwnMoves(this.sealing);
    this.seals = new SealChannel(this.sealing, opts.keyPair);
    const { playerId: myId, channel, onKey } = opts;
    this.room = new FollowedHost(myId);
    this.devices = new DeviceSeals({ seals: this.seals, myId, channel, onKey });
    this.actions = new ActionBoxes(this.devices, this.sealing, opts.initialHandled);
    this.mirrors = new MirrorBoxes(this.devices, myId);
    if (opts.isHost) {
      this.showOwn();
      this.epoch = this.actions.startRun(nextHostEpoch());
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

  /** Somebody's app is from before the device boxes: the two cannot play together. */
  get hearsOldApp(): boolean {
    return this.devices.hearsOldApp;
  }

  /** Whether this device runs the game (it can change with the room's host). */
  get isHost(): boolean {
    return this.hosting;
  }

  /** This device runs the game, or holds a copy it can go on from. */
  get canContinue(): boolean {
    const { rev, epoch } = this;
    return this.hosting || this.mirrors.fits(this.view === null ? null : { rev, epoch });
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
    return !this.hosting && (this.view === null || this.seatMissing || this.room.hostsRoom);
  }

  /** A new host without the game does not start one by itself: the old host may still run it. */
  get waitingSince(): number | null {
    return this.hosting ? null : this.room.hostsRoomSince;
  }

  /** This device hosts the room and its player gave up on the running game. */
  startAgain(): void {
    this.enqueue(async () => {
      if (this.hosting || !this.room.hostsRoom) return;
      this.moves.clear();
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
    if (this.unsubscribe) this.catchUp();
  }

  setRoomRole(role: RoomRole): void {
    if (!this.room.setRole(role) && !this.hosting) this.forgetRun();
    this.sendMoves(this.moves.setHostsRoom(this.room.hostsRoom));
    if (!this.room.mayHoldMirror) this.mirrors.held = null;
    this.enqueue(() => this.followRoom());
  }

  start(): void {
    this.unsubscribe?.();
    const receive = (msg: SealedRoomMessage<A, V>) => this.enqueue(() => this.receive(msg));
    // After an outage the host too: a guest that was back before it asked in vain (#1330).
    this.unsubscribe = followChannel(this.opts, receive, () => this.catchUp());
    this.catchUp();
  }

  /** Brings the room to the host's current views: the host sends them, a guest asks for them. */
  private catchUp(): void {
    this.enqueue(() => (this.hosting ? this.publish() : this.hello()));
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.mirrors.held = null;
    this.moves.clear();
  }

  async hello(): Promise<void> {
    this.sendMoves(this.moves.toRepeat);
    const key = this.opts.watchOnly ? undefined : await this.seals.packedPublicKey();
    this.send({ kind: 'hello', from: this.opts.playerId, key });
  }

  dispatch(action: A): void {
    if (this.hosting) this.enqueue(() => this.applyAsHost(action, this.opts.playerId));
    else this.sendMoves(this.moves.add(action, this.room.hostsRoom));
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

  /** Those a new host keeps also go to the old one, which may still run the game. */
  private sendMoves(moves: readonly MoveToSend<A>[]): void {
    for (const move of moves) this.enqueue(() => this.sendAction(move));
  }

  private async sendAction({ action, id }: MoveToSend<A>): Promise<void> {
    const { runner } = this.room;
    // Without the host's views there is nothing to act on.
    if (!runner || this.epoch === undefined) return;
    const msg = await this.actions.message(runner, this.epoch, action, id);
    if (msg) this.send(msg);
  }

  private async receiveAction(msg: Message<'action', A, V>): Promise<void> {
    const action = await this.actions.open(msg);
    if (action !== undefined) await this.applyAsHost(action, msg.from);
  }

  /** The room's host or its standby host changed. */
  private async followRoom(): Promise<void> {
    if (!this.hosting) {
      if (this.room.hostsRoom) await this.takeOver();
      // A mirror sent before this device knew its role was refused: the host sends it again.
      // So were the views of a new host the party had not named yet.
      const lacksMirror = this.room.mayHoldMirror && !this.mirrors.held;
      const newHost = !this.room.hostsRoom && this.room.role?.hostId !== this.room.runner;
      if (!this.hosting && this.unsubscribe && (lacksMirror || newHost)) await this.hello();
      return;
    }
    if (!this.unsubscribe) return;
    // Another device hosts the room: ask whether it runs the game already.
    if (!this.room.hostsRoom) await this.hello();
    await this.publishMirror();
  }

  /** Goes on from the mirror as the game's host. */
  private async takeOver(): Promise<void> {
    const { held } = this.mirrors;
    if (this.hosting || !held || !this.canContinue) return;
    const { state, rev, epoch, handled } = held;
    const me = this.opts.playerId;
    // First: `hostFrom` sends the game on, and a late copy of a move must not count there either.
    this.actions.handled.adopt(handled);
    await this.hostFrom(adoptHost(state, me), rev + 1, epoch);
    for (const { id, taps, action } of this.moves.takeEarly()) {
      if (this.actions.handled.note(me, id, taps)) await this.applyAsHost(action, me);
    }
  }

  private async hostFrom(state: S, rev: number, epoch = 0): Promise<void> {
    this.hosting = true;
    this.mirrors.held = null;
    this.seatMissing = false;
    this.state = state;
    this.rev = rev;
    const next = nextHostEpoch(Date.now(), Math.max(epoch, this.epoch ?? 0));
    this.epoch = this.actions.startRun(next);
    this.room.runner = null;
    this.refused = false;
    this.opts.onState?.(this.state, this.actions.handled.all);
    this.opts.onChange(this.showOwn(), this.rev);
    if (this.unsubscribe) await this.publish();
  }

  /** Another device runs the game now: this one follows it as a guest. */
  private stepDown(): void {
    this.hosting = false;
    this.state = this.opts.initialState;
    this.forgetRun();
    this.actions.handled.clear();
    this.mirrors.sendAgain();
    if (this.view !== null) this.opts.onChange(this.view, this.rev);
  }

  /** Guest: the next views count, whatever run they are from. */
  private forgetRun(): void {
    this.room.runner = null;
    this.moves.forgetHost();
    this.rev = 0;
    this.epoch = undefined;
    this.askedRev = -1;
  }

  /** Host: proven views of another run. Returns true when this device now follows that run. */
  private async meetRival(msg: Message<'views', A, V>): Promise<boolean> {
    if (!this.room.hostsRoom) {
      if (msg.from !== this.room.role?.hostId && (msg.epoch ?? 0) <= (this.epoch ?? 0))
        return false;
      this.stepDown();
      return true;
    }
    const next = rivalRun(this.epoch, msg.epoch);
    if (next === null) return false;
    this.epoch = next;
    if (this.room.mayAnswerRival()) await this.publish();
    return false;
  }

  /** The state, sealed for the device this host decided on. */
  private async publishMirror(): Promise<void> {
    if (!this.sealing) return;
    const { rev, epoch, state } = this;
    const mirror = { rev, epoch, state, handled: this.actions.handled.all };
    const msg = await this.mirrors.seal(() => this.room.role, mirror);
    if (msg) this.send(msg);
  }

  private async receiveMirror(msg: Message<'mirror', A, V>): Promise<void> {
    if (this.hosting) return;
    // The role can end, or this peer stop, while the box is opened.
    const wanted = () => this.room.mayHoldMirror && !!this.unsubscribe;
    await this.mirrors.receive(this.room.role, msg, wanted);
    // A handover can be faster than the last mirror.
    if (this.room.hostsRoom) await this.takeOver();
  }

  /** Host: shows this device its own picture. */
  private showOwn(): V {
    const { view, help } = viewsOf(this.game, this.state, this.opts.playerId);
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
    this.opts.onState?.(next, this.actions.handled.all);
    this.opts.onChange(this.showOwn(), this.rev);
    await this.publish();
  }

  private async publish(): Promise<void> {
    // First, so a host lost in between never leaves views newer than the mirror.
    await this.publishMirror();
    const { rev, epoch, game, state } = this;
    const devices = this.sealing ? this.devices : null;
    const from = this.opts.playerId;
    const shown = await sealViews(game, state, from, devices, { rev, epoch }, this.actions.handled);
    this.send({ ...shown, hostKey: await this.seals.packedPublicKey() });
  }

  private async receive(msg: SealedRoomMessage<A, V> | null | undefined): Promise<void> {
    if (!msg || msg.from === this.opts.playerId) return;
    if (msg.kind === 'views') await this.receiveViews(msg);
    else if (msg.kind === 'mirror') await this.receiveMirror(msg);
    else if (this.hosting && msg.kind === 'action') await this.receiveAction(msg);
    else if (this.hosting && msg.kind === 'hello') {
      this.devices.heard(msg.from, msg.key);
      // It asks because it lacks something: send its mirror again too.
      if (msg.from === this.room.role?.mirrorTo?.id) this.mirrors.sendAgain();
      await this.publish();
    }
  }

  private async receiveViews(msg: Message<'views', A, V>): Promise<void> {
    if (!this.room.mayRun(msg.from)) return;
    if (!this.opts.watchOnly) this.devices.heard(msg.from, msg.hostKey);
    if (!this.hosting && this.isOld(msg)) return;
    const { playerId, watchOnly } = this.opts;
    const devices = this.sealing && !watchOnly ? this.devices : null;
    const mine = await openViews(msg, playerId, devices);
    if (!mine && isForOtherDevice(msg, playerId, devices)) this.refused = true;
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
    if (!this.room.mayRun(msg.from) || this.isOld(msg)) return;
    this.room.runner = msg.from;
    this.askedRev = -1;
    this.refused = false;
    if (msg.epoch !== undefined) this.epoch = msg.epoch;
    noteSeenEpoch(msg.epoch);
    this.rev = msg.rev;
    this.view = mine.view;
    this.helpedViews = mine.help ?? {};
    const { from: host, rev, epoch } = msg;
    const lost = this.moves.show({ host, rev, epoch }, mine.handled);
    this.opts.onChange(mine.view, rev);
    for (const move of lost) await this.sendAction(move);
  }

  private isOld(msg: Message<'views', A, V>): boolean {
    return revisionOrder({ rev: this.rev, epoch: this.epoch }, msg) < 0;
  }
}
