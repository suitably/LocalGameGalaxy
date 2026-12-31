import { getNextPhase } from './types';
import type { Action, GameState, Player } from './types';
import { getDeathCascade, getWinningFaction } from './utils';
import { DEFAULT_ROLES } from './defaultRoles';

/** Angel who survives the first day's vote becomes a Villager. */
const transformAngel = (state: GameState, players: Player[]): Player[] =>
  state.phase === 'VOTING' && state.round === 1
    ? players.map((p) => (p.role === 'ANGEL' && p.isAlive ? { ...p, role: 'VILLAGER' } : p))
    : players;

/** The Black Cat's curse counts in one vote only. */
const liftCurse = (players: Player[]): Player[] =>
  players.map((p) =>
    p.powerState.isCursed ? { ...p, powerState: { ...p.powerState, isCursed: false } } : p,
  );

/**
 * The night that follows `state` and opens a new round, whether the vote killed somebody, was skipped or there was none
 * yet. Nothing of the night before is left in it.
 */
export const beginNight = (state: GameState, players: Player[]): GameState => ({
  ...state,
  players: liftCurse(transformAngel(state, players)),
  phase: 'NIGHT',
  round: state.round + 1,
  nightActionLog: [],
  nightDecisions: [],
  nightTurn: undefined, // Every night starts with the first role
});

export const checkHunterDeath = (state: GameState, newVictimIds: string[]): GameState => {
  const newlyDeadHunters = state.players
    .filter((p) => newVictimIds.includes(p.id) && p.role === 'HUNTER' && !p.powerState.hasShot)
    .map((p) => p.id);

  if (newlyDeadHunters.length === 0) return state;

  return {
    ...state,
    phase: 'HUNTER_SHOT',
    pendingHunterIds: [...state.pendingHunterIds, ...newlyDeadHunters],
    nextPhaseAfterShot: state.phase === 'HUNTER_SHOT' ? state.nextPhaseAfterShot : state.phase,
  };
};

/**
 * Wins that a hunter's shot cannot change or must not delay: the angel's (only the vote knows it),
 * and those with no wolf and no Ripper left to hit.
 */
const WINS_BEFORE_SHOT: GameState['winner'][] = ['ANGEL', 'VILLAGERS', 'NOBODY'];

/** Whether a hunter among `victims` shoots before `winner` (if any) ends the game. */
export const shootsFirst = (
  state: GameState,
  victims: string[],
  winner: GameState['winner'],
): boolean =>
  !WINS_BEFORE_SHOT.includes(winner) && checkHunterDeath(state, victims).phase === 'HUNTER_SHOT';

/**
 * KILL_PLAYER: kills the player and lovers, then ends the game or advances the phase. A hunter
 * among them shoots first; `hunterShot` checks for a winner afterwards.
 */
export const killPlayer = (
  state: GameState,
  action: Extract<Action, { type: 'KILL_PLAYER' }>,
): GameState => {
  // Kill player and cascade to lovers
  const victims = getDeathCascade([action.id], state.players);

  const newPlayers = state.players.map((p) =>
    victims.includes(p.id) ? { ...p, isAlive: false } : p,
  );

  // Check win conditions
  const allRoles = [...DEFAULT_ROLES, ...state.customRoles];
  const winner = getWinningFaction(newPlayers, allRoles, state.phase, state.round, victims);

  if (winner && !shootsFirst(state, victims, winner)) {
    return {
      ...state,
      players: newPlayers,
      nightActionLog: [...(state.nightActionLog || []), ...victims].filter(
        (v, i, a) => a.indexOf(v) === i,
      ),
      phase: 'GAME_OVER',
      winner,
    };
  }

  const phase = getNextPhase(state.phase);
  const finalState: GameState =
    phase === 'NIGHT'
      ? beginNight(state, newPlayers)
      : {
          ...state,
          players: newPlayers,
          nightActionLog: [...(state.nightActionLog || []), ...victims].filter(
            (v, i, a) => a.indexOf(v) === i,
          ),
          phase,
        };

  return checkHunterDeath(finalState, victims);
};

/** HUNTER_SHOT: resolves the first pending hunter's shot. */
export const hunterShot = (
  state: GameState,
  action: Extract<Action, { type: 'HUNTER_SHOT' }>,
): GameState => {
  const hunterId = state.pendingHunterIds[0];
  const victimId = action.targetId;
  const newPending = state.pendingHunterIds.slice(1);

  // Kill the victim and mark hunter as having shot
  const victims = getDeathCascade([victimId], state.players);
  const newPlayers = state.players.map((p) => {
    if (p.id === hunterId) {
      return { ...p, powerState: { ...p.powerState, hasShot: true } };
    }
    if (victims.includes(p.id)) {
      return { ...p, isAlive: false };
    }
    return p;
  });

  // Check win conditions after hunter shot
  const allRoles = [...DEFAULT_ROLES, ...state.customRoles];
  const winner = getWinningFaction(newPlayers, allRoles, state.phase, state.round, victims);

  // If there's a winner, end the game immediately
  if (winner) {
    return {
      ...state,
      players: newPlayers,
      phase: 'GAME_OVER',
      winner,
      pendingHunterIds: [],
      nextPhaseAfterShot: null,
    };
  }

  const nextPhase = newPending.length > 0 ? 'HUNTER_SHOT' : state.nextPhaseAfterShot || 'DAY';

  return checkHunterDeath(
    {
      ...state,
      players: newPlayers,
      pendingHunterIds: newPending,
      phase: nextPhase,
      nextPhaseAfterShot: newPending.length > 0 ? state.nextPhaseAfterShot : null,
    },
    victims,
  );
};
