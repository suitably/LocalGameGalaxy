/**
 * The running round as it is kept in storage [ID: GAME-WHISPERWORD-SAVED-ROUND]
 */
import { isCountdownClock } from '../../../hooks/usePausableCountdown';
import type { Role, RoundEnd, WhisperwordPlayer, WhisperwordState } from './types';
import { MIN_PLAYERS, revealOrder } from './whisperword';
import { isRecord } from '../../../lib/utils/isRecord';

const ROLES: readonly Role[] = ['archivist', 'forger', 'confidant', 'reader'];
const ENDS: readonly RoundEnd[] = ['solved', 'time', 'answers'];

const oneOf = (list: readonly unknown[], v: unknown) => list.includes(v);

const isPlayer = (v: unknown): v is WhisperwordPlayer =>
  isRecord(v) && typeof v.id === 'string' && typeof v.name === 'string' && oneOf(ROLES, v.role);

/** A finished round is not kept: there is nothing left to go on with. */
export const isRunningRound = ({ phase }: WhisperwordState): boolean =>
  phase !== 'lobby' && phase !== 'result';

/** Guard for a saved round: what its phase reads. */
export function isSavedWhisperwordRound(v: unknown): v is WhisperwordState {
  if (!isRecord(v) || !Array.isArray(v.players) || !v.players.every(isPlayer)) return false;
  if (v.players.length < MIN_PLAYERS) return false;
  if (!isRecord(v.settings) || typeof v.settings.timerSeconds !== 'number') return false;
  if (v.phase === 'pick') {
    return Array.isArray(v.options) && v.options.every((o) => typeof o === 'string');
  }
  if (typeof v.word !== 'string') return false;
  if (v.phase === 'reveal') {
    return typeof v.index === 'number' && v.index in revealOrder(v.players);
  }
  if (v.phase === 'questions') {
    const { answers } = v;
    return (
      isCountdownClock(v.clock) &&
      isRecord(answers) &&
      ['yes', 'no', 'maybe'].every((a) => typeof answers[a] === 'number')
    );
  }
  return v.phase === 'accuse' && oneOf(ENDS, v.end);
}
