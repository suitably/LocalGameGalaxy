// @vitest-environment happy-dom
import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getHelperToken,
  getHelperUrl,
  setHelperToken,
  setHelperUrl,
} from '../../lib/companion/companionSettings';
import { ServerSetupPrompt } from './ServerSetupPrompt';

vi.mock('react-i18next', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const HOME = 'http://192.168.1.20:3000';
const OTHER = 'https://other.example';
const values = `serverUrl=${encodeURIComponent(OTHER)}`;

let root: Root;
let navigate: NavigateFunction;
let address = '';
const Probe = () => {
  const { pathname, search, hash } = useLocation();
  const go = useNavigate();
  useEffect(() => {
    address = `${pathname}${search}${hash}`;
    navigate = go;
  });
  return null;
};
const open = (path: string) =>
  act(async () => {
    root.render(
      <MemoryRouter initialEntries={[path]}>
        <Probe />
        <ServerSetupPrompt />
      </MemoryRouter>,
    );
  });
const press = (label: string) =>
  act(async () => {
    [...document.querySelectorAll('button')].find((b) => b.textContent === label)?.click();
  });
const stored = () => [getHelperUrl(), getHelperToken()];

beforeEach(() => {
  setHelperUrl(HOME);
  setHelperToken('home-key');
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('a setup link to another server', () => {
  it.each([
    ['the fragment', `/#${values}&token=k`, '/'],
    [
      'the query of an old link',
      `/games/melodiq?role=client&${values}&token=k`,
      '/games/melodiq?role=client',
    ],
  ])('in %s stores nothing before the user agrees', async (_, path, rest) => {
    await open(path);
    expect(address).toBe(rest);
    expect(stored()).toEqual([HOME, 'home-key']);
    await press('server.pairing.connect');
    expect(stored()).toEqual([OTHER, 'k']);
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('changes nothing when the user declines', async () => {
    await open(`/?${values}`);
    await press('common.cancel');
    expect(stored()).toEqual([HOME, 'home-key']);
  });

  it('never gets the key of the previous server', async () => {
    await open(`/?${values}`);
    await press('server.pairing.connect');
    expect(stored()).toEqual([OTHER, '']);
  });

  it('is asked about too when a scanned code opens it in the app', async () => {
    await open('/games/melodiq');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => navigate(`/games/melodiq?helperUrl=${encodeURIComponent(OTHER)}`));
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    expect(stored()).toEqual([HOME, 'home-key']);
  });
});

it('a server on this device is stored without a question', async () => {
  await open('/#serverUrl=http%3A%2F%2Flocalhost%3A3000&token=k');
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(stored()).toEqual(['http://localhost:3000', 'k']);
});
