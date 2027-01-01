/** What replaced the Storyteller benchmarks (#1596): nothing new means nothing is written. */
import { expect, it, vi } from 'vitest';
import type { StoryGameRecord } from '../types';
import { LocalStoryEngine } from './engine';
import { DEFAULT_MODIFIER_SETTINGS } from './modifiers';
import * as repository from './repository';

vi.mock('./repository');

const stored: StoryGameRecord = {
  id: 'g',
  type: 'local',
  status: 'writing',
  turnNumber: 1,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  players: ['Ann', 'Ben', 'Cleo'].map((name, i) => ({ id: `p${i}`, name, ntfyTopic: `t${i}` })),
  currentPlayerIndex: 0,
  options: { language: 'en', modifiers: DEFAULT_MODIFIER_SETTINGS },
};

it('leaves the stored story alone for the same snapshot and the same names', async () => {
  // As in the real repository: a change that returns the row it was given writes nothing.
  const written: StoryGameRecord[] = [];
  const change = async (_id: string, by: unknown) => {
    const next = (by as (current: StoryGameRecord) => StoryGameRecord)(stored);
    if (next !== stored) written.push(next);
    return next;
  };
  vi.mocked(repository.getStoryGame).mockResolvedValue(stored);
  vi.mocked(repository.fetchEntriesForGame).mockResolvedValue([]);
  vi.mocked(repository.writeStoryWithEntries).mockImplementation(async (_id, by) => {
    const { game, entries } = by(stored, []);
    if (game !== stored || entries.length) written.push(game);
    return game;
  });
  vi.mocked(repository.updateStoryGame).mockImplementation(change);

  const snapshot = { game: structuredClone(stored), entries: [] };
  expect(await LocalStoryEngine.importSnapshot(snapshot)).toMatchObject({ updated: false });
  await LocalStoryEngine.updateGameDetails('g', {
    players: stored.players.map(({ id, name }) => ({ id, name })),
  });
  expect(written).toEqual([]);

  await LocalStoryEngine.updateGameDetails('g', { players: [{ id: 'p1', name: 'Bea' }] });
  expect(written).toHaveLength(1);
  expect(written[0].players[0]).toBe(stored.players[0]);
});
