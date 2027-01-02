// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  setPhoneHostConnected,
  setPhoneHostSender,
  type PhoneApiRequest,
} from '../../../lib/companion/phoneHostLink';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { createFavoritesServer } from '../../../modules/song-library/testing/favoritesServer';
import { openSongLibrary, settle } from './testing/openSongLibrary';
import type { SongLibraryState } from './useSongLibrary';

let close = () => {};
let clearSender = () => {};
let library: SongLibraryState;
const sent: PhoneApiRequest[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  storage.remove(STORAGE_KEYS.HELPER_TOKEN);
  storage.remove(STORAGE_KEYS.HELPER_URL);
  storage.remove(STORAGE_KEYS.MELODIQ_FAVORITES);
  clearSender = setPhoneHostSender((message) => sent.push(message));
  setPhoneHostConnected(true);
});
afterEach(() => {
  close();
  clearSender();
  setPhoneHostConnected(false);
  sent.length = 0;
  window.history.replaceState(null, '', '/');
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const openAt = async (search: string) => {
  window.history.replaceState(null, '', `/games/melodiq${search}`);
  close = await openSongLibrary(createFavoritesServer([]), (value) => (library = value), vi.fn());
  await settle();
};

/** The host's server often runs at `localhost:3000` of the host: nothing the phone can use itself. */
it('asks the host for the lists of a phone that has no server of its own (#2598)', async () => {
  storage.set(STORAGE_KEYS.HELPER_URL, 'http://localhost:3000');
  await openAt('?role=client');
  expect(sent.map((request) => request.path)).toContain('/api/melodiq/library/favorites');
  await act(async () => void library.toggleFavorite('a'));
  await settle();
  expect(storage.get(STORAGE_KEYS.MELODIQ_FAVORITES)).toBe('');
});

it('keeps the lists of any other device without a server on that device', async () => {
  await openAt('');
  await act(async () => void library.toggleFavorite('a'));
  await settle();
  expect(sent).toEqual([]);
  expect(storage.get(STORAGE_KEYS.MELODIQ_FAVORITES)).toBe('["a"]');
});
