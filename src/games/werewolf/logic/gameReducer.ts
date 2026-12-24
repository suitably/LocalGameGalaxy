import { INITIAL_STATE, getNextPhase } from './types';
import type { GameState, Role, Action, PlayerPowerState } from './types';
import { generateUUID } from '../../../lib/uuid';
import { shuffle } from '../../../lib/utils/shuffle';
import { getDeathCascade, getWinningFaction } from './utils';
import { applyNightAction } from './nightActions';
import { countAbilityUse } from './abilityUses';
import {
  checkHunterDeath,
  hunterShot,
  killPlayer,
  shootsFirst,
  transformAngel,
} from './deathResolution';
import { DEFAULT_ROLES } from './defaultRoles';

/**
 * `gameReducer` — Werewolf Game State Reducer
 *
 * Pure Redux-pattern reducer that manages all Werewolf game state transitions.
 * All game logic passes through this single function — it is the authoritative
 * source of truth for the game's state machine.
 *
 * ## Key Action Groups
 *
 * ### Setup Actions
 * - `ADD_PLAYER` / `REMOVE_PLAYER` / `RENAME_PLAYER` / `CLEAR_ALL_PLAYERS`: Manage the player list before the game starts.
 * - `START_GAME`: Shuffles and assigns roles; initializes per-role `powerState` fields.
 * - `SAVE_CUSTOM_ROLES`: Persists the user-defined custom role library into the state.
 *
 * ### Phase Transitions
 * - `NEXT_PHASE`: Advances the game phase following the sequence:
 *   `SETUP → ROLE_REVEAL → NIGHT → DAY → VOTING → NIGHT → ...`
 *   On `NIGHT → DAY`: Night decisions are **resolved in full** before the phase changes.
 *
 * ### Night Action Collection
 * - `NIGHT_ACTION`: Each role submits one `NightDecision` per night turn. Actions are
 *   collected into `nightDecisions[]` and resolved atomically when NEXT_PHASE fires.
 * - `NIGHT_TURN`: One device only: keeps which role was called last and whether it is done.
 *
 * ### Night Resolution Order (inside NEXT_PHASE, NIGHT→DAY)
 * 1. Guardian / Survivor protections applied.
 * 2. Werewolf KILL applied (blocked by protection).
 * 3. Witch HEAL overrides kill; Witch KILL applied.
 * 4. Black Werewolf INFECT applied.
 * 5. Pyromaniac BURN applied to all oiled targets.
 * 6. Death cascade via `getDeathCascade()` (Lovers die together).
 * 7. Win condition evaluated via `getWinningFaction()`.
 * 8. Hunter `HUNTER_SHOT` phase injected if a Hunter was killed, unless the game is over without
 *    the shot (`shootsFirst()`).
 *
 * @param state - The current immutable `GameState`.
 * @param action - A discriminated union `Action` describing the transition.
 * @returns A new `GameState` object; never mutates the input.
 */
export const gameReducer = (state: GameState, action: Action): GameState => {
  switch (action.type) {
    case 'ADD_PLAYER':
      return {
        ...state,
        players: [
          ...state.players,
          {
            id: generateUUID(),
            name: action.name,
            role: null,
            isAlive: true,
            needsToAct: false,
            powerState: {},
          },
        ],
      };

    case 'REMOVE_PLAYER':
      return {
        ...state,
        players: state.players.filter((p) => p.id !== action.id),
      };

    case 'RENAME_PLAYER':
      return {
        ...state,
        players: state.players.map((p) => (p.id === action.id ? { ...p, name: action.name } : p)),
      };

    case 'CLEAR_ALL_PLAYERS':
      return {
        ...state,
        players: [],
      };

    case 'START_GAME': {
      const { roles } = action;
      const shuffledRoles = shuffle(roles);

      // Assign roles to ALL players and initialize power states
      const newPlayers = state.players.map((p, idx) => {
        const role = (shuffledRoles[idx] || 'VILLAGER') as Role;
        const powerState: PlayerPowerState = {};

        if (role === 'WITCH') {
          powerState.hasHealPotion = true;
          powerState.hasKillPotion = true;
        } else if (role === 'SURVIVOR') {
          powerState.protectionsLeft = 2;
        } else if (role === 'WISE') {
          powerState.canSurviveWerewolf = true;
        } else if (role === 'BLACK_WEREWOLF') {
          powerState.hasInfected = true;
        }

        // Initialize custom role power states dynamically based on abilities
        const customRole = state.customRoles.find((cr) => cr.id === role);
        if (customRole && customRole.abilities) {
          customRole.abilities.forEach((ab) => {
            if (ab.type === 'HEAL') powerState.hasHealPotion = true;
            if (ab.type === 'KILL') powerState.hasKillPotion = true;
            if (ab.type === 'PROTECT') powerState.protectionsLeft = ab.usesPerGame ?? 2;
            if (ab.type === 'INFECT') powerState.hasInfected = true;
          });
        }

        return {
          ...p,
          role,
          isAlive: true,
          powerState,
          needsToAct: false,
        };
      });

      return {
        ...state,
        players: newPlayers,
        phase: 'ROLE_REVEAL',
        round: 0, // Round 0 for setup/reveal
        currentTurnPlayerId: newPlayers[0].id,
      };
    }

    case 'NEXT_PHASE': {
      const { phase, incrementRound } = getNextPhase(state.phase);
      let newPlayers = state.players;
      let victims: string[] = [];
      let nightLog = state.nightActionLog;

      // Process deaths from night action log when transitioning to day
      if (phase === 'DAY') {
        victims = getDeathCascade(state.nightActionLog, state.players);
        newPlayers = state.players.map((p) =>
          victims.includes(p.id) ? { ...p, isAlive: false } : p,
        );
        // Update log to include cascade victims
        nightLog = victims;

        // Clear temporary night flags
        newPlayers = newPlayers.map((p) => ({
          ...p,
          powerState: {
            ...p.powerState,
            isProtected: false,
            isDeadSoon: false,
            sleepingAt: undefined,
          },
        }));
      }

      const newState = {
        ...state,
        players: newPlayers,
        phase,
        round: incrementRound ? state.round + 1 : state.round,
        nightActionLog: phase === 'NIGHT' ? [] : nightLog, // Clear log at start of night
        nightDecisions: phase === 'NIGHT' ? [] : state.nightDecisions, // Clear decisions at start of night
        nightTurn: undefined, // Every night starts with the first role
      };

      if (phase === 'NIGHT') newState.players = transformAngel(state, newState.players, phase);

      if (phase !== 'DAY') return newState;

      // Daybreak win; a hunter shoots first where the shot can matter (`hunterShot` checks again)
      const winner = getWinningFaction(newPlayers, [...DEFAULT_ROLES, ...state.customRoles]);
      return winner && !shootsFirst(newState, victims, winner)
        ? { ...newState, phase: 'GAME_OVER', winner }
        : checkHunterDeath(newState, victims);
    }

    case 'KILL_PLAYER':
      return killPlayer(state, action);

    case 'NIGHT_ACTION': {
      const { action: nightAction, role, ability } = action;
      // Counted first: the action itself may change the player's role
      const players =
        ability === undefined ? state.players : countAbilityUse(state.players, role, ability);
      return applyNightAction({ ...state, players }, nightAction, role);
    }

    case 'NIGHT_TURN':
      return { ...state, nightTurn: action.turn };

    case 'HUNTER_SHOT':
      return hunterShot(state, action);

    case 'RESET_GAME':
      return {
        ...INITIAL_STATE,
        players: state.players.map((p) => ({
          id: p.id,
          name: p.name,
          role: null,
          isAlive: true,
          needsToAct: false,
          powerState: {},
        })),
        customRoles: state.customRoles,
      };

    case 'RESTORE_STATE':
      return {
        ...action.state,
        customRoles: action.state.customRoles || [],
        nightDecisions: action.state.nightDecisions || [],
      };

    case 'SAVE_CUSTOM_ROLES':
      return {
        ...state,
        customRoles: action.roles,
      };

    default:
      return state;
  }
};
