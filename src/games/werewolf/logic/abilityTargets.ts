import type { Ability, NightAction, PlayerId } from './types';

type AbilityType = NightAction['type'];

/** Abilities that always choose the same number of players, whatever the role definition says. */
const FIXED_TARGET_COUNTS: Partial<Record<AbilityType, number>> = {
  CHOOSE_CAMP: 0,
  BURN: 0,
  PEEK: 0,
  SURVIVE: 0,
  NONE: 0,
  STEAL_ROLE: 1,
  SLEEP: 1,
  LINK_LOVERS: 2,
  COMPARE_CAMPS: 2,
};

export const hasFixedTargetCount = (type: AbilityType): boolean => type in FIXED_TARGET_COUNTS;

/** How many players an ability chooses. PROTECT without a target protects the acting player. */
export const getTargetCount = ({ type, targetCount }: Ability): number =>
  FIXED_TARGET_COUNTS[type] ?? Math.max(targetCount || 0, type === 'PROTECT' ? 0 : 1);

/** The night actions of one use of an ability in the shape its handler expects. */
export function getAbilityActions(
  type: Exclude<AbilityType, 'CHOOSE_CAMP'>,
  targets: PlayerId[],
  self: PlayerId,
): NightAction[] {
  switch (type) {
    case 'LINK_LOVERS':
    case 'COMPARE_CAMPS':
      return [{ type, targetIds: [targets[0], targets[1]] }];
    case 'GIVE_EGG':
    case 'OIL':
      return [{ type, targetIds: targets }];
    case 'BURN':
    case 'PEEK':
    case 'SURVIVE':
    case 'NONE':
      return [{ type }];
    case 'PROTECT':
      return (targets.length > 0 ? targets : [self]).map((targetId) => ({ type, targetId }));
    default:
      return targets.map((targetId) => ({ type, targetId }));
  }
}
