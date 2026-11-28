import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { QUEUE_UPDATE_MESSAGE, toTvQueue, type TvQueueEntry } from '../logic/tvQueue';

/**
 * Mirrors the host's queue to the TV: on every change while a TV is connected, and through the
 * returned `sendQueue` when a TV (re)announces itself. A cast TV shares neither this device's
 * storage nor its channels, so this is how it learns the next song.
 */
export function useTvQueueMirror(
  queue: readonly TvQueueEntry[] | undefined,
  isTVConnected: boolean,
  sendRef: RefObject<(type: string, payload?: unknown) => void>,
): () => void {
  const queueRef = useRef(queue);
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  const sendQueue = useCallback(() => {
    if (queueRef.current) {
      sendRef.current(QUEUE_UPDATE_MESSAGE, { queue: toTvQueue(queueRef.current) });
    }
  }, [sendRef]);

  useEffect(() => {
    if (isTVConnected) sendQueue();
  }, [isTVConnected, queue, sendQueue]);

  return sendQueue;
}
