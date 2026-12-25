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

/**
 * Whether the role has no use of this ability left in this game. A pack shares its uses: whoever
 * joined it later (infected, thief) has a lower count, so the highest one of all holders counts.
 */
export const isAbilityUsedUp = (
  players: Player[],
  role: RoleDefinition,
  ability: Ability,
): boolean => {
  if (ability.usesPerGame === undefined) return false;
  const position = role.abilities.indexOf(ability);
  const uses = players
    .filter((p) => p.role === role.id)
    .map((p) => p.powerState.abilityUses?.[position] ?? 0);
  return Math.max(0, ...uses) >= ability.usesPerGame;
};
