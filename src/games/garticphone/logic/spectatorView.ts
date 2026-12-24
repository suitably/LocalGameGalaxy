/**
 * What a spectator sees of one Gartic Phone player this round [ID: GARTIC-SPECTATOR-VIEW]
 *
 * The step the player answers (`received`, none in the first round) and, once sent, the
 * player's own step (`sent`). Unsent work is never part of the room state, so it never shows.
 */
import {
  getGarticRoundTask,
  getPlayerAssignedBook,
  isPlayerFinishedCurrentRound,
} from '../garticEngine';
import type { GarticGameState, GarticStep, GarticTask } from '../types';

export interface GarticSpectatorView {
  task: GarticTask;
  received: GarticStep | null;
  sent: GarticStep | null;
}

export function garticSpectatorView(
  state: GarticGameState,
  playerId: string,
): GarticSpectatorView | null {
  const round = getGarticRoundTask(state, playerId);
  if (!round) return null;
  const sent = isPlayerFinishedCurrentRound(state, playerId)
    ? (getPlayerAssignedBook(state, playerId)?.steps.at(-1) ?? null)
    : null;
  return { ...round, sent };
}
