// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { dropdownNames } from '../../../lib/testing/dropdownNames';
import { DEFAULT_ROLES } from '../logic/defaultRoles';
import type { RoleDefinition } from '../logic/types';
import { RoleEditDialog } from './RoleEditDialog';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key.split('.').pop()! }),
}));

let root: Root | undefined;
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.innerHTML = '';
});

function openWitch() {
  const onSave = vi.fn<(role: RoleDefinition) => void>();
  root = createRoot(document.body.appendChild(document.createElement('div')));
  act(() =>
    root!.render(
      <RoleEditDialog
        open
        editingRole={DEFAULT_ROLES.find((r) => r.id === 'WITCH')!}
        defaultRoles={DEFAULT_ROLES}
        roles={DEFAULT_ROLES}
        onClose={() => {}}
        onSave={onSave}
      />,
    ),
  );
  return () => {
    const save = [...document.querySelectorAll('button')].find((b) => b.textContent === 'save')!;
    act(() => save.click());
    return onSave.mock.calls[0][0].abilities;
  };
}

/** Edits the witch: gives her first ability (HEAL, once per game) these types in turn, then saves. */
function saveWitchWith(...types: string[]) {
  const save = openWitch();
  let current = 'heal';
  for (const type of types) {
    const select = [...document.querySelectorAll('[role="combobox"]')].find(
      (el) => el.textContent === current,
    )!;
    act(() => {
      select.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
    });
    const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].filter(
      (el) => el.textContent === type,
    );
    act(() => option.at(-1)!.click());
    current = type;
  }
  return save();
}

it('an ability changed to another type loses the limit of the old one (#1404)', () => {
  const [changed, kill] = saveWitchWith('check_role');
  expect(changed).toMatchObject({ type: 'CHECK_ROLE', timing: 'EVERY_NIGHT' });
  expect(changed.usesPerGame).toBeUndefined();
  expect(kill.usesPerGame).toBe(1);
});

it('an ability changed back to its type has its limit again (#1404)', () => {
  expect(saveWitchWith('check_role', 'heal')).toEqual(
    DEFAULT_ROLES.find((r) => r.id === 'WITCH')!.abilities,
  );
});

it('shows and changes how often an ability can be used per game (#1416)', () => {
  const save = openWitch();
  const labels = [...document.querySelectorAll('label')].filter((l) =>
    l.textContent!.startsWith('uses_per_game'),
  );
  const [heal, kill] = labels.map((l) => document.getElementById(l.htmlFor) as HTMLInputElement);
  expect([heal.value, kill.value]).toEqual(['1', '1']);
  const type = (input: HTMLInputElement, value: string) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  type(heal, '3');
  type(kill, '');
  expect(save().map((a) => a.usesPerGame)).toEqual([3, undefined]);
});

it('says what each dropdown is for, also in every ability (#2432)', () => {
  openWitch();
  expect(dropdownNames()).toEqual([
    'inherits_from',
    'alignment',
    'ability_type',
    'timing',
    'ability_type',
    'timing',
  ]);
});
