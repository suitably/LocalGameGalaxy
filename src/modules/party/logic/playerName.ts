/**
 * Player name shared by the party lobby and party games [ID: LOGIC-PARTY-PLAYER-NAME]
 */
import { isGermanUi } from '../../../lib/defaultPlayerName';
import { randomInt } from '../../../lib/secureRandom';
import { storage, STORAGE_KEYS } from '../../../lib/storage';

/** German and English animal and hero names for "Panda 42"; the number makes them differ. */
const FUN_NAMES: readonly (readonly [de: string, en: string])[] = [
  ['Fuchs', 'Fox'],
  ['Pinguin', 'Penguin'],
  ['Panda', 'Panda'],
  ['Koala', 'Koala'],
  ['Drache', 'Dragon'],
  ['Tiger', 'Tiger'],
  ['Ninja', 'Ninja'],
  ['Zauberer', 'Wizard'],
  ['Astronaut', 'Astronaut'],
  ['Delfin', 'Dolphin'],
  ['Löwe', 'Lion'],
  ['Falke', 'Falcon'],
  ['Bär', 'Bear'],
  ['Otter', 'Otter'],
];

/** Whether the app made this name up, in either language, so nobody typed it in; the host adds " (2)" to a double. */
export function isGeneratedPlayerName(name: string): boolean {
  const word = /^(\S+) \d{2}(?: \(\d+\))?$/.exec(name.trim())?.[1];
  return word !== undefined && FUN_NAMES.some((names) => names.includes(word));
}

/** Stored player name, or a generated fun name (e.g. "Panda 42") if none or only a placeholder is stored. */
export const getOrCreatePlayerName = (): string => {
  const existing = storage.get(STORAGE_KEYS.PARTY_PLAYER_NAME, '');
  if (existing && existing.trim() && existing !== 'Spieler' && existing !== 'Host') {
    return existing.trim();
  }
  const [de, en] = FUN_NAMES[randomInt(FUN_NAMES.length)];
  const generated = `${isGermanUi() ? de : en} ${10 + randomInt(90)}`;
  storage.set(STORAGE_KEYS.PARTY_PLAYER_NAME, generated);
  return generated;
};

export const savePlayerName = (name: string): void => {
  storage.set(STORAGE_KEYS.PARTY_PLAYER_NAME, name);
};
