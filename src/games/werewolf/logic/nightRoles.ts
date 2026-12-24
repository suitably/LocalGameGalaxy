import type { Ability, NightTurn, Player, Role, RoleDefinition } from './types';
import { DEFAULT_ROLES } from './defaultRoles';
import { isWerewolf } from './utils';

export const NIGHT_ROLE_ORDER: Role[] = [
  'CUPID',
  'THIEF',
  'WOLFDOG',
  'GUARDIAN',
  'SURVIVOR',
  'DORFMATRATZE',
  'WEREWOLF',
  'BLACK_WEREWOLF',
  'WHITE_WEREWOLF',
  'WITCH',
  'SEER',
  'DETECTIVE',
  'BLACK_CAT',
  'EASTER_BUNNY',
  'PYROMANIAC',
  'RIPPER',
];

const FIRST_NIGHT_ONLY: Role[] = ['THIEF', 'CUPID', 'WOLFDOG'];

/** Abilities of a role definition that may be used in the given round. */
export const getActiveAbilities = (def: RoleDefinition, round: number): Ability[] =>
  (def.abilities || []).filter((ability) => {
    if (ability.timing === 'FIRST_NIGHT' && round > 1) return false;
    if (ability.timing === 'ROUND_NUMBER' && ability.roundNumber !== round) return false;
    return true;
  });

/** Built-in roles, then custom ones. An edited built-in role has the same id and keeps its place. */
const getCallingOrder = (customRoles: RoleDefinition[]): Role[] => [
  ...new Set<Role>([...NIGHT_ROLE_ORDER, ...customRoles.map((cr) => cr.id)]),
];

/** Roles that have to act this night, each once and in calling order. */
export const getNightRolesToAct = (
  players: Player[],
  customRoles: RoleDefinition[],
  round: number,
  nightActionLog: string[],
): Role[] => {
  const standardRoles = NIGHT_ROLE_ORDER.filter((role) => {
    const exists = players.some((p) => p.role === role);
    if (!exists && role !== 'WEREWOLF' && role !== 'BLACK_WEREWOLF') return false;
    if (FIRST_NIGHT_ONLY.includes(role) && round > 1) return false;

    if (role === 'WEREWOLF') {
      const allRoles = [...DEFAULT_ROLES, ...customRoles];
      return players.some((p) => isWerewolf(p, allRoles) && p.isAlive);
    }

    if (role === 'BLACK_WEREWOLF') {
      const blackWolf = players.find((p) => p.role === 'BLACK_WEREWOLF' && p.isAlive);
      // Black wolf acts only if they have their power AND there is a victim to infect
      return !!blackWolf && blackWolf.powerState.hasInfected === true && nightActionLog.length > 0;
    }

    return players.some((p) => p.role === role && p.isAlive);
  });

  const activeCustomRoles = customRoles
    .filter(
      (cr) =>
        players.some((p) => p.role === cr.id && p.isAlive) &&
        getActiveAbilities(cr, round).length > 0,
    )
    .map((cr) => cr.id as Role);

  const toAct = new Set<Role>([...standardRoles, ...activeCustomRoles]);
  return getCallingOrder(customRoles).filter((role) => toAct.has(role));
};

/**
 * The role to call after `lastCalled` (`null` at nightfall), or `undefined` when the night is over.
 * It goes by the calling order, not by a position in `rolesToAct`: actions add roles to that list
 * (the black werewolf once there is a victim) and remove them (a stolen or infected role).
 */
export const getNextNightRole = (
  rolesToAct: Role[],
  customRoles: RoleDefinition[],
  lastCalled: Role | null,
): Role | undefined => {
  if (lastCalled === null) return rolesToAct[0];
  const callingOrder = getCallingOrder(customRoles);
  const last = callingOrder.indexOf(lastCalled);
  return rolesToAct.find((role) => callingOrder.indexOf(role) > last);
};

/** The role whose turn it is on one device, or `undefined` when nobody is left to call. */
export const getRoleOnTurn = (
  rolesToAct: Role[],
  customRoles: RoleDefinition[],
  turn: NightTurn | undefined,
): Role | undefined =>
  turn && !turn.done ? turn.role : getNextNightRole(rolesToAct, customRoles, turn?.role ?? null);
