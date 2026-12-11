import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useRoomEvents } from '../../../modules/room-game/useRoomEvents';
import { useRoomReducer } from '../../../modules/room-game/useRoomReducer';
import { useWebRTC } from '../audio/webRTCContextCore';
import { getRoleForDevice } from '../components/useStoredRoles';
import {
  CURRENT_PARTICIPANTS_ROOM_GAME_KEY,
  currentParticipantsAllows,
  currentParticipantsReducer,
  INITIAL_CURRENT_PARTICIPANTS,
  type CurrentParticipantsAction,
  type CurrentParticipantsState,
} from '../logic/currentParticipantsRoom';
import {
  handleParticipantsEvent,
  type ParticipantsHostDeps,
  type ParticipantsRequest,
  type ParticipantsRequestPayload,
} from '../logic/songParticipants';
import type { QueueItem } from './useQueue';
import type { MelodiqParticipant } from '../types';
import type { ParticipantProfile } from '../components/queueParticipantTypes';
import { MELODIQ_GAME_KEY, useMelodiqRoomTransport } from './useMelodiqRoomTransport';

interface HostSide {
  participants: MelodiqParticipant[];
  selectable: ParticipantProfile[];
  /** The host queue, for the edit rights on a queue entry's singers. */
  queue: QueueItem[];
  toggle: ParticipantsHostDeps['toggle'];
  reorder: ParticipantsHostDeps['reorder'];
}

/**
 * Singers shared with phones. Host: mirrors `host.participants` (the playing song) and
 * `host.selectable` into the `melodiq-current-participants` room, and applies phones' permitted
 * `participants.*` requests for the playing song and for queue entries through `host.toggle` /
 * `host.reorder`. Phone: returns the host's list and a request sender.
 */
export function useCurrentParticipantsRoom(
  isClient: boolean,
  host: HostSide,
): {
  participants: MelodiqParticipant[];
  selectable: ParticipantProfile[];
  sendRequest: (request: ParticipantsRequestPayload) => boolean;
} {
  const room = useMelodiqRoomTransport();
  const { manager } = useWebRTC();
  const selfId = room?.selfId ?? '';
  const isHost = !isClient;
  const authorize = useMemo(
    () => (isHost ? currentParticipantsAllows(selfId) : undefined),
    [isHost, selfId],
  );
  const { state, dispatch } = useRoomReducer<CurrentParticipantsState, CurrentParticipantsAction>({
    gameKey: CURRENT_PARTICIPANTS_ROOM_GAME_KEY,
    roomId: room?.roomId ?? '',
    playerId: selfId,
    isHost,
    reducer: currentParticipantsReducer,
    authorize,
    initialState: INITIAL_CURRENT_PARTICIPANTS,
    transport: room?.transport,
    enabled: !!room,
    // The host's own state is the source of truth; the room only mirrors it.
    keepAlive: false,
  });

  useEffect(() => {
    if (room && isHost) {
      dispatch({
        type: 'HOST_CURRENT_PARTICIPANTS',
        participants: host.participants,
        selectable: host.selectable,
      });
    }
  }, [room, isHost, dispatch, host.participants, host.selectable]);

  const latest = useRef({ host, manager });
  useEffect(() => {
    latest.current = { host, manager };
  });

  const { send } = useRoomEvents<ParticipantsRequest>({
    gameKey: MELODIQ_GAME_KEY,
    roomId: room?.roomId ?? '',
    transport: room?.transport,
    enabled: !!room && isHost,
    onEvent: (event) => {
      const { host: h, manager: m } = latest.current;
      handleParticipantsEvent(event, {
        getRole: getRoleForDevice,
        getPeer: (deviceId) =>
          m?.getConnectedPeers().find((p) => (p.deviceId ?? p.peerId) === deviceId),
        getQueue: () => h.queue,
        toggle: h.toggle,
        reorder: h.reorder,
        onDenied: (req, role) =>
          console.warn(`[SongParticipants] Denied ${req.type} from ${req.from} (${role})`),
      });
    },
  });

  const sendRequest = useCallback(
    (request: ParticipantsRequestPayload) => {
      if (!isClient || !selfId) return false;
      send({ ...request, from: selfId } as ParticipantsRequest);
      return true;
    },
    [isClient, send, selfId],
  );

  return { participants: state.participants, selectable: state.selectable, sendRequest };
}
