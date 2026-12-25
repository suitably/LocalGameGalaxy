import type { NightAction, Player } from './types';

/**
 * Whether the witch still has something to do after this action: she may use both potions in the
 * same night, so her turn goes on while the other one is left and has a target.
 * `players`: as they were before the action.
 */
export const witchTurnGoesOn = (players: Player[], action: NightAction): boolean => {
  const potions = players.find((p) => p.role === 'WITCH' && p.isAlive)?.powerState;
  if (action.type === 'HEAL') return !!potions?.hasKillPotion;
  if (action.type === 'KILL')
    return !!potions?.hasHealPotion && players.some((p) => p.powerState.isDeadSoon);
  return false;
};
