import { useEffect, useRef } from 'react';
import { autoSeparationApi } from '../../../lib/companion/autoSeparationApi';
import { companionConnection } from '../../../lib/companion/companionSettings';
import type { QueueItem } from './queueContext';

/** Tells the server which songs of the play queue still lack stems: it separates them first. */
export function useSeparationPriority(queue: QueueItem[]): void {
  const sent = useRef('');
  const ids = queue.filter((item) => !item.song.hasSeparation).map((item) => item.song.id);
  const key = JSON.stringify(ids);

  useEffect(() => {
    // an empty queue is only worth saying after a filled one
    if (!companionConnection() || key === (sent.current || '[]')) return;
    sent.current = key;
    // a server without the feature has nothing to reorder
    void autoSeparationApi.prioritize(JSON.parse(key) as string[]).catch(() => undefined);
  }, [key]);
}
