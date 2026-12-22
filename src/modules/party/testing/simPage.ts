/**
 * One page of a device for the simulated rooms (`roomSimulation.ts`): the real signing, vouching, host
 * evidence and roster rules, and around them what `UniversalPartyManager` does, without storage and
 * screens.
 */
import { randomFrom } from './random';
import { SignedLine, type MessageProof } from '../../room-game/sealed';
import { handOverHost } from '../logic/hostHandover';
import { termOf, type HostTerm } from '../logic/hostClaims';
import { HostWatch } from '../logic/hostWatch';
import { addPresencePlayer, assignSlots, removePlayer } from '../logic/partyRoster';
import { adoptState, compareOwnStates, nextUpdate, withoutFutureTimes } from '../logic/partyStates';
import { takeOverHost } from '../logic/partySession';
import type { PartyPlayer, PartyRoomState } from '../logic/universalPartyManager';

interface Ping {
  type: 'PING';
  roomId: string;
  player: PartyPlayer;
  host: HostTerm;
  leaving?: number;
}
type Content = PartyRoomState | Ping;
export type OnWire = Parameters<SignedLine<Content>['receive']>[0];

export const ROOM = 'SIM';
const TICK_MS = 3000;
const HOST_JOIN = 'A'.repeat(60);

export const isPing = (message: Content): message is Ping =>
  (message as { type?: unknown }).type === 'PING';

export const playerOf = (id: string): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: false,
  score: 0,
  joinedAt: Date.now(),
  // Every device here could host, so every one can be named as the backup.
  hostJoin: HOST_JOIN,
});

/** What outlives a page: the key pair, the known keys and the stored room. */
export interface SimDevice {
  id: string;
  keyPair: CryptoKeyPair;
  keys: Map<string, string>;
  stored: PartyRoomState | null;
  aliveAt: number | undefined;
}

type Reason = 'handover' | 'evidence' | 'person' | 'takeover' | 'own page';

/** What a test may watch on every page. */
export interface SimHooks {
  onPassed?: (page: SimPage, message: Content, proof: MessageProof, isRepeat: boolean) => void;
  onHostChange?: (
    page: SimPage,
    before: PartyRoomState,
    after: PartyRoomState,
    why: Reason,
  ) => void;
}

/** What a page needs of the network around it. */
export interface SimNetwork {
  readonly random: () => number;
  readonly hooks: SimHooks;
  send(from: SimPage, message: OnWire): void;
}

export class SimPage {
  room: PartyRoomState | null;
  readonly watch: HostWatch;
  readonly line: SignedLine<Content>;
  readonly device: SimDevice;
  isSuspended = false;
  isClosed = false;
  isLeaving = false;
  private readonly sim: SimNetwork;
  private nextTick: number;
  /** Who this page is until the host lists it. */
  private readonly self: PartyPlayer;

  constructor(sim: SimNetwork, device: SimDevice, room: PartyRoomState | null) {
    this.sim = sim;
    this.device = device;
    this.room = room;
    this.self = playerOf(device.id);
    this.watch = new HostWatch(() => device.id, Date.now(), device.aliveAt);
    this.nextTick = Date.now() + sim.random() * TICK_MS;
    this.line = new SignedLine<Content>({
      scope: 'party',
      roomId: ROOM,
      myId: device.id,
      keyPair: Promise.resolve(device.keyPair),
      send: (message) => sim.send(this, message),
      kindOf: (message) => (isPing(message) ? 'PING' : 'STATE'),
      isRepeatable: (message) => !isPing(message),
      isKnown: (by, seal) => device.keys.get(by) === seal,
      isUrgent: () => this.isHost,
      onMessage: (message, proof, isRepeat) => proof && this.hear(message, proof, isRepeat),
      // Its own: which page is faster with its keys must not change the run.
      random: randomFrom(Math.floor(sim.random() * 2 ** 32)),
    });
    this.line.start();
    this.speak();
  }

  get id(): string {
    return this.device.id;
  }

  get isHost(): boolean {
    return this.room?.hostId === this.id;
  }

  /** The room is `room` now; the host tells the others. */
  set(room: PartyRoomState): void {
    const isHost = room.hostId === this.id;
    const isChange = isHost && this.isHost && this.room !== room;
    const updatedAt = isChange && this.room ? nextUpdate(this.room, Date.now()) : room.updatedAt;
    this.room = isHost ? { ...room, players: assignSlots(room.players), updatedAt } : room;
    this.device.stored = this.room;
    if (isHost) this.line.publish(this.room);
  }

  private follow(state: PartyRoomState, why: Reason): void {
    const before = this.room;
    const now = Date.now();
    if (before?.hostId !== state.hostId) {
      this.watch.hostChanged(before, state, now);
      if (before?.hostId) this.sim.hooks.onHostChange?.(this, before, state, why);
    }
    // What another page of this device says about the room it hosts is complete.
    const next = why === 'own page' ? state : adoptState(before, state, this.id);
    // It became host: by a handover, or because two devices followed each other.
    if (next.hostId === this.id && before?.hostId !== this.id) {
      this.set(withoutFutureTimes(next, now));
      this.speak();
      return;
    }
    this.room = next;
    this.device.stored = next;
  }

  takeOver(): void {
    const before = this.room;
    if (!before) return;
    const now = Date.now();
    const next = withoutFutureTimes(takeOverHost(before, this.id, now), now);
    this.watch.hostChanged(before, next, now);
    this.sim.hooks.onHostChange?.(this, before, next, 'takeover');
    this.set(next);
    this.speak();
  }

  handOver(to: string): void {
    const before = this.room;
    const next = before && handOverHost(before, this.id, to, Date.now());
    if (!next) return;
    this.watch.hostChanged(before, next, Date.now());
    this.room = next;
    this.device.stored = next;
    this.line.publish(next);
    this.speak();
  }

  /** Its person decides for one of several hosts. */
  choose(id: string): void {
    const claimed = this.watch.follow(id);
    if (claimed) this.follow(claimed, 'person');
  }

  speak(leaving?: number): void {
    this.device.aliveAt = this.watch.spoke(this.room, Date.now());
    const player = this.room?.players.find((p) => p.id === this.id) ?? this.self;
    const host = this.room ? termOf(this.room) : { id: '', epoch: 0 };
    this.line.publish({ type: 'PING', roomId: ROOM, player, host, leaving });
  }

  tick(now: number): void {
    if (now < this.nextTick) return;
    this.nextTick = now + TICK_MS;
    this.speak();
    this.checkClaims();
    if (this.room && this.watch.mustTakeOver(this.room, now)) this.takeOver();
  }

  /** Leaves the room for good: the device forgets it. */
  leave(): void {
    const now = Date.now();
    if (this.room && this.isHost) this.line.publish(removePlayer(this.room, this.id, now));
    this.speak(now);
    this.isLeaving = true;
    this.device.stored = null;
    this.device.aliveAt = undefined;
  }

  close(): void {
    this.isClosed = true;
    this.line.stop();
  }

  get mayTakeOver(): boolean {
    return this.room !== null && this.watch.mayTakeOver(this.room, Date.now());
  }

  /** The other hosts this page shows or offers under "Who hosts?". */
  get rivals(): string[] {
    const { room, watch } = this;
    return room ? watch.rivals(room, Date.now()).map((r) => r.id) : [];
  }

  private checkClaims(): void {
    const claimed = this.room?.hostId ? this.watch.due(this.room, Date.now()) : null;
    if (claimed) this.follow(claimed, 'evidence');
  }

  private hear(message: Content, proof: MessageProof, isRepeat: boolean): void {
    const { by, seal } = proof;
    const { keys } = this.device;
    if (!keys.has(by)) keys.set(by, seal);
    // Another device than the known one: a person decides, which is not part of this test.
    if (keys.get(by) !== seal) return;
    this.sim.hooks.onPassed?.(this, message, proof, isRepeat);
    if (isPing(message)) this.hearPing(message, by, proof.sign);
    else this.hearState(message, proof, isRepeat);
  }

  private hearPing({ player, host, leaving }: Ping, by: string, page: string): void {
    if (player?.id !== by || by === this.id) return;
    const now = Date.now();
    const { room, watch } = this;
    if (leaving !== undefined) {
      watch.heardFarewell(room, { by, page }, host, now);
      if (room && this.isHost) this.set(removePlayer(room, by, leaving));
      return;
    }
    watch.heardPing(room, { by, page }, host, now);
    if (room && this.isHost) this.set(addPresencePlayer(room, player, now) ?? room);
    this.checkClaims();
  }

  /** Another page of this device states the room, too: the newer state counts, also a handover. */
  private hearOwnPage(room: PartyRoomState, theirs: PartyRoomState): void {
    if (compareOwnStates(room, theirs) < 0) this.follow(theirs, 'own page');
  }

  private hearState(state: PartyRoomState, { by, sign }: MessageProof, isRepeat: boolean): void {
    if (by === this.id) {
      if (this.room && this.isHost) return this.hearOwnPage(this.room, state);
    }
    const verdict = this.watch.judge(this.room, state, { by, page: sign }, Date.now(), isRepeat);
    if (verdict !== 'apply') return;
    if (by === this.id) this.follow(state, 'own page');
    else this.follow(state, by === state.hostId ? 'evidence' : 'handover');
  }
}
