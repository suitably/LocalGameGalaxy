import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deliverPhoneHostResponse,
  type PhoneApiResponse,
} from '../../../lib/companion/phoneHostLink';
import { TV_GAME_STATE_EVENT } from '../gameplay/logic/windowEvents';
import { parseAssignedTrack } from '../gameplay/logic/trackChoice';
import { reportTrackAssignment } from '../gameplay/hooks/usePhoneTrackChoice';
import { callClientSessionSync } from '../logic/playbackActions';
import { ApiChunkBuffer } from '../logic/apiChunkBuffer';
import { isPhoneSinging, type HostStatePlayer } from '../logic/phoneSinging';
import type { ClientProfile } from '../logic/clientProfile';
import { normalizeRole } from '../logic/clientRoles';
import type {
  ClientRole,
  MelodiqNetworkMessage,
  MelodiqParticipant,
  MelodiqProfile,
  MelodiqRosterMember,
} from '../types';
import { notifyCompanionSettingsChanged } from '../../../lib/companion/companionSettingsEvents';
import { normalizeServerUrl } from '../../../lib/url/safeUrl';
import { setHelperActive, setHelperUrl } from '../../../lib/companion/companionSettings';

interface HostPlayer {
  id?: string;
  deviceId?: string;
  name?: string;
  hue?: number;
  config?: MelodiqProfile;
}

const emit = (name: string, detail?: unknown) =>
  window.dispatchEvent(new CustomEvent(name, { detail }));

interface Options {
  getDeviceId: () => string;
  setClientRole: (role: ClientRole) => void;
  /** Whether this phone's microphone is needed for the running song. */
  setSinging: (singing: boolean) => void;
  updateClientProfile: (updates: Partial<ClientProfile>) => void;
}

/**
 * Routes host messages to window events and keeps the derived session state
 * (`isSessionPlaying`, `activeSongId`). State only changes when those values change,
 * which avoids re-rendering on every 20 fps game-state update.
 */
export const usePhoneClientMessages = ({
  getDeviceId,
  setClientRole,
  setSinging,
  updateClientProfile,
}: Options) => {
  const [isSessionPlaying, setIsSessionPlaying] = useState(false);
  const [activeSongId, setActiveSongId] = useState<string | null>(null);

  const playingRef = useRef(isSessionPlaying);
  const activeSongRef = useRef(activeSongId);
  useEffect(() => {
    playingRef.current = isSessionPlaying;
  }, [isSessionPlaying]);
  useEffect(() => {
    activeSongRef.current = activeSongId;
  }, [activeSongId]);

  const chunkBufferRef = useRef(new ApiChunkBuffer());
  const lastSyncedSongIdRef = useRef<string | null>(null);

  const handleGameState = useCallback(
    (state: NonNullable<MelodiqNetworkMessage['state']>) => {
      // The host's player list is the truth for "do I sing": it also reaches a phone that
      // reconnected or reloaded mid-song and got no session_sync.
      if (state.isPlaying) {
        const singing = isPhoneSinging(
          state.players as HostStatePlayer[] | undefined,
          getDeviceId(),
        );
        if (singing !== null) setSinging(singing);
      }

      if (state.isPlaying !== playingRef.current) {
        setIsSessionPlaying(state.isPlaying);
        playingRef.current = state.isPlaying;
      }
      const activeId = state.activeSongId || null;
      if (activeId !== activeSongRef.current) {
        setActiveSongId(activeId);
        activeSongRef.current = activeId;
      }

      // Full game state for lightweight event listeners (lyrics, etc.)
      emit(TV_GAME_STATE_EVENT, state);

      // Auto-sync session view if the phone joined late, reloaded, or a new song started
      const activeSong = state.activeSong || (activeId ? { id: activeId } : null);
      const players = state.players as unknown as HostPlayer[] | undefined;
      // The host's wire payload is only loosely typed (a remote player may lack a device id).
      const participants = players?.map(
        (p) =>
          p.config || {
            profileId: p.id,
            deviceId: p.deviceId || p.id,
            name: p.name,
            hue: p.hue,
            isRemote: true,
          },
      ) as MelodiqParticipant[] | undefined;
      if (activeId && activeId !== lastSyncedSongIdRef.current) {
        lastSyncedSongIdRef.current = activeId;
        callClientSessionSync({ activeSong, participants });
      } else if (!activeId && lastSyncedSongIdRef.current) {
        lastSyncedSongIdRef.current = null;
        callClientSessionSync({ activeSong: null, participants });
      }
    },
    [getDeviceId, setSinging],
  );

  const handleSessionSync = useCallback(
    (data: MelodiqNetworkMessage) => {
      callClientSessionSync(data);
      if (data.activeSong && data.participants) {
        const isSinger = data.participants.some(
          (p: MelodiqParticipant) => p.deviceId === getDeviceId(),
        );
        // Not the permission role: that comes with roster.update and must survive a song.
        setSinging(isSinger);
        updateClientProfile({ displayMode: isSinger ? 'self' : 'lyrics' });
      } else if (!data.activeSong) {
        setSinging(false);
        updateClientProfile({ displayMode: 'lyrics' });
      }
    },
    [getDeviceId, setSinging, updateClientProfile],
  );

  const handleChunk = useCallback((data: MelodiqNetworkMessage) => {
    const { reqId, chunk, index, total } = data;
    if (!reqId || index === undefined || total === undefined) return;

    const result = chunkBufferRef.current.add(reqId, index, total, chunk as string);
    if (result.status === 'complete') {
      // Keyed by the chunk's reqId, as the old per-request event was
      const payload = (result.payload ?? {}) as Record<string, unknown>;
      deliverPhoneHostResponse({ ...payload, reqId } as PhoneApiResponse);
    } else if (result.status === 'error') {
      console.error('[PhoneClientEngine] Failed to parse reassembled api_response');
      deliverPhoneHostResponse({
        reqId,
        status: 500,
        error: 'Chunk reassembly parse failed',
      });
    }
  }, []);

  const handleMessage = useCallback(
    (data: MelodiqNetworkMessage) => {
      if (!data || !data.type) return;

      switch (data.type) {
        case 'game_state_update':
          if (data.state) handleGameState(data.state);
          break;
        case 'session_sync':
          handleSessionSync(data);
          break;
        case 'roster.update': {
          const me = Array.isArray(data.roster)
            ? data.roster.find((r: MelodiqRosterMember) => r.deviceId === getDeviceId())
            : undefined;
          if (me && me.role) setClientRole(normalizeRole(me.role));
          break;
        }
        case 'api_response_chunk':
          handleChunk(data);
          break;
        case 'songInfo': {
          const assignment = parseAssignedTrack(data);
          if (assignment) reportTrackAssignment(assignment);
          break;
        }
        case 'helper_config': {
          const helperUrl = normalizeServerUrl(typeof data.url === 'string' ? data.url : null);
          if (helperUrl) {
            setHelperUrl(helperUrl);
            setHelperActive(true);
            notifyCompanionSettingsChanged();
          }
          break;
        }
      }
    },
    [getDeviceId, setClientRole, handleGameState, handleSessionSync, handleChunk],
  );

  return { handleMessage, isSessionPlaying, activeSongId };
};
