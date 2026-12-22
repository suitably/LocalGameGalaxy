import { useCallback, useMemo, useState } from 'react';
import { dropRoomSnapshot, loadRoomSnapshot, saveRoomSnapshot } from '../../../modules/room-game';
import { useWebRTC } from '../audio/webRTCContextCore';
import { carriedQueue, matchCarried, QUEUE_CARRY_SLOT, QUEUE_CARRY_TAG } from '../logic/queueCarry';
import { QUEUE_ROOM_GAME_KEY } from '../logic/queueRoom';
import { useQueue } from './queueContext';
import { useSongs } from './useSongsCore';

const channelOf = (roomId: string) => `${QUEUE_ROOM_GAME_KEY}_${roomId}`;

/** The copy this device kept as a phone of `roomId`, ready to be matched. */
function readCopy(roomId: string) {
  const state = roomId
    ? loadRoomSnapshot(roomId, channelOf(roomId), QUEUE_CARRY_TAG, QUEUE_CARRY_SLOT)?.state
    : undefined;
  return {
    roomId,
    items: carriedQueue(state, Date.now()),
    at: state?.at,
    taken: state?.taken === true,
    /** After "ask later": how many songs could be played then. */
    hiddenAt: null as number | null,
  };
}

/**
 * Host side after a host change (#1241): the queue this device saw as a phone of the previous
 * host, matched against its own library. Nothing is offered until the library is loaded. Songs the
 * library does not have (e.g. a folder that is not opened yet) stay in the copy and are offered
 * once it has them.
 */
export function useQueueCarry() {
  const roomId = useWebRTC().partyId ?? '';
  const { songs, isLoading } = useSongs();
  const { appendCarriedItems } = useQueue();
  const [copy, setCopy] = useState(() => readCopy(roomId));
  if (copy.roomId !== roomId) setCopy(readCopy(roomId));

  const ready = copy.items.length > 0 && !isLoading && songs.length > 0;
  const match = useMemo(
    () => (ready ? matchCarried(copy.items, songs) : null),
    [ready, copy.items, songs],
  );
  // What was left over is asked about again only when some of it can be played
  // and after "ask later" only once the library has more of the songs
  const offer =
    match &&
    (!copy.taken || match.matched.length > 0) &&
    (copy.hiddenAt === null || match.matched.length > copy.hiddenAt)
      ? match
      : null;

  /** Closes the question; the copy stays and is offered again. */
  const matchedNow = offer?.matched.length ?? 0;
  const later = useCallback(() => setCopy((c) => ({ ...c, hiddenAt: matchedNow })), [matchedNow]);
  const discard = useCallback(() => {
    dropRoomSnapshot(copy.roomId, QUEUE_CARRY_SLOT);
    setCopy((c) => ({ ...c, items: [] }));
  }, [copy.roomId]);

  const take = useCallback(() => {
    if (!offer) return;
    appendCarriedItems(offer.matched);
    if (offer.unmatched.length === 0) return discard();
    saveRoomSnapshot(
      copy.roomId,
      channelOf(copy.roomId),
      QUEUE_CARRY_TAG,
      { rev: 1, state: { queue: offer.unmatched, nowPlaying: null, at: copy.at, taken: true } },
      QUEUE_CARRY_SLOT,
    );
    setCopy((c) => ({ ...c, items: offer.unmatched, taken: true, hiddenAt: null }));
  }, [offer, appendCarriedItems, discard, copy.roomId, copy.at]);

  return { offer, take, discard, later };
}
