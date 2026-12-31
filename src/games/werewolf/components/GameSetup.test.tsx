/** The card where the roles are chosen is not named after the later step that shows them (#2381). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { localeT } from '../../../lib/testing/localeT';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { GameSetup } from './GameSetup';

const lang = vi.hoisted(() => ({ current: 'en' as 'en' | 'de' }));
vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: localeT(lang.current), i18n: { language: lang.current } }),
}));

const show = mountForTests();
const nothing = () => {};

it.each([
  ['en', 'Roles'],
  ['de', 'Rollen'],
] as const)(
  'the role card of the setup is headed by what is chosen (%s)',
  async (language, title) => {
    lang.current = language;
    await show(
      <GameSetup
        players={[]}
        onAddPlayer={nothing}
        onRemovePlayer={nothing}
        onRenamePlayer={nothing}
        onClearAllPlayers={nothing}
        onStartGame={nothing}
        customRoles={[]}
        onSaveCustomRoles={nothing}
      />,
    );
    const headings = [...document.querySelectorAll('h6')].map((h) => h.textContent);
    expect(headings).toContain(title);
    expect(headings).not.toContain(localeT(language)('games.werewolf.role_reveal'));
  },
);
