/**
 * What this device observed about the host of its room [ID: LOGIC-PARTY-HOST-WATCH] (ADR-0017)
 *
 * Keeps the evidence that `hostClaims.ts` judges by, the claims that are held until it suffices, and
 * the answers of this device's user. No transport and no timers; the party manager calls it.
 */
import {
  hostIsGone,
  hostRanking,
  judgeRoomState,
  type ClaimVerdict,
  type HostAbsence,
  type RoomEvidence,
} from './hostClaims';
import { AWAY_AFTER_MS } from './partySession';
import type { PartyRoomState } from './universalPartyManager';

/** A claim that is held this long although its device is here: the person is asked. */
const ASK_ABOUT_CLAIM_MS = 30_000;

/** An old host that still says it hosts this long after it could hear of the takeover never left. */
const HAND_BACK_AFTER_MS = 10_000;
/** After that a takeover is settled; a returned host asks its user instead. */
const HAND_BACK_WINDOW_MS = 60_000;

/** Which host a device follows, as its signed ping says. */
export interface FollowedHostId {
  id: string;
  epoch: number;
}

/** A device that says it hosts the room, while this device still hears the host it knows. */
export interface HostClaim {
  id: string;
  name: string;
}

interface Senses {
  myId: () => string;
  hearing: () => RoomEvidence['hearing'];
  isPresent: (playerId: string) => boolean;
}

export class HostWatch {
  private readonly senses: Senses;
  private heardAt: number | undefined;
  private gaveUp = false;
  private followed: RoomEvidence['followed'];
  private absence: HostAbsence | undefined;
  private readonly held = new Map<string, { state: PartyRoomState; since: number }>();
  private readonly refused = new Set<string>();
  /** The host this device replaced, and since when that one says again that it hosts. */
  private replaced: { id: string; at: number; backSince?: number } | null = null;

  constructor(senses: Senses) {
    this.senses = senses;
  }

  /** When the room's host last said that it hosts. */
  get hostHeardAt(): number | undefined {
    return this.heardAt;
  }

  /** The signed ping of player `by`. */
  heardPing(room: PartyRoomState, by: string, follows: FollowedHostId, now: number): void {
    // It no longer claims the room.
    if (follows.id !== by) this.held.delete(by);
    if (by === this.replaced?.id && follows.id === by) this.replaced.backSince ??= now;
    if (by !== room.hostId) return;
    if (follows.id === by) this.heardAt = now;
    else if (follows.id && follows.epoch > (room.hostEpoch ?? 0)) this.gaveUp = true;
  }

  /** Player `by` left the room. */
  heardFarewell(room: PartyRoomState, by: string): void {
    this.held.delete(by);
    if (by === room.hostId) this.gaveUp = true;
  }

  /** A device that may be the host's new one was heard, and the user has not decided yet. */
  heardHost(now: number): void {
    this.heardAt = now;
  }

  /** On the host: it was away until `now`; `members` were in the room before. */
  wasAway(members: readonly string[], now: number): void {
    this.absence = { endedAt: now, members };
  }

  /** `state`, signed by `by`. A held one is judged again by `due`. */
  judge(room: PartyRoomState | null, state: PartyRoomState, by: string, now: number): ClaimVerdict {
    const verdict = judgeRoomState(room, state, by, this.evidence(this.held.get(by)?.since, now));
    if (verdict === 'hold') this.held.set(by, { state, since: this.held.get(by)?.since ?? now });
    else this.held.delete(by);
    return verdict;
  }

  /** The held claim that counts by now, the best-ranked first. */
  due(room: PartyRoomState, now: number): PartyRoomState | null {
    const ranking = hostRanking(room);
    const rank = (id: string) => (ranking.includes(id) ? ranking.indexOf(id) : ranking.length);
    const claims = [...this.held].sort(([a], [b]) => rank(a) - rank(b));
    for (const [id, { state, since }] of claims) {
      if (!this.senses.isPresent(id) && now - since >= AWAY_AFTER_MS) this.held.delete(id);
      else if (this.judge(room, state, id, now) === 'apply') return state;
    }
    return null;
  }

  /**
   * Whether the host seems to be gone, for the user to take over. Unlike for a claim it does not
   * matter whether anybody is heard: in a Stammtisch being alone is normal.
   */
  hostIsSilent(now: number): boolean {
    const { hearing, ...seen } = this.evidence(undefined, now);
    return hostIsGone({ ...seen, hearing: { ...hearing, last: now } });
  }

  /**
   * The host this device replaced although it was there all the time (only this device did not hear
   * it): it gets the room back.
   */
  wronglyReplaced(now: number): string | null {
    if (!this.replaced?.backSince) return null;
    const { id, at, backSince } = this.replaced;
    if (now - at >= HAND_BACK_WINDOW_MS) return null;
    return now - backSince >= HAND_BACK_AFTER_MS ? id : null;
  }

  /** The room `before` has another host now, `byMe`: this device took it over. */
  hostChanged(
    before: PartyRoomState | null,
    { wasTakenOver, byMe = false }: { wasTakenOver: boolean; byMe?: boolean },
    now: number,
  ): void {
    this.replaced = byMe && before?.hostId ? { id: before.hostId, at: now } : null;
    this.followed =
      before?.hostId && wasTakenOver ? { at: now, ranking: hostRanking(before) } : undefined;
    // The first host this device meets may be long gone: then it has not been heard yet.
    this.heardAt = before?.hostId ? now : undefined;
    this.gaveUp = false;
    this.absence = undefined;
  }

  /** The claim to ask the user about. */
  question(room: PartyRoomState, now: number): HostClaim | null {
    for (const [id, { state, since }] of this.held) {
      if (now - since < ASK_ABOUT_CLAIM_MS || this.refused.has(id)) continue;
      if (!this.senses.isPresent(id)) continue;
      const player = [...room.players, ...state.players].find((p) => p.id === id);
      return { id, name: player?.name ?? id };
    }
    return null;
  }

  /** The user's answer; returns the state to follow, if any. */
  answer(id: string, follow: boolean): PartyRoomState | null {
    const claim = this.held.get(id);
    if (!follow) this.refused.add(id);
    else this.held.delete(id);
    return follow && claim ? claim.state : null;
  }

  private evidence(claimedAt: number | undefined, now: number): RoomEvidence {
    const { myId, hearing, isPresent } = this.senses;
    return {
      myId: myId(),
      now,
      hearing: hearing(),
      hostHeardAt: this.heardAt,
      hostGaveUp: this.gaveUp,
      isPresent,
      claimedAt: claimedAt ?? now,
      followed: this.followed,
      absence: this.absence,
    };
  }
}
