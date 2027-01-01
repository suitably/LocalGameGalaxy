// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  closeGame,
  openGame,
  SONGS,
  button,
  camera,
  event,
  eventually,
  header,
  press,
  shows,
  text,
  type,
  youtube,
} from './testing/gameHarness';
// After the harness, which brings the IndexedDB it opens.
import {
  deleteDeck,
  loadAdditions,
  loadDecks,
  rememberPlayable,
  saveCard,
  saveDecks,
} from './logic/library';

const edit = (key: string) => `games.tunetrace.edit.${key}`;
const field = (name: string) => `games.tunetrace.correct.${name}`;

const tap = (label: string) =>
  act(async () => document.querySelector<HTMLElement>(`[aria-label="${label}"]`)!.click());
const closed = () => eventually(() => expect(document.querySelector('[role=dialog]')).toBeNull());
const row = (title: string) =>
  [...document.querySelectorAll('li')].find((li) => li.textContent?.includes(title));
const openRow = (title: string) =>
  act(async () => row(title)!.querySelector<HTMLElement>('[role=button]')!.click());
const openEditor = async (name = 'My deck') => {
  await tap(`${edit('open')} ${name}`);
  await press(edit('spoiler_open'));
  await closed();
};
const cards = async (id = 'deck1') => (await loadDecks()).find((deck) => deck.id === id)?.cards;
const enter = async (title: string, video: string) => {
  await type(field('song_title'), title);
  await type(field('artist'), 'Nobody');
  await type(field('year'), '1990');
  await type(field('link'), `https://youtu.be/${video}`);
};
const scan = (code: string) => act(async () => camera.scan(code));

beforeEach(async () => {
  await deleteDeck('deck1');
  await deleteDeck('cccc0001');
  await rememberPlayable(SONGS[0].youtubeId, true);
  await openGame();
});
afterEach(closeGame);

it('says that the solutions are visible before it shows them', async () => {
  await tap(`${edit('open')} My deck`);
  expect(text()).toContain(edit('spoiler'));
  expect(text()).not.toContain('Card song');
  await press('common.cancel');
  await closed();
  expect(row('Card song')).toBeUndefined();

  await openEditor();
  expect(row('Card song')!.textContent).toContain('Someone · 1984');
  await act(async () => header.setHomeAction.mock.calls.at(-1)![0]());
  expect(text()).toContain('games.tunetrace.playlists.title');
});

it('finds cards by text and by what needs work', async () => {
  await openEditor();
  await type(edit('search'), 'tune');
  await eventually(() => expect(row('Card song')).toBeUndefined());
  expect(row('Other tune')).toBeDefined();
  await press(`${edit('filter.changed')} 0`);
  await shows(edit('no_match'));
});

it('goes from card to card, saves what was changed and undoes it', async () => {
  await openEditor();
  await openRow('Card song');
  await type(field('year'), '1985');
  await press(edit('save_next'));
  await shows(`${edit('card')} 2`);
  // The last card has no next one, and nothing was changed on it.
  expect(button(edit('save_next'))).toHaveProperty('disabled', true);
  await press(edit('save'));
  await closed();
  await eventually(() => expect(row('Card song')!.textContent).toContain(edit('mark.corrected')));
  expect(row('Other tune')!.textContent).not.toContain(edit('mark.corrected'));
  expect(await cards()).toMatchObject({ '00001': { year: '1985', original: SONGS[0] } });

  await tap(`${edit('undo')} 1`);
  await eventually(async () => expect(await cards()).toMatchObject({ '00001': SONGS[0] }));
  await eventually(() => expect(text()).not.toContain(edit('mark.corrected')));
});

it('goes on to a second card of the same song with the correction just made', async () => {
  const twice = { '00001': SONGS[0], '00002': SONGS[1], '00003': SONGS[0] };
  await act(() => saveDecks([{ id: 'cccc0001', name: 'Twice', cards: twice }]));
  await shows('Twice');
  await openEditor('Twice');
  await type(edit('search'), 'card song');
  await eventually(() => expect(row('Other tune')).toBeUndefined());
  await openRow('Card song');
  // The corrected song no longer matches the search, and still the next match opens.
  await type(field('song_title'), 'Mended');
  await press(edit('save_next'));
  await shows(`${edit('card')} 3`);
  expect(document.querySelector('input[value="Mended"]')).not.toBeNull();
  await type(field('year'), '1985');
  await press(edit('save'));
  await closed();
  const mended = { title: 'Mended', year: '1985', original: SONGS[0] };
  await eventually(async () =>
    expect(await cards('cccc0001')).toMatchObject({ '00001': mended, '00003': mended }),
  );
});

it('takes a card out of the deck and brings it back', async () => {
  await openEditor();
  await openRow('Card song');
  await press(edit('remove'));
  await closed();
  await eventually(() => expect(row('Card song')!.textContent).toContain(edit('mark.removed')));
  expect(row('Card song')!.querySelector('[role=button]')).toBeNull();
  expect(await cards()).toEqual({ '00002': SONGS[1] });
  await tap(`${edit('undo')} 1`);
  await eventually(async () => expect(await cards()).toMatchObject({ '00001': SONGS[0] }));
});

it('adds cards by number and deletes them only after a question', async () => {
  await openEditor();
  await press(edit('add'));
  await type(edit('number'), '2');
  await enter('Invented', 'ccccccccccc');
  expect(text()).toContain(edit('number_used'));
  expect(button(edit('save'))).toHaveProperty('disabled', true);
  await type(edit('number'), '4');
  await press(edit('save_next'));
  await eventually(async () => expect(await cards()).toHaveProperty('00004.title', 'Invented'));
  // The form for card 5 is empty.
  await eventually(() => expect(document.querySelector('input[value="5"]')).not.toBeNull());
  expect(button(edit('save'))).toHaveProperty('disabled', true);
  await enter('Second', 'ddddddddddd');
  await press(edit('save'));
  await closed();
  await eventually(async () => expect(await cards()).toHaveProperty('00005.title', 'Second'));

  await eventually(() => expect(row('Second')).toBeDefined());
  await openRow('Second');
  await press(edit('remove'));
  await shows(`${edit('delete_question')} 5`);
  expect(await cards()).toHaveProperty('00005');
  await press('common.delete');
  await eventually(async () => expect(await cards()).not.toHaveProperty('00005'));
});

it('opens an empty form when the next free number is the one it offered before', async () => {
  await openEditor();
  await openRow('Card song');
  await press(edit('remove'));
  await eventually(async () => expect(await cards()).toEqual({ '00002': SONGS[1] }));
  await eventually(() => expect(row('Card song')!.textContent).toContain(edit('mark.removed')));
  // Card 3 is offered; after card 1, which the user enters instead, it is the next free one.
  await press(edit('add'));
  await type(edit('number'), '1');
  await enter('Invented', 'ccccccccccc');
  await press(edit('save_next'));
  await eventually(async () => expect(await cards()).toHaveProperty('00001.title', 'Invented'));
  await eventually(() => expect(document.querySelector('input[value="3"]')).not.toBeNull());
  expect(document.querySelector('input[value="Invented"]')).toBeNull();
  await enter('Second', 'ddddddddddd');
  await press(edit('save'));
  await closed();
  await eventually(async () => expect(await cards()).toHaveProperty('00003.title', 'Second'));
});

it('enters cards one after the other with the camera, without leaving the editor', async () => {
  const song = { title: 'First', artist: 'Nobody', year: '1990', youtubeId: 'ccccccccccc' };
  await act(() =>
    saveCard({ deck: 'cccc0001', number: '00001', region: 'de', deckName: 'New edition', song }),
  );
  await shows('New edition');
  await openEditor('New edition');
  await press(edit('scan'));
  await scan('nonsense');
  expect(text()).toContain('games.tunetrace.scan.no_card');
  await scan('deck1/1');
  expect(text()).toContain(edit('scan_other_deck'));
  await scan('cccc0001/1');
  expect(text()).toContain(`${edit('scan_known')} 1`);

  for (const [number, title, video] of [
    [7, 'Seventh', 'ddddddddddd'],
    [3, 'Third', 'eeeeeeeeeee'],
  ] as const) {
    await scan(`https://www.hitstergame.com/de/cccc0001/0000${number}`);
    expect(text()).toContain(`${edit('card')} ${number}`);
    await enter(title, video);
    await press(edit('save_scan'));
    await shows(`${edit('scan_next')} ${number}`);
    // The card is still in front of the camera.
    await eventually(() => expect(row(title)).toBeDefined());
    await scan(`cccc0001/${number}`);
    expect(text()).toContain(`${edit('scan_next')} ${number}`);
  }
  expect(await loadAdditions()).toMatchObject([
    { deck: 'cccc0001', region: 'de', isNew: true, cards: [{}, { number: '00003' }, {}] },
  ]);
});

it('stays open when the last card of an own deck is deleted', async () => {
  const song = { title: 'Only', artist: 'Nobody', year: '1990', youtubeId: 'ccccccccccc' };
  await act(() => saveCard({ deck: 'cccc0001', number: '00001', deckName: 'New edition', song }));
  await shows('New edition');
  await openEditor('New edition');
  await tap(`${edit('undo')} 1`);
  await press('common.delete');
  await shows(edit('empty'));
  expect(text()).toContain('New edition');
  await press(edit('add'));
  await enter('Again', 'ddddddddddd');
  await press(edit('save'));
  await eventually(async () => expect(await cards('cccc0001')).toHaveProperty('00001'));
});

it('tries a video only when asked, and remembers that it did not play', async () => {
  await openEditor();
  await openRow('Card song');
  await press(field('try'));
  // Nothing is asked of YouTube before the player allowed it.
  expect(youtube.videos).toEqual([]);
  await press('games.tunetrace.youtube.allow');
  await eventually(() => expect(youtube.videos).toEqual(['abcdefghijk']));
  // Trouble with the player says nothing about the video.
  await event('onError', 5);
  expect(row('Card song')!.textContent).not.toContain(edit('mark.unplayable'));
  await event('onError', 150);
  await eventually(() => expect(row('Card song')!.textContent).toContain(edit('mark.unplayable')));
  await press(`${edit('filter.unplayable')} 1`);
  await event('onStateChange', 1);
  await eventually(() => expect(row('Card song')).toBeUndefined());
});
