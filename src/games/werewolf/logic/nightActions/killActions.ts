import { DEFAULT_ROLES } from '../defaultRoles';
import type { Player, Role, RoleDefinition } from '../types';
import { isWerewolf, isWerewolfRole } from '../utils';
import type { NightActionOf, NightDraft, NightHandler } from './types';

/** Living Dorfmatratzen who sleep at this player's place: they share the host's fate. */
const guestsOf = (hostId: string, players: Player[]): string[] =>
  players
    .filter((p) => p.role === 'DORFMATRATZE' && p.powerState.sleepingAt === hostId && p.isAlive)
    .map((p) => p.id);

/**
 * Whether the attacker finds a guest of `hostId` in its own bed: the Ripper, or the White Werewolf
 * who hunts as the last of the pack. Otherwise a game with only one of them and the Dorfmatratze
 * left never ends.
 */
const isInKillersBed = (
  hostId: string,
  attacker: Role,
  players: Player[],
  allRoles: RoleDefinition[],
): boolean => {
  const hostRole = players.find((p) => p.id === hostId)?.role;
  if (attacker === 'RIPPER') return hostRole === 'RIPPER';
  if (attacker !== 'WEREWOLF' || hostRole !== 'WHITE_WEREWOLF') return false;
  return players.every((p) => p.id === hostId || !p.isAlive || !isWerewolf(p, allRoles));
};

type Handler<K extends NightActionOf['type']> = NightHandler<NightActionOf<K>>;

/** Each witch potion works once per game. */
const spendWitchPotion = (draft: NightDraft, potion: 'hasHealPotion' | 'hasKillPotion') => {
  draft.players = draft.players.map((p) =>
    p.role === 'WITCH' ? { ...p, powerState: { ...p.powerState, [potion]: false } } : p,
  );
};

export const handleKill: Handler<'KILL'> = (draft, nightAction, role, state) => {
  // Add to night action log to be processed in morning
  if (!nightAction.targetId) return;
  // Spent even when the kill has no effect below (a target who is not at home).
  if (role === 'WITCH') spendWitchPotion(draft, 'hasKillPotion');
  const targetPlayer = state.players.find((p) => p.id === nightAction.targetId);
  // The witch's poison is no attack: protection does not stop it.
  if (role !== 'WITCH' && targetPlayer?.powerState?.isProtected) {
    // Target is protected, kill fails
    return;
  }

  // Dorfmatratze Survival Check
  // If Dorfmatratze is not home (has sleepingAt set to someone else) AND is the target
  const allRoles = [...DEFAULT_ROLES, ...state.customRoles];
  const hostId = targetPlayer?.powerState.sleepingAt;
  if (
    targetPlayer?.role === 'DORFMATRATZE' &&
    hostId &&
    hostId !== targetPlayer.id &&
    !isInKillersBed(hostId, role, state.players, allRoles)
  ) {
    // She is not home, so she survives
    return;
  }

  // Wise Elder Survival Check
  if (
    targetPlayer?.role === 'WISE' &&
    targetPlayer.powerState.canSurviveWerewolf &&
    isWerewolfRole(role, allRoles)
  ) {
    // Use up survival and don't kill
    draft.players = draft.players.map((p) =>
      p.id === targetPlayer.id
        ? { ...p, powerState: { ...p.powerState, canSurviveWerewolf: false } }
        : p,
    );
    // Also add a special decision so it shows in summary
    draft.nightDecisions.push({ role: 'WISE', action: { type: 'SURVIVE' } });
    return;
  }

  draft.nightActionLog.push(nightAction.targetId);

  // Linked Death: Check if any Dorfmatratze is sleeping at the target's house
  const linkedMatratzen = state.players.filter(
    (p) =>
      p.role === 'DORFMATRATZE' && p.powerState.sleepingAt === nightAction.targetId && p.isAlive,
  );

  linkedMatratzen.forEach((matratze) => {
    if (!draft.nightActionLog.includes(matratze.id)) {
      draft.nightActionLog.push(matratze.id);
      // Mark Matratze as dead soon too
      if (role === 'WITCH') return;
      draft.players = draft.players.map((p) =>
        p.id === matratze.id ? { ...p, powerState: { ...p.powerState, isDeadSoon: true } } : p,
      );
    }
  });

  // Mark as dead soon for the witch to see. Her own poison is not: she could undo it with the other
  // potion, or be offered its target instead of the wolves' victim.
  if (role === 'WITCH') return;
  draft.players = draft.players.map((p) =>
    p.id === nightAction.targetId ? { ...p, powerState: { ...p.powerState, isDeadSoon: true } } : p,
  );
};

export const handleInfect: Handler<'INFECT'> = (draft, nightAction, _role, state) => {
  // Black Werewolf infects a player - they join the werewolf pack
  const infectedTargetId = nightAction.targetId;

  // Identify collateral victims who were supposed to die with this target (e.g. Dorfmatratze)
  const collateralVictimIds = guestsOf(infectedTargetId, state.players);

  draft.players = draft.players.map((p) => {
    if (p.id === infectedTargetId) {
      // Uses are counted by position in the old role's abilities; they mean nothing in the new one
      return {
        ...p,
        role: 'WEREWOLF',
        powerState: {
          ...p.powerState,
          abilityUses: undefined,
          isInfected: true,
          isDeadSoon: false,
        },
      };
    }
    if (collateralVictimIds.includes(p.id)) {
      return { ...p, powerState: { ...p.powerState, isDeadSoon: false } };
    }
    if (p.role === 'BLACK_WEREWOLF') {
      return { ...p, powerState: { ...p.powerState, hasInfected: false } };
    }
    return p;
  });

  // Remove from death log since they are now infected instead of killed
  const victimsToRemove = [infectedTargetId, ...collateralVictimIds];
  draft.nightActionLog = draft.nightActionLog.filter((id) => !victimsToRemove.includes(id));
};

export const handleHeal: Handler<'HEAL'> = (draft, nightAction, role, state) => {
  if (role === 'WITCH') spendWitchPotion(draft, 'hasHealPotion');
  // Whoever sleeps there was only dying because of the attack on the host
  const saved = [nightAction.targetId, ...guestsOf(nightAction.targetId, state.players)];
  draft.players = draft.players.map((p) =>
    saved.includes(p.id) ? { ...p, powerState: { ...p.powerState, isDeadSoon: false } } : p,
  );
  // Remove from log if it was there
  draft.nightActionLog = draft.nightActionLog.filter((id) => !saved.includes(id));
};

export const handleBurn: Handler<'BURN'> = (draft, _action, _role, state) => {
  // Burn all oiled players: add them to the night log so they die in the morning
  const oiledPlayerIds = state.players
    .filter((p) => p.isAlive && p.powerState.isOiled)
    .map((p) => p.id);

  oiledPlayerIds.forEach((id) => {
    if (!draft.nightActionLog.includes(id)) {
      draft.nightActionLog.push(id);
    }
  });

  // Also mark them dead soon for visibility, though they will die at daybreak
  draft.players = draft.players.map((p) =>
    oiledPlayerIds.includes(p.id) ? { ...p, powerState: { ...p.powerState, isDeadSoon: true } } : p,
  );
};
