import type { Ability, Player, Role, RoleDefinition } from './types';

/** Counts one use of an ability (its position in `RoleDefinition.abilities`) for everyone with the role. */
export const countAbilityUse = (players: Player[], role: Role, ability: number): Player[] =>
  players.map((p) => {
    if (p.role !== role) return p;
    const abilityUses = p.powerState.abilityUses ?? {};
    return {
      ...p,
      powerState: {
        ...p.powerState,
        abilityUses: { ...abilityUses, [ability]: (abilityUses[ability] ?? 0) + 1 },
      },
    };
  });

/** Whether the living player with the role has no use of this ability left in this game. */
export const isAbilityUsedUp = (
  players: Player[],
  role: RoleDefinition,
  ability: Ability,
): boolean => {
  if (ability.usesPerGame === undefined) return false;
  const holder = players.find((p) => p.role === role.id && p.isAlive);
  const uses = holder?.powerState.abilityUses?.[role.abilities.indexOf(ability)] ?? 0;
  return uses >= ability.usesPerGame;
};
