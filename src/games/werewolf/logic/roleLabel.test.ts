/** A role edited in the role editor keeps its own words, and only those (#2339). */
import type { TFunction } from 'i18next';
import { expect, it } from 'vitest';
import { DEFAULT_ROLES } from './defaultRoles';
import { roleLabel, withShownWords, withStoredWords } from './roleLabel';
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

it.each<[string, Partial<RoleDefinition>]>([
  ['as delivered', {}],
  ['with another camp', { alignment: 'WEREWOLF' }],
  ['with another name', { name: 'Swamp Witch' }],
  ['with another text', { description: 'Brews.' }],
  ['without a text', { description: '' }],
])(
  'the form shows a built-in role %s in its words and stores it as it was (#2353)',
  (_, change) => {
    const role = { ...witch, ...change };
    const shown = withShownWords(role, t);
    expect(shown).toEqual({ ...role, ...roleLabel('WITCH', [role], t) });
    expect(JSON.stringify(withStoredWords(shown, t))).toBe(JSON.stringify(role));
  },
);

it('the form leaves the words of a custom role alone (#2353)', () => {
  const custom = { ...witch, id: 'uuid-1', name: 'roles.WITCH', isCustom: true };
  expect(withStoredWords(withShownWords(custom, t), t)).toEqual(custom);
});
