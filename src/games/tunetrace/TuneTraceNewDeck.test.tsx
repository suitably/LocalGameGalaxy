// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  button,
  camera,
  closeGame,
  openGame,
  press,
  shows,
  text,
  type,
} from './testing/gameHarness';
// After the harness, which brings the IndexedDB it opens.
import { parseDeckFiles } from './logic/deckFiles';
import { createDeck, deleteDeck, loadDecks, saveDecks } from './logic/library';

const save = vi.hoisted(() => vi.fn());
vi.mock('../../lib/saveTextFile', () => ({ saveTextFile: save }));

const ID = 'zzzz0009';
const scan = (code: string) => act(async () => camera.scan(code));
const closed = () =>
  vi.waitFor(async () => {
    await act(async () => {});
    expect(document.querySelector('[role=dialog]')).toBeNull();
  });
const deck = async () => (await loadDecks()).find(({ id }) => id === ID);
const edit = async (name: string) => {
  await act(async () =>
    document
      .querySelector<HTMLElement>(`[aria-label="games.tunetrace.edit.open ${name}"]`)!
      .click(),
  );
  await press('games.tunetrace.edit.spoiler_open');
  await closed();
};
const enterSong = async (title: string) => {
  await type('games.tunetrace.correct.song_title', title);
  await type('games.tunetrace.correct.artist', 'Nobody');
  await type('games.tunetrace.correct.year', '1990');
  await type('games.tunetrace.correct.link', 'https://youtu.be/abcdefghijk');
};

beforeEach(async () => {
  await deleteDeck(ID);
  save.mockReset();
  await openGame();
});
afterEach(closeGame);

it('creates a deck by hand, which is there without a card', async () => {
  await press('games.tunetrace.create.title');
  await type('games.tunetrace.add.edition', 'Invented');
  await type('games.tunetrace.create.region', 'nl');
  // The deck of the harness.
  await type('games.tunetrace.create.code', 'DECK1');
  expect(text()).toContain('games.tunetrace.create.exists My deck');
  expect(button('games.tunetrace.create.button')).toHaveProperty('disabled', true);
  await type('games.tunetrace.create.code', 'a-b');
  expect(text()).toContain('games.tunetrace.create.code_wrong');
  await type('games.tunetrace.create.code', ID);
  await press('games.tunetrace.create.button');
  await shows('games.tunetrace.edit.empty');
  await closed();
  expect(button('games.tunetrace.export.open')).toHaveProperty('disabled', true);
  expect(await deck()).toEqual({
    id: ID,
    name: 'Invented',
    region: 'nl',
    cards: {},
    isOwn: true,
  });

  await press('games.tunetrace.edit.add');
  await enterSong('First');
  await press('games.tunetrace.edit.save');
  await closed();
  await shows('First');
  expect((await deck())?.cards['00001'].added).toMatchObject({ region: 'nl' });
});

it('creates a deck from its first card and exports it', async () => {
  await press('games.tunetrace.create.title');
  await type('games.tunetrace.add.edition', 'Invented');
  await press('games.tunetrace.create.scan');
  await scan('https://example.org');
  expect(text()).toContain('games.tunetrace.scan.no_card');
  await scan(`www.hitstergame.com/nl/${ID}/00007`);
  await press('games.tunetrace.create.button');
  // The card that was scanned does not have to be scanned again.
  await shows('games.tunetrace.edit.card 7');
  await enterSong('Seventh');
  await press('games.tunetrace.edit.save');
  await closed();
  await shows('Seventh');

  await press('games.tunetrace.export.open');
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(button('games.tunetrace.export.cards')).toHaveProperty('disabled', false);
  });
  expect(text()).not.toContain('games.tunetrace.export.no_file');
  await press('games.tunetrace.export.cards');
  await press('games.tunetrace.export.name');
  const files = save.mock.calls.map(([name, content]) => ({ name, text: content }));
  expect(files.map(({ name }) => name)).toEqual([`hitster-nl-${ID}.csv`, 'playlists.csv']);
  expect(parseDeckFiles(files)).toMatchObject([
    { id: ID, name: 'Invented', cards: { '00007': { title: 'Seventh', artist: 'Nobody' } } },
  ]);
});

it('asks for the region of a deck that was loaded before its file was kept', async () => {
  const song = { title: 'Old', artist: 'Nobody', year: '1990', youtubeId: 'abcdefghijk' };
  await act(() => saveDecks([{ id: ID, name: 'Older', cards: { '00001': song } }]));
  await shows('Older');
  await edit('Older');
  await press('games.tunetrace.export.open');
  await shows('games.tunetrace.export.no_file');
  expect(button('games.tunetrace.export.cards')).toHaveProperty('disabled', true);
  await type('games.tunetrace.create.region', 'nl');
  save.mockRejectedValueOnce(new Error('no place'));
  await press('games.tunetrace.export.cards');
  expect(save.mock.calls[0][0]).toBe(`hitster-nl-${ID}.csv`);
});

it('adds a scanned card to a created deck with the region of the deck', async () => {
  await act(async () => {
    await createDeck({ id: ID, name: 'Invented', region: 'nl' });
  });
  await shows('Invented');
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await scan(`${ID}/3`);
  await press('games.tunetrace.scan.missing_load');
  await shows('games.tunetrace.add.unknown_title');
  await press('games.tunetrace.add.button');
  await enterSong('Third');
  await press('games.tunetrace.add.save');
  await vi.waitFor(async () =>
    expect((await deck())?.cards['00003'].added).toMatchObject({ region: 'nl' }),
  );
});
