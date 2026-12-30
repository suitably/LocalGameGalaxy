/** A role edited in the role editor keeps its own words, and only those (#2339). */
import type { TFunction } from 'i18next';
import { expect, it } from 'vitest';
import { DEFAULT_ROLES } from './defaultRoles';
import { roleLabel } from './roleLabel';
import type { RoleDefinition } from './types';

const t = ((key: string) => key.replace('games.werewolf.', '')) as unknown as TFunction;
const witch = DEFAULT_ROLES.find((r) => r.id === 'WITCH')!;
const translated = { name: 'roles.WITCH', description: 'role_descriptions.WITCH' };

it.each<[string, Partial<RoleDefinition>, Partial<typeof translated>]>([
  ['nothing', {}, {}],
  ['only its camp', { alignment: 'WEREWOLF' }, {}],
  ['its name', { name: 'Swamp Witch' }, { name: 'Swamp Witch' }],
  ['its text', { description: 'Brews.' }, { description: 'Brews.' }],
  ['its text, now empty', { description: '' }, { description: '' }],
  ['its name, now empty', { name: '' }, {}],
])('a built-in role with %s changed', (_, change, own) => {
  expect(roleLabel('WITCH', [{ ...witch, ...change }], t)).toEqual({ ...translated, ...own });
});

it('a built-in role without an entry is translated', () => {
  expect(roleLabel('WITCH', [], t)).toEqual(translated);
});

it('a custom role has its own words, also without a name', () => {
  const custom = { ...witch, id: 'uuid-1', name: '', description: 'Knows.', isCustom: true };
  expect(roleLabel('uuid-1', [custom], t)).toEqual({ name: '', description: 'Knows.' });
});
