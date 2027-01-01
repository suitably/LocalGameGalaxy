// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { button, closeGame, openGame, press, shows, text, type } from './testing/gameHarness';
import { answer, HEADER, resetGitHub } from './testing/fakeGitHub';
// After the harness, which brings the IndexedDB it opens.
import { parseDeckFiles } from './logic/deckFiles';
import { deleteDeck } from './logic/library';
import { storeDecks } from './logic/restore';

const ID = 'zzzz0009';
const FILE = {
  name: `hitster-nl-${ID}.csv`,
  text: `${HEADER}1,X,First,https://youtu.be/abcdefghijk,,,1990\n`,
};

beforeEach(async () => {
  await deleteDeck(ID);
  await openGame();
  resetGitHub();
  await act(() => storeDecks(parseDeckFiles([FILE])));
  await shows(ID);
  const open = `[aria-label="games.tunetrace.edit.open games.tunetrace.playlists.unnamed ${ID}"]`;
  await act(async () => document.querySelector<HTMLElement>(open)!.click());
  await press('games.tunetrace.edit.spoiler_open');
  await shows('games.tunetrace.compare.hint');
});
afterEach(closeGame);

it('offers the cards of a restored new edition for submission', async () => {
  vi.stubGlobal('fetch', vi.fn(answer));
  expect(button('games.tunetrace.added.submit')).toBeUndefined();
  await press('games.tunetrace.compare.button');
  // Nothing says how the edition is called.
  await shows('games.tunetrace.compare.name_hint');
  expect(button('games.tunetrace.compare.button')).toHaveProperty('disabled', true);
  await type('games.tunetrace.add.edition', 'Invented');
  await press('games.tunetrace.compare.button');
  await shows('games.tunetrace.submit.unsent 1');
  expect(text()).not.toContain('games.tunetrace.compare.hint');
  expect(text()).toContain('Invented');
  expect(button('games.tunetrace.added.submit')).toBeDefined();
});

it('can be tried again without a connection', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
  await press('games.tunetrace.compare.button');
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(button('games.tunetrace.compare.button')).toHaveProperty('disabled', false);
  });
  expect(text()).toContain('games.tunetrace.compare.hint');
});
