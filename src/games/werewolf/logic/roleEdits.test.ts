import { expect, it } from 'vitest';
import { DEFAULT_ROLES } from './defaultRoles';
import { isModifiedRole, listEditableRoles, withSavedRole } from './roleEdits';
import type { RoleDefinition } from './types';

const witch = DEFAULT_ROLES.find((r) => r.id === 'WITCH')!;
const hexe = { ...witch, name: 'Hexe' };
const priest: RoleDefinition = { ...witch, id: 'priest', name: 'Priest', isCustom: true };

it('lists a changed built-in role in its place and custom roles at the end', () => {
  const roles = listEditableRoles(DEFAULT_ROLES, [priest, hexe]);
  expect(roles).toHaveLength(DEFAULT_ROLES.length + 1);
  expect(roles[DEFAULT_ROLES.indexOf(witch)]).toEqual(hexe);
  expect(roles.at(-1)).toEqual(priest);
});

it('only a built-in role that differs counts as modified', () => {
  expect(isModifiedRole(hexe, DEFAULT_ROLES)).toBe(true);
  expect(isModifiedRole({ ...witch }, DEFAULT_ROLES)).toBe(false);
  expect(isModifiedRole(priest, DEFAULT_ROLES)).toBe(false);
});

it('saving adds or replaces a role and drops a built-in one that is as before', () => {
  expect(withSavedRole(DEFAULT_ROLES, [], priest)).toEqual([priest]);
  const renamed = { ...priest, name: 'Monk' };
  expect(withSavedRole(DEFAULT_ROLES, [hexe, priest], renamed)).toEqual([hexe, renamed]);
  expect(withSavedRole(DEFAULT_ROLES, [hexe, priest], { ...witch })).toEqual([priest]);
});
