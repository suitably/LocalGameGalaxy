import { partyLobbyLink } from './partyLobbyLink';
import { closePartyQrLinks } from './partyQrLinks';
import { closePartyDirectLinks, resumePartyDirectLinks } from './partyDirectLinks';
import { watchPartyDirectHandover } from './partyDirectHandover';
import { createPartyHostLossWatch, type PartyHostLossWatch } from './partyHostLoss';
import { BASE36_ALPHABET, CODE_ALPHABET, randomString } from '../../../lib/secureRandom';
import { storage, sessionStorageSafe, STORAGE_KEYS, STORAGE_PREFIXES } from '../../../lib/storage';
import { MultiChannelSyncCoordinator, ensureRoomKey } from '../../sync';
import {
  canContinueRoomGame,
  forgetRoomRole,
  releaseRoomPeers,
  roomPeersIdle,
  setKnownKeys,
  setRoomRole,
} from '../../room-game';
import { devicePublicKey, isSealingSupported } from '../../room-game/sealed';
import { handOverHost } from './hostHandover';
import { isHostJoin } from './hostJoin';
import { endsKeptGame, type SeenGame } from './lobbyReturn';
import { deviceCode } from './deviceCode';
import { partyDeviceKeys } from './partyDeviceKeys';
import { partyStandby, type StandbyStatus } from './partyStandby';
import { forgetSealedGame } from './sealedGameKeep';
import { addPresencePlayer, assignSlots, mergeIncomingState, removePlayer } from './partyRoster';
import {
  createdState,
  hearingSince,
  joinedState,
  AWAY_AFTER_MS,
  shouldTakeOverHost,
  takeOverHost,
} from './partySession';

export interface PartyPlayer {
  id: string;
  name: string;
  avatarColor: string;
  isHost: boolean;
  score: number;
  joinedAt: number;
  /** Last join or rename of this entry; the newer copy wins when rosters merge. */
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
}

/** `'all'`: every other player in the room may act for this player (`logic/partyHelp.ts`). */
export type PlayerHelpers = 'all';

export type { PartyGameType } from '../../../lib/catalog/partyTypes';
import type { PartyGameType } from '../../../lib/catalog/partyTypes';

export interface PartyRoomState {
  type?: undefined;
  roomId: string;
  hostId: string;
  /** Raised by each host takeover (`partySession.ts`); the higher epoch's host wins a merge. */
  hostEpoch?: number;
  status: 'lobby' | 'in_game';
  /** When the host last changed `status`/`activeGame`; the newer one wins a merge. */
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

interface PartyPresenceMessage {
  type: 'PARTY_PRESENCE';
  roomId: string;
  player: PartyPlayer;
  /** Public key of the sending device (`room-game/sealed/deviceSealKey.ts`). */
  sealKey?: string;
}

/** A device that claims to be player `id` with another key than the known one. */
export interface UnknownDevice {
  id: string;
  name: string;
  key: string;
}

export type PartySyncEnvelope = PartyPresenceMessage | PartyRoomState;

/** The first ping waits this long for the device's key. */
const KEY_WAIT_MS = 1000;
/** Longest wait of a handover for the running game to be sent to the new host. */
const HANDOVER_WAIT_MS = 1000;

class UniversalPartyManager {
  private currentRoomId: string | null = null;
  private currentRoomState: PartyRoomState | null = null;
  private updateListeners: ((state: PartyRoomState) => void)[] = [];
  private hostPingListeners = new Set<(hostJoin: string | undefined) => void>();
  private myPlayerId: string | null = null;
  private presenceInterval: ReturnType<typeof setInterval> | null = null;
  /** BroadcastChannel (other tabs) + MQTT (other devices) for the current room. */
  private sync: MultiChannelSyncCoordinator<PartySyncEnvelope> | null = null;
  /** This device's own listener join data while it could host (`setHostJoin`). */
  private hostJoin: string | null = null;
  /** This device's public key as its current player (`devicePublicKey`), once it is loaded. */
  private sealKey: { id: string; key: string } | null = null;
  /** Devices that are not let in as a Stammtisch member, by the id they claim, and their last ping. */
  private readonly claims = new Map<string, { name: string; at: number }>();
  private directHandover: { roomId: string; stop: () => void } | null = null;
  private hostLoss: { roomId: string; watch: PartyHostLossWatch } | null = null;
  private syncChannelId: string | null = null;
  /** Last presence ping per player, and since when this device listens (host takeover). */
  private lastSeen = new Map<string, number>();
  private listeningSince = 0;
  /** Since when this device hears the room without an outage, and when it last heard it. */
  private hearing = { since: 0, last: 0 };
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
    return this.hearing.since;
  }

  /** Whether a player was heard within `AWAY_AFTER_MS`; this device always counts as present. */
  public isPresent(playerId: string): boolean {
    if (playerId === this.getMyPlayerId()) return true;
    const seen = this.lastSeen.get(playerId);
    return seen !== undefined && Date.now() - seen < AWAY_AFTER_MS;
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
    return this.hostLastHeard(roomId, host) ?? (this.listeningSince || null);
  }

  /**
   * When the host `id` was last heard. While it is open whether an unknown device is the host, its
   * pings count: a Stammtisch host with a new key must not lose the room before the answer. Not for
   * other players: a stranger posing as an absent member would stop every takeover.
   */
  private hostLastHeard(roomId: string, id: string): number | undefined {
    const claim = partyDeviceKeys.rivalOf(roomId, id) && this.claims.get(id);
    return claim ? Math.max(claim.at, this.lastSeen.get(id) ?? 0) : this.lastSeen.get(id);
  }

  /** Marks the current room as a Stammtisch with this name (published to every member). */
  public markStammtisch(roomId: string, name: string): void {
    const state = this.currentRoomState;
    if (!state || state.roomId !== roomId || state.stammtisch === name) return;
    this.publishPartyState({ ...state, stammtisch: name, updatedAt: Date.now() });
  }

  /** Takes over hosting a Stammtisch from the lobby (any member may; the higher epoch wins). */
  public claimHost(roomId: string): void {
    const state = this.currentRoomState;
    const myId = this.getMyPlayerId();
    if (!state || state.roomId !== roomId || !state.stammtisch || state.hostId === myId) return;
    if (state.status !== 'lobby') return;
    sessionStorageSafe.set(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`, myId);
    this.publishPartyState(takeOverHost(state, myId, Date.now()));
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

    const previous =
      this.currentRoomState?.roomId === roomId
        ? this.currentRoomState
        : storage.getJson<PartyRoomState | null>(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, null);
    const { state, host: hostPlayer } = createdState(
      roomId,
      hostId,
      hostName,
      previous && Array.isArray(previous.players) ? previous : null,
      Date.now(),
    );

    this.currentRoomId = roomId;
    this.currentRoomState = state;
    this.publishPartyState(state);
    this.subscribeToParty(roomId);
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

    const known =
      this.currentRoomState?.roomId === normalizedRoomId
        ? this.currentRoomState
        : storage.getJson<PartyRoomState | null>(
            `${STORAGE_PREFIXES.PARTY_STATE}${normalizedRoomId}`,
            null,
          );
    const { state: updatedState, player: playerEntry } = joinedState(
      normalizedRoomId,
      { myId: pId, name: playerName, spectator, isRoomCreator, helpers },
      known,
      Date.now(),
    );

    this.currentRoomId = normalizedRoomId;
    this.currentRoomState = updatedState;
    this.publishPartyState(updatedState);
    this.subscribeToParty(normalizedRoomId);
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
    if (!this.currentRoomState || this.currentRoomState.roomId !== roomId) {
      return null;
    }

    const updatedState: PartyRoomState = {
      ...this.currentRoomState,
      status: 'in_game',
      statusAt: Date.now(),
      activeGame: gameType,
      gameId: gameId || null,
      tabletopGameId: gameType === 'tabletop' ? gameId || null : null,
      updatedAt: Date.now(),
    };

    this.currentRoomState = updatedState;
    this.publishPartyState(updatedState);
    return updatedState;
  }

  public returnToLobby(roomId: string): PartyRoomState | null {
    if (!this.currentRoomState || this.currentRoomState.roomId !== roomId) {
      return null;
    }

    const updatedState: PartyRoomState = {
      ...this.currentRoomState,
      status: 'lobby',
      statusAt: Date.now(),
      activeGame: null,
      gameId: null,
      updatedAt: Date.now(),
    };

    this.currentRoomState = updatedState;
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
      setHostJoin: (join) => this.setHostJoin(join),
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
    if (this.presenceInterval) return;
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
    if (this.sync && this.syncChannelId === channelId) return;
    this.sync?.stop();
    this.syncChannelId = channelId;
    this.lastSeen.clear();
    this.listeningSince = Date.now();
    this.hearing = { since: this.listeningSince, last: this.listeningSince };
    this.sync = new MultiChannelSyncCoordinator<PartySyncEnvelope>({
      channelId,
      broadcastPrefix: 'galaxy',
      mailbox: partyLobbyLink,
      onMessage: (incoming) => this.handleEnvelope(incoming, roomId),
    });
    this.sync.start();
  }

  private handleEnvelope(incoming: PartySyncEnvelope, roomId: string): void {
    if (!incoming || incoming.roomId !== roomId) return;

    if (incoming.type === 'PARTY_PRESENCE') {
      // Own pings come back over BroadcastChannel; only other players' pings matter.
      if (!incoming.player) return;
      if (incoming.player.id === this.getMyPlayerId()) {
        this.noteOwnKey(roomId, incoming.sealKey);
        return;
      }
      if (partyDeviceKeys.learn(roomId, incoming.player.id, incoming.sealKey)) {
        this.shareKeys(roomId);
        this.notifyListeners();
      }
      if (this.isForeignMember(roomId, incoming)) {
        this.claims.set(incoming.player.id, { name: incoming.player.name, at: Date.now() });
        return;
      }
      const now = Date.now();
      this.hearing = { since: hearingSince(this.hearing.since, this.hearing.last, now), last: now };
      this.lastSeen.set(incoming.player.id, now);
      if (this.currentRoomState && this.currentRoomState.roomId === roomId) {
        if (incoming.player.id === this.currentRoomState.hostId) {
          this.hostPingListeners.forEach((cb) => cb(incoming.player.hostJoin));
        }
        const updated = addPresencePlayer(this.currentRoomState, incoming.player, Date.now());
        if (updated) {
          this.currentRoomState = updated;
          this.notifyListeners();
          if (this.isHost(roomId)) this.publishPartyState(updated);
        } else if (this.isHost(roomId)) {
          // Immediate answer from the host so a joining device gets the full list right away
          this.publishPartyState(this.currentRoomState);
        }
      }
      this.checkPresence();
      return;
    }

    if (!Array.isArray(incoming.players)) return;
    this.handleIncomingState(incoming, roomId);
  }

  /**
   * A ping for a Stammtisch member from a device that is not the known one: the member is not here
   * because of it. Elsewhere it counts, so a player whose device lost its key does not drop out.
   */
  private isForeignMember(roomId: string, { player, sealKey }: PartyPresenceMessage): boolean {
    const known = partyDeviceKeys.keyOf(roomId, player.id);
    const { stammtisch } = this.lastStateOf(roomId) ?? {};
    return Boolean(stammtisch) && known !== undefined && sealKey !== known;
  }

  /** The kept games of the room seal for, and believe, only the devices known by these keys. */
  private shareKeys(roomId: string): void {
    setKnownKeys(roomId, partyDeviceKeys.all(roomId));
  }

  /** A room game heard `key` for a player, e.g. before the player's first ping. */
  public learnDeviceKey(roomId: string, id: string, key: string): void {
    if (!this.lastStateOf(roomId)?.players.some((p) => p.id === id)) return;
    if (!partyDeviceKeys.learn(roomId, id, key)) return;
    this.shareKeys(roomId);
    this.notifyListeners();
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
    if (isPlayer && claim) this.lastSeen.set(id, claim.at);
    if (isPlayer) partyDeviceKeys.trust(roomId, id, key);
    else partyDeviceKeys.refuse(roomId, id, key);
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
  private lastStateOf(roomId: string): PartyRoomState | null {
    if (this.currentRoomState?.roomId === roomId) return this.currentRoomState;
    const key = `${STORAGE_PREFIXES.PARTY_STATE}${roomId}`;
    const stored = storage.getJson<PartyRoomState | null>(key, null);
    return Array.isArray(stored?.players) ? stored : null;
  }

  private handleIncomingState(incomingState: PartyRoomState, roomId: string): void {
    const myId = this.getMyPlayerId();
    const isRoomCreator = Boolean(
      sessionStorageSafe.get(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`),
    );

    const current = this.currentRoomState?.roomId === roomId ? this.currentRoomState : null;
    this.currentRoomState = mergeIncomingState(current, incomingState, {
      myId,
      isRoomCreator,
      now: Date.now(),
    });

    // Another device took over as host (higher epoch): this one no longer is.
    if (isRoomCreator && this.currentRoomState.hostId !== myId) {
      sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`);
    }
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, this.currentRoomState);
    this.notifyListeners();
  }

  /** Takes over as host when the host is gone and this device is next in seat order. */
  private checkHostTakeover(roomId: string): void {
    const state = this.currentRoomState;
    if (!state || state.roomId !== roomId) return;
    const myId = this.getMyPlayerId();
    // Silence during this device's own outage does not count against anyone.
    const seenAt = (id: string) => {
      const heard = id === state.hostId ? this.hostLastHeard(roomId, id) : this.lastSeen.get(id);
      return Math.max(heard ?? this.listeningSince, this.hearing.since);
    };
    if (!shouldTakeOverHost(state, myId, seenAt, Date.now())) return;
    sessionStorageSafe.set(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`, myId);
    this.publishPartyState(takeOverHost(state, myId, Date.now(), canContinueRoomGame(roomId)));
  }

  /**
   * Announces (or withdraws, with `null`) that this device could host: the join data of its
   * host-app listener. Sent with the next presence ping.
   */
  public setHostJoin(join: string | null): void {
    this.hostJoin = join && isHostJoin(join) ? join : null;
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
    const next = handOverHost(state, this.getMyPlayerId(), targetId, Date.now());
    if (!next) return false;
    // The new host may still ask this device for the game.
    partyStandby.handTo(roomId, targetId);
    sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`);
    this.currentRoomState = next;
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, next);
    this.subscribeToParty(roomId);
    this.sync?.publish(next);
    this.notifyListeners();
    return true;
  }

  public publishPartyState(state: PartyRoomState): void {
    // The host owns seat numbers: every state it sends carries a slot for each player.
    const published = this.isHost(state.roomId)
      ? { ...state, players: assignSlots(state.players) }
      : state;
    if (this.currentRoomState?.roomId === published.roomId) this.currentRoomState = published;
    storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}${published.roomId}`, published);
    this.subscribeToParty(published.roomId);
    this.sync?.publish(published);
    this.notifyListeners();
  }

  private startPresenceHeartbeat(roomId: string, player: PartyPlayer): void {
    if (this.presenceInterval) {
      clearInterval(this.presenceInterval);
    }

    const sendPing = () => {
      this.subscribeToParty(roomId);
      if (this.sealKey?.id === player.id) this.noteOwnKey(roomId, this.sealKey.key);
      const hostJoin = this.hostJoin ?? undefined;
      this.sync?.publish({
        type: 'PARTY_PRESENCE',
        roomId,
        player: { ...player, hostJoin },
        ...(this.sealKey?.id === player.id ? { sealKey: this.sealKey.key } : {}),
      });
      this.checkHostTakeover(roomId);
      this.checkHostLoss(roomId);
      this.checkPresence();
    };

    // Now and every 3 seconds, for snappy updates.
    this.subscribeToParty(roomId);
    const interval = setInterval(sendPing, 3000);
    this.presenceInterval = interval;
    if (this.sealKey?.id === player.id) {
      sendPing();
      return;
    }
    const keyLoaded = devicePublicKey(player.id).then((key) => {
      if (key) this.sealKey = { id: player.id, key };
    });
    // The first ping carries the key: the others keep the first one they hear for this id.
    const late = new Promise((resolve) => setTimeout(resolve, KEY_WAIT_MS));
    void Promise.race([keyLoaded, late]).then(() => {
      if (this.presenceInterval === interval) sendPing();
    });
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
    if (state?.hostId) setRoomRole(state.roomId, partyStandby.roleFor(state, this.getMyPlayerId()));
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
    if (this.currentRoomState?.roomId !== roomId || playerId === this.getMyPlayerId()) return null;
    // A removed standby host is not one any more, also if it joins again.
    if (partyStandby.chosen(roomId) === playerId) this.chooseStandby(roomId, null);
    partyDeviceKeys.forgetPlayer(roomId, playerId);
    this.shareKeys(roomId);
    const updated = removePlayer(this.currentRoomState, playerId, Date.now());
    this.publishPartyState(updated);
    return updated;
  }

  /** This device leaves: the others drop it from their roster, and the room is forgotten here. */
  public leaveParty(roomId: string): void {
    if (this.presenceInterval) {
      clearInterval(this.presenceInterval);
      this.presenceInterval = null;
    }
    forgetSealedGame(roomId);
    const current = this.currentRoomState?.roomId === roomId ? this.currentRoomState : null;
    // Forget the room first: the farewell publish then notifies no listener (which could leave again).
    this.currentRoomState = null;
    this.currentRoomId = null;
    if (current) this.publishPartyState(removePlayer(current, this.getMyPlayerId(), Date.now()));
    this.sync?.stop();
    this.sync = null;
    this.syncChannelId = null;
    // After the farewell above, which still travels over a direct connection.
    this.directHandover?.stop();
    this.directHandover = null;
    this.hostLoss?.watch.stop();
    this.hostLoss = null;
    closePartyQrLinks();
    closePartyDirectLinks();
    // Also drops a mirror this device held as standby host.
    releaseRoomPeers(roomId);
    forgetRoomRole(roomId);
    partyStandby.forget(roomId);
    storage.remove(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`);
    sessionStorageSafe.remove(`${STORAGE_PREFIXES.PARTY_HOST_ID}${roomId}`);
  }
}

export const universalPartyManager = new UniversalPartyManager();
