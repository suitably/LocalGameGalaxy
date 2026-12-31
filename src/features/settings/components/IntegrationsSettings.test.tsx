// @vitest-environment happy-dom
/** The warning about a missing token moves the card, so it changes only after a button (#2493). */
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { IntegrationsSettings } from './IntegrationsSettings';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const show = mountForTests();
const fetchMock = vi.fn();
const warns = () => document.body.textContent!.includes('settings.github_missing_title');
const press = (label: string) =>
  act(async () =>
    [...document.querySelectorAll('button')].find((b) => b.textContent === label)!.click(),
  );
const typeToken = async (value: string) => {
  const input = document.querySelector<HTMLInputElement>('#github-pat-input')!;
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => input.blur());
};

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('fetch', fetchMock);
});

it('keeps the warning when the field is left, until a test has succeeded', async () => {
  await show(<IntegrationsSettings highlightPat />);
  await typeToken('ghp_new');
  expect(storage.get(STORAGE_KEYS.GITHUB_TOKEN)).toBe('ghp_new');
  expect(warns()).toBe(true);

  fetchMock.mockResolvedValue(new Response('{}', { status: 401 }));
  await press('github.test');
  expect(warns()).toBe(true);

  fetchMock.mockResolvedValue(new Response(JSON.stringify({ full_name: 'a/b' })));
  await press('github.test');
  expect(warns()).toBe(false);
});

it('warns about an emptied field only once a button is pressed', async () => {
  storage.set(STORAGE_KEYS.GITHUB_TOKEN, 'ghp_old');
  await show(<IntegrationsSettings highlightPat />);
  await typeToken('');
  expect(warns()).toBe(false);
  await press('github.test');
  expect(warns()).toBe(true);
});

it('warns again when the token is cleared', async () => {
  storage.set(STORAGE_KEYS.GITHUB_TOKEN, 'ghp_old');
  await show(<IntegrationsSettings highlightPat />);
  await press('github.clear');
  expect(warns()).toBe(true);
});

it('keeps the warning when the token is cleared before its test has answered', async () => {
  storage.set(STORAGE_KEYS.GITHUB_TOKEN, 'ghp_old');
  let answer = (_: Response) => {};
  fetchMock.mockReturnValue(new Promise<Response>((resolve) => (answer = resolve)));
  await show(<IntegrationsSettings highlightPat />);
  await press('github.test');
  await press('github.clear');
  await act(async () => answer(new Response(JSON.stringify({ full_name: 'a/b' }))));
  expect(warns()).toBe(true);
});
