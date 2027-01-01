/** Steps of a game with timelines, for its test files. */
import { act } from 'react';
import type { MenuItem } from '../../../context/headerMenuItems';
import { deleteDeck, saveCorrection, saveDecks } from '../logic/library';
import type { Song } from '../logic/types';
import { button, closeGame, header, openGame, press, shows, type, youtube } from './gameHarness';

export const t = (key: string) => `games.tunetrace.timeline.${key}`;
const SONGS: Song[] = Array.from({ length: 12 }, (_, i) => ({
  title: `Hit ${'ABCDEFGHIJKL'[i]}`,
  artist: 'Band',
  year: String(1980 + i),
  youtubeId: `video-${String(i).padStart(5, '0')}`,
}));

/** Opens the game with a deck of twelve songs. */
export async function openWithLongDeck() {
  await openGame();
  await act(async () =>
    saveDecks([
      {
        id: 'long',
        name: 'Long deck',
        cards: Object.fromEntries(SONGS.map((s, i) => [String(i + 1).padStart(5, '0'), s])),
      },
    ]),
  );
  await shows('Long deck');
}
export async function closeLongDeck() {
  await closeGame();
  await deleteDeck('long');
  // A year corrected in one test would make `current()` wrong in the next.
  for (const song of SONGS) await saveCorrection(song, null);
}

export const dialogButton = (label: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].find(
    (b) => b.textContent === label,
  )!;
export const entries = () =>
  [...document.querySelectorAll('ol > li')].filter((li) => !li.querySelector('button'));
export const gaps = () => [...document.querySelectorAll<HTMLElement>('ol button')];
export const current = () => SONGS.find(({ youtubeId }) => youtubeId === youtube.videos.at(-1))!;
export const startButton = () => button('common.start') as HTMLButtonElement;
export const menu = (label: string) =>
  act(async () => {
    const items = header.setMenuItems.mock.lastCall?.[0] as MenuItem[];
    items.find((item) => item.label === label)!.action();
  });

export const turnChipsOn = () =>
  act(async () => document.querySelector<HTMLElement>('[role="switch"]')!.click());

/** Opens the setup with the two default players and five songs to win. */
export async function openSetup() {
  const entry = document.querySelector<HTMLElement>(`[aria-label="${t('play_deck')} Long deck"]`)!;
  await act(async () => entry.click());
  await press('games.tunetrace.youtube.allow');
  await press('5');
}
export async function startGame(withChips = false) {
  await openSetup();
  if (withChips) await turnChipsOn();
  await act(async () => startButton().click());
}

/** Taps the right gap, or a wrong one, and confirms it. */
export async function place(right: boolean) {
  const years = entries().map((li) => Number(li.querySelector('span')!.textContent));
  const at = years.filter((year) => year < Number(current().year)).length;
  await act(async () => gaps()[right ? at : (at + 1) % (years.length + 1)].click());
  await press(t('place'));
}
export const next = () =>
  act(async () => (button(t('next_for')) ?? button(t('show_result')))!.click());

/** Takes a player off the list, in the dialog when it is open. */
export const removePlayer = (name: string) =>
  act(async () => {
    // The setup names the players on other chips too, which have no such icon.
    const icon = [...document.querySelectorAll('.MuiChip-root')]
      .filter((chip) => chip.textContent === name)
      .flatMap((chip) => [...chip.querySelectorAll('.MuiChip-deleteIcon')])
      .at(-1)!;
    icon.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
export async function addPlayer(name: string) {
  await type('lobby.playerName', name);
  await press('common.add');
}
/** Gives a player another name in the open dialog with the players. */
export async function renameInDialog(from: string, to: string) {
  const chips = [...document.querySelectorAll<HTMLElement>('[role="dialog"] .MuiChip-root')];
  await act(async () => chips.find((c) => c.textContent === from)!.click());
  await type('lobby.playerName', to);
  // The dialog of the name lies over the one of the players, which has the same button.
  const saves = [...document.querySelectorAll<HTMLElement>('[role="dialog"] button')].filter(
    (b) => b.textContent === 'common.save',
  );
  await act(async () => saves.at(-1)!.click());
}
