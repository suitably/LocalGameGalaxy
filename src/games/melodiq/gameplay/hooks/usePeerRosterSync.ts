/**
 * Keeps phone players in step with connected WebRTC peers [ID: HOOK-MELODIQ-PEER-ROSTER]
 *
 * Attaches peers to their players, adds new phone guests the host wants, refreshes name/hue
 * and drops guests whose phone disconnected.
 */
import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { PlayerRuntime } from './PlayerRuntime';
import type { MelodiqParticipant } from '../../types';
import type { MicRemotePeer, WebRTCMicManager } from '../../audio/WebRTCMicManager';
import { isWantedByHost } from '../logic/sessionRoster';
import {
  isDisconnectedGuest,
  needsPeerAttach,
  peerMatchesPlayer,
  peerRefreshPatch,
  remoteConfigFromPeer,
} from '../logic/rosterReconcile';
import { createLogger } from '../../../../lib/logger';

const log = createLogger('MelodiqSession');

interface UsePeerRosterSyncProps {
  manager: WebRTCMicManager | null;
  activePeers: MicRemotePeer[];
  activeSessionOverride?: MelodiqParticipant[] | null;
  setPlayers: Dispatch<SetStateAction<PlayerRuntime[]>>;
  playersRef: MutableRefObject<PlayerRuntime[]>;
}

function newGuest(manager: WebRTCMicManager, peer: MicRemotePeer): PlayerRuntime {
  log.debug(`New phone guest selected in session: ${peer.name}`);
  const player = new PlayerRuntime(remoteConfigFromPeer(peer), manager);
  player.attachRemotePeer(manager, peer.peerId);
  return player;
}

/** Updates an existing player from its peer; returns whether anything changed. */
function refreshFromPeer(
  manager: WebRTCMicManager,
  player: PlayerRuntime,
  peer: MicRemotePeer,
  wanted: boolean,
): boolean {
  const { changed: detailsChanged, patch } = peerRefreshPatch(player.config, peer, wanted);
  if (detailsChanged) {
    if (patch.name !== undefined) {
      log.debug(`Updating details for ${player.config.name} -> ${peer.name}`);
    }
    Object.assign(player.config, patch);
  }
  let changed = detailsChanged;
  // Also after a reconnect: the phone comes back under a new peer id, and pitch is read by peer id.
  if (needsPeerAttach(player, peer)) {
    log.debug(`Attaching phone ${peer.name} to existing player ${player.config.name}`);
    player.attachRemotePeer(manager, peer.peerId);
    changed = true;
  }
  return changed;
}

export function usePeerRosterSync({
  manager,
  activePeers,
  activeSessionOverride,
  setPlayers,
  playersRef,
}: UsePeerRosterSyncProps) {
  useEffect(() => {
    if (!manager) return;

    // Not in an updater of `setPlayers`: React may run one twice (#1471)
    const updated = [...playersRef.current];
    let changed = false;

    for (const peer of activePeers) {
      const idx = updated.findIndex((p) => peerMatchesPlayer(peer, p));
      const wanted = isWantedByHost(activeSessionOverride, [peer.deviceId, peer.peerId]);
      if (idx !== -1) {
        changed = refreshFromPeer(manager, updated[idx], peer, wanted) || changed;
      } else if (wanted) {
        updated.push(newGuest(manager, peer));
        changed = true;
      }
    }

    // Guests (id === deviceId) leave with their phone unless the host list names them
    const peerIds = new Set(activePeers.map((p) => p.peerId));
    const kept = updated.filter((p) => {
      if (!isDisconnectedGuest(p, peerIds, activeSessionOverride)) return true;
      log.debug(`Removing disconnected guest ${p.config.name}`);
      return false;
    });
    if (kept.length !== updated.length) changed = true;

    if (!changed) return;
    playersRef.current = kept;
    setPlayers(kept);
    // Re-run on peer changes only, as before the split; the override is read at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePeers, manager]);
}
