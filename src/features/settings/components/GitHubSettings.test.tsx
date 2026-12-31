// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { GitHubSettings } from './GitHubSettings';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: '3rdParty', init: () => {} },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

describe('GitHubSettings', () => {
  let root: Root;
  const field = (value: string) =>
    [...document.querySelectorAll('input')].find((input) => input.value === value)!;
  const change = (input: HTMLInputElement, value: string) =>
    act(async () => {
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const leave = (input: HTMLInputElement) => act(async () => input.blur());

  beforeEach(async () => {
    localStorage.clear();
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () => root.render(<GitHubSettings />));
  });
  afterEach(() => {
    act(() => root.unmount());
    document.body.innerHTML = '';
  });

  it('stores a changed repository when its field is left, trimmed', async () => {
    const repo = field('LocalGameGalaxy');
    await change(repo, ' my-fork ');
    await leave(repo);
    expect(storage.get(STORAGE_KEYS.GITHUB_REPO)).toBe('my-fork');
  });

  it('stores a changed owner; an emptied one is the default again', async () => {
    const owner = field('suitably');
    await change(owner, 'someone');
    await leave(owner);
    expect(storage.get(STORAGE_KEYS.GITHUB_OWNER)).toBe('someone');

    await change(owner, '');
    owner.focus();
    await leave(owner);
    expect(storage.get(STORAGE_KEYS.GITHUB_OWNER)).toBe('suitably');
  });

  it('keeps the repository when a dialog that shows only the key clears it', async () => {
    storage.set(STORAGE_KEYS.GITHUB_TOKEN, 'key');
    storage.set(STORAGE_KEYS.GITHUB_OWNER, 'someone');
    act(() => root.unmount());
    root = createRoot(document.body.appendChild(document.createElement('div')));
    await act(async () => root.render(<GitHubSettings keyOnly />));
    const clear = [...document.querySelectorAll('button')].find(
      (button) => button.textContent === 'github.clear',
    )!;
    await act(async () => clear.click());
    expect(storage.get(STORAGE_KEYS.GITHUB_TOKEN)).toBeFalsy();
    expect(storage.get(STORAGE_KEYS.GITHUB_OWNER)).toBe('someone');
  });
});
