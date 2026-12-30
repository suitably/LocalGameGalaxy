// @vitest-environment happy-dom
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { dialogButtons } from '../../../lib/testing/dialogButtons';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { typeInto } from '../../../lib/testing/typeInto';
import { JoinRoomButton } from './JoinRoomButton';

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mount = mountForTests();
const scan = () =>
  [...document.querySelectorAll('.MuiDialogContent-root button')].find(
    (b) => b.textContent === 'party.join.scan',
  )!;

it('makes "Join" the one main button once a link is typed in (#2376)', async () => {
  await mount(
    <MemoryRouter>
      <JoinRoomButton />
    </MemoryRouter>,
  );
  await act(async () => document.querySelector('button')!.click());
  expect(dialogButtons()).toEqual(['common.cancel: text', 'party.join.submit: contained']);
  const join = document.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  expect(join.disabled).toBe(true);
  expect(scan().classList).toContain('MuiButton-contained');

  await typeInto(document.querySelector('input'), 'https://example.org/x');
  expect(join.disabled).toBe(false);
  expect(scan().classList).toContain('MuiButton-outlined');
});
