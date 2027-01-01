/**
 * Status line of a Qwixx room game [ID: GAME-QWIXX-ROOM-STATUS]
 */
import { useTranslation } from 'react-i18next';
import type { QwixxRoomState } from './logic/qwixxRoom';

/** Status line for everyone: who rolls, or who still has to finish. */
export function useQwixxRoomStatus(state: QwixxRoomState, myId: string): string {
  const { t } = useTranslation();
  const roller = state.players[state.rollerIndex];
  const whoRolls =
    roller?.id === myId
      ? t('games.qwixx.room_your_roll')
      : t('games.qwixx.room_roll_of', { name: roller?.name ?? '' });
  if (state.rolled) {
    if (!state.done.includes(myId) && state.players.some((p) => p.id === myId))
      // Own dice: the turn is open all the time, so the line also names who throws them.
      return state.ownDice
        ? `${whoRolls}. ${t('games.qwixx.room_cross')}`
        : t('games.qwixx.room_cross');
    const names = state.players.filter((p) => !state.done.includes(p.id)).map((p) => p.name);
    return t('games.qwixx.room_waiting', { names: names.join(', ') });
  }
  return whoRolls;
}
