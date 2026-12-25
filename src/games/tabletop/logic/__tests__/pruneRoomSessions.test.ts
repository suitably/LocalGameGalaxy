/** #1769: tables of party rooms do not stay on the host's device for ever. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ROOM_SESSION_MAX_AGE_MS } from '../../scripted/logic/sessionStore';
import { createGameSourceLoaders } from '../gameSourceLoaders';
import { validateAndSanitizeGame } from '../gameValidator';
import {
  deleteTabletopSession,
  getTabletopSession,
  saveTabletopSession,
  sessionKey,
} from '../tabletopStorage';

const NOW = 1_000_000_000_000;
const KEYS = [
  sessionKey('OLD', 'chess'),
  sessionKey('OLD', 'poker'),
  sessionKey('NEW', 'chess'),
  sessionKey(null, 'chess'),
];
const left = async () => {
  const found = await Promise.all(KEYS.map(getTabletopSession));
  return KEYS.filter((_, i) => found[i]);
};
const saveAt = async (age: number, keys: string[]) => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW - age);
  for (const key of keys) {
    await saveTabletopSession(key, validateAndSanitizeGame({ id: 'chess', name: 'Chess' }));
  }
};

beforeEach(async () => {
  await saveAt(ROOM_SESSION_MAX_AGE_MS, [KEYS[0], KEYS[1], KEYS[3]]);
  await saveAt(ROOM_SESSION_MAX_AGE_MS - 1, [KEYS[2]]);
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(KEYS.map(deleteTabletopSession));
});

it('removes room tables nobody played on for 60 days, never a local one', async () => {
  await createGameSourceLoaders('chess', sessionKey('OTHER', 'chess')).session();
  expect(await left()).toEqual([KEYS[2], KEYS[3]]);
});

it('keeps and resumes the old table that is being opened', async () => {
  const game = await createGameSourceLoaders('chess', KEYS[0]).session();
  expect(game?.name).toBe('Chess');
  expect(await left()).toEqual([KEYS[0], KEYS[2], KEYS[3]]);
});

it('removes nothing on a device that does not own the table', async () => {
  expect(await createGameSourceLoaders('chess', null).session()).toBeNull();
  expect(await left()).toEqual(KEYS);
});
