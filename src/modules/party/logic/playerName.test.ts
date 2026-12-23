import { describe, it, expect, beforeEach, vi } from 'vitest';
import { getOrCreatePlayerName, isGeneratedPlayerName } from './playerName';
import i18n from '../../../lib/i18n';
import { storage, STORAGE_KEYS } from '../../../lib/storage';

const STORAGE_PLAYER_NAME = STORAGE_KEYS.PARTY_PLAYER_NAME;

describe('getOrCreatePlayerName', () => {
  beforeEach(() => {
    storage.remove(STORAGE_PLAYER_NAME);
    vi.restoreAllMocks();
  });

  it('returns existing valid player name from storage (trimmed)', () => {
    storage.set(STORAGE_PLAYER_NAME, '  Alex  ');
    const name = getOrCreatePlayerName();
    expect(name).toBe('Alex');
  });

  it('generates new fun name when storage is empty', () => {
    storage.remove(STORAGE_PLAYER_NAME);
    const name = getOrCreatePlayerName();

    expect(name).toBeTruthy();
    expect(storage.get(STORAGE_PLAYER_NAME)).toBe(name);
    expect(name).toMatch(/^[A-ZÄÖÜa-zäöüß]+ \d{2}$/);
  });

  it('generates new fun name when storage is whitespace-only', () => {
    storage.set(STORAGE_PLAYER_NAME, '   ');
    const name = getOrCreatePlayerName();

    expect(name).toBeTruthy();
    expect(name.trim()).toBe(name);
    expect(storage.get(STORAGE_PLAYER_NAME)).toBe(name);
  });

  it('regenerates name if storage contains generic name "Spieler"', () => {
    storage.set(STORAGE_PLAYER_NAME, 'Spieler');
    const name = getOrCreatePlayerName();

    expect(name).not.toBe('Spieler');
    expect(storage.get(STORAGE_PLAYER_NAME)).toBe(name);
  });

  it('regenerates name if storage contains generic name "Host"', () => {
    storage.set(STORAGE_PLAYER_NAME, 'Host');
    const name = getOrCreatePlayerName();

    expect(name).not.toBe('Host');
    expect(storage.get(STORAGE_PLAYER_NAME)).toBe(name);
  });

  it.each([
    ['de', 'Fuchs 10'],
    ['en', 'Fox 10'],
  ])('generates a name in the language of the app (%s)', (language, expected) => {
    vi.spyOn(i18n, 'resolvedLanguage', 'get').mockReturnValue(language);
    // Only zeros -> first name, number 10
    vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementation((bytes) => bytes);

    expect(getOrCreatePlayerName()).toBe(expected);
    expect(storage.get(STORAGE_PLAYER_NAME)).toBe(expected);
  });
});

describe('isGeneratedPlayerName', () => {
  it.each(['Pinguin 22', 'Penguin 22', 'Löwe 10', 'Fox 22 (2)'])(
    'knows %s in either language',
    (name) => {
      expect(isGeneratedPlayerName(name)).toBe(true);
    },
  );

  it.each(['Alex', 'Tiger', 'Alex 22', 'Tiger 7', 'Tiger 123', ''])('leaves "%s" alone', (name) => {
    expect(isGeneratedPlayerName(name)).toBe(false);
  });
});
