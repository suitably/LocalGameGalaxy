/**
 * Pure roster decisions of a live Melodiq session [ID: LOGIC-MELODIQ-ROSTER-RECONCILE]
 *
 * Who counts as the same person, how a phone player is built and what changes when the host
 * list, a peer or a phone command arrives. The hooks (`useSessionOverrideSync`,
 * `usePeerRosterSync`, `usePeerSessionMessages`) keep only the wiring. No React, no runtime class.
 * Quirks that are still kept are marked `Known quirk (C4)`.
 */
import type { MelodiqParticipant } from '../../types';
import { collectSessionKeys, isWantedByHost, type PlayerConfig } from './sessionRoster';
import { RUNTIME_SINGER_VOLUME } from '../../logic/singerDefaults';

/** What the rules need to know about a running player (`PlayerRuntime` fits structurally). */
export interface RosterPlayer {
  config: PlayerConfig;
  remotePeerId?: string;
  /** Set once a WebRTC manager is attached. */
  webRtcManager?: object;
}

/** A connected phone (`MicRemotePeer` fits structurally). */
export interface RosterPeer {
  peerId: string;
  deviceId?: string;
  name?: string;
  hue?: number;
}

/** Defaults every phone player starts with, whichever path created it. */
const REMOTE_PLAYER_DEFAULTS = {
  volume: RUNTIME_SINGER_VOLUME,
  muted: false,
  latency: 0,
  isRemote: true,
  hidePitch: false,
} as const;

const randomHue = (random: () => number) => Math.floor(random() * 360);

/** The part of a phone config that differs between the creation paths. */
export interface RemoteConfigSource {
  id: string;
  name: string;
  hue: number;
  deviceId: string;
}

export function createRemoteConfig(src: RemoteConfigSource): PlayerConfig {
  return { ...src, ...REMOTE_PLAYER_DEFAULTS };
}

/** Peer a host-list entry belongs to (device id or peer id of the entry). */
export function findPeerForListEntry<P extends RosterPeer>(
  p: MelodiqParticipant,
  peers: P[],
): P | undefined {
  return peers.find(
    (ap) => ap.deviceId === p.deviceId || ap.peerId === p.deviceId || ap.peerId === p.profileId,
  );
}

/** Phone player for a host-list entry (`useSessionOverrideSync`); the id is the entry's profile id. */
export function remoteConfigFromListEntry(
  p: MelodiqParticipant,
  peer: RosterPeer | undefined,
  random: () => number = Math.random,
): PlayerConfig {
  const profileId = p.profileId || p.deviceId;
  return createRemoteConfig({
    id: profileId,
    name: p.name || peer?.name || 'Phone User',
    hue: p.hue || peer?.hue || randomHue(random),
    deviceId: p.deviceId || profileId,
  });
}

/**
 * Phone player for a peer the host wants (`usePeerRosterSync`). The id is the phone's device id
 * (stable across reconnects; same id the host list, the queue and the last singers use), else the
 * peer id for a phone without one.
 */
export function remoteConfigFromPeer(
  peer: RosterPeer & { name: string },
  random: () => number = Math.random,
): PlayerConfig {
  return createRemoteConfig({
    id: peer.deviceId ?? peer.peerId,
    name: peer.name,
    hue: peer.hue || randomHue(random),
    deviceId: peer.deviceId || peer.peerId,
  });
}

// --- same-person rules (kept apart: each caller knows different ids) ---

/** Host-list entry (B, add step): is this entry already playing? */
export function listEntryMatchesPlayer(p: MelodiqParticipant, e: RosterPlayer): boolean {
  const profileId = p.profileId || p.deviceId;
  return Boolean(
    e.config.id === profileId ||
    (p.deviceId && (e.config.deviceId === p.deviceId || e.remotePeerId === p.deviceId)),
  );
}

/**
 * Host-list entry (B, mute/volume step): the entry that drives this player.
 * Known quirk (C4): an empty entry `deviceId` equals an empty `config.deviceId`, so it also
 * matches an unrelated player without a device id (the add rule above guards with `p.deviceId &&`).
 */
export function listEntryDrivesPlayer(p: MelodiqParticipant, e: RosterPlayer): boolean {
  return Boolean(
    p.profileId === e.config.id ||
    p.deviceId === e.config.deviceId ||
    (e.remotePeerId && p.deviceId === e.remotePeerId),
  );
}

/**
 * Connected peer (C): the player of this phone. Known quirk (C4): unlike B and D it also
 * compares `config.id` with the peer id, and a peer without device id only matches by peer id.
 */
export function peerMatchesPlayer(peer: RosterPeer, p: RosterPlayer): boolean {
  return Boolean(
    (peer.deviceId && p.config.deviceId === peer.deviceId) ||
    p.config.deviceId === peer.peerId ||
    p.config.id === peer.peerId,
  );
}

/** Command sender (D): `id` is the peer id or the device id. Does not look at `config.id`. */
export function senderMatchesPlayer(id: string, p: RosterPlayer): boolean {
  return p.remotePeerId === id || p.config.deviceId === id;
}

// --- B: host list changes ---

/** Ids under which the current remote players are known. */
export function knownRemoteIds(players: RosterPlayer[]): Set<string> {
  const ids = new Set<string>();
  for (const p of players) {
    if (!p.config.isRemote) continue;
    if (p.config.id) ids.add(p.config.id);
    if (p.config.deviceId) ids.add(p.config.deviceId);
    if (p.remotePeerId) ids.add(p.remotePeerId);
  }
  return ids;
}

export interface HostListSplit {
  isRemote: (p: MelodiqParticipant) => boolean;
  desiredLocalIds: Set<string>;
  desiredRemoteKeys: Set<string>;
}

/** Splits the host list into local singers and phones; a phone is flagged, connected or already playing. */
export function splitHostList(
  list: MelodiqParticipant[],
  peers: RosterPeer[],
  players: RosterPlayer[],
): HostListSplit {
  const peerDeviceIds = new Set(peers.map((p) => p.deviceId).filter(Boolean));
  const peerIds = new Set(peers.map((p) => p.peerId));
  const existingRemoteIds = knownRemoteIds(players);
  const isKnownRemote = (id: string) =>
    peerDeviceIds.has(id) || peerIds.has(id) || existingRemoteIds.has(id);
  const isRemote = (p: MelodiqParticipant) =>
    Boolean(p.isRemote) || isKnownRemote(p.profileId || p.deviceId) || isKnownRemote(p.deviceId);

  const desiredLocalIds = new Set<string>();
  const desiredRemoteKeys = new Set<string>();
  for (const p of list) {
    if (isRemote(p)) {
      if (p.deviceId) desiredRemoteKeys.add(p.deviceId);
      if (p.profileId) desiredRemoteKeys.add(p.profileId);
    } else {
      desiredLocalIds.add(p.profileId || p.deviceId);
    }
  }
  return { isRemote, desiredLocalIds, desiredRemoteKeys };
}

/** B: a player stays while its id, device id or peer id is on the host list. */
export function isPlayerListed(
  e: RosterPlayer,
  {
    desiredLocalIds,
    desiredRemoteKeys,
  }: Pick<HostListSplit, 'desiredLocalIds' | 'desiredRemoteKeys'>,
): boolean {
  const isListed = (id: string | undefined) =>
    Boolean(id) && (desiredLocalIds.has(id as string) || desiredRemoteKeys.has(id as string));
  return (
    isListed(e.config.id) ||
    isListed(e.config.deviceId) ||
    Boolean(e.remotePeerId && desiredRemoteKeys.has(e.remotePeerId))
  );
}

/**
 * The one hidePitch rule: a phone the host does not want is hidden, and so is a phone that chose
 * "watch only" (its own choice, `PlayerConfig.watchOnly`) until it picks a part itself.
 */
export function hidePitchFor(wanted: boolean, watchOnly: boolean | undefined): boolean {
  return !wanted || Boolean(watchOnly);
}

/**
 * B: the hidePitch a listed phone should have (listed = wanted), or null when it already has it.
 * A phone that chose watch-only stays hidden when the host adds it.
 */
export function listedRemoteHidePitch(config: PlayerConfig): boolean | null {
  if (!config.isRemote) return null;
  const hide = hidePitchFor(true, config.watchOnly);
  return Boolean(config.hidePitch) === hide ? null : hide;
}

/** B: mute/volume the host list sets, only the fields that differ. */
export function listEntryConfigPatch(
  config: PlayerConfig,
  match: MelodiqParticipant | undefined,
): Pick<PlayerConfig, 'muted' | 'volume'> {
  const patch: Pick<PlayerConfig, 'muted' | 'volume'> = {};
  if (match?.muted !== undefined && config.muted !== match.muted) patch.muted = match.muted;
  if (match?.volume !== undefined && config.volume !== match.volume) patch.volume = match.volume;
  return patch;
}

// --- C: peer changes ---

export interface PeerRefresh {
  changed: boolean;
  patch: Partial<Pick<PlayerConfig, 'hidePitch' | 'name' | 'hue'>>;
}

/**
 * C: what a peer changes on its player: hidePitch = `hidePitchFor(wanted, watchOnly)`, name and
 * hue from the phone (a rename on the phone keeps overwriting the name from the host list).
 * Known quirk (C4): a peer without hue never matches the player's hue, so name/hue count as
 * changed on every run (name rewritten, hue kept).
 */
export function peerRefreshPatch(
  config: PlayerConfig,
  peer: RosterPeer & { name: string },
  wanted: boolean,
): PeerRefresh {
  const patch: PeerRefresh['patch'] = {};
  let changed = false;
  const hide = hidePitchFor(wanted, config.watchOnly);
  if (config.hidePitch !== hide) {
    patch.hidePitch = hide;
    changed = true;
  }
  if (config.name !== peer.name || config.hue !== peer.hue) {
    patch.name = peer.name;
    if (peer.hue !== undefined) patch.hue = peer.hue;
    changed = true;
  }
  return { changed, patch };
}

/** C: attach also after a reconnect: the phone comes back under a new peer id. */
export function needsPeerAttach(p: RosterPlayer, peer: RosterPeer): boolean {
  return !p.webRtcManager || p.remotePeerId !== peer.peerId;
}

/**
 * C: a remote guest whose phone is gone leaves with it: remote, no connected peer, `id === deviceId`
 * (a guest, not a profile singer) and not named by the host list. A phone the host listed stays
 * (so it can reconnect), also when its id equals its device id. A null/undefined host list names
 * nobody: every guest of a phone leaves.
 */
export function isDisconnectedGuest(
  p: RosterPlayer,
  connectedPeerIds: Set<string>,
  list?: MelodiqParticipant[] | null,
): boolean {
  const gone =
    Boolean(p.config.isRemote) && (!p.remotePeerId || !connectedPeerIds.has(p.remotePeerId));
  if (!gone || p.config.id !== p.config.deviceId) return false;
  const keys = list ? collectSessionKeys(list) : new Set<string>();
  const listed = [p.config.id, p.config.deviceId, p.remotePeerId].some(
    (id) => Boolean(id) && keys.has(id as string),
  );
  return !listed;
}

// --- D: phone commands ---

/** The part of a phone config a command changes. */
export type PhoneVisibility = Pick<PlayerConfig, 'hidePitch' | 'watchOnly'>;

/**
 * D `track.select`: the phone picked a part, so it no longer only watches (watch-only cleared). A
 * hidden phone the host list allows shows its pitch; an unlisted one stays hidden until the host
 * list names it. Null when nothing changes.
 */
export function trackSelectChange(
  config: PlayerConfig,
  list: MelodiqParticipant[] | null | undefined,
  senderId: string,
): PhoneVisibility | null {
  const wanted = isWantedByHost(list, [config.deviceId, config.id, senderId]);
  const hidePitch = Boolean(config.hidePitch) && !wanted;
  if (!config.watchOnly && Boolean(config.hidePitch) === hidePitch) return null;
  return { hidePitch, watchOnly: false };
}

/**
 * D `session.join_mode`: spectator sets watch-only, singer clears it; hidePitch follows
 * `hidePitchFor`. Null when nothing changes.
 */
export function joinModeChange(
  config: PlayerConfig,
  list: MelodiqParticipant[] | null | undefined,
  senderId: string,
  isSpectator: boolean,
): PhoneVisibility | null {
  const wanted = isWantedByHost(list, [config.deviceId, config.id, senderId]);
  const hidePitch = hidePitchFor(wanted, isSpectator);
  if (Boolean(config.watchOnly) === isSpectator && Boolean(config.hidePitch) === hidePitch) {
    return null;
  }
  return { hidePitch, watchOnly: isSpectator };
}
