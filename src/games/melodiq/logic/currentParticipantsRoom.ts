/**
 * Singers of the playing song as host-run room state [ID: GAME-MELODIQ-CURRENT-PARTICIPANTS-ROOM]
 *
 * The host's `useSongParticipants` stays the source of truth and mirrors its list into the
 * `melodiq-current-participants` room (`HOST_CURRENT_PARTICIPANTS`), together with everyone who
 * can be added (`selectable`: the host's local profiles and the connected phones). Phones render
 * that list and change it only by the `participants.*` requests of `songParticipants.ts`.
 */
import type { ParticipantProfile } from '../components/queueParticipantTypes';
import type { MelodiqParticipant } from '../types';
import { isHostSender } from '../../../modules/room-game';

/** Room game key of the state channel (`melodiq-current-participants_<roomId>`). */
export const CURRENT_PARTICIPANTS_ROOM_GAME_KEY = 'melodiq-current-participants';

export interface CurrentParticipantsState {
  participants: MelodiqParticipant[];
  /** Who can be added as a singer (bot excluded), for phones' participant dialogs. */
  selectable: ParticipantProfile[];
}

export interface CurrentParticipantsAction extends CurrentParticipantsState {
  type: 'HOST_CURRENT_PARTICIPANTS';
}

export const INITIAL_CURRENT_PARTICIPANTS: CurrentParticipantsState = {
  participants: [],
  selectable: [],
};

export function currentParticipantsReducer(
  state: CurrentParticipantsState,
  action: CurrentParticipantsAction,
): CurrentParticipantsState {
  if (action.type === 'HOST_CURRENT_PARTICIPANTS') {
    return { participants: action.participants, selectable: action.selectable };
  }
  return state;
}

/** `authorize` for the room: only the host's own id may mirror the list. */
export const currentParticipantsAllows =
  (hostId: string) =>
  (_state: CurrentParticipantsState, action: CurrentParticipantsAction, from: string): boolean =>
    action.type === 'HOST_CURRENT_PARTICIPANTS' && hostId !== '' && isHostSender(hostId, from);
