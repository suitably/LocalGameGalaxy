/** The card says how a download ended, not that it started (#2282). */
// @vitest-environment happy-dom
import { act } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setHelperServer } from '../../../lib/companion/companionSettings';
import { mountForTests } from '../../../lib/testing/mountForTests';
import { songRecipe } from '../../../modules/party/logic/playedTonight';
import { PartyPlayedTonightCard } from './PartyPlayedTonightCard';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({ t: (key: string) => key.replace('party.playedTonight.', '') }),
}));

const played = vi.hoisted(() => ({ items: [] as unknown[] }));
vi.mock('../../../modules/party/hooks/usePlayedTonight', () => ({
  usePlayedTonight: () => played.items,
}));

const show = mountForTests();
const card = (
  <MemoryRouter>
    <PartyPlayedTonightCard roomId="R" />
  </MemoryRouter>
);
const text = () => document.body.textContent;
const button = () => document.querySelector('button');
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

let status: object;

beforeEach(() => {
  vi.useFakeTimers();
  setHelperServer('http://localhost:3000', 'token');
  status = { status: 'running' };
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (url.includes('/status/')) return Response.json(status);
      return Response.json(url.includes('/download') ? { jobIds: ['j'] } : []);
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** One song per test: the downloads outlive the card. */
async function open(title: string) {
  played.items = [
    songRecipe(
      { artist: 'A', title, karaoke: false, video: 'https://youtu.be/aaaaaaaaaaa' },
      { addedAt: 1, addedBy: 'a' },
    ),
  ];
  await show(card);
}

it('says that a download failed and why, and offers another try', async () => {
  await open('One');
  await act(async () => button()!.click());
  await wait(0);
  expect(text()).toContain('running');
  expect(button()).toBeNull();

  status = { status: 'error', error: 'ERROR: [youtube] aaaaaaaaaaa: Video unavailable' };
  await wait(2000);
  expect(document.querySelector('[role="alert"]')?.textContent).toBe('failed Video unavailable');
  expect(button()?.textContent).toBe('retry');

  status = { status: 'done' };
  await act(async () => button()!.click());
  await wait(0);
  expect(text()).toContain('owned');
  expect(document.querySelector('[role="alert"]')).toBeNull();
});

it('goes on while the lobby is closed', async () => {
  await open('Two');
  await act(async () => button()!.click());
  await wait(0);
  await show(<div />);
  status = { status: 'done' };
  await wait(2000);
  await show(card);
  expect(text()).toContain('owned');
});

it('says nothing about another server, also when that download ends later', async () => {
  await open('Three');
  await act(async () => button()!.click());
  await wait(0);
  expect(text()).toContain('running');

  setHelperServer('http://other:3000', 'token');
  await show(<div />);
  await show(card);
  expect(button()?.textContent).toBe('add');
  await act(async () => button()!.click());
  await wait(0);
  status = { status: 'done' };
  await wait(2000);
  expect(text()).toContain('owned');

  setHelperServer('http://localhost:3000', 'token');
  await show(<div />);
  await show(card);
  expect(button()?.textContent).toBe('add');
});
