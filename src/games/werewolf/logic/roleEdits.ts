import type { RoleDefinition } from './types';

/** Does the role differ from the built-in one with the same id? `false` for a custom role. */
export function isModifiedRole(role: RoleDefinition, defaultRoles: RoleDefinition[]): boolean {
  const original = defaultRoles.find((r) => r.id === role.id);
  return !!original && JSON.stringify(role) !== JSON.stringify(original);
}

/** Every role the editor lists: the built-in ones, a changed one in its place, then the custom ones. */
export function listEditableRoles(
  defaultRoles: RoleDefinition[],
  storedRoles: RoleDefinition[],
): RoleDefinition[] {
  const isBuiltIn = (id: string) => defaultRoles.some((r) => r.id === id);
  return [
    ...defaultRoles.map((role) => {
      const changed = storedRoles.find((r) => r.id === role.id);
      return changed ? { ...changed, isCustom: false } : role;
    }),
    ...storedRoles.filter((r) => !isBuiltIn(r.id)).map((r) => ({ ...r, isCustom: true })),
  ];
}

/** The stored roles after saving `role`; a built-in role without a change needs no entry. */
export function withSavedRole(
  defaultRoles: RoleDefinition[],
  storedRoles: RoleDefinition[],
  role: RoleDefinition,
): RoleDefinition[] {
  const roles = listEditableRoles(defaultRoles, storedRoles);
  const saved = roles.some((r) => r.id === role.id)
    ? roles.map((r) => (r.id === role.id ? role : r))
    : [...roles, role];
  return saved.filter(
    (r) => !defaultRoles.some((d) => d.id === r.id) || isModifiedRole(r, defaultRoles),
  );
}
