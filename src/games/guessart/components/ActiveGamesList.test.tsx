/** The bin of an active game asks before the game and its drawings are gone (#2198). */
// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { mountForTests } from '../../../lib/testing/mountForTests';
import type { GuessArtGameRecord } from '../logic/types';
import { ActiveGamesList } from './ActiveGamesList';

vi.mock('react-i18next', async (original) => ({
  ...(await original<typeof import('react-i18next')>()),
  useTranslation: () => ({
    t: (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key),
    i18n: { language: 'en' },
  }),
}));

const show = mountForTests();
const onDeleteGame = vi.fn();
const onResumeGame = vi.fn();

const game = (id: string, name: string | undefined, players: string[], roundNumber: number) =>
  ({
    id,
    name,
    roundNumber,
    type: 'local',
    status: 'drawing',
    currentPlayerIndex: 0,
    updatedAt: '2026-12-01T10:00:00.000Z',
    players: players.map((player) => ({ id: player, name: player })),
  }) as GuessArtGameRecord;

const dialog = () => document.querySelector('[role="dialog"]');
const click = (element: Element | undefined | null) =>
  act(async () => (element as HTMLElement).click());
const tapBin = (row: number) =>
  click(document.querySelectorAll('button[aria-label="common.delete"]')[row]);
const answer = (text: string) =>
  click([...(dialog()?.querySelectorAll('button') ?? [])].find((b) => b.textContent === text));

beforeEach(async () => {
  vi.clearAllMocks();
  await show(
    <ActiveGamesList
      games={[game('a', 'Friday', ['Anna', 'Ben'], 7), game('b', undefined, ['Cleo', 'Dan'], 1)]}
      onDeleteGame={onDeleteGame}
      onResumeGame={onResumeGame}
    />,
  );
});

it('asks before it deletes', async () => {
  await tapBin(0);
  expect(onDeleteGame).not.toHaveBeenCalled();
  expect(dialog()).not.toBeNull();
});

it('deletes the game of the tapped row once confirmed', async () => {
  await tapBin(1);
  await answer('common.delete');
  expect(onDeleteGame.mock.calls).toEqual([['b']]);
  expect(dialog()).toBeNull();
});

it('keeps the game on cancel', async () => {
  await tapBin(0);
  await answer('common.cancel');
  expect(onDeleteGame).not.toHaveBeenCalled();
  expect(dialog()).toBeNull();
});

it('names the game, or its players when it has no name, and the rounds', async () => {
  await tapBin(0);
  expect(dialog()?.textContent).toContain('"name":"Friday"');
  expect(dialog()?.textContent).toContain('"count":7');
  await answer('common.cancel');
  await tapBin(1);
  expect(dialog()?.textContent).toContain('"name":"Cleo, Dan"');
  expect(dialog()?.textContent).toContain('"count":1');
});
