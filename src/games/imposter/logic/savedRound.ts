/**
 * The running round on one device as it is kept in storage [ID: GAME-IMPOSTER-SAVED-ROUND]
 */
import type { GameState, Player } from './types';

const RUNNING: readonly unknown[] = ['HANDOVER', 'TIMER', 'VOTING'];

/** A finished round is not kept: there is nothing left to go on with. */
export const isRunningRound = ({ phase }: Pick<GameState, 'phase'>): boolean =>
  RUNNING.includes(phase);

const isPlayer = (v: unknown): v is Player => {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Partial<Record<keyof Player, unknown>>;
  return (
    typeof p.id === 'string' && typeof p.name === 'string' && typeof p.isImposter === 'boolean'
  );
};

/** Guard for a saved round: everything the phases after the setup read. */
export function isSavedImposterRound(v: unknown): v is GameState {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Partial<Record<keyof GameState, unknown>>;
  return (
    RUNNING.includes(s.phase) &&
    Array.isArray(s.players) &&
    s.players.every(isPlayer) &&
    typeof s.currentPlayerIndex === 'number' &&
    s.currentPlayerIndex in s.players &&
    typeof s.selectedWord === 'string' &&
    typeof s.selectedHint === 'string' &&
    // The next round starts with these.
    Array.isArray(s.selectedCategories) &&
    typeof s.imposterCount === 'number' &&
    typeof s.timerLength === 'number' &&
    typeof s.remainingTime === 'number' &&
    typeof s.isPaused === 'boolean'
  );
}
