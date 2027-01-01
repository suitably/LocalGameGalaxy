import { partyLobbyLink } from './partyLobbyLink';
import { closePartyQrLinks } from './partyQrLinks';
import { closePartyDirectLinks, resumePartyDirectLinks } from './partyDirectLinks';
import { watchPartyDirectHandover } from './partyDirectHandover';
import { createPartyHostLossWatch, type PartyHostLossWatch } from './partyHostLoss';
import { BASE36_ALPHABET, CODE_ALPHABET, randomString } from '../../../lib/secureRandom';
import { storage, sessionStorageSafe, STORAGE_KEYS, STORAGE_PREFIXES } from '../../../lib/storage';
import { MultiChannelSyncCoordinator, ensureRoomKey, getRoomKey } from '../../sync';
import {
  canContinueRoomGame,
  followStarGuestLines,
  forgetRoomRole,
  releaseRoomPeers,
  roomPeersIdle,
  setKnownKeys,
  setRoomRole,
} from '../../room-game';
import { devicePublicKey, isSealingSupported } from '../../room-game/sealed';
import { handOverHost } from './hostHandover';
import { termOf, type HostTerm } from './hostClaims';
import { HostWatch, PROVISIONAL_MS, type RivalHost, type Speaker } from './hostWatch';
import { isHostJoin } from './hostJoin';
import { endsKeptGame, type SeenGame } from './lobbyReturn';
import { deviceCode } from './deviceCode';
import { partyDeviceKeys } from './partyDeviceKeys';
import { PartyWire, type PartyMessage } from './partyWire';
import { partyStandby, type StandbyStatus } from './partyStandby';
import { forgetSealedGame } from './sealedGameKeep';
import { addPresencePlayer, assignSlots, removePlayer } from './partyRoster';
import {
  adoptState,
  compareOwnStates,
  isRoomState,
  nextUpdate,
  withoutFutureTimes,
} from './partyStates';
import { createdState, joinedState, takeOverHost } from './partySession';

export interface PartyPlayer {
  id: string;
  name: string;
  avatarColor: string;
  isHost: boolean;
  score: number;
  joinedAt: number;
  /** Last join or rename of this entry; the host takes the newer one from a ping. */
  updatedAt?: number;
  /** Stable seat number assigned by the host (`assignSlots`); tabletop seat of this player. */
  slot?: number;
  /** Watches table games without a seat (`role=spectator`); gets no slot. */
  spectator?: boolean;
  /** Who may play for this player (granted on the player's own device): everyone in the room. */
  helpers?: PlayerHelpers;
  /**
   * Set by a device that could host the room itself: the join data of its host-app listener
   * (ADR-0014 path A `wd` value). Makes it a standby host for a handover (ADR-0015).
   */
  hostJoin?: string;
  /**
   * With `hostJoin`: that host is a companion server, which has a library. Missing for the Android
   * app's own listener, and from apps before library offers.
   */
  hostLibrary?: true;
}

/** `'all'`: every other player in the room may act for this player (`logic/partyHelp.ts`). */
export type PlayerHelpers = 'all';

export type { PartyGameType } from '../../../lib/catalog/partyTypes';
import type { PartyGameType } from '../../../lib/catalog/partyTypes';

export interface PartyRoomState {
  type?: undefined;
  roomId: string;
  hostId: string;
  /** Raised by each host takeover (`partySession.ts`); who is followed: `hostClaims.ts`. */
  hostEpoch?: number;
  status: 'lobby' | 'in_game';
  /** When the host last changed `status`/`activeGame`. */
  statusAt?: number;
  activeGame: PartyGameType | null;
  gameId?: string | null;
  tabletopGameId?: string | null;
  players: PartyPlayer[];
  /** Player id → when they left or were removed; keeps stale rosters from adding them back. */
  left?: Record<string, number>;
  /** Name of the Stammtisch when the room is a saved, persistent one (`logic/stammtisch.ts`). */
  stammtisch?: string;
  /**
   * Set by a takeover while a game ran: the host that is gone and that game's `statusAt`
   * (`lostHostNotice`). A planned handover does not set it.
   */
  lostHost?: { id: string; game: number };
  /** The standby device the host chose (`chosenStandbyId`); `at` orders the host's changes. */
  standby?: StandbyChoice;
  /** After a takeover: the host this one replaced, and its epoch (`hostClaims.ts`). */
  replaces?: { id: string; epoch: number };
  updatedAt: number;
}

/** Valid only for the host of `epoch` (`hostEpoch`): a new host chooses again. */
export interface StandbyChoice {
  id: string | null;
  epoch: number;
  at: number;
}

/** Said by a device about itself; only the host states the room (ADR-0017). */
export interface PartyPresenceMessage {
  type: 'PARTY_PRESENCE';
  roomId: string;
  player: PartyPlayer;
  /** The host this device follows; its own id says that it hosts. */
  host: HostTerm;
  /** The device leaves the room; its own time, like `updatedAt` of the player. */
  leaving?: number;
  /** The player saved the room as a Stammtisch with this name, and the host does not show it yet. */
  stammtisch?: string;
}

/** A device that claims to be player `id` with another key than the known one. */
export interface UnknownDevice {
  id: string;
  name: string;
  key: string;
}

/** An app from before the signatures says so again at least once a minute, also in a hidden tab. */
const OLD_APP_GONE_MS = 90_000;
const PING_EVERY_MS = 3000;
/** Leaving waits at most this long for the signature under the farewell. */
const FAREWELL_WAIT_MS = 1000;
/** Longest wait of a handover for the running game to be sent to the new host. */
const HANDOVER_WAIT_MS = 1000;

class UniversalPartyManager {
  private currentRoomId: string | null = null;
  private currentRoomState: PartyRoomState | null = null;
  private updateListeners: ((state: PartyRoomState) => void)[] = [];
  private hostPingListeners = new Set<(hostJoin: string | undefined) => void>();
  private myPlayerId: string | null = null;
  /** Checks the room every `PING_EVERY_MS`, and says that this device is here (`speaker`). */
  private ticker: ReturnType<typeof setInterval> | null = null;
  /** The player this device speaks for in the current room; a screen has none. */
  private speaker: { roomId: string; player: PartyPlayer } | null = null;
  /** BroadcastChannel (other tabs) + MQTT (other devices) for the current room. */
  private sync: MultiChannelSyncCoordinator<PartyMessage> | null = null;
  /** Signs what goes out over `sync` and checks what comes in. */
  private wire: PartyWire | null = null;
  /** What this device observed about the room's host. */
  private watch = this.newWatch(Date.now());
  /** Name for the room as Stammtisch until the host shows it (`markStammtisch`). */
  private wantedName: string | null = null;
  /** Players whose app does not sign yet, and their last ping. */
  private readonly oldApps = new Map<string, { name: string; at: number }>();
  /** This device's own listener join data while it could host (`setHostJoin`). */
  private hostJoin: string | null = null;
  private hostLibrary = false;
  /** This device's public key as its current player (`devicePublicKey`), once it is loaded. */
  private sealKey: { id: string; key: string } | null = null;
  /** Devices that are not the known one of the player they claim to be, and their last ping. */
  private readonly claims = new Map<string, { name: string; at: number; page: string }>();
  /** Ends the watch for this guest's direct link to the host. */
  private stopLinkWatch: (() => void) | null = null;
  private directHandover: { roomId: string; stop: () => void } | null = null;
  private hostLoss: { roomId: string; watch: PartyHostLossWatch } | null = null;
  private syncChannelId: string | null = null;
  /** Since when this device listens. */
  private listeningSince = 0;
  /** Ids heard within `AWAY_AFTER_MS` at the last check; a change notifies the listeners. */
  private presentKey = '';
  /** Room and `statusAt` of the game whose room peers are kept (#657); a change ends it here. */
  private gameSeen: SeenGame | null = null;

  public getRoomId(): string | null {
    return this.currentRoomState?.roomId || this.currentRoomId;
  }

  public getMyPlayerId(): string {
    if (!this.myPlayerId) {
      this.myPlayerId =
        sessionStorageSafe.get(STORAGE_KEYS.PARTY_MY_PLAYER_ID) ||
        `p_${randomString(7, BASE36_ALPHABET)}`;
      sessionStorageSafe.set(STORAGE_KEYS.PARTY_MY_PLAYER_ID, this.myPlayerId);
    }
    return this.myPlayerId;
  }

  /**
   * Uses `id` as this device's player id from now on (a saved Stammtisch keeps one per room, so a
   * member returns as the same player). Leaves nothing behind in another room: callers open the
   * Stammtisch right after.
   */
  public adoptPlayerId(id: string): void {
    if (!id || id === this.getMyPlayerId()) return;
    this.myPlayerId = id;
    sessionStorageSafe.set(STORAGE_KEYS.PARTY_MY_PLAYER_ID, id);
  }

  /** Since when this device hears the room without an outage. */
  public hearingRoomSince(): number {
    return this.watch.hearingSince;
  }

  /** Whether a player was heard within `AWAY_AFTER_MS`; this device always counts as present. */
  public isPresent(playerId: string): boolean {
    return this.watch.isPresent(playerId, Date.now());
  }

  /**
   * When this device last heard the host of `roomId` — or `hostId`, the device running a game,
   * which stays its host after a takeover in the lobby — by its presence ping (before the first
   * one: since this device listens). `null` when this device is that host or not in the room.
   */
  public hostHeardAt(roomId: string, hostId?: string): number | null {
    const state = this.currentRoomState;
    if (!state || state.roomId !== roomId) return null;
    const host = hostId || state.hostId;
    if (host === this.getMyPlayerId() || (!hostId && this.isHost(roomId))) return null;
    const { watch } = this;
    const heard = host === state.hostId ? watch.hostHeardAt(state) : watch.seenAt(host);
    return heard ?? (this.listeningSince || null);
  }

  /** Marks the current room as a Stammtisch with this name; the host tells every member. */
  public markStammtisch(roomId: string, name: string): void {
    const state = this.currentRoomState;
    if (!state || state.roomId !== roomId || state.stammtisch === name) return;
    if (!this.isHost(roomId)) this.wantedName = name;
    this.publishPartyState({ ...state, stammtisch: name, updatedAt: Date.now() });
    this.speak();
  }

  /**
   * Whether this device's user may take over hosting: the host is gone for this device, too, and the
   * others would follow (`hostClaims.ts`). While the named backup is here, it goes first.
   */
  public canClaimHost(roomId: string): boolean {
    const state = this.currentRoomState;
    if (state?.roomId !== roomId || !this.speaker) return false;
    return this.watch.mayClaim(state, Date.now());
  }

  /** The user takes over from a host that is gone. */
  public claimHost(roomId: string): void {
    if (this.currentRoomState && this.canClaimHost(roomId)) this.becomeHost(this.currentRoomState);
  }

  /** This device replaces the lost host of the room, with a running game if it can go on with it. */
  private becomeHost(state: PartyRoomState): void {
    const { roomId } = state;
    const now = Date.now();
    const goesOn = canContinueRoomGame(roomId);
    const next = withoutFutureTimes(takeOverHost(state, this.getMyPlayerId(), now, goesOn), now);
    this.watch.hostChanged(state, next, now);
    this.startHosting(next);
  }

  /** `state` names this device as the host. */
  private startHosting(state: PartyRoomState): void {
    const hostKey = `${STORAGE_PREFIXES.PARTY_HOST_ID}${state.roomId}`;
    sessionStorageSafe.set(hostKey, this.getMyPlayerId());
    this.publishPartyState(state);
    this.speak();
  }

  /** Notifies the listeners when someone came or went (presence pings, `AWAY_AFTER_MS`). */
  private checkPresence(): void {
    const state = this.currentRoomState;
    if (!state) return;
    const key = state.players
      .filter((p) => this.isPresent(p.id))
      .map((p) => p.id)
      .sort()
      .join(',');
    if (key === this.presentKey) return;
    this.presentKey = key;
    this.notifyListeners();
  }

  public getRoomState(): PartyRoomState | null {
    return this.currentRoomState;
  }

  public isHost(roomId: string): boolean {
    const savedHostId = sessionStorageSafe.get(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`);
    if (savedHostId) return true;
    if (this.currentRoomState && this.currentRoomState.roomId === roomId) {
      return this.currentRoomState.hostId === this.getMyPlayerId();
    }
    return false;
  }

  public getSavedHostRoomCode(): string {
    let saved = storage.get(STORAGE_KEYS.HOST_ROOM_CODE);
    if (!saved) {
      saved = randomString(6, CODE_ALPHABET);
      storage.set(STORAGE_KEYS.HOST_ROOM_CODE, saved);
    }
    return saved;
  }

  public setHostRoomCode(code: string): string {
    const cleaned = code
      .toUpperCase()
      .trim()
      .replace(/[^A-Z0-9_-]/g, '');
    if (cleaned) {
      storage.set(STORAGE_KEYS.HOST_ROOM_CODE, cleaned);
      return cleaned;
    }
    return this.getSavedHostRoomCode();
  }

  public createParty(
    hostName: string,
    preferredRoomId?: string,
  ): { roomId: string; hostId: string; state: PartyRoomState } {
    const roomId = preferredRoomId
      ? this.setHostRoomCode(preferredRoomId)
      : this.getSavedHostRoomCode();
    const hostId = this.getMyPlayerId();

    sessionStorageSafe.set(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`, hostId);
    // New rooms are always end-to-end encrypted; the key travels in the invite link (ADR 0009).
    ensureRoomKey(roomId, 'session');

    const last = this.lastStateOf(roomId);
    // The players of an earlier evening are not here; the members of a Stammtisch stay on its list.
    const known = last?.stammtisch || this.isOfThisSession(last) ? last : null;
    const hostedByOther = Boolean(last?.hostId) && last?.hostId !== hostId;
    const now = Date.now();
    const { state, host: hostPlayer } = createdState(
      roomId,
      hostId,
      hostName,
      hostedByOther && known ? { ...known, standby: undefined } : known,
      now,
    );

    this.currentRoomId = roomId;
    this.currentRoomState = state;
    this.subscribeToParty(roomId);
    // Somebody else hosted it last: if that host is still here, this device follows it.
    if (hostedByOther) {
      this.watch = this.newWatch(0);
      this.watch.formerMembers = last?.players.map((p) => p.id) ?? [];
    }
    this.publishPartyState(state);
    this.startPresenceHeartbeat(roomId, hostPlayer);

    return { roomId, hostId, state };
  }

  public joinParty(
    roomId: string,
    playerName: string,
    spectator?: boolean,
    helpers?: PlayerHelpers | null,
  ): PartyRoomState {
    const pId = this.getMyPlayerId();
    const normalizedRoomId = roomId.toUpperCase().trim();
    const isRoomCreator = Boolean(
      sessionStorageSafe.get(`${STORAGE_PREFIXES.PARTY_HOST_ID}${normalizedRoomId}`),
    );

    // An earlier session's room names a host that is gone: this device meets the room anew.
    const last = this.lastStateOf(normalizedRoomId);
    const known = this.isOfThisSession(last) ? last : null;
    const { state: updatedState, player: playerEntry } = joinedState(
      normalizedRoomId,
      { myId: pId, name: playerName, spectator, isRoomCreator, helpers },
      known,
      Date.now(),
    );

    this.currentRoomId = normalizedRoomId;
    this.currentRoomState = updatedState;
    this.publishPartyState(updatedState);
    this.startPresenceHeartbeat(normalizedRoomId, playerEntry);

    return updatedState;
  }

  public updatePlayerName(roomId: string, newName: string): PartyRoomState {
    return this.joinParty(roomId, newName);
  }

  /** Lets the others in the room play for this device's player (or stops it). */
  public setHelpers(roomId: string, helpers: PlayerHelpers | null): PartyRoomState | null {
    const myId = this.getMyPlayerId();
    const me = this.currentRoomState?.players.find((p) => p.id === myId);
    return me ? this.joinParty(roomId, me.name, me.spectator, helpers) : null;
  }

  /** Switches this device between playing (seat) and watching; keeps its name. */
  public setSpectator(roomId: string, spectator: boolean): PartyRoomState | null {
    const myId = this.getMyPlayerId();
    const me = this.currentRoomState?.players.find((p) => p.id === myId);
    return me ? this.joinParty(roomId, me.name, spectator) : null;
  }

  public launchGame(
    roomId: string,
    gameType: PartyGameType,
    gameId?: string,
  ): PartyRoomState | null {
    // Only the host states the room.
    if (this.currentRoomState?.roomId !== roomId || !this.isHost(roomId)) return null;

    const updatedState: PartyRoomState = {
      ...this.currentRoomState,
      status: 'in_game',
      statusAt: Date.now(),
      activeGame: gameType,
      gameId: gameId || null,
      tabletopGameId: gameType === 'tabletop' ? gameId || null : null,
      updatedAt: Date.now(),
    };

    this.publishPartyState(updatedState);
    return updatedState;
  }

  public returnToLobby(roomId: string): PartyRoomState | null {
    // Only the host states the room.
    if (this.currentRoomState?.roomId !== roomId || !this.isHost(roomId)) return null;

    const updatedState: PartyRoomState = {
      ...this.currentRoomState,
      status: 'lobby',
      statusAt: Date.now(),
      activeGame: null,
      gameId: null,
      updatedAt: Date.now(),
    };

    this.publishPartyState(updatedState);
    return updatedState;
  }

  /** MQTT channel of a room (topic `lgg/party/party_<room>`, kept for older clients). */
  private channelOf(roomId: string): string {
    return `party_${roomId}`;
  }

  /** Reacts to a host change with this device's listener connections (ADR-0015). */
  private watchDirectHandover(roomId: string): void {
    if (this.directHandover?.roomId === roomId) return;
    this.directHandover?.stop();
    const stop = watchPartyDirectHandover({
      roomId,
      myId: this.getMyPlayerId(),
      hostId: this.currentRoomState?.roomId === roomId ? this.currentRoomState.hostId : null,
      onState: (listener) => this.onPartyUpdate(listener),
      onHostPing: (listener) => this.onHostPing(listener),
      setHostJoin: (join, library) => this.setHostJoin(join, library),
    });
    this.directHandover = { roomId, stop };
  }

  /** A host device that is gone: this device goes over to a standby host (ADR-0015). */
  private checkHostLoss(roomId: string): void {
    const state = this.currentRoomState;
    if (!state || state.roomId !== roomId) return;
    if (this.hostLoss?.roomId !== roomId) {
      this.hostLoss?.watch.stop();
      const watch = createPartyHostLossWatch({ roomId, myId: this.getMyPlayerId() });
      this.hostLoss = { roomId, watch };
    }
    this.hostLoss.watch.tick(state, this.hostHeardAt(roomId), Date.now());
  }

  /**
   * A game page opened without a visit to the party page (a reload): a device that is in the
   * stored room pings again, or the others take it as gone. `joinParty` starts it otherwise.
   */
  public resumePresence(roomId: string): void {
    if (this.speaker?.roomId === roomId) return;
    const state =
      this.currentRoomState?.roomId === roomId
        ? this.currentRoomState
        : storage.getJson<PartyRoomState | null>(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, null);
    const myId = this.getMyPlayerId();
    const me = Array.isArray(state?.players) ? state.players.find((p) => p.id === myId) : null;
    if (!state || !me) return;
    // The page has just made its peer for this very game: not a game change that ends it.
    this.gameSeen = { roomId, statusAt: state.statusAt };
    this.currentRoomId = roomId;
    this.currentRoomState = state;
    this.subscribeToParty(roomId);
    this.startPresenceHeartbeat(roomId, me);
    this.notifyListeners();
  }

  public subscribeToParty(roomId: string): void {
    this.shareKeys(roomId);
    // A room listener on the host device (ADR-0014 path A): take the connection up again.
    resumePartyDirectLinks(roomId, this.getMyPlayerId(), this.isHost(roomId));
    this.watchDirectHandover(roomId);
    const channelId = this.channelOf(roomId);
    const myId = this.getMyPlayerId();
    if (this.sync && this.syncChannelId === channelId && this.wire?.myId === myId) return;
    this.sync?.stop();
    this.wire?.stop();
    if (this.speaker?.roomId !== roomId) this.speaker = null;
    const aliveKey = `${STORAGE_PREFIXES.PARTY_ALIVE_AT}${roomId}`;
    this.watch = this.newWatch(Number(sessionStorageSafe.get(aliveKey)) || 0);
    this.wantedName = null;
    this.claims.clear();
    this.oldApps.clear();
    this.syncChannelId = channelId;
    this.listeningSince = Date.now();
    const sync = new MultiChannelSyncCoordinator<PartyMessage>({
      channelId,
      broadcastPrefix: 'galaxy',
      mailbox: partyLobbyLink,
      onMessage: (incoming) => {
        if (incoming?.roomId === roomId) wire.receive(incoming);
      },
    });
    const wire: PartyWire = this.newWire(roomId, myId, sync);
    this.sync = sync;
    this.wire = wire;
    sync.start();
    wire.start();
    // What this device said before its link to the host opened, the host has not heard.
    this.stopLinkWatch?.();
    this.stopLinkWatch = followStarGuestLines(roomId, 'party', () => {
      wire.start();
      this.speak();
      return () => {};
    });
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = setInterval(() => this.tick(roomId), PING_EVERY_MS);
  }

  private newWire(
    roomId: string,
    myId: string,
    sync: MultiChannelSyncCoordinator<PartyMessage>,
  ): PartyWire {
    const wire: PartyWire = new PartyWire({
      roomId,
      myId,
      send: (message) => sync.publish(message),
      isHost: () => this.isHost(roomId),
      onMessage: (message, from, isRepeat) => {
        // Checked too late: this device has left the room.
        if (this.wire !== wire) return;
        if (message.type === 'PARTY_PRESENCE') this.handlePing(message, roomId, from);
        else this.handleIncomingState(message, roomId, from, isRepeat);
      },
      onForeign: ({ by, page }, name) => {
        this.claims.set(by, { name, at: Date.now(), page });
        // While it is open whether an unknown device is the host, its pings count: a host with a new
        // key must not lose the room before the answer. Not for other players: a stranger posing as
        // an absent member would stop every takeover.
        if (by === this.currentRoomState?.hostId && partyDeviceKeys.rivalOf(roomId, by))
          this.watch.heardHosting(by, Date.now(), page);
      },
      onOwnId: (seal) => this.noteOwnKey(roomId, seal),
      onOldApp: (id, name) => this.oldApps.set(id, { name, at: Date.now() }),
      onNews: () => {
        this.shareKeys(roomId);
        this.notifyListeners();
      },
    });
    return wire;
  }

  /** `aliveAt`: when this device was last here for the others. */
  private newWatch(aliveAt: number): HostWatch {
    return new HostWatch(() => this.getMyPlayerId(), Date.now(), aliveAt);
  }

  /** The signed ping of another player; `from` is `null` where nothing can be proven. */
  private handlePing(ping: PartyPresenceMessage, roomId: string, from: Speaker | null): void {
    const { player, host, leaving, stammtisch } = ping;
    const { id } = player ?? {};
    if (!id || typeof player.name !== 'string' || !host || id === this.getMyPlayerId()) return;
    const now = Date.now();
    const speaker = from ?? { by: id, page: '' };
    const state = this.currentRoomState?.roomId === roomId ? this.currentRoomState : null;
    if (typeof leaving === 'number') {
      this.watch.heardFarewell(state, speaker, host, now);
      if (state && !this.watch.isPresent(id, now)) this.dropPlayer(state, id, leaving);
      return;
    }
    this.watch.heardPing(state, speaker, host, now);
    if (state && id === state.hostId) this.hostPingListeners.forEach((cb) => cb(player.hostJoin));
    if (state && this.isHost(roomId)) {
      // Also without news: a joining device gets the full list right away.
      const next = addPresencePlayer(state, player, now) ?? state;
      const isNamed = typeof stammtisch === 'string' && stammtisch && !next.stammtisch;
      this.publishPartyState(isNamed ? { ...next, stammtisch } : next);
    }
    this.checkClaims(roomId);
    this.checkPresence();
  }

  /** Player `id` left the room. */
  private dropPlayer(state: PartyRoomState, id: string, at: number): void {
    if (!state.players.some((p) => p.id === id)) return;
    const without = removePlayer(state, id, at);
    if (this.isHost(state.roomId)) this.publishPartyState(without);
    else {
      this.currentRoomState = without;
      this.notifyListeners();
    }
  }

  /** This device has just come, and the first host it met may not be the one of the others. */
  private isUnsettled(roomId: string): boolean {
    const state = this.currentRoomState;
    if (state?.roomId !== roomId || state.hostId === this.getMyPlayerId()) return false;
    return this.watch.isProvisional(Date.now());
  }

  /** The kept games of the room seal for, and believe, only the devices known by these keys. */
  private shareKeys(roomId: string): void {
    // While it is not clear whom this device follows, it seals nothing for anybody.
    setKnownKeys(roomId, this.isUnsettled(roomId) ? {} : partyDeviceKeys.all(roomId));
  }

  /**
   * Devices that claim to be a player this device knows by another key, for its user to decide:
   * on the host any player, on a guest the host.
   */
  public unknownDevices(roomId: string): UnknownDevice[] {
    const { hostId, players = [] } = this.lastStateOf(roomId) ?? {};
    const myId = this.getMyPlayerId();
    return Object.entries(partyDeviceKeys.rivals(roomId))
      .filter(([id]) => id !== myId && (hostId === myId || hostId === id))
      .map(([id, key]) => {
        // A Stammtisch member who is not in the roster is not let in before the answer.
        const name = players.find((p) => p.id === id)?.name ?? this.claims.get(id)?.name ?? id;
        return { id, name, key };
      });
  }

  /** The user's answer to `unknownDevices`: this device is the player from now on, or never. */
  public decideDevice(roomId: string, { id, key }: UnknownDevice, isPlayer: boolean): void {
    const claim = this.claims.get(id);
    // It was here all the time: without this the host would count as gone until the next ping.
    if (isPlayer && claim && id === this.currentRoomState?.hostId)
      this.watch.heardHosting(id, claim.at, claim.page);
    if (isPlayer) partyDeviceKeys.trust(roomId, id, key);
    else partyDeviceKeys.refuse(roomId, id, key);
    this.shareKeys(roomId);
    this.notifyListeners();
  }

  /** Names of players whose app is too old for this room; this device does not hear them. */
  public outdatedApps(roomId: string): string[] {
    if (this.currentRoomId !== roomId && this.currentRoomState?.roomId !== roomId) return [];
    const since = Date.now() - OLD_APP_GONE_MS;
    return [...this.oldApps]
      .filter(([id, { at }]) => at > since && !this.wire?.hasSigned(id))
      .map(([, { name }]) => name);
  }

  /** A second device that has been saying for a while that it hosts: shown until the user decides. */
  public contestedHost(roomId: string): RivalHost | null {
    const state = this.currentRoomState;
    return state?.roomId === roomId ? this.watch.rivalToShow(state, Date.now()) : null;
  }

  /** The hosts to choose from for a user who has just come; nothing is preselected. */
  public hostChoice(roomId: string): UnknownDevice[] {
    const state = this.currentRoomState;
    if (state?.roomId !== roomId) return [];
    const now = Date.now();
    const names = new Map(state.players.map((p) => [p.id, p.name]));
    for (const { id, name } of this.watch.rivals(state, now)) names.set(id, name);
    return this.watch.choice(state, now).map((id) => ({
      id,
      name: names.get(id) ?? id,
      key: partyDeviceKeys.keyOf(roomId, id) ?? '',
    }));
  }

  /** The user's answer to `contestedHost` and `hostChoice`: follow that device, or not. */
  public decideHost(roomId: string, id: string, follow: boolean): void {
    const claimed = follow ? this.watch.follow(id) : null;
    if (!follow) this.watch.dismiss(id);
    if (claimed) this.followState(claimed, roomId);
    this.shareKeys(roomId);
    this.notifyListeners();
  }

  /** What others see for this device when they have to decide about it. */
  public async ownDeviceCode(roomId: string): Promise<string | null> {
    const myId = this.getMyPlayerId();
    const key = await devicePublicKey(myId);
    return key ? deviceCode(roomId, myId, key) : null;
  }

  /** The room as last seen; on a reloaded game page it is only in storage. */
  public lastStateOf(roomId: string): PartyRoomState | null {
    if (this.currentRoomState?.roomId === roomId) return this.currentRoomState;
    const key = `${STORAGE_PREFIXES.PARTY_STATE}${roomId}`;
    const stored = storage.getJson<PartyRoomState | null>(key, null);
    return Array.isArray(stored?.players) ? stored : null;
  }

  /**
   * Whether `state` is the open room, or was stored by this tab before a reload. The store outlives
   * the tab, a player id does not (unless a Stammtisch kept it).
   */
  private isOfThisSession(state: PartyRoomState | null): boolean {
    if (!state || state === this.currentRoomState) return state !== null;
    return state.players.some((p) => p.id === this.getMyPlayerId());
  }

  /** A room state signed by the page `from`; `null` where nothing can be proven (no WebCrypto). */
  private handleIncomingState(
    incoming: PartyRoomState,
    roomId: string,
    from: Speaker | null,
    isRepeat: boolean,
  ): void {
    if (!isRoomState(incoming)) return;
    const room = this.currentRoomState?.roomId === roomId ? this.currentRoomState : null;
    if (from === null) {
      const [known, next] = [room?.hostEpoch ?? 0, incoming.hostEpoch ?? 0];
      const counts = !room?.hostId || next > known || incoming.hostId === room.hostId;
      if (counts && next >= known) this.followState(incoming, roomId);
      return;
    }
    const isOwnPage = from.by === this.getMyPlayerId();
    if (isOwnPage && room && this.isHost(roomId)) {
      // Another page of this device hosts, too: the newer state counts, also a handover.
      if (compareOwnStates(room, incoming) < 0) this.followState(incoming, roomId, isOwnPage);
    } else if (this.watch.judge(room, incoming, from, Date.now(), isRepeat) === 'apply') {
      this.followState(incoming, roomId, isOwnPage);
    }
  }

  /** The room is as `incoming` says. What another page of this device says about it is complete. */
  private followState(incoming: PartyRoomState, roomId: string, isOwnPage = false): void {
    const before = this.currentRoomState?.roomId === roomId ? this.currentRoomState : null;
    const now = Date.now();
    const myId = this.getMyPlayerId();
    if (before?.hostId !== incoming.hostId) this.watch.hostChanged(before, incoming, now);
    // Settled then, unless a second host was heard.
    if (this.watch.isProvisional(now))
      setTimeout(
        () => this.currentRoomState?.roomId === roomId && this.settle(roomId),
        PROVISIONAL_MS,
      );
    if (incoming.stammtisch) this.wantedName = null;
    const next = isOwnPage ? incoming : adoptState(before, incoming, myId);
    this.currentRoomState = next;
    if (next.hostId === myId && before?.hostId !== myId) {
      this.startHosting(withoutFutureTimes(next, now));
      return;
    }
    // Another device hosts: this one no longer does.
    if (next.hostId !== myId)
      sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`);
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, next);
    this.notifyListeners();
  }

  /** Everything that only time changes: who hosts, who is here, and that this device is. */
  private tick(roomId: string): void {
    this.speak();
    this.checkClaims(roomId);
    this.checkHostTakeover(roomId);
    this.checkHostLoss(roomId);
    this.checkPresence();
    this.settle(roomId);
  }

  /** The first host a newcomer met may count by now. */
  private settle(roomId: string): void {
    this.shareKeys(roomId);
    this.shareRoomRole();
  }

  /** Follows a device that said it hosts, once this device has reason to believe it. */
  private checkClaims(roomId: string): void {
    const state = this.currentRoomState;
    if (state?.roomId !== roomId || !state.hostId) return;
    const claimed = this.watch.due(state, Date.now());
    if (claimed) this.followState(claimed, roomId);
  }

  /** As the backup the host named: takes over by itself when the host is gone. */
  private checkHostTakeover(roomId: string): void {
    const state = this.currentRoomState;
    if (state?.roomId !== roomId || !this.speaker) return;
    if (this.watch.mustTakeOver(state, Date.now())) this.becomeHost(state);
  }

  /**
   * Announces (or withdraws, with `null`) that this device could host: the join data of its
   * host-app listener. Sent with the next presence ping.
   */
  /** `library`: whether that listener belongs to a companion server; unchanged when left out. */
  public setHostJoin(join: string | null, library = this.hostLibrary): void {
    this.hostJoin = join && isHostJoin(join) ? join : null;
    this.hostLibrary = this.hostJoin !== null && library;
  }

  /**
   * The host hands the room to `targetId` (ADR-0015): everyone, this device included, learns the
   * new host from the published state. A running game with secrets goes first, because the new
   * host drops its direct connection to this device as soon as it hears that it hosts. False if
   * this device is not the host or the target cannot take the room.
   */
  public handOverHost(roomId: string, targetId: string): boolean {
    const state = this.currentRoomState;
    if (!state || state.roomId !== roomId || !this.isHost(roomId)) return false;
    if (!handOverHost(state, this.getMyPlayerId(), targetId, Date.now())) return false;
    if (state.status === 'in_game') this.chooseStandby(roomId, targetId);
    const gameSent = roomPeersIdle(roomId);
    if (!gameSent) return this.finishHandover(roomId, targetId);
    const late = new Promise((resolve) => setTimeout(resolve, HANDOVER_WAIT_MS));
    // Also when sending failed: the new host can still ask this device for the game.
    const finish = () => void this.finishHandover(roomId, targetId);
    void Promise.race([gameSent, late]).then(finish, finish);
    return true;
  }

  private finishHandover(roomId: string, targetId: string): boolean {
    const state = this.currentRoomState;
    if (!state || state.roomId !== roomId || !this.isHost(roomId)) return false;
    const now = Date.now();
    const next = handOverHost(state, this.getMyPlayerId(), targetId, now);
    if (!next) return false;
    // The new host may still ask this device for the game.
    partyStandby.handTo(roomId, targetId);
    this.watch.hostChanged(state, next, now);
    sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`);
    this.currentRoomState = next;
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, next);
    this.subscribeToParty(roomId);
    this.wire?.publish(next);
    this.speak();
    this.notifyListeners();
    return true;
  }

  /** The room is `state` now. Only the host tells the others. */
  public publishPartyState(state: PartyRoomState): void {
    const isHost = this.isHost(state.roomId);
    // The host owns seat numbers: every state it sends carries a slot for each player.
    const before = this.currentRoomState?.roomId === state.roomId ? this.currentRoomState : null;
    // What this device says as the host again and again is one row of states, each newer.
    const isChange = isHost && before?.hostId === state.hostId && before !== state;
    const updatedAt = isChange ? nextUpdate(before, Date.now()) : state.updatedAt;
    const published = isHost ? this.asHostStates({ ...state, updatedAt }) : state;
    if (before) this.currentRoomState = published;
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${published.roomId}`, published);
    this.subscribeToParty(published.roomId);
    if (isHost) this.wire?.publish(published);
    this.notifyListeners();
  }

  /** The signed state also says whether its host uses a room listener (`rankHosts`). */
  private asHostStates(state: PartyRoomState): PartyRoomState {
    const hostJoin = this.hostJoin ?? undefined;
    const hostLibrary = this.hostLibrary || undefined;
    const players = assignSlots(state.players).map((p) =>
      p.id === state.hostId && (p.hostJoin !== hostJoin || p.hostLibrary !== hostLibrary)
        ? { ...p, hostJoin, hostLibrary }
        : p,
    );
    return { ...state, players };
  }

  private startPresenceHeartbeat(roomId: string, player: PartyPlayer): void {
    this.subscribeToParty(roomId);
    this.speaker = { roomId, player };
    void devicePublicKey(player.id).then((key) => {
      if (!key || this.speaker?.player.id !== player.id) return;
      this.sealKey = { id: player.id, key };
      this.noteOwnKey(roomId, key);
    });
    this.tick(roomId);
  }

  /** Says that this device is here, as whom, and which host it follows. */
  private speak(): void {
    if (!this.speaker) return;
    const { roomId, player } = this.speaker;
    const now = Date.now();
    const state = this.currentRoomState?.roomId === roomId ? this.currentRoomState : null;
    const aliveAt = this.watch.spoke(state, now);
    sessionStorageSafe.set(`${STORAGE_PREFIXES.PARTY_ALIVE_AT}${roomId}`, String(aliveAt));
    this.wire?.publish(this.pingOf(roomId, player));
  }

  private pingOf(roomId: string, player: PartyPlayer): PartyPresenceMessage {
    const state = this.currentRoomState;
    return {
      type: 'PARTY_PRESENCE',
      roomId,
      player: {
        ...player,
        hostJoin: this.hostJoin ?? undefined,
        hostLibrary: this.hostLibrary || undefined,
      },
      host: state ? termOf(state) : { id: '', epoch: 0 },
      stammtisch: this.wantedName ?? undefined,
    };
  }

  /** The `hostJoin` of each presence ping received from the current host. */
  private onHostPing(callback: (hostJoin: string | undefined) => void): () => void {
    this.hostPingListeners.add(callback);
    return () => {
      this.hostPingListeners.delete(callback);
    };
  }

  public onPartyUpdate(callback: (state: PartyRoomState) => void): () => void {
    this.updateListeners.push(callback);
    if (this.currentRoomState) {
      callback(this.currentRoomState);
    }
    return () => {
      this.updateListeners = this.updateListeners.filter((cb) => cb !== callback);
    };
  }

  private notifyListeners(): void {
    const state = this.currentRoomState;
    if (state && endsKeptGame(this.gameSeen, state)) {
      // A launch or a return to the lobby: the previous game's kept state ends.
      releaseRoomPeers(state.roomId);
    }
    if (state) this.gameSeen = { roomId: state.roomId, statusAt: state.statusAt };
    // Another device hosts now: this one drops the secrets it kept for a reload.
    if (state?.hostId && state.hostId !== this.getMyPlayerId()) forgetSealedGame(state.roomId);
    // Kept games follow the room's host and mirror themselves to its standby host (ADR-0015).
    this.shareRoomRole();
    if (this.currentRoomState) {
      this.updateListeners.forEach((cb) => cb(this.currentRoomState!));
    }
  }

  private shareRoomRole(): void {
    const state = this.currentRoomState;
    if (!state?.hostId) return;
    // Not settled yet: the games follow nobody and send no moves.
    const nobody = { hostId: '', hostBefore: null, standbyId: null };
    // Asked in any case: it notes who hosts, and a next host takes the game from that device.
    const role = partyStandby.roleFor(state, this.getMyPlayerId());
    setRoomRole(state.roomId, this.isUnsettled(state.roomId) ? nobody : role);
  }

  /**
   * The host chooses the one device that gets a copy of a running game with secrets and takes the
   * room if this device is lost, or none (`null`). The choice is made here only: no message from
   * another device can change who gets the copy (ADR-0015).
   */
  public chooseStandby(roomId: string, playerId: string | null): boolean {
    const state = this.currentRoomState;
    if (state?.roomId !== roomId || state.hostId !== this.getMyPlayerId()) return false;
    const standby = partyStandby.choose(state, playerId, Date.now());
    this.publishPartyState({ ...state, standby, updatedAt: Date.now() });
    return true;
  }

  /**
   * A key announced for this device's own player. A second one (another device, or this one after it
   * lost its key) makes the others refuse this device's mirror, so its player has to know.
   */
  private noteOwnKey(roomId: string, key: unknown): void {
    const myId = this.getMyPlayerId();
    // This device's own key comes first, also when a foreign ping arrives before the first own one.
    if (this.sealKey?.id === myId)
      partyDeviceKeys.learn(roomId, myId, this.sealKey.key, { lasting: false });
    const before = partyStandby.status(roomId, myId);
    partyDeviceKeys.learn(roomId, myId, key, { lasting: false });
    if (before !== partyStandby.status(roomId, myId)) this.notifyListeners();
  }

  /** Whether this device could give `playerId` a copy of the game, and if not, why. */
  public standbyStatus(
    roomId: string,
    playerId: string,
  ): StandbyStatus | 'hostNoKey' | 'hostDisputed' {
    if (!isSealingSupported()) return 'hostNoKey';
    if (partyStandby.status(roomId, this.getMyPlayerId()) === 'disputed') return 'hostDisputed';
    return partyStandby.status(roomId, playerId);
  }

  /** Whether this device became host of a running game it does not run yet (`gameArrived`). */
  public inheritsGame(roomId: string): boolean {
    return this.inheritedState(roomId) !== null;
  }

  /** The room with an inherited game; after a reload of the game page it is only in storage. */
  private inheritedState(roomId: string): PartyRoomState | null {
    const state = this.lastStateOf(roomId);
    const mine = state?.hostId === this.getMyPlayerId();
    return mine && partyStandby.inheritsGame(state) ? state : null;
  }

  /**
   * A reloaded game page that still waits for an inherited game: without the room state nobody
   * would tell the game that this device hosts it, and it would refuse the old host's copy.
   */
  public resumeInheritedGame(roomId: string): void {
    if (this.currentRoomState?.roomId === roomId) return;
    const state = this.inheritedState(roomId);
    if (!state) return;
    // The page has just made its peer for this very game: not a game change that ends it.
    this.gameSeen = { roomId, statusAt: state.statusAt };
    this.currentRoomState = state;
    this.notifyListeners();
  }

  public gameArrived(roomId: string): void {
    partyStandby.gameArrived(roomId);
  }

  /** The host takes a player out of the room (e.g. a phone that went away). */
  public removeFromParty(roomId: string, playerId: string): PartyRoomState | null {
    const state = this.currentRoomState;
    if (state?.roomId !== roomId || !this.isHost(roomId)) return null;
    if (playerId === this.getMyPlayerId()) return null;
    // A removed standby host is not one any more, also if it joins again.
    if (partyStandby.chosen(roomId) === playerId) this.chooseStandby(roomId, null);
    partyDeviceKeys.forgetPlayer(roomId, playerId);
    this.shareKeys(roomId);
    const updated = removePlayer(this.currentRoomState ?? state, playerId, Date.now());
    this.publishPartyState(updated);
    return updated;
  }

  /**
   * Before this device follows an invite with `key` to another room that has the code of its own
   * one: up to #1284 a friend's code typed as the own one was kept. Gives up the own room and its
   * code, else this device would go on as a second host in the friend's room. Without a farewell:
   * it would be sent with the friend's key by then.
   */
  public makeWayFor(roomId: string, key: string): void {
    if (!this.isHost(roomId) || getRoomKey(roomId) === key) return;
    this.speaker = null;
    this.leaveParty(roomId);
    closePartyQrLinks();
    closePartyDirectLinks();
    if (storage.get(STORAGE_KEYS.HOST_ROOM_CODE) === roomId)
      storage.remove(STORAGE_KEYS.HOST_ROOM_CODE);
  }

  /** This device leaves: the others drop it from their roster, and the room is forgotten here. */
  public leaveParty(roomId: string): void {
    forgetSealedGame(roomId);
    const current = this.currentRoomState?.roomId === roomId ? this.currentRoomState : null;
    const { sync, wire } = this;
    if (current && this.speaker?.roomId === roomId) {
      const { player } = this.speaker;
      const leaving = Date.now();
      if (this.isHost(roomId)) wire?.publish(removePlayer(current, player.id, leaving));
      wire?.publish({ ...this.pingOf(roomId, player), leaving });
    }
    this.speaker = null;
    this.currentRoomState = null;
    this.currentRoomId = null;
    this.sync = null;
    this.wire = null;
    this.syncChannelId = null;
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
    this.stopLinkWatch?.();
    this.stopLinkWatch = null;
    this.directHandover?.stop();
    this.directHandover = null;
    this.hostLoss?.watch.stop();
    this.hostLoss = null;
    // The farewell has to be signed first; it may travel over a direct connection.
    const late = new Promise((resolve) => setTimeout(resolve, FAREWELL_WAIT_MS));
    void Promise.race([wire?.idle(), late]).then(() => {
      wire?.stop();
      sync?.stop();
      // Not those of a room opened in the meantime.
      if (this.sync) return;
      closePartyQrLinks();
      closePartyDirectLinks();
    });
    // Also drops a mirror this device held as standby host.
    releaseRoomPeers(roomId);
    forgetRoomRole(roomId);
    partyStandby.forget(roomId);
    storage.remove(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`);
    sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`);
    sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_ALIVE_AT}${roomId}`);
  }
}

export const universalPartyManager = new UniversalPartyManager();
