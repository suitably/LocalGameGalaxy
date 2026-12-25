import type { TFunction } from 'i18next';
import type { Role, RoleDefinition } from './types';

/** Name and text of a role as the table sees them: a role made or edited in the role editor first. */
export function roleLabel(
  role: Role | null,
  customRoles: RoleDefinition[],
  t: TFunction,
): { name: string; description: string } {
  const custom = customRoles.find((r) => r.id === role);
  return {
    name: custom?.name || t(`games.werewolf.roles.${role}`),
    description: custom ? custom.description : t(`games.werewolf.role_descriptions.${role}`),
  };
}
