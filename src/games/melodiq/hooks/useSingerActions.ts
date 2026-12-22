import { useQueue } from './queueContext';
import { useIsPhoneClient } from './useIsPhoneClient';
import { useClientEngine } from '../phoneClientContext';
import { isParticipating } from '../components/queueParticipantTypes';
import { canEditParticipants, type SongTarget } from '../logic/songParticipants';
import type { SongParticipantsApi } from './useSongParticipants';

/**
 * What the viewer may do about a song's singers, derived from the host's own rule
 * (`canEditParticipants`): phones join or leave themselves in one tap, and the "manage singers"
 * button only shows where the host would accept the changes. The host may always do both.
 */
export function useSingerActions(target: SongTarget, songParticipants: SongParticipantsApi) {
  const { queue } = useQueue();
  const { clientRole, clientProfile } = useClientEngine();
  const selfId = clientProfile.deviceId;
  const isClient = useIsPhoneClient();

  const canToggleSelf = isClient && !!selfId;
  const canEditOthers =
    !isClient || (!!selfId && canEditParticipants(clientRole, target, queue, selfId));
  const participants = songParticipants.participantsOf(target) ?? [];
  const isSelfIn = canToggleSelf && isParticipating(participants, { id: selfId, name: '' });

  const toggleSelf = () => {
    if (canToggleSelf) songParticipants.toggleSongParticipant(target, selfId, clientProfile);
  };

  return { participants, canToggleSelf, isSelfIn, toggleSelf, canEditOthers };
}
