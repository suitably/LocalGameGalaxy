import { useCallback, useMemo, useState } from 'react';
import { dropRoomSnapshot, loadRoomSnapshot } from '../../../modules/room-game';
import { useWebRTC } from '../audio/webRTCContextCore';
import { carriedQueue, matchCarried, QUEUE_CARRY_TAG } from '../logic/queueCarry';
import { QUEUE_ROOM_GAME_KEY, type QueueRoomState } from '../logic/queueRoom';
import { useQueue } from './queueContext';
import { useSongs } from './useSongsCore';

/** The copy this device kept as a phone of `roomId`, ready to be matched. */
const readCopy = (roomId: string) =>
  roomId
    ? carriedQueue(
        loadRoomSnapshot<QueueRoomState>(
          roomId,
          `${QUEUE_ROOM_GAME_KEY}_${roomId}`,
          QUEUE_CARRY_TAG,
        )?.state,
        Date.now(),
      )
    : [];

/**
 * Host side after a host change (#1241): the queue this device saw as a phone of the previous
 * host, matched against its own library. Nothing is offered until the library is loaded.
 */
export function useQueueCarry() {
  const { partyId } = useWebRTC();
  const { songs, isLoading } = useSongs();
  const { appendCarriedItems } = useQueue();
  const [copy, setCopy] = useState(() => ({
    roomId: partyId ?? '',
    items: readCopy(partyId ?? ''),
  }));
  if (copy.roomId !== (partyId ?? '')) {
    setCopy({ roomId: partyId ?? '', items: readCopy(partyId ?? '') });
  }

  const ready = copy.items.length > 0 && !isLoading && songs.length > 0;
  const offer = useMemo(
    () => (ready ? matchCarried(copy.items, songs) : null),
    [ready, copy.items, songs],
  );

  /** Closes the question for this visit; the copy stays and is offered again. */
  const later = useCallback(() => setCopy((c) => ({ ...c, items: [] })), []);
  const discard = useCallback(() => {
    dropRoomSnapshot(copy.roomId);
    later();
  }, [copy.roomId, later]);

  const take = useCallback(() => {
    if (offer) appendCarriedItems(offer.matched);
    discard();
  }, [offer, appendCarriedItems, discard]);

  return { offer, take, discard, later };
}
