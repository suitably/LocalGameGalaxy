// @vitest-environment happy-dom
/** The role editor's form speaks the app's language and stores no translation (#2353). */
import { act, useState } from 'react';
import i18next from 'i18next';
import { I18nextProvider, initReactI18next } from 'react-i18next';
import { beforeEach, expect, it, vi } from 'vitest';
import de from '../../../../public/locales/de/translation.json';
import en from '../../../../public/locales/en/translation.json';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { DEFAULT_ROLES } from '../logic/defaultRoles';
import type { RoleDefinition } from '../logic/types';
import { RoleEditor } from './RoleEditor';

const witch = DEFAULT_ROLES.find((r) => r.id === 'WITCH')!;
const words = { de: de.games.werewolf, en: en.games.werewolf };
const i18n = i18next.createInstance();
const show = mountForTests();
let stored: RoleDefinition[];

beforeEach(async () => {
  await i18n.use(initReactI18next).init({
    lng: 'de',
    resources: { de: { translation: de }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

function Editor({ initial }: { initial: RoleDefinition[] }) {
  const [roles, setRoles] = useState(initial);
  const save = (next: RoleDefinition[]) => {
    stored = next;
    setRoles(next);
  };
  return (
    <RoleEditor
      customRoles={roles}
      defaultRoles={DEFAULT_ROLES}
      onSaveRoles={save}
      onClose={() => {}}
    />
  );
}

const forms = () => [...document.querySelectorAll<HTMLElement>('.MuiDialog-root')];
const formCount = (count: number) => vi.waitFor(() => expect(forms()).toHaveLength(count));

async function tap(name: string) {
  const button = [...(forms().at(-1) ?? document.body).querySelectorAll('button')].find(
    (b) => b.textContent === name || b.getAttribute('aria-label') === name,
  );
  if (!button) throw new Error(`no button "${name}" in: ${document.body.textContent}`);
  await act(async () => button.click());
}

/** Opens the form of a built-in role, by the name it has in the list. */
async function openForm(name: string, initial: RoleDefinition[] = []) {
  stored = initial;
  await show(
    <I18nextProvider i18n={i18n}>
      <Editor initial={initial} />
    </I18nextProvider>,
  );
  await tap(`${words.de.ui.editor.edit_role}: ${name}`);
}

function field(label: string) {
  const { htmlFor } = [...forms()[0].querySelectorAll('label')].find(
    (l) => l.textContent === label,
  )!;
  return document.getElementById(htmlFor) as HTMLInputElement | HTMLTextAreaElement;
}
const nameField = () => field(words.de.ui.editor.role_name);
const textField = () => field(words.de.ui.editor.description);

const type = (input: HTMLInputElement | HTMLTextAreaElement, value: string) =>
  act(async () => {
    const { prototype } = input.constructor as typeof HTMLInputElement;
    Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

it('shows a built-in role in the language of the app', async () => {
  await openForm('Hexe');
  expect(nameField().value).toBe('Hexe');
  expect(textField().value).toBe(words.de.role_descriptions.WITCH);
});

it('lists the roles to inherit from as the editor names them', async () => {
  const seer = DEFAULT_ROLES.find((r) => r.id === 'SEER')!;
  await openForm('Hexe', [{ ...seer, name: 'Orakel' }]);
  await act(async () => {
    forms()[0]
      .querySelector('[role="combobox"]')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  });
  const options = [...document.querySelectorAll('[role="option"]')].map((o) =>
    o.textContent!.trim(),
  );
  expect(options).toEqual(expect.arrayContaining(['Werwolf', 'Jäger', 'Orakel']));
  expect(options).not.toContain('Werewolf');
});

it('stores nothing when saved without a change', async () => {
  await openForm('Hexe');
  await tap(de.common.save);
  expect(stored).toEqual([]);
});

it('closes without a question when nothing was typed', async () => {
  await openForm('Hexe');
  await tap(de.common.cancel);
  await formCount(0);
});

it('a role with only an ability changed is still translated in another language', async () => {
  await openForm('Hexe');
  await tap(words.de.ui.editor.add_ability);
  await tap(de.common.save);
  expect(stored).toEqual([{ ...witch, abilities: [...witch.abilities, expect.anything()] }]);
  await formCount(0);
  await act(async () => void (await i18n.changeLanguage('en')));
  await tap(`${words.en.ui.editor.edit_role}: Witch`);
  expect(forms()[0].querySelector('input')!.value).toBe('Witch');
});

it('a new name is stored as typed and leaves the text translated', async () => {
  await openForm('Hexe');
  await type(nameField(), 'Sumpfhexe');
  await tap(de.common.save);
  expect(stored).toEqual([{ ...witch, name: 'Sumpfhexe' }]);
});

it('a new text is stored as typed and leaves the name translated', async () => {
  await openForm('Hexe');
  await type(textField(), 'Braut im Sumpf.');
  await tap(de.common.save);
  expect(stored).toEqual([{ ...witch, description: 'Braut im Sumpf.' }]);
});

it('a changed role shows its own words, and is as delivered once the old ones are typed again', async () => {
  await openForm('Sumpfhexe', [{ ...witch, name: 'Sumpfhexe' }]);
  expect(nameField().value).toBe('Sumpfhexe');
  await type(nameField(), 'Hexe');
  await tap(de.common.save);
  expect(stored).toEqual([]);
});
