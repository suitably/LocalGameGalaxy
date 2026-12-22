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
  type FollowedHostId,
  type HostAbsence,
  type RoomEvidence,
} from './hostClaims';
import { AWAY_AFTER_MS } from './partySession';
import type { PartyRoomState } from './universalPartyManager';

/** A claim that is held this long although its device and the host are here: the person is asked. */
const ASK_ABOUT_CLAIM_MS = 30_000;
/** Sooner where this device knows its host from first contact only: it may follow the wrong one. */
const ASK_NEWCOMER_MS = 5000;
/** Invented players cost nothing: after so many refusals nobody is asked again about this host. */
const MAX_REFUSALS = 3;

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
  private hostLeft = false;
  private hostFollows: FollowedHostId | undefined;
  private takeover: RoomEvidence['takeover'];
  /** The host this device replaced and that has not given up since. */
  private replaced: string | undefined;
  /** The room had no host before this one. */
  private isFirstHost = true;
  private absence: HostAbsence | undefined;
  private readonly held = new Map<string, { state: PartyRoomState; since: number }>();
  private readonly refused = new Set<string>();
  private refusals = 0;

  constructor(senses: Senses) {
    this.senses = senses;
  }

  /** When the room's host last said that it hosts. */
  get hostHeardAt(): number | undefined {
    return this.heardAt;
  }

  /** The signed ping of player `by`. */
  heardPing(room: PartyRoomState, by: string, follows: FollowedHostId, now: number): void {
    if (follows.id !== by) this.gaveUp(by);
    if (by !== room.hostId) return;
    this.hostFollows = follows.id && follows.id !== by ? follows : undefined;
    if (follows.id === by) this.heardAt = now;
  }

  /** Player `by` left the room, while it followed `host`. */
  heardFarewell(room: PartyRoomState, by: string, host: FollowedHostId): void {
    this.gaveUp(by);
    const isCurrent = host.id === by && host.epoch === (room.hostEpoch ?? 0);
    if (by === room.hostId && isCurrent) this.hostLeft = true;
  }

  /** Player `by` no longer says that it hosts. */
  private gaveUp(by: string): void {
    this.held.delete(by);
    if (by === this.replaced) this.replaced = undefined;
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

  /** The room `before` has another host now, `byMe`: this device took it over. */
  hostChanged(
    before: PartyRoomState | null,
    { wasTakenOver, byMe = false }: { wasTakenOver: boolean; byMe?: boolean },
    now: number,
  ): void {
    const { isPresent } = this.senses;
    this.isFirstHost = !before?.hostId;
    this.replaced = byMe ? before?.hostId : undefined;
    this.takeover =
      before?.hostId && wasTakenOver
        ? {
            at: now,
            ranking: hostRanking(before),
            present: before.players.map((p) => p.id).filter(isPresent),
          }
        : undefined;
    // The first host this device meets may be long gone: then it has not been heard yet.
    this.heardAt = before?.hostId ? now : undefined;
    this.hostLeft = false;
    this.hostFollows = undefined;
    this.absence = undefined;
    this.refusals = 0;
  }

  /** The claim to ask the user about. */
  question(room: PartyRoomState, now: number): HostClaim | null {
    const { myId, isPresent } = this.senses;
    // A host that is not here is replaced without a question (`due`).
    const hostIsHere = room.hostId === myId() || isPresent(room.hostId);
    if (!hostIsHere || this.refusals >= MAX_REFUSALS) return null;
    const wait = this.isFirstHost && room.hostId !== myId() ? ASK_NEWCOMER_MS : ASK_ABOUT_CLAIM_MS;
    for (const [id, { state, since }] of this.held) {
      if (now - since < wait || this.refused.has(id)) continue;
      if (!isPresent(id)) continue;
      const player = [...room.players, ...state.players].find((p) => p.id === id);
      return { id, name: player?.name ?? id };
    }
    return null;
  }

  /** The user's answer; returns the state to follow, if any. */
  answer(id: string, follow: boolean): PartyRoomState | null {
    const claim = this.held.get(id);
    if (follow) this.held.delete(id);
    else {
      this.refused.add(id);
      this.refusals++;
    }
    return follow && claim ? claim.state : null;
  }

  private evidence(claimedAt: number | undefined, now: number): RoomEvidence {
    const { myId, hearing, isPresent } = this.senses;
    return {
      myId: myId(),
      now,
      hearing: hearing(),
      hostHeardAt: this.heardAt,
      hostLeft: this.hostLeft,
      hostFollows: this.hostFollows,
      isPresent,
      claimedAt: claimedAt ?? now,
      takeover: this.takeover,
      replaced: this.replaced,
      absence: this.absence,
    };
  }
}
