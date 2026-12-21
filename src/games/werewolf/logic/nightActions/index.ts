import { DEFAULT_ROLES } from '../defaultRoles';
import type { GameState, NightAction, Role } from '../types';
import { getWinningFaction } from '../utils';
import { handleBurn, handleHeal, handleInfect, handleKill } from './killActions';
import {
  handleChooseCamp,
  handleCurse,
  handleGiveEgg,
  handleLinkLovers,
  handleOil,
  handleProtect,
  handleSleep,
  handleStealRole,
} from './statusActions';
import type { NightDraft, NightHandler, NightHandlerMap } from './types';

/** Informational / marker actions: logged to nightDecisions without player state mutations. */
const noop: NightHandler = () => {};

const NIGHT_HANDLERS: NightHandlerMap = {
  KILL: handleKill,
  INFECT: handleInfect,
  HEAL: handleHeal,
  PROTECT: handleProtect,
  LINK_LOVERS: handleLinkLovers,
  GIVE_EGG: handleGiveEgg,
  CHOOSE_CAMP: handleChooseCamp,
  OIL: handleOil,
  BURN: handleBurn,
  STEAL_ROLE: handleStealRole,
  CURSE: handleCurse,
  SLEEP: handleSleep,
  CHECK_ROLE: noop,
  COMPARE_CAMPS: noop,
  PEEK: noop,
  SURVIVE: noop,
  NONE: noop,
};

/** Applies one NIGHT_ACTION to the state (collect only; resolution happens at daybreak). */
export const applyNightAction = (
  state: GameState,
  nightAction: NightAction,
  role: Role,
): GameState => {
  const draft: NightDraft = {
    players: [...state.players],
    nightActionLog: [...state.nightActionLog],
    nightDecisions: [...state.nightDecisions],
  };
  const handler = (NIGHT_HANDLERS[nightAction.type] as NightHandler | undefined) ?? noop;
  handler(draft, nightAction, role, state);

  const tempState: GameState = {
    ...state,
    players: draft.players,
    nightActionLog: draft.nightActionLog,
    nightDecisions: [...draft.nightDecisions, { role, action: nightAction }],
  };

  // Check if this action caused a win condition (e.g. Easter Bunny)
  const allRoles = [...DEFAULT_ROLES, ...state.customRoles];
  const winResult = getWinningFaction(draft.players, allRoles, state.phase, state.round);
  return winResult ? { ...tempState, phase: 'GAME_OVER', winner: winResult } : tempState;
};
