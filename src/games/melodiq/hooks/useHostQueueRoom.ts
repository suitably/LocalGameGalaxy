import { useEffect, useMemo, useRef, useState } from 'react';
import { useRoomEvents } from '../../../modules/room-game/useRoomEvents';
import { useRoomReducer } from '../../../modules/room-game/useRoomReducer';
import { useWebRTC } from '../audio/webRTCContextCore';
import { getRoleForDevice } from '../logic/clientRoles';
import { callRemoteSelectSong } from '../logic/playbackActions';
import {
  cachedPhoneThumbnail,
  needsPhoneThumbnail,
  phoneCoverOf,
  phoneThumbnailFromUrl,
} from '../logic/phoneCover';
import {
  handleQueueEvent,
  hostQueueActionForPhones,
  INITIAL_QUEUE_ROOM,
  QUEUE_ROOM_GAME_KEY,
  queueRoomAllows,
  queueRoomReducer,
  type QueueHostDeps,
  type QueueRequest,
  type QueueRoomAction,
  type QueueRoomState,
} from '../logic/queueRoom';
import type { SongRequestResultEvent } from '../logic/songRequestOutcome';
import { MELODIQ_GAME_KEY, useMelodiqRoomTransport } from './useMelodiqRoomTransport';
import { useQueue } from './queueContext';
import { useSongs } from './useSongsCore';

/**
 * Host side of the song queue room: mirrors `useQueue`'s queue and now-playing song into the
 * `melodiq-queue` room state (`HOST_QUEUE`) and applies phones' queue request events.
 */
export function useHostQueueRoom(): void {
  const room = useMelodiqRoomTransport();
  const { manager } = useWebRTC();
  const queueApi = useQueue();
  const { songs } = useSongs();
  const { queue, nowPlaying } = queueApi;

  const hostId = room?.selfId ?? '';
  const authorize = useMemo(() => queueRoomAllows(hostId), [hostId]);
  const { dispatch } = useRoomReducer<QueueRoomState, QueueRoomAction>({
    gameKey: QUEUE_ROOM_GAME_KEY,
    roomId: room?.roomId ?? '',
    playerId: hostId,
    isHost: true,
    reducer: queueRoomReducer,
    authorize,
    initialState: INITIAL_QUEUE_ROOM,
    transport: room?.transport,
    enabled: !!room,
    // `useQueue` (host storage) is the source of truth; the room only mirrors it.
    keepAlive: false,
  });

  // Phones get covers they can display; the now-playing cover URL becomes a thumbnail (#1025)
  const [thumbnailsReady, setThumbnailsReady] = useState(0);
  useEffect(() => {
    if (room) dispatch(hostQueueActionForPhones(queue, nowPlaying, Date.now()));
  }, [room, dispatch, queue, nowPlaying, thumbnailsReady]);
  useEffect(() => {
    const url =
      nowPlaying && needsPhoneThumbnail(nowPlaying) ? phoneCoverOf(nowPlaying) : undefined;
    if (!room || !url || cachedPhoneThumbnail(url)) return;
    let active = true;
    void phoneThumbnailFromUrl(url).then((thumb) => {
      if (active && thumb) setThumbnailsReady((n) => n + 1);
    });
    return () => {
      active = false;
    };
  }, [room, nowPlaying]);

  const latest = useRef({ queueApi, songs, manager });
  useEffect(() => {
    latest.current = { queueApi, songs, manager };
  });

  useRoomEvents<QueueRequest | SongRequestResultEvent>({
    gameKey: MELODIQ_GAME_KEY,
    roomId: room?.roomId ?? '',
    transport: room?.transport,
    enabled: !!room,
    onEvent: (event, send) => {
      const { queueApi: q, songs: library, manager: m } = latest.current;
      const deps: QueueHostDeps = {
        getRole: getRoleForDevice,
        getPeer: (deviceId) =>
          m?.getConnectedPeers().find((p) => (p.deviceId ?? p.peerId) === deviceId),
        getQueue: () => q.queue,
        findSong: (songId) => library.find((s) => s.id === songId),
        addToQueue: q.addToQueue,
        addNext: q.addNext,
        removeFromQueue: q.removeFromQueue,
        moveItem: q.moveItem,
        clearQueue: q.clearQueue,
        selectSong: callRemoteSelectSong,
        selfId: hostId,
        reply: send,
        onDenied: (req, role) =>
          console.warn(`[HostQueueRoom] Denied ${req.type} from ${req.from} (Role: ${role})`),
      };
      handleQueueEvent(event, deps);
    },
  });
}
