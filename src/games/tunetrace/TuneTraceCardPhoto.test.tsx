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
import { deleteDeck, loadAdditions } from './logic/library';

const read = vi.hoisted(() => vi.fn());
vi.mock('./cardPhoto', () => ({ readCardPhoto: read }));

const field = (name: string) =>
  [...document.querySelectorAll('label')].find((l) => l.textContent === `games.tunetrace.${name}`)!
    .control as HTMLInputElement;
const song = () =>
  ['correct.song_title', 'correct.artist', 'correct.year'].map((name) => field(name).value);
const takePhoto = () =>
  act(async () => {
    const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
    const files = [new File(['x'], 'card.jpg', { type: 'image/jpeg' })];
    Object.defineProperty(input, 'files', { value: files, configurable: true });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });

const closeForm = () =>
  act(async () => document.querySelector<HTMLElement>('[role=dialog] button[aria-label]')!.click());

beforeEach(async () => {
  read.mockReset();
  await deleteDeck('deck1');
  await openGame();
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('https://www.hitstergame.com/de/deck1/00003'));
  await press('games.tunetrace.add.button');
});
afterEach(closeGame);

it('fills in what the photo says, swaps the names and saves nothing by itself', async () => {
  read.mockResolvedValue({ title: 'The Tin Harbour', artist: 'Paper Lanterns', year: '1984' });
  await takePhoto();
  await shows('games.tunetrace.photo.check');
  expect(song()).toEqual(['The Tin Harbour', 'Paper Lanterns', '1984']);
  await press('games.tunetrace.photo.swap');
  expect(song()).toEqual(['Paper Lanterns', 'The Tin Harbour', '1984']);
  await type('games.tunetrace.correct.year', '1985');
  expect(song()[2]).toBe('1985');
  // The video is still missing, and only the user saves.
  expect(button('games.tunetrace.add.save')).toHaveProperty('disabled', true);
  expect(await loadAdditions()).toEqual([]);
});

it('keeps typed text that the photo does not have', async () => {
  await type('games.tunetrace.correct.artist', 'Typed');
  read.mockResolvedValue({ title: 'Paper Lanterns', artist: '', year: '' });
  await takePhoto();
  await shows('games.tunetrace.photo.check');
  expect(song()).toEqual(['Paper Lanterns', 'Typed', '']);
});

it('says when nothing was found or the reading failed, and can try again', async () => {
  read.mockResolvedValueOnce({ title: '', artist: '', year: '' });
  await takePhoto();
  await shows('games.tunetrace.photo.nothing');
  read.mockRejectedValueOnce(new Error('offline'));
  await takePhoto();
  await shows('games.tunetrace.photo.failed');
  read.mockResolvedValueOnce({ title: 'Neon Garden', artist: 'Vyla', year: '1990' });
  await takePhoto();
  await shows('games.tunetrace.photo.check');
  expect(text()).not.toContain('games.tunetrace.photo.failed');
});

it('stops reading when the form is closed', async () => {
  read.mockReturnValue(new Promise(() => {}));
  await takePhoto();
  await shows('games.tunetrace.photo.reading');
  const signal: AbortSignal = read.mock.calls[0][1];
  expect(signal.aborted).toBe(false);
  await closeForm();
  await vi.waitFor(() => expect(signal.aborted).toBe(true));
});

it('is in the form of a new card in the deck editor, not in that of a listed one', async () => {
  const noDialog = () =>
    vi.waitFor(async () => {
      await act(async () => {});
      expect(document.querySelector('[role=dialog]')).toBeNull();
    });
  await closeForm();
  await noDialog();
  await act(async () =>
    document
      .querySelector<HTMLElement>('[aria-label="games.tunetrace.edit.open My deck"]')!
      .click(),
  );
  await press('games.tunetrace.edit.spoiler_open');
  await noDialog();
  await act(async () => document.querySelector<HTMLElement>('li [role=button]')!.click());
  await shows('games.tunetrace.edit.card 1');
  expect(document.querySelector('input[type=file]')).toBeNull();
  await closeForm();
  await noDialog();

  await press('games.tunetrace.edit.add');
  read.mockResolvedValue({ title: 'Paper Lanterns', artist: 'The Tin Harbour', year: '1984' });
  await takePhoto();
  await shows('games.tunetrace.photo.check');
  expect(song()).toEqual(['Paper Lanterns', 'The Tin Harbour', '1984']);
});
