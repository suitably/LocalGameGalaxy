import { STORAGE_KEYS } from '../../../lib/storage';
import { loadStartingSingers } from '../logic/lastSingers';
import { enrichQueueParticipants, withRequesterSinger } from '../logic/queueParticipantUtils';
import { withoutDisconnectedRemotes } from '../logic/singerFilter';
import type { MelodiqParticipant } from '../types';
import { getConnectedSingerIds } from './connectedSingerIds';
import { isProfileEntry, readList } from '../logic/persistedState';

/**
 * The singers a host-started song begins with: the given list without phones that are gone, or
 * (no list: phone "play now", playlist start) the same default as a new queue entry.
 */
export function resolveStartingParticipants(
  participants?: MelodiqParticipant[],
  requesterId?: string,
  requesterName?: string,
): MelodiqParticipant[] {
  const connected = getConnectedSingerIds();
  if (participants) return withoutDisconnectedRemotes(participants, connected);
  const defaults = enrichQueueParticipants(
    loadStartingSingers(connected),
    readList(STORAGE_KEYS.PROFILES, isProfileEntry) ?? [],
  );
  // A phone's "play now" has no queue entry: the requester sings here as it would there
  return withRequesterSinger(defaults, requesterId, requesterName, connected);
}
