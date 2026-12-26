import { describe, expect, it } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';

/** A name is all a player sees on the role card: no "(DEV)" or "(BETA)" behind it (#1720). */
describe.each([
  ['de', de.games.werewolf.roles],
  ['en', en.games.werewolf.roles],
])('role names in %s', (_language, roles) => {
  it.each(Object.entries(roles))('%s has no status tag', (_role, name) => {
    expect(name).not.toMatch(/[()[\]]/);
  });
});
