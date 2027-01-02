/**
 * The devices of the open room [ID: LOGIC-PARTY-DEVICES] (#1228, #2603, ADR-0015, ADR-0017)
 *
 * Which devices claim to be a player known by another key, what this device's user answers, which
 * apps are too old to sign, and the keys the kept games seal for. The keys themselves are in
 * `partyDeviceKeys.ts`. The party manager says what was heard and keeps the room; this part asks it
 * only through `RoomView`.
 */
import { setKnownKeys } from '../../room-game';
import { devicePublicKey } from '../../room-game/sealed';
import { deviceCode } from './deviceCode';
import { partyDeviceKeys } from './partyDeviceKeys';
import { partyStandby } from './partyStandby';
import type { PartyRoomState } from './universalPartyManager';

/** An app from before the signatures says so again at least once a minute, also in a hidden tab. */
const OLD_APP_GONE_MS = 90_000;

/** A device that claims to be player `id` with another key than the known one. */
export interface UnknownDevice {
  id: string;
  name: string;
  key: string;
}

/** What this part needs of the party manager. */
export interface RoomView {
  myId: () => string;
  /** The room as last seen; on a reloaded game page it is only in storage. */
  lastStateOf: (roomId: string) => PartyRoomState | null;
  /** Whether it is still open whom this device follows in that room. */
  isUnsettled: (roomId: string) => boolean;
  /** `page` of device `id` was heard at `at`; counts if `id` is the host of the open room. */
  heardAsHost: (id: string, at: number, page: string) => void;
  /** Something the user sees has changed. */
  onChange: () => void;
}

export class PartyDevices {
  /** Players whose app does not sign yet, and their last ping. */
  private readonly oldApps = new Map<string, { name: string; at: number }>();
  /** Devices that are not the known one of the player they claim to be, and their last ping. */
  private readonly claims = new Map<string, { name: string; at: number; page: string }>();
  /** This device's public key as its current player (`devicePublicKey`), once it is loaded. */
  private ownKey: { id: string; key: string } | null = null;

  private readonly room: RoomView;

  constructor(room: RoomView) {
    this.room = room;
  }

  /** Another room is opened: what was heard in the last one does not count there. */
  public clear(): void {
    this.claims.clear();
    this.oldApps.clear();
  }

  /** A device whose key is not the known one of player `id` was heard. */
  public heardForeign(roomId: string, id: string, name: string, page: string, now: number): void {
    this.claims.set(id, { name, at: now, page });
    // While it is open whether an unknown device is the host, its pings count: a host with a new
    // key must not lose the room before the answer. Not for other players: a stranger posing as
    // an absent member would stop every takeover.
    if (partyDeviceKeys.rivalOf(roomId, id)) this.room.heardAsHost(id, now, page);
  }

  /** Player `id` was heard with an app that does not sign. */
  public heardOldApp(id: string, name: string, now: number): void {
    this.oldApps.set(id, { name, at: now });
  }

  /** Names of the players with such an app who are still here and never signed (`hasSigned`). */
  public outdatedApps(now: number, hasSigned: (id: string) => boolean | undefined): string[] {
    return [...this.oldApps]
      .filter(([id, { at }]) => at > now - OLD_APP_GONE_MS && !hasSigned(id))
      .map(([, { name }]) => name);
  }

  /** The kept games of the room seal for, and believe, only the devices known by these keys. */
  public shareKeys(roomId: string): void {
    // While it is not clear whom this device follows, it seals nothing for anybody.
    setKnownKeys(roomId, this.room.isUnsettled(roomId) ? {} : partyDeviceKeys.all(roomId));
  }

  /** See `universalPartyManager.unknownDevices`. */
  public unknown(roomId: string): UnknownDevice[] {
    const { hostId, players = [] } = this.room.lastStateOf(roomId) ?? {};
    const myId = this.room.myId();
    return Object.entries(partyDeviceKeys.rivals(roomId))
      .filter(([id]) => id !== myId && (hostId === myId || hostId === id))
      .map(([id, key]) => {
        // A Stammtisch member who is not in the roster is not let in before the answer.
        const name = players.find((p) => p.id === id)?.name ?? this.claims.get(id)?.name ?? id;
        return { id, name, key };
      });
  }

  /** See `universalPartyManager.decideDevice`. */
  public decide(roomId: string, { id, key }: UnknownDevice, isPlayer: boolean): void {
    const claim = this.claims.get(id);
    // It was here all the time: without this the host would count as gone until the next ping.
    if (isPlayer && claim) this.room.heardAsHost(id, claim.at, claim.page);
    if (isPlayer) partyDeviceKeys.trust(roomId, id, key);
    else partyDeviceKeys.refuse(roomId, id, key);
    this.shareKeys(roomId);
    this.room.onChange();
  }

  /** Player `id` was removed; whoever joins with this id next is met anew. */
  public forgetPlayer(roomId: string, id: string): void {
    partyDeviceKeys.forgetPlayer(roomId, id);
    this.shareKeys(roomId);
  }

  /** This device's own key as player `id` is loaded. */
  public ownKeyLoaded(roomId: string, id: string, key: string): void {
    this.ownKey = { id, key };
    this.noteOwnKey(roomId, key);
  }

  /**
   * A key announced for this device's own player. A second one (another device, or this one after it
   * lost its key) makes the others refuse this device's mirror, so its player has to know.
   */
  public noteOwnKey(roomId: string, key: unknown): void {
    const myId = this.room.myId();
    // This device's own key comes first, also when a foreign ping arrives before the first own one.
    if (this.ownKey?.id === myId)
      partyDeviceKeys.learn(roomId, myId, this.ownKey.key, { lasting: false });
    const before = partyStandby.status(roomId, myId);
    partyDeviceKeys.learn(roomId, myId, key, { lasting: false });
    if (before !== partyStandby.status(roomId, myId)) this.room.onChange();
  }

  /** See `universalPartyManager.ownDeviceCode`. */
  public async ownCode(roomId: string): Promise<string | null> {
    const myId = this.room.myId();
    const key = await devicePublicKey(myId);
    return key ? deviceCode(roomId, myId, key) : null;
  }
}
