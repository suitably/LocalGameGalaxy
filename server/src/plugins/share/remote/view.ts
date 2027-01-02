import type { Song } from '../../../core/types';
import type { ShareSongMeta } from './songMeta';
import { formerIdsOf } from '../../melodiq/api';

/**
 * The pure part of "songs of my other devices": which songs are listed, and when a device is
 * asked again. No clock, network or file is read here.
 */

export interface RemoteSong {
  id: string;
  title: string;
  artist: string;
  meta: ShareSongMeta;
}

/** `unknown`: not asked yet. `away`: it does not answer, or no longer remembers this server. */
export type PeerState = 'unknown' | 'online' | 'away';
/** `not_paired`: the pairing for the encrypted connection is missing or not confirmed. */
export type AwayReason = 'unreachable' | 'revoked' | 'not_paired';

export interface PeerSongs {
  hostId: string;
  name: string;
  state: PeerState;
  songs: ReadonlyMap<string, RemoteSong>;
}

export interface VisibleSong {
  hostId: string;
  hostName: string;
  song: RemoteSong;
}

/**
 * The songs of the reachable devices that this server does not have itself: a song with the id
 * (or former id) of a local one is the local one. A song on two devices is listed once.
 */
export function visibleRemoteSongs(
  local: Pick<Song, 'id' | 'legacyId' | 'garbledId'>[],
  peers: Iterable<PeerSongs>,
): VisibleSong[] {
  const taken = new Set<string>();
  for (const song of local) {
    for (const id of [song.id, ...formerIdsOf(song)]) taken.add(id);
  }
  const visible: VisibleSong[] = [];
  for (const peer of peers) {
    if (peer.state !== 'online') continue;
    for (const song of peer.songs.values()) {
      if (taken.has(song.id)) continue;
      taken.add(song.id);
      visible.push({ hostId: peer.hostId, hostName: peer.name, song });
    }
  }
  return visible;
}

export interface PeerTimes {
  state: PeerState;
  reason: AwayReason | null;
  checkedAt: number;
  listedAt: number;
}

export interface Intervals {
  /** How often a device is asked whether it is still there. */
  pingMs: number;
  /** How often its whole list is read again. */
  listMs: number;
  /** A device that refused is asked rarely: each try counts against its limit of failures. */
  revokedMs: number;
}

/** What is due for a device: read its list, only ask whether it is there, or nothing. */
export function dueCheck(peer: PeerTimes, now: number, times: Intervals): 'list' | 'ping' | null {
  if (peer.state === 'unknown') return 'list';
  const since = now - peer.checkedAt;
  if (peer.state === 'away') {
    return since >= (peer.reason === 'revoked' ? times.revokedMs : times.pingMs) ? 'list' : null;
  }
  if (now - peer.listedAt >= times.listMs) return 'list';
  return since >= times.pingMs ? 'ping' : null;
}
