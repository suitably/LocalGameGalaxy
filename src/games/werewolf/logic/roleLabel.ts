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

/** The role as the form of the role editor shows it: with the words the table sees. */
export function withShownWords(role: RoleDefinition, t: TFunction): RoleDefinition {
  return { ...role, ...roleLabel(role.id, [role], t) };
}

/**
 * The role as it is stored after the form: a name or text of a built-in role that is still the
 * translation goes back to the words of `DEFAULT_ROLES`, so it is not taken for rewritten.
 */
export function withStoredWords(role: RoleDefinition, t: TFunction): RoleDefinition {
  const builtIn = DEFAULT_ROLES.find((r) => r.id === role.id);
  if (!builtIn) return role;
  const translated = roleLabel(role.id, [], t);
  return {
    ...role,
    name: role.name === translated.name ? builtIn.name : role.name,
    description:
      role.description === translated.description ? builtIn.description : role.description,
  };
}
