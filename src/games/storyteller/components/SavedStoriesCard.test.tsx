/** The question before a story is deleted says which one (#2203). */
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { openQuestion, pressNamed, realTexts } from '../../../lib/testing/deleteQuestion';
import { mountForTests } from '../../../lib/testing/mountForTests';
import type { StoryGameRecord } from '../types';
import { SavedStoriesCard } from './SavedStoriesCard';

const show = mountForTests();
const story = (id: string, players: string[], name?: string) =>
  ({
    id,
    name,
    status: 'writing',
    turnNumber: 1,
    updatedAt: '2026-12-24T12:00:00Z',
    players: players.map((p) => ({ id: p, name: p })),
  }) as StoryGameRecord;
const games = [story('a', ['Ann'], 'The Lighthouse'), story('b', ['Bo', 'Cem'])];

it.each([
  ['en', 0, 'Delete story', 'Delete', '"The Lighthouse" (Ann • '],
  ['de', 0, 'Geschichte löschen', 'Löschen', '„The Lighthouse“ (Ann • '],
  ['en', 1, 'Delete story', 'Delete', '(Bo, Cem • '],
] as const)('names the story (%s, row %i)', async (lng, row, bin, button, text) => {
  await realTexts(lng);
  const onDelete = vi.fn();
  await show(<SavedStoriesCard games={games} onResumeGame={vi.fn()} onDeleteGame={onDelete} />);
  await pressNamed(bin, row);
  expect(openQuestion().text).toContain(text);
  expect(onDelete).not.toHaveBeenCalled();
  await pressNamed(button);
  expect(onDelete).toHaveBeenCalledExactlyOnceWith(games[row].id);
});
