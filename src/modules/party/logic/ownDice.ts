/**
 * Whether the host last played a party room's dice game with real dice (`STORAGE_KEYS.PARTY_OWN_DICE`).
 * One choice for all dice games: it says what lies on the table, not which game is played.
 */
import { storage, STORAGE_KEYS } from '../../../lib/storage';

export const loadOwnDice = (): boolean => storage.get(STORAGE_KEYS.PARTY_OWN_DICE) === 'true';

export const saveOwnDice = (ownDice: boolean): void => {
  storage.set(STORAGE_KEYS.PARTY_OWN_DICE, String(ownDice));
};
