/**
 * Host-run room state without React [ID: MOD-ROOM-GAME-PEER]
 *
 * The protocol behind `useRoomReducer` on any `RoomTransport`: the host reduces and publishes
 * `{kind: 'state', rev}`; guests send actions and keep the newest state; a guest says hello
 * until the first state arrives, and the host answers a hello with its current state.
 */
import {
  hostApply,
  nextHostEpoch,
  noteSeenEpoch,
  RIVAL_ANSWER_MS,
  rivalRun,
  revisionOrder,
  type RoomHost,
  type RoomMessage,
} from './roomSync';
import { adoptHost } from './roomSnapshot';
import type { RoomRole } from './roomPeerRegistry';
import type { RoomTransport } from './roomTransport';

export interface RoomPeerOptions<S, A> {
  transport: RoomTransport;
  channel: string;
  playerId: string;
  isHost: boolean;
  reducer: (state: S, action: A) => S;
  authorize: (state: S, action: A, from: string) => boolean;
  initialState: S;
  /** Called with every state this peer shows (host: after each applied action). */
  onChange: (host: RoomHost<S>, synced: boolean) => void;
  /** Host only: the state to continue from (a guest copy or snapshot after a host change). */
  initialHost?: RoomHost<S> | null;
  /** Called with every new state, also while no page shows this peer (resume snapshots). */
  persist?: (host: RoomHost<S>) => void;
}

export class RoomStatePeer<S, A> {
  private opts: RoomPeerOptions<S, A>;
  private host: RoomHost<S>;
  private synced: boolean;
  private unsubscribe: (() => void) | null = null;
  /** Host: this run's epoch. Guest: the epoch of the shown state (if its host sent one). */
  private epoch: number | undefined;
  /** The device the party names as the room's host; unknown outside a party. */
  private roomHostId: string | null = null;
  /** Host: the newest state of the run that replaced this one while another device hosts the room. */
  private followedRun: RoomHost<S> | null = null;
  private rivalAnsweredAt = 0;

  constructor(opts: RoomPeerOptions<S, A>) {
    this.opts = opts;
    const resumed = opts.isHost ? opts.initialHost : null;
    this.host = resumed
      ? { state: resumed.state, rev: resumed.rev }
      : { state: opts.initialState, rev: 0 };
    this.synced = opts.isHost;
    // A resumed run starts above the run its snapshot came from (clock-behind takeover).
    if (opts.isHost) this.epoch = nextHostEpoch(Date.now(), resumed?.epoch);
  }

  get current(): RoomHost<S> {
    return this.host;
  }

  get isSynced(): boolean {
    return this.synced;
  }

  /** Reducer, authorize and callback may change on every render; ids and roles may not. */
  update(opts: Partial<Pick<RoomPeerOptions<S, A>, 'reducer' | 'authorize' | 'onChange'>>): void {
    this.opts = { ...this.opts, ...opts };
  }

  setRoomRole(role: RoomRole): void {
    this.roomHostId = role.hostId;
    if (this.hostsRoom && this.followedRun) this.hostAgain(this.followedRun);
  }

  /** The room came back to this device: go on from the run it followed, not from its old state. */
  private hostAgain(run: RoomHost<S>): void {
    this.followedRun = null;
    this.host = { state: adoptHost(run.state, this.opts.playerId), rev: run.rev };
    this.epoch = nextHostEpoch(Date.now(), run.epoch);
    this.persist();
    this.opts.onChange(this.host, true);
    if (this.unsubscribe) this.publishState();
  }

  private get hostsRoom(): boolean {
    return this.roomHostId === this.opts.playerId;
  }

  start(): void {
    this.stop();
    const { transport, channel, isHost } = this.opts;
    this.unsubscribe = transport.subscribe(channel, (msg) =>
      this.receive(msg as RoomMessage<S, A>),
    );
    if (isHost) this.publishState();
    else this.hello();
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  hello(): void {
    this.send({ kind: 'hello', from: this.opts.playerId });
  }

  dispatch(action: A): void {
    if (this.opts.isHost) this.applyAsHost(action, this.opts.playerId);
    else this.send({ kind: 'action', from: this.opts.playerId, action });
  }

  private send(msg: RoomMessage<S, A>): void {
    this.opts.transport.publish(this.opts.channel, msg);
  }

  private publishState(): void {
    this.send({
      kind: 'state',
      from: this.opts.playerId,
      rev: this.host.rev,
      state: this.host.state,
      epoch: this.epoch,
    });
  }

  private applyAsHost(action: A, from: string): void {
    const next = hostApply(this.host, action, from, this.opts.reducer, this.opts.authorize);
    if (!next) return;
    this.host = next;
    this.persist();
    this.opts.onChange(next, true);
    this.publishState();
  }

  /** Snapshot with the run's epoch, so a device resuming from it starts a newer run. */
  private persist(): void {
    this.opts.persist?.(this.epoch === undefined ? this.host : { ...this.host, epoch: this.epoch });
  }

  /** An old host came back with its own run: this one goes on above it. */
  private answerRival(epoch: number | undefined): void {
    const next = rivalRun(this.epoch, epoch);
    if (next === null) return;
    this.epoch = next;
    if (Date.now() - this.rivalAnsweredAt < RIVAL_ANSWER_MS) return;
    this.rivalAnsweredAt = Date.now();
    this.publishState();
  }

  /** The room's new host runs the game: remember its state in case this device hosts again. */
  private followRun(msg: Extract<RoomMessage<S, A>, { kind: 'state' }>): void {
    const { rev, state, epoch } = msg;
    const known = this.followedRun ?? { rev: this.host.rev, epoch: this.epoch };
    if (revisionOrder(known, msg) <= 0) return;
    noteSeenEpoch(epoch);
    this.followedRun = { state, rev, epoch };
    this.opts.persist?.(this.followedRun);
  }

  private receive(msg: RoomMessage<S, A> | null | undefined): void {
    if (!msg || msg.from === this.opts.playerId) return;
    if (this.opts.isHost) {
      if (msg.kind === 'state' && msg.from === this.roomHostId) this.followRun(msg);
      else if (this.followedRun) return;
      else if (msg.kind === 'hello') this.publishState();
      else if (msg.kind === 'action') this.applyAsHost(msg.action, msg.from);
      else if (this.hostsRoom) this.answerRival(msg.epoch);
    } else if (
      msg.kind === 'state' &&
      revisionOrder({ rev: this.host.rev, epoch: this.epoch }, msg) > 0
    ) {
      if (msg.epoch !== undefined) this.epoch = msg.epoch;
      noteSeenEpoch(msg.epoch);
      this.host = { state: msg.state, rev: msg.rev };
      this.synced = true;
      this.persist();
      this.opts.onChange(this.host, true);
    }
  }
}
