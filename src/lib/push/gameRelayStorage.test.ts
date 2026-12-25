// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS, STORAGE_PREFIXES } from '../storage';
import { gameRelayStorage } from './gameRelayStorage';

const DAYS_7 = 7 * 24 * 60 * 60 * 1000;
const NOW = new Date('2026-12-25T12:00:00Z').getTime();
const GLOBAL = 'https://global.example';
const RELAY = 'https://r.example';
const keyOf = (gameId: string) => `${STORAGE_PREFIXES.GAME_RELAY}${gameId}`;
const stored = (gameId: string) => storage.getJson<unknown>(keyOf(gameId), null);

describe('gameRelayStorage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    storage.set(STORAGE_KEYS.PUSH_RELAY_URL, GLOBAL);
  });
  afterEach(() => vi.useRealTimers());

  it('keeps the address of a game without spaces and trailing slash; an empty one removes it', () => {
    gameRelayStorage.setGameRelay('g', ' https://r.example/ ');
    expect(gameRelayStorage.getGameRelay('g')).toBe(RELAY);
    expect(gameRelayStorage.getGameRelay('other')).toBe(GLOBAL);
    gameRelayStorage.setGameRelay('g', '');
    expect(stored('g')).toBeNull();
    expect(gameRelayStorage.getGameRelay('g')).toBe(GLOBAL);
  });

  it('forgets it after 7 days, when it is read and when another game is stored', () => {
    gameRelayStorage.setGameRelay('a', RELAY);
    gameRelayStorage.setGameRelay('b', RELAY);
    vi.setSystemTime(NOW + DAYS_7 - 1);
    gameRelayStorage.setGameRelay('c', RELAY);
    expect(gameRelayStorage.getGameRelay('a')).toBe(RELAY);
    vi.setSystemTime(NOW + DAYS_7);
    expect(gameRelayStorage.getGameRelay('a')).toBe(GLOBAL);
    expect(stored('a')).toBeNull();
    gameRelayStorage.setGameRelay('c', RELAY);
    expect(stored('b')).toBeNull();
  });

  it('takes over an entry in the old format and counts its 7 days from then on', () => {
    storage.set(keyOf('old'), RELAY);
    expect(gameRelayStorage.getGameRelay('old')).toBe(RELAY);
    expect(stored('old')).toEqual({ url: RELAY, updatedAt: NOW });
  });

  it('keeps the old-format entry of another game when a game is stored (#1601)', () => {
    storage.set(keyOf('old'), RELAY);
    gameRelayStorage.setGameRelay('new', 'https://new.example');
    expect(stored('old')).toEqual({ url: RELAY, updatedAt: NOW });
    expect(gameRelayStorage.getGameRelay('old')).toBe(RELAY);
  });

  it.each(['{broken', '{"url":"https://r.example"}', '{"updatedAt":1}', 'null', '5'])(
    'ignores and removes an unreadable entry: %s',
    (raw) => {
      storage.set(keyOf('bad'), raw);
      expect(gameRelayStorage.getGameRelay('bad')).toBe(GLOBAL);
      expect(storage.get(keyOf('bad'))).toBeFalsy();
      storage.set(keyOf('bad'), raw);
      gameRelayStorage.setGameRelay('g', RELAY);
      expect(storage.get(keyOf('bad'))).toBeFalsy();
    },
  );

  it("prefers the player's own address over the one of the game", () => {
    gameRelayStorage.setGameRelay('g', RELAY);
    expect(gameRelayStorage.getEffectiveRelay('g', ' https://own.example/ ')).toBe(
      'https://own.example',
    );
    expect(gameRelayStorage.getEffectiveRelay('g', ' ')).toBe(RELAY);
    gameRelayStorage.clearGameRelay('g');
    expect(gameRelayStorage.getEffectiveRelay('g')).toBe(GLOBAL);
  });
});
