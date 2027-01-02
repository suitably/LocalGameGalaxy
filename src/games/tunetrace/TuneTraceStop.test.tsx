// @vitest-environment happy-dom
/** YouTube stops a song in the middle (#2640). The player is a fake: what YouTube does is assumed. */
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  button,
  camera,
  closeGame,
  event,
  openGame,
  press,
  server,
  text,
  youtube,
} from './testing/gameHarness';

const t = (key: string) => `games.tunetrace.play.${key}`;
const jump = (label: string) =>
  act(async () => document.querySelector<HTMLElement>(`[aria-label="${t(label)} 10"]`)!.click());
const PLAYING = 1;
const PAUSED = 2;
const BUFFERING = 3;
const HTML5_ERROR = 5;
const SONG = 'abcdefghijk';

beforeEach(async () => {
  await openGame();
  server.enabled = true;
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('deck1/1'));
});
afterEach(async () => {
  vi.useRealTimers();
  youtube.player.getCurrentTime.mockReturnValue(0);
  await closeGame();
});

/** The player on the screen plays until `seconds` of the song. */
async function playUntil(seconds: number) {
  await event('onReady');
  await event('onStateChange', PLAYING);
  youtube.player.getCurrentTime.mockReturnValue(seconds);
}

it('goes on where YouTube stopped the song, with the same video', async () => {
  await playUntil(49.6);
  await event('onError', HTML5_ERROR);
  expect(youtube.videos).toEqual([SONG, SONG]);
  expect(youtube.vars.at(-1)).toMatchObject({ start: 49 });
  expect(server.search).not.toHaveBeenCalled();
  expect(text()).not.toContain(t('unavailable'));

  await playUntil(95);
  expect(button(t('pause'))).toBeDefined();
  await event('onError', HTML5_ERROR);
  expect(youtube.vars.at(-1)).toMatchObject({ start: 95 });
});

it('offers the song from the start when YouTube stops it at the same place again', async () => {
  await playUntil(49);
  await event('onError', HTML5_ERROR);
  await playUntil(55);
  await event('onError', HTML5_ERROR);
  expect(youtube.videos).toEqual([SONG, SONG, SONG]);
  expect(youtube.vars.at(-1)).toMatchObject({ start: 0, autoplay: 0 });
  expect(text()).toContain(t('stopped'));
  expect(text()).not.toContain(t('unavailable'));

  await event('onReady');
  await press(t('play'));
  expect(youtube.player.playVideo).toHaveBeenCalledOnce();
  await event('onStateChange', PLAYING);
  expect(text()).not.toContain(t('stopped'));
});

it.each(['an error', 'silence'])(
  'starts over when the reopened song gets %s before it plays',
  async (answer) => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await playUntil(49);
    await event('onError', HTML5_ERROR);
    youtube.player.getCurrentTime.mockReturnValue(0);
    await event('onReady');
    await event('onStateChange', BUFFERING);
    if (answer === 'an error') await event('onError', HTML5_ERROR);
    else await act(async () => vi.advanceTimersByTimeAsync(10_000));
    expect(youtube.videos).toEqual([SONG, SONG, SONG]);
    expect(server.search).not.toHaveBeenCalled();
    expect(text()).toContain(t('stopped'));
  },
);

it('notices a song that only loads, but leaves a short wait and a pause alone', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const wait = (seconds: number) => act(async () => vi.advanceTimersByTimeAsync(seconds * 1000));
  await playUntil(49);
  await event('onStateChange', BUFFERING);
  await wait(5);
  await event('onStateChange', PLAYING);
  await wait(20);
  await event('onStateChange', BUFFERING);
  await event('onStateChange', PAUSED);
  await wait(20);
  expect(youtube.videos).toHaveLength(1);

  await event('onStateChange', BUFFERING);
  await wait(10);
  expect(youtube.videos).toEqual([SONG, SONG]);
  expect(youtube.vars.at(-1)).toMatchObject({ start: 49, autoplay: 1 });
});

it('still looks for another video when this one never played', async () => {
  server.search.mockResolvedValue([{ id: 'ccccccccccc', duration: 200 }]);
  await event('onReady');
  await event('onStateChange', BUFFERING);
  await event('onError', HTML5_ERROR);
  expect(youtube.videos).toEqual([SONG, 'ccccccccccc']);
});

it('keeps a paused song paused when YouTube stops it then', async () => {
  await playUntil(49);
  await event('onStateChange', BUFFERING);
  await event('onStateChange', PAUSED);
  await event('onError', HTML5_ERROR);
  expect(youtube.vars.at(-1)).toMatchObject({ start: 49, autoplay: 0 });
  await event('onReady');
  expect(text()).not.toContain(t('stopped'));
  await press(t('play'));
  expect(youtube.player.playVideo).toHaveBeenCalledOnce();
});

it('leaves the player alone while the device is offline', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const wait = (seconds: number) => act(async () => vi.advanceTimersByTimeAsync(seconds * 1000));
  const onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await playUntil(49);
  await event('onStateChange', BUFFERING);
  await wait(60);
  expect(youtube.videos).toHaveLength(1);
  onLine.mockRestore();
  await wait(10);
  expect(youtube.videos).toHaveLength(2);
});

it('can be played again after the new player did not load either', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await playUntil(49);
  await event('onError', HTML5_ERROR);
  await act(async () => vi.advanceTimersByTimeAsync(10_000));
  expect(text()).toContain(t('stopped'));
  await press(t('play'));
  expect(youtube.videos).toHaveLength(4);
  expect(youtube.vars.at(-1)).toMatchObject({ start: 0, autoplay: 1 });
  await playUntil(20);
  expect(button(t('pause'))).toBeDefined();
});

it('can be paused while the song is opened again', async () => {
  await playUntil(49);
  await event('onError', HTML5_ERROR);
  await press(t('pause'));
  expect(youtube.vars.at(-1)).toMatchObject({ start: 49, autoplay: 0 });
  expect(button(t('play'))).toBeDefined();
});

it('jumps from the place the song was opened again at, before the new player tells it', async () => {
  await playUntil(49);
  await event('onError', HTML5_ERROR);
  youtube.player.getCurrentTime.mockReturnValue(0);
  await event('onReady');
  await jump('forward');
  expect(youtube.player.seekTo).toHaveBeenLastCalledWith(59, true);
});

it('goes on after a stop when the players went back in the song before it', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  await playUntil(49);
  await event('onError', HTML5_ERROR);
  await playUntil(75);
  await jump('back');
  await jump('back');
  expect(youtube.player.seekTo).toHaveBeenLastCalledWith(55, true);
  await act(async () => vi.advanceTimersByTimeAsync(2000));
  youtube.player.getCurrentTime.mockReturnValue(60);
  await event('onError', HTML5_ERROR);
  expect(youtube.vars.at(-1)).toMatchObject({ start: 60, autoplay: 1 });
  expect(text()).not.toContain(t('stopped'));
});
