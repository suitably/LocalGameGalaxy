// @vitest-environment happy-dom
/** What the role editor shows as saved is stored, however the editor is closed (#2202). */
import { act } from 'react';
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { beforeEach, expect, it, vi } from 'vitest';
import { HeaderLayoutProvider } from '../../context/HeaderLayoutContext';
import { TitleProvider } from '../../context/TitleContext';
import { closeTopModal } from '../../lib/backNavigation';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { openDialogName } from '../../lib/testing/dialogName';
import { mountForTests } from '../../lib/testing/mountForTests';
import { DEFAULT_ROLES } from './logic/defaultRoles';
import { isArray } from './logic/persistedSetup';
import type { RoleDefinition } from './logic/types';
import { WerewolfGame } from './WerewolfGame';

vi.mock('react-i18next', async (original) => {
  const t = (key: string, options?: { name?: string }) =>
    options?.name ? `${key.split('.').pop()} ${options.name}` : key.split('.').pop()!;
  return {
    ...(await original<typeof import('react-i18next')>()),
    useTranslation: () => ({ t }),
  };
});
vi.mock('./hooks/useTTS', () => {
  const tts = { speak: () => {}, enabled: true, setEnabled: () => {} };
  return { useTTS: () => tts };
});
vi.mock('../../hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('../../modules/party', () => {
  const invite = () => {};
  return { useInvitePlayers: () => invite };
});

const witch = DEFAULT_ROLES.find((r) => r.id === 'WITCH')!;
const moonPriest: RoleDefinition = {
  id: 'moon',
  name: 'Moon Priest',
  description: 'Prays',
  icon: 'CUSTOM',
  alignment: 'VILLAGER',
  abilities: [],
  isCustom: true,
};

const show = mountForTests();
beforeEach(() => localStorage.clear());

const stored = () =>
  storage.getValidated(STORAGE_KEYS.WEREWOLF_CUSTOM_ROLES, isArray, null) as
    RoleDefinition[] | null;

/** The dialog on top; closed ones are gone once their transition has ended. */
const dialogs = () => [...document.querySelectorAll<HTMLElement>('.MuiDialog-root')];
const top = () => dialogs().at(-1)!;
const dialogCount = (count: number) => vi.waitFor(() => expect(dialogs()).toHaveLength(count));

/** Taps the button with this text or accessible name in the top dialog (or on the page). */
async function tap(name: string) {
  const button = [...(top() ?? document.body).querySelectorAll('button')].find(
    (b) => b.textContent === name || b.getAttribute('aria-label') === name,
  );
  if (!button) throw new Error(`no button "${name}" in: ${document.body.textContent}`);
  await act(async () => button.click());
}
async function type(label: string, value: string) {
  const { htmlFor } = [...top().querySelectorAll('label')].find((l) => l.textContent === label)!;
  await act(async () => {
    const input = document.getElementById(htmlFor) as HTMLInputElement;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
const tapBeside = () =>
  act(async () => {
    const container = top().querySelector<HTMLElement>('.MuiDialog-container')!;
    container.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    container.click();
  });
const back = () => act(async () => void closeTopModal());

async function openEditor(roles?: RoleDefinition[]) {
  if (roles) storage.setJson(STORAGE_KEYS.WEREWOLF_CUSTOM_ROLES, roles);
  await show(
    <ThemeProvider theme={createTheme()}>
      <TitleProvider>
        <HeaderLayoutProvider>
          <WerewolfGame />
        </HeaderLayoutProvider>
      </TitleProvider>
    </ThemeProvider>,
  );
  await tap('title');
}

it.each([
  ['X', () => tap('close')],
  ['Escape or the back button', back],
])('a role confirmed with Save is still there after closing with %s', async (_, close) => {
  await openEditor();
  await tap('add_role');
  await type('role_name', 'Moon Priest');
  await tap('save');
  expect(stored()).toMatchObject([{ name: 'Moon Priest', isCustom: true }]);
  await dialogCount(1);
  await close();
  await dialogCount(0);
  await tap('title');
  expect(top().textContent).toContain('Moon Priest');
});

it('stores a changed built-in role, and nothing when it was saved unchanged', async () => {
  await openEditor();
  await tap('edit_role: WITCH');
  await tap('save');
  expect(stored()).toEqual([]);
  await dialogCount(1);
  await tap('edit_role: WITCH');
  await type('role_name', 'Hexe');
  await tap('save');
  expect(stored()).toEqual([{ ...witch, name: 'Hexe' }]);
});

it('names a changed built-in role as changed in the list and the info dialogs (#2339)', async () => {
  const wolf = DEFAULT_ROLES.find((r) => r.id === 'WEREWOLF')!;
  await openEditor([
    { ...witch, name: 'Swamp Witch', description: 'Brews in the swamp.' },
    { ...wolf, name: 'Swamp Wolf', description: 'Howls in the swamp.' },
  ]);
  const items = [...top().querySelectorAll('li')].map((li) => li.textContent);
  expect(items.filter((text) => text!.includes('modified'))).toEqual([
    expect.stringMatching(/Swamp Wolf.*Howls in the swamp\./),
    expect.stringMatching(/Swamp Witch.*Brews in the swamp\./),
  ]);
  await tap('close');
  await dialogCount(0);

  for (const [button, name, text] of [
    ['role_info', 'Swamp Wolf', 'Howls in the swamp.'],
    ['role_info: Swamp Witch', 'Swamp Witch', 'Brews in the swamp.'],
    ['role_info: SEER', 'SEER', 'SEER'],
  ]) {
    await tap(button);
    expect(openDialogName()).toBe(name);
    expect(top().textContent).toContain(text);
    await tap('close');
    await dialogCount(0);
  }
});

it('deletes a custom role only after a question that names it', async () => {
  await openEditor([moonPriest]);
  await tap('delete: Moon Priest');
  expect(top().textContent).toContain('delete_role_confirm Moon Priest');
  await tap('cancel');
  expect(stored()).toEqual([moonPriest]);
  await dialogCount(1);
  await tap('delete: Moon Priest');
  await tap('delete');
  expect(stored()).toEqual([]);
});

it('resets a changed built-in role only after a question, and offers no reset for an unchanged one', async () => {
  await openEditor([{ ...witch, name: 'Hexe' }, moonPriest]);
  const reset = (id: string) =>
    top().querySelector<HTMLButtonElement>(`button[aria-label="reset: ${id}"]`);
  expect(reset('SEER')).toBeNull();
  await tap('reset: Hexe');
  expect(top().textContent).toContain('reset_role_confirm Hexe');
  expect(stored()).toHaveLength(2);
  await tap('reset');
  expect(stored()).toEqual([moonPriest]);
});

it.each([
  ['a tap beside it', tapBeside],
  ['Escape or the back button', back],
  ['Cancel', () => tap('cancel')],
])('the role form asks before %s drops typed text', async (_, close) => {
  await openEditor();
  await tap('add_role');
  await type('role_name', 'Moon Priest');
  await close();
  expect(top().textContent).toContain('discard_role_confirm');
  await tap('cancel');
  await dialogCount(2);
  expect(top().querySelector('input')!.value).toBe('Moon Priest');
  await close();
  await tap('discard_role_action');
  await dialogCount(1);
  expect(stored()).toBeNull();
});

it('the role form closes without a question when nothing was changed', async () => {
  await openEditor();
  await tap('add_role');
  await tapBeside();
  await dialogCount(1);
});
