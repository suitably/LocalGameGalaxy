/**
 * Mid-session roster updates from the host's participant list [ID: HOOK-MELODIQ-SESSION-OVERRIDE]
 *
 * Adds and removes players when `activeSessionOverride` changes and syncs mute/volume.
 * Mic device ids of players already running are not re-assigned.
 */
import { useEffect, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { PlayerRuntime } from './PlayerRuntime';
import type { MelodiqParticipant } from '../../types';
import type { MicRemotePeer, WebRTCMicManager } from '../../audio/WebRTCMicManager';
import { BOT_PLAYER_CONFIG, BOT_PROFILE_ID, loadSessionInputs } from '../logic/sessionRoster';
import { RUNTIME_SINGER_VOLUME } from '../../logic/singerDefaults';
import {
  findPeerForListEntry,
  isPlayerListed,
  listEntryConfigPatch,
  listEntryDrivesPlayer,
  listEntryMatchesPlayer,
  listedRemoteHidePitch,
  remoteConfigFromListEntry,
  splitHostList,
} from '../logic/rosterReconcile';
import { sessionFlags, type SessionRole } from '../logic/sessionRole';
import { createLogger } from '../../../../lib/logger';

const log = createLogger('MelodiqSession');

interface UseSessionOverrideSyncProps {
  manager: WebRTCMicManager | null;
  activePeers: MicRemotePeer[];
  activeSessionOverride?: MelodiqParticipant[] | null;
  ready: boolean;
  role: SessionRole;
  setPlayers: Dispatch<SetStateAction<PlayerRuntime[]>>;
  playersRef: MutableRefObject<PlayerRuntime[]>;
}

export function useSessionOverrideSync({
  manager,
  activePeers,
  activeSessionOverride,
  ready,
  role,
  setPlayers,
  playersRef,
}: UseSessionOverrideSyncProps) {
  const { isPassive } = sessionFlags(role);
  useEffect(() => {
    if (!ready || isPassive) return; // Passive/TV displays get players from the host via GAME_STATE
    if (activeSessionOverride === null || activeSessionOverride === undefined) return;

    const { profiles, micSlots } = loadSessionInputs(activeSessionOverride);
    const allProfiles = profiles ?? [];
    const split = splitHostList(activeSessionOverride, activePeers, playersRef.current || []);
    const { isRemote: isRemoteParticipant } = split;

    const createPlayer = (p: MelodiqParticipant, isRemote: boolean, micSlot: string) => {
      const profileId = p.profileId || p.deviceId;
      if (isRemote) {
        const peer = findPeerForListEntry(p, activePeers);
        const player = new PlayerRuntime(remoteConfigFromListEntry(p, peer), manager ?? undefined);
        if (peer && manager) player.attachRemotePeer(manager, peer.peerId);
        return player;
      }
      if (profileId === BOT_PROFILE_ID) return new PlayerRuntime(BOT_PLAYER_CONFIG);
      const profile = allProfiles.find((prof) => prof.id === profileId);
      if (!profile || !micSlot) return null;
      return new PlayerRuntime({
        ...profile,
        deviceId: micSlot,
        volume: p.volume ?? RUNTIME_SINGER_VOLUME,
        muted: p.muted ?? false,
        latency: p.latency ?? 0,
        isRemote: false,
        hidePitch: false,
      });
    };

    setPlayers((prev) => {
      const updated = [...prev];
      let changed = false;

      // 1. Add participants that are listed but not playing yet
      let localMicIndex = 0;
      for (const p of activeSessionOverride) {
        const profileId = p.profileId || p.deviceId;
        const isRemote = isRemoteParticipant(p);
        const exists = updated.some((e) => listEntryMatchesPlayer(p, e));
        if (!exists) {
          const player = createPlayer(p, isRemote, micSlots[localMicIndex] || '');
          if (player) {
            if (!isRemote) {
              player
                .start()
                .catch((e) => console.warn('[Session] Failed to start new player mic:', e));
            }
            log.debug('Participant added live:', profileId, 'isRemote:', isRemote);
            updated.push(player);
            changed = true;
          }
        }
        if (!isRemote) localMicIndex++;
      }

      // 2. Remove participants that are no longer listed
      const kept = updated.filter((e) => {
        if (isPlayerListed(e, split)) return true;
        log.debug('Participant removed live:', e.config.id);
        if (!e.config.isRemote) {
          e.stop().catch((err) => console.warn('[Session] Error stopping removed player:', err));
        }
        changed = true;
        return false;
      });

      // 3. Listed phones show their pitch unless they chose watch-only; mute/volume follow the host list
      for (const e of kept) {
        const hide = listedRemoteHidePitch(e.config);
        if (hide !== null) {
          e.config.hidePitch = hide;
          changed = true;
        }
        const patch = listEntryConfigPatch(
          e.config,
          activeSessionOverride.find((p) => listEntryDrivesPlayer(p, e)),
        );
        if (Object.keys(patch).length > 0) {
          Object.assign(e.config, patch);
          changed = true;
        }
      }

      if (!changed) return prev;
      playersRef.current = kept;
      return [...kept];
    });
    // `manager` and the setters are stable for the session; re-run only on roster inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSessionOverride, ready, activePeers]);
}
