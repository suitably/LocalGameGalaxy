// @vitest-environment happy-dom
/** The end of a game on one device says who won and who had which role (#2445). */
import { act } from 'react';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { ThemeProvider } from '@mui/material/styles';
import { beforeEach, expect, it, vi } from 'vitest';
import { HeaderLayoutProvider } from '../../context/HeaderLayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { mountForTests } from '../../lib/testing/mountForTests';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { appTheme } from '../../lib/theme';
import de from '../../../public/locales/de/translation.json';
import en from '../../../public/locales/en/translation.json';
import { DEFAULT_ROLES } from './logic/defaultRoles';
import { INITIAL_STATE, type Player, type Role, type RoleDefinition } from './logic/types';
import { WerewolfGame } from './WerewolfGame';

vi.mock('./hooks/useTTS', () => ({
  useTTS: () => ({ speak: () => {}, enabled: false, setEnabled: () => {} }),
}));
vi.mock('../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../../modules/party', () => {
  const invite = () => {};
  return { useInvitePlayers: () => invite };
});

const player = (name: string, role: Role, isAlive = true): Player => ({
  id: name,
  name,
  role,
  isAlive,
  needsToAct: false,
  powerState: {},
});
const baker: RoleDefinition = {
  id: 'custom-baker',
  name: 'Baker',
  description: 'Bakes.',
  icon: '🥐',
  alignment: 'VILLAGER',
  abilities: [],
  isCustom: true,
};
const witch = { ...DEFAULT_ROLES.find((r) => r.id === 'WITCH')!, name: 'Aunt Hilda' };

const show = mountForTests();
const i18n = i18next.createInstance();
beforeEach(async () => {
  localStorage.clear();
  await i18n.use(initReactI18next).init({
    lng: 'de',
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

async function tap(label: string) {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!button) throw new Error(`no button "${label}" in: ${document.body.textContent}`);
  await act(async () => button.click());
}

/** Continues a saved game in the vote and votes `out` out. */
async function voteOut(out: string, players: Player[]) {
  storage.setJson(STORAGE_KEYS.WEREWOLF_STATE, {
    state: {
      ...INITIAL_STATE,
      players,
      customRoles: [baker, witch],
      phase: 'VOTING',
      round: 2,
    },
    savedAt: '2026-12-31T00:00:00.000Z',
  });
  await show(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider theme={appTheme}>
        <TitleProvider>
          <HeaderLayoutProvider>
            <WerewolfGame />
          </HeaderLayoutProvider>
        </TitleProvider>
      </ThemeProvider>
    </I18nextProvider>,
  );
  await tap(i18n.t('games.werewolf.continue.continue_game'));
  await tap(out);
}

const table = [
  player('Wolfgang', 'WEREWOLF'),
  player('Selma', 'SEER'),
  player('Bernd', baker.id),
  player('Hilde', 'WITCH', false),
];
const rows = (list: string) =>
  [...document.querySelectorAll(`[aria-label="${list}"] li`)].map((li) => [
    li.querySelector('.MuiListItemText-primary')?.textContent,
    li.querySelector('.MuiListItemText-secondary')?.textContent,
  ]);

it('shows the role of every player, with the names from the role editor', async () => {
  await voteOut('Selma', table);
  expect(document.body.textContent).toContain('Die Werwölfe gewinnen!');
  expect(rows('Alle Rollen')).toEqual([
    ['Wolfgang', 'Werwolf'],
    ['Selma', 'Seherin'],
    ['Bernd', 'Baker'],
    ['Hilde', 'Aunt Hilda'],
  ]);
  // An own role has its own icon, not its id.
  expect(document.body.textContent).toContain('🥐');
  expect(document.body.textContent).not.toContain(baker.id);
});

it('speaks English too', async () => {
  await i18n.changeLanguage('en');
  await voteOut('Wolfgang', table);
  expect(document.body.textContent).toContain('The village wins!');
  expect(rows('All roles')[0]).toEqual(['Wolfgang', 'Werewolf']);
});
