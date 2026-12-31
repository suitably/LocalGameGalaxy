// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  closeGame,
  openGame,
  SONGS,
  button,
  camera,
  device,
  event,
  header,
  press,
  server,
  shows,
  text,
  youtube,
} from './testing/gameHarness';
import { deleteDeck, saveDecks } from './logic/library';

beforeEach(openGame);
afterEach(closeGame);

it('loads nothing from YouTube before the player allows it', async () => {
  await press('My deck');
  expect(text()).toContain('games.tunetrace.youtube.title');
  await press('common.cancel');
  expect(youtube.videos).toEqual([]);

  await press('My deck');
  await press('games.tunetrace.youtube.allow');
  expect(youtube.videos).toHaveLength(1);
});

it('keeps the song secret until the solution is shown, then plays another one', async () => {
  await press('My deck');
  await press('games.tunetrace.youtube.allow');
  const [song, other] = SONGS[0].youtubeId === youtube.videos[0] ? SONGS : [...SONGS].reverse();
  await event('onReady');
  await press('games.tunetrace.play.play');
  expect(youtube.player.playVideo).toHaveBeenCalledOnce();
  await event('onStateChange', 1);
  await press('games.tunetrace.play.pause');
  expect(youtube.player.pauseVideo).toHaveBeenCalledOnce();
  expect(text()).not.toContain(song.title);
  expect(document.querySelector('[data-testid="song-cover"]')).not.toBeNull();

  await press('games.tunetrace.play.reveal');
  expect(text()).toContain(song.title);
  expect(text()).toContain(song.year);
  expect(document.querySelector('[data-testid="song-cover"]')).toBeNull();

  await press('games.tunetrace.play.next');
  expect(youtube.videos).toHaveLength(2);
  expect(youtube.videos[1]).toBe(other.youtubeId);
  expect(youtube.player.destroy).toHaveBeenCalledOnce();
  await event('onError');
  expect(text()).toContain('games.tunetrace.play.unavailable');
});

it('plays a scanned card, says why another code does not work, and goes back', async () => {
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('nonsense'));
  expect(text()).toContain('games.tunetrace.scan.no_card');
  await act(async () => camera.scan('https://www.hitstergame.com/de/deck1/00001'));
  expect(youtube.videos).toEqual(['abcdefghijk']);
  expect(button('games.tunetrace.play.next_card')).toBeDefined();

  const back = header.setHomeAction.mock.lastCall?.[0] as () => void;
  await act(async () => back());
  expect(text()).toContain('games.tunetrace.playlists.title');
});

it('loads the deck of an unknown card and plays the card right away', async () => {
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('https://www.hitstergame.com/en/bbbb0001/00001'));
  expect(text()).toContain('games.tunetrace.scan.missing_title');
  await press('games.tunetrace.scan.missing_load');
  await shows('games.tunetrace.play.question');
  expect(youtube.videos).toEqual(['bbbbbbbbbbb']);
});

it('loads the ticked decks from the online collection', async () => {
  await press('games.tunetrace.load.open');
  await shows('Party');
  // The deck of the player's own language is ticked, the other one is not.
  const ticks = [...document.querySelectorAll<HTMLInputElement>('input[type=checkbox]')];
  // All, own country, its deck, other country, its deck.
  const ticked = () => ticks.map((tick) => tick.checked);
  expect(ticked()).toEqual([false, true, true, false, false]);
  await act(async () => ticks[3].click());
  expect(ticked()).toEqual([true, true, true, true, true]);
  await act(async () => ticks[3].click());
  await press('games.tunetrace.load.button 1');
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(button('Party')).toBeDefined();
  });
});

it('offers to load playlists when there are none', async () => {
  await act(async () => void (await deleteDeck('deck1')));
  await act(async () => void (await deleteDeck('bbbb0001')));
  await shows('games.tunetrace.playlists.empty');
  await press('games.tunetrace.load.title');
  await shows('games.tunetrace.load.all');
});

it('tries other videos when one is blocked: from the decks, then from a search', async () => {
  server.enabled = true;
  server.search.mockResolvedValue([
    { id: 'abcdefghijk', duration: 200 },
    { id: 'ccccccccccc', duration: 200 },
  ]);
  const twin = { title: 'Card song (Live)', artist: 'Someone', youtubeId: 'ddddddddddd' };
  await act(async () => void (await saveDecks([{ id: 'deck2', cards: { '00001': twin } }])));
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('deck1/1'));
  await event('onError', 150);
  expect(youtube.videos).toEqual(['abcdefghijk', 'ddddddddddd']);
  expect(server.search).not.toHaveBeenCalled();
  await event('onError', 150);
  expect(server.search).toHaveBeenCalledExactlyOnceWith('Someone Card song');
  expect(youtube.videos.at(-1)).toBe('ccccccccccc');
  expect(text()).not.toContain('games.tunetrace.play.unavailable');
  await event('onError', 150);
  expect(youtube.videos).toHaveLength(3);
  expect(text()).toContain('games.tunetrace.play.unavailable');
  await deleteDeck('deck2');
});

it('searches on the device in the Android app, without a server', async () => {
  device.host = true;
  device.answer.mockResolvedValue([{ id: 'eeeeeeeeeee', duration: 200 }]);
  await press('games.tunetrace.scan.button');
  await press('games.tunetrace.youtube.allow');
  await act(async () => camera.scan('deck1/1'));
  await event('onError', 150);
  expect(device.answer).toHaveBeenCalledExactlyOnceWith(
    '/api/youtube/search?q=Someone+Card+song',
    {},
  );
  expect(server.search).not.toHaveBeenCalled();
  expect(youtube.videos.at(-1)).toBe('eeeeeeeeeee');
});
