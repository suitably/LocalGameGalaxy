// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { SONGS, button, press, shows, text, youtube } from './testing/gameHarness';
import { deleteDeck, saveDecks } from './logic/library';
import {
  closeLongDeck,
  dialogButton,
  gaps,
  next,
  openSetup,
  openWithLongDeck,
  startButton,
  t,
} from './testing/timelineHarness';

const mix = (key: string) => `games.tunetrace.mix.${key}`;

beforeEach(openWithLongDeck);
afterEach(async () => {
  await closeLongDeck();
  await deleteDeck('small');
});

const box = (label: string) =>
  [...document.querySelectorAll('[role="dialog"] label')]
    .find((l) => l.textContent!.startsWith(label))!
    .querySelector('input')!;
const tick = (label: string) => act(async () => box(label).click());
const use = (count: number) => act(async () => dialogButton(`${mix('use')} ${count}`).click());

it('adds the songs of a second playlist, and keeps the choice when the dialog is closed', async () => {
  await openSetup();
  expect(text()).toContain(`${t('deck')} Long deck 12`);
  await press(mix('title'));
  expect(box('Long deck').checked).toBe(true);
  expect(box('My deck').checked).toBe(false);
  await tick('My deck');
  expect(text()).toContain(`${mix('total')} 14`);
  await use(2);
  expect(text()).toContain(`${t('deck')} Long deck and My deck 14`);

  await press(mix('title'));
  await tick('games.tunetrace.load.all');
  expect(text()).toContain(mix('none'));
  expect((dialogButton(`${mix('use')} 0`) as HTMLButtonElement).disabled).toBe(true);
  await act(async () =>
    document.querySelector<HTMLElement>('[role="dialog"] [aria-label="common.close"]')!.click(),
  );
  expect(text()).toContain(`${t('deck')} Long deck and My deck 14`);
});

it('plays a song on both playlists once and keeps the best result for the two', async () => {
  // Both songs of "My deck", one of them with another video, and two more.
  const cards = [
    { ...SONGS[0], youtubeId: 'another-vid' },
    SONGS[1],
    { title: 'Third', artist: 'Someone', year: '2003', youtubeId: 'third-video' },
    { title: 'Fourth', artist: 'Someone', year: '2010', youtubeId: 'fourth-vide' },
  ];
  await act(async () =>
    saveDecks([
      {
        id: 'small',
        name: 'Small deck',
        cards: Object.fromEntries(cards.map((song, i) => [`0000${i + 1}`, song])),
      },
    ]),
  );
  await shows('Small deck');
  await openSetup();
  await press(mix('title'));
  await tick('Long deck');
  await tick('My deck');
  await tick('Small deck');
  await use(2);
  expect(text()).toContain(`${t('deck')} My deck and Small deck 4`);
  await press(t('mode_together'));
  await act(async () => startButton().click());

  // One song lies on the timeline; the other three are played, whether or not the gap is right.
  for (let turn = 0; turn < 3; turn++) {
    expect(button(t('again'))).toBeUndefined();
    await act(async () => gaps()[0].click());
    await press(t('place'));
    await next();
  }
  expect(button(t('again'))).toBeDefined();
  expect(new Set(youtube.videos).size).toBe(3);
  const bests = storage.getJson<Record<string, number>>(STORAGE_KEYS.TUNETRACE_TOGETHER_BEST, {});
  expect(Object.keys(bests)).toEqual(['deck1+small']);
});
