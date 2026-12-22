/**
 * Whom a sealed game's device follows [ID: MODULE-ROOM-FOLLOWED-HOST] (#1228)
 *
 * The party says who hosts the room; which device runs the game can lag behind it. A guest may
 * follow the room's host, the host before it and the device it already follows, nobody else.
 */
import type { RoomRole } from '../roomPeerRegistry';
import { RIVAL_ANSWER_MS } from '../roomSync';

export class FollowedHost {
  /** Who hosts the party room; unknown outside a party. */
  role: RoomRole | null = null;
  /** Guest: the device whose views it shows. */
  runner: string | null = null;
  /** Since when this device hosts the room. */
  hostsRoomSince: number | null = null;
  private rivalAnsweredAt = 0;
  private readonly myId: string;

  constructor(myId: string) {
    this.myId = myId;
  }

  /**
   * The party named the hosts. False if this device followed somebody else before the party had
   * said anything: that game does not count.
   */
  setRole(role: RoomRole): boolean {
    const early = this.role === null && this.runner !== null;
    this.role = role;
    this.hostsRoomSince = this.hostsRoom ? (this.hostsRoomSince ?? Date.now()) : null;
    return !early || this.isRoomHost(this.runner);
  }

  get hostsRoom(): boolean {
    return this.role?.hostId === this.myId;
  }

  /** The chosen standby, or the room's new host waiting for the game. */
  get mayHoldMirror(): boolean {
    return this.hostsRoom || this.role?.standbyId === this.myId;
  }

  /** Whether a game run by player `id` may be followed. */
  mayRun(id: string): boolean {
    return !this.role || id === this.runner || this.isRoomHost(id);
  }

  /** Host: true at most once per `RIVAL_ANSWER_MS`, so two hosts do not answer each other forever. */
  mayAnswerRival(): boolean {
    if (Date.now() - this.rivalAnsweredAt < RIVAL_ANSWER_MS) return false;
    this.rivalAnsweredAt = Date.now();
    return true;
  }

  private isRoomHost(id: string | null): boolean {
    return id === this.role?.hostId || id === this.role?.hostBefore;
  }
}
