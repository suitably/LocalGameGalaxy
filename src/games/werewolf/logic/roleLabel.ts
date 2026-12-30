import type { TFunction } from 'i18next';
import { DEFAULT_ROLES } from './defaultRoles';
import type { Role, RoleDefinition } from './types';

/**
 * Name and text of a role as the table sees them: what was written in the role editor first.
 * A built-in role edited there keeps the translation of what was not rewritten: its entry in
 * `customRoles` then still holds the English words of `DEFAULT_ROLES`.
 */
export function roleLabel(
  role: Role | null,
  customRoles: RoleDefinition[],
  t: TFunction,
): { name: string; description: string } {
  const stored = customRoles.find((r) => r.id === role);
  const builtIn = DEFAULT_ROLES.find((r) => r.id === role);
  if (stored && !builtIn) return { name: stored.name, description: stored.description };

  const renamed = stored?.name && stored.name !== builtIn?.name;
  const rewritten = stored && stored.description !== builtIn?.description;
  return {
    name: renamed ? stored.name : t(`games.werewolf.roles.${role}`),
    description: rewritten ? stored.description : t(`games.werewolf.role_descriptions.${role}`),
  };
}
