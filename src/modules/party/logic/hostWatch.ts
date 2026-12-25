/**
 * What this device observed about its room [ID: LOGIC-PARTY-HOST-WATCH] (ADR-0017 §4)
 *
 * Who was heard and when, who says that it hosts, this device's own absences, and the claims that
 * are held until the evidence suffices (`hostClaims.ts`) or this device's user answers. No
 * transport and no timers: the party manager tells it what it hears and does what it says.
 */
import { chosenStandbyId } from './hostJoin';
import {
  HOST_AWAY_MS,
  hostSilence,
  hostsAgain,
  isSameTerm,
  judgeRoomState,
  takeoverOrder,
  termOf,
  type ClaimVerdict,
  type HostAbsence,
  type HostTerm,
  type RoomEvidence,
} from './hostClaims';
import { AWAY_AFTER_MS, HEARING_GAP_MS, HOST_TIMEOUT_MS, hearingSince } from './partySession';
import { compareOwnStates } from './partyStates';
import type { PartyRoomState } from './universalPartyManager';

/** A second host is shown to the person when it says so for this long. */
const SHOW_RIVAL_AFTER_MS = 30_000;
/** The first host a device meets is provisional for this long. */
export const PROVISIONAL_MS = 5000;
/** A replaced host that says for this long that it hosts was there all the time. */
const HAND_BACK_AFTER_MS = 10_000;
/** After this the room is not given back without a person. */
const HAND_BACK_WITHIN_MS = 120_000;
/** Two devices that follow each other for this long: one of them hosts again. */
const CROSSED_AFTER_MS = 5000;

/** Another device that says it hosts the room. */
export interface RivalHost {
  id: string;
  name: string;
  /** The user chose to stay with the known host. */
  isDismissed: boolean;
}

/** Who says something, and the signing key of the page that does. */
export interface Speaker {
  by: string;
  page: string;
}

export class HostWatch {
  private readonly myId: () => string;
  private readonly lastSeen = new Map<string, number>();
  private hearing: RoomEvidence['hearing'];
  private spokeAt: number;
  /** Who says that it hosts: since when without a gap, and when last on each of its pages. */
  private readonly hosting = new Map<string, { since: number; pages: Map<string, number> }>();
  private hostLeftAt: number | undefined;
  /** When the room got its current host here. */
  private changedAt: number | undefined;
  private hostFollows: { term: HostTerm; since: number } | undefined;
  private takeover: RoomEvidence['takeover'];
  /** The host this device replaced and that has not given up since, and when that was. */
  private replaced: { id: string; at: number } | undefined;
  private readonly handedBack = new Set<string>();
  private absence: HostAbsence | undefined;
  private readonly formerMembers: readonly string[];
  /** When this device met the first host of a room it did not know. */
  private metFirstHostAt: number | undefined;
  /** Two hosts were there when this device arrived: its user has to choose. */
  private isChoosing = false;
  private readonly held = new Map<string, { state: PartyRoomState; at: number; page: string }>();
  private readonly dismissed = new Set<string>();
  /** The page of the host whose own state this device has. */
  private statedBy: Speaker | undefined;

  /**
   * `aliveAt`: when this device was last here for the others, before a reload. `formerMembers`: who
   * was in the room then, if this device opens it without them; one of them may host it by now.
   */
  constructor(
    myId: () => string,
    now: number,
    aliveAt = now,
    formerMembers: readonly string[] = [],
  ) {
    this.myId = myId;
    this.formerMembers = formerMembers;
    this.hearing = { since: now, last: now };
    this.spokeAt = aliveAt;
  }

  // ─── What it hears ────────────────────────────────────────────────────

  /** When player `id` was last heard. */
  seenAt(id: string): number | undefined {
    return this.lastSeen.get(id);
  }

  isPresent(id: string, now: number): boolean {
    return id === this.myId() || now - (this.lastSeen.get(id) ?? -Infinity) < AWAY_AFTER_MS;
  }

  /** When `id` last said that it hosts. */
  hostedAt(id: string): number | undefined {
    const pages = this.hosting.get(id)?.pages;
    return pages?.size ? Math.max(...pages.values()) : undefined;
  }

  /** When the room's host last said that it hosts; right after a change it has time to say so. */
  hostHeardAt(room: PartyRoomState | null): number | undefined {
    const at = Math.max(this.hostedAt(room?.hostId ?? '') ?? 0, this.changedAt ?? 0);
    return at || undefined;
  }

  /** Since when it hears the room without an outage. */
  get hearingSince(): number {
    return this.hearing.since;
  }

  /** The signed ping of player `by`, who follows `follows`; `page`: that page's signing key. */
  heardPing(
    room: PartyRoomState | null,
    { by, page }: Speaker,
    follows: HostTerm,
    now: number,
  ): void {
    this.noteReturn(room, now);
    this.hearing = { since: hearingSince(this.hearing.since, this.hearing.last, now), last: now };
    this.lastSeen.set(by, now);
    if (follows.id === by) this.heardHosting(by, now, page);
    else if (this.hostsOnOtherPage({ by, page }, now)) return;
    else this.gaveUp(by);
    if (by !== room?.hostId) return;
    const other = follows.id && follows.id !== by ? follows : undefined;
    // Another page of a host that left goes on.
    if (follows.id === by) this.hostLeftAt = undefined;
    if (!other) this.hostFollows = undefined;
    else if (!isSameTerm(this.hostFollows?.term, other))
      this.hostFollows = { term: other, since: now };
  }

  /**
   * `id` hosts, or may do so: also called while it is open whether an unknown device is the host,
   * because a host with a new key must not lose the room before the answer.
   */
  heardHosting(id: string, now: number, page: string): void {
    const last = this.hostedAt(id) ?? -Infinity;
    const known = this.hosting.get(id);
    const hosts = known && now - last <= HEARING_GAP_MS ? known : { since: now, pages: new Map() };
    hosts.pages.set(page, now);
    this.hosting.set(id, hosts);
  }

  /**
   * This page of `by` does not host (any more). Whether another one does: a second page may have met
   * another host first, or was closed, and does not speak for the one that hosts.
   */
  private hostsOnOtherPage({ by, page }: Speaker, now: number): boolean {
    const pages = this.hosting.get(by)?.pages;
    pages?.delete(page);
    return [...(pages?.values() ?? [])].some((last) => now - last < AWAY_AFTER_MS);
  }

  /** Player `by` left the room, while it followed `host`. */
  heardFarewell(
    room: PartyRoomState | null,
    { by, page }: Speaker,
    host: HostTerm,
    now: number,
  ): void {
    if (this.hostsOnOtherPage({ by, page }, now)) return;
    this.gaveUp(by);
    this.lastSeen.delete(by);
    if (room?.hostId === by && isSameTerm(termOf(room), host)) this.hostLeftAt = now;
  }

  private gaveUp(id: string): void {
    this.hosting.delete(id);
    this.held.delete(id);
    if (id === this.replaced?.id) this.replaced = undefined;
  }

  // ─── What it does itself ──────────────────────────────────────────────

  /** This device pings now. Returns when it was last here for the others, to survive a reload. */
  spoke(room: PartyRoomState | null, now: number): number {
    this.noteReturn(room, now);
    this.spokeAt = now;
    return this.isCutOff(now) ? this.hearing.last : now;
  }

  /** The host hears others again, or pings again, after so long that they may have replaced it. */
  private noteReturn(room: PartyRoomState | null, now: number): void {
    if (room?.hostId !== this.myId()) return;
    const length = Math.max(now - this.spokeAt, this.heardSomebody ? now - this.hearing.last : 0);
    if (length >= HOST_AWAY_MS) this.wasAway(room, length, now);
  }

  private wasAway(room: PartyRoomState, length: number, now: number): void {
    this.absence = {
      length,
      endedAt: now,
      members: [...room.players.map((p) => p.id), ...this.formerMembers],
    };
    this.spokeAt = now;
  }

  private get heardSomebody(): boolean {
    const { last } = this.hearing;
    return [...this.lastSeen.values()].some((at) => last - at < AWAY_AFTER_MS);
  }

  /** It hears nobody any more, although somebody was here. */
  private isCutOff(now: number): boolean {
    return now - this.hearing.last >= HOST_AWAY_MS && this.heardSomebody;
  }

  // ─── Who hosts ────────────────────────────────────────────────────────

  /** `state`, signed by `by`. A held one is judged again by `due`. */
  judge(
    room: PartyRoomState | null,
    state: PartyRoomState,
    { by, page }: Speaker,
    now: number,
    isRepeat = false,
  ): ClaimVerdict {
    if (room && this.isOutdated(room, state, { by, page }, now, isRepeat)) return 'drop';
    const verdict = judgeRoomState(room, state, by, this.evidence(room, now));
    if (verdict === 'apply' && by === state.hostId) this.statedBy = { by, page };
    // Another page of this device is no rival. Its next state is judged again.
    if (by === this.myId()) return verdict;
    if (verdict === 'hold') this.held.set(by, { state, at: this.held.get(by)?.at ?? now, page });
    else this.held.delete(by);
    // Now, not at the next check: the first host counts soon.
    if (room && verdict === 'hold') this.isStillChoosing(room, now);
    return verdict;
  }

  /**
   * The host has said that already, or a page of it that was asleep says something older. Only while
   * the page with the newer state still hosts: if that one is gone, the older one is the room.
   */
  private isOutdated(
    room: PartyRoomState,
    state: PartyRoomState,
    { by, page }: Speaker,
    now: number,
    isRepeat: boolean,
  ): boolean {
    const { statedBy } = this;
    if (by !== room.hostId || by !== state.hostId || !statedBy) return false;
    if (page === statedBy.page) return isRepeat;
    const last = this.hosting.get(by)?.pages.get(statedBy.page) ?? -Infinity;
    return now - last < AWAY_AFTER_MS && compareOwnStates(room, state) > 0;
  }

  /** The state to follow by now, if the evidence for a held claim suffices. */
  due(room: PartyRoomState, now: number): PartyRoomState | null {
    if (this.isStillChoosing(room, now)) return null;
    const order = takeoverOrder(room);
    const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
    for (const [id, { state, at, page }] of [...this.held].sort(([a], [b]) => rank(a) - rank(b))) {
      if (!this.isPresent(id, now) && now - at >= AWAY_AFTER_MS) this.held.delete(id);
      else if (this.judge(room, state, { by: id, page }, now) === 'apply') return state;
    }
    return this.crossed(room, now);
  }

  /** This device follows a host that follows this one: the state in which it hosts again. */
  private crossed(room: PartyRoomState, now: number): PartyRoomState | null {
    const { hostFollows, takeover } = this;
    if (hostFollows?.term.id !== this.myId() || room.hostId === this.myId()) return null;
    if (now - hostFollows.since < CROSSED_AFTER_MS) return null;
    if (!hostsAgain(hostFollows.term, termOf(room), takeover)) return null;
    return { ...room, hostId: hostFollows.term.id, hostEpoch: hostFollows.term.epoch };
  }

  /** Whether the host is gone, so that this device's user may take over. */
  mayTakeOver(room: PartyRoomState, now: number): boolean {
    if (!room.hostId || room.hostId === this.myId()) return false;
    if (!room.players.some((p) => p.id === this.myId())) return false;
    return (
      this.hostLeftAt !== undefined || hostSilence(this.evidence(room, now)) >= HOST_TIMEOUT_MS
    );
  }

  /**
   * The same for the user's own decision: while the named backup is here, it goes first. The user of
   * the backup itself is asked only when it does not take over by itself.
   */
  mayClaim(room: PartyRoomState, now: number): boolean {
    if (!this.mayTakeOver(room, now)) return false;
    const backup = chosenStandbyId(room);
    if (backup === this.myId()) return !this.mustTakeOver(room, now);
    if (!backup || !this.isPresent(backup, now)) return true;
    return this.hostLeftAt !== undefined
      ? now - this.hostLeftAt >= HOST_TIMEOUT_MS
      : hostSilence(this.evidence(room, now)) >= 2 * HOST_TIMEOUT_MS;
  }

  /** Whether this device takes over by itself: as the named backup, unless it may be cut off. */
  mustTakeOver(room: PartyRoomState, now: number): boolean {
    if (chosenStandbyId(room) !== this.myId() || !this.mayTakeOver(room, now)) return false;
    return this.hostLeftAt !== undefined || now - this.hearing.last < HEARING_GAP_MS;
  }

  /** The room `before` has the host of `after` now. */
  hostChanged(before: PartyRoomState | null, after: PartyRoomState, now: number): void {
    const old = before?.hostId ? termOf(before) : undefined;
    const isTakeover = isSameTerm(old, after.replaces);
    const isMine = after.hostId === this.myId();
    if (before && old?.id === this.myId() && after.hostId === this.replaced?.id)
      this.handedBack.add(after.hostId);
    if (this.statedBy?.by !== after.hostId) this.statedBy = undefined;
    this.replaced = isTakeover && isMine && old ? { id: old.id, at: now } : undefined;
    this.takeover =
      isTakeover && before && old
        ? { at: now, from: old, order: takeoverOrder(before) }
        : undefined;
    this.metFirstHostAt = old || isMine ? undefined : now;
    this.hostLeftAt = undefined;
    this.hostFollows = undefined;
    this.absence = undefined;
    this.held.delete(after.hostId);
    // From now on it has the usual time to say so itself.
    this.changedAt = old && !isMine ? now : undefined;
  }

  // ─── What its user decides ────────────────────────────────────────────

  /** The host is the first one this device met: it sends no moves yet. */
  isProvisional(now: number): boolean {
    return this.isChoosing || now - (this.metFirstHostAt ?? -Infinity) < PROVISIONAL_MS;
  }

  /** The hosts to choose from on arrival; empty when there is nothing to choose. */
  choice(room: PartyRoomState, now: number): string[] {
    if (!this.isStillChoosing(room, now)) return [];
    return [room.hostId, ...this.rivals(room, now).map((r) => r.id)];
  }

  private isStillChoosing(room: PartyRoomState, now: number): boolean {
    const others = [...this.held.keys()].filter((id) => this.saysItHosts(id, now));
    const isHostHere = this.saysItHosts(room.hostId, now);
    if (this.isProvisional(now) && others.length > 0 && isHostHere) this.isChoosing = true;
    else if (this.isChoosing && (others.length === 0 || !isHostHere)) this.endChoice();
    return this.isChoosing;
  }

  private endChoice(): void {
    this.isChoosing = false;
    this.metFirstHostAt = undefined;
  }

  private saysItHosts(id: string, now: number): boolean {
    return now - (this.hostedAt(id) ?? -Infinity) < AWAY_AFTER_MS;
  }

  /** The other devices that say they host, for "Who hosts?". */
  rivals(room: PartyRoomState, now: number): RivalHost[] {
    return [...this.held]
      .filter(([id]) => this.saysItHosts(id, now))
      .map(([id, { state }]) => ({
        id,
        name: [...room.players, ...state.players].find((p) => p.id === id)?.name ?? id,
        isDismissed: this.dismissed.has(id),
      }));
  }

  /** The one to show without being asked. */
  rivalToShow(room: PartyRoomState, now: number): RivalHost | null {
    if (this.isStillChoosing(room, now)) return null;
    const isLasting = ({ id }: RivalHost) =>
      now - (this.hosting.get(id)?.since ?? now) >= SHOW_RIVAL_AFTER_MS;
    return this.rivals(room, now).find((r) => !r.isDismissed && isLasting(r)) ?? null;
  }

  /** The user follows `id`; returns the state to follow, or `null` if that is the known host. */
  follow(id: string): PartyRoomState | null {
    const claimed = this.held.get(id)?.state ?? null;
    this.endChoice();
    this.dismissed.delete(id);
    return claimed;
  }

  /** The user stays with the known host. */
  dismiss(id: string): void {
    this.dismissed.add(id);
  }

  private evidence(room: PartyRoomState | null, now: number): RoomEvidence {
    const { replaced, handedBack } = this;
    const back = replaced && this.hosting.get(replaced.id);
    const isBack =
      replaced !== undefined &&
      back !== undefined &&
      now - replaced.at < HAND_BACK_WITHIN_MS &&
      now - Math.max(back.since, replaced.at) >= HAND_BACK_AFTER_MS &&
      now - (this.hostedAt(replaced.id) ?? 0) < HEARING_GAP_MS &&
      !handedBack.has(replaced.id);
    return {
      myId: this.myId(),
      now,
      hearing: this.hearing,
      hostHeardAt: this.hostHeardAt(room),
      hostLeftAt: this.hostLeftAt,
      hostFollows: this.hostFollows?.term,
      isPresent: (id) => this.isPresent(id, now),
      takeover: this.takeover,
      handBackTo: isBack ? replaced.id : undefined,
      absence: this.absence,
    };
  }
}
