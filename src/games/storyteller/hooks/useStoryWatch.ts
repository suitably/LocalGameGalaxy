/** The open story may be published, and its next writer told [ID: HOOK-STORY-WATCH] */
import { useEffect } from 'react';
import { useRoomKey } from '../../../modules/sync';
import { storyPublisher } from '../logic/mailboxService';
import { storyTurnPushes } from '../logic/storyTurnNotify';

export function useStoryWatch(gameId: string | null): void {
  // With a new key the kept state comes again, and the publisher has to wait for it again.
  const roomKey = useRoomKey(gameId);
  useEffect(() => {
    if (!gameId) return;
    const ends = [storyPublisher.watch(gameId), storyTurnPushes.watch(gameId)];
    return () => ends.forEach((end) => end());
  }, [gameId, roomKey]);
}
