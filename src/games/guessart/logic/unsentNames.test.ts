import { afterEach, expect, it } from 'vitest';
import type { GuessArtGameRecord } from './types';
import { unsentNames } from './unsentNames';

const game = (name: string | undefined, ...players: string[]) =>
  ({
    id: 'g',
    name,
    updatedAt: '2026-12-01T00:00:00.000Z',
    players: players.map((n, i) => ({ id: `p${i}`, name: n })),
  }) as GuessArtGameRecord;
const names = (g: GuessArtGameRecord) => [g.name, ...g.players.map((p) => p.name)];

afterEach(() => unsentNames.clear('g'));

it('puts only the changed names into a received game and marks it as changed', () => {
  unsentNames.note(game('Old', 'Anna', 'Ben'), game('Old', 'Anna', 'Benny'));
  const result = unsentNames.applyTo(game('From Anna', 'Anne', 'Ben'));
  expect(names(result)).toEqual(['From Anna', 'Anne', 'Benny']);
  expect(result.updatedAt > '2026-12-01T00:00:00.000Z').toBe(true);
});

it('adds up several changes, a removed game name included', () => {
  unsentNames.note(game('Old', 'Anna', 'Ben'), game(undefined, 'Anna', 'Ben'));
  unsentNames.note(game(undefined, 'Anna', 'Ben'), game(undefined, 'Anne', 'Ben'));
  expect(names(unsentNames.applyTo(game('Old', 'Anna', 'Ben')))).toEqual([
    undefined,
    'Anne',
    'Ben',
  ]);
});

it('leaves a game alone that has the names, after they were sent, and when no name changed', () => {
  const received = game('New', 'Anna', 'Ben');
  unsentNames.note(game('Old', 'Anna', 'Ben'), received);
  expect(unsentNames.applyTo(received)).toBe(received);
  unsentNames.clear('g');
  unsentNames.note(received, { ...received, status: 'drawing' });
  const other = game('Other', 'A', 'B');
  expect(unsentNames.applyTo(other)).toBe(other);
});
