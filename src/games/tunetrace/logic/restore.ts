/**
 * Loads decks without losing what the user changed in them [ID: GAME-TUNETRACE-RESTORE]
 */
import { changesOf } from './changes';
import { exportDeck, regionOf } from './deckExport';
import { regionOfFile } from './deckFiles';
import { fetchHistory } from './deckSource';
import { countChanges, findChanges } from './fileChanges';
import { loadDeckFile, loadDecks, loadOwnChanges, saveDecks, takeOverChanges } from './library';
import type { Deck, LoadedDeck } from './types';

/** Whether an export of the deck as it is on this device would be the file it is loaded from. */
async function isHereAlready({ id, name, file }: LoadedDeck, decks: readonly Deck[]) {
  const deck = decks.find((other) => other.id === id);
  // The collection's own list replaces the deck: it may have the changes by now.
  if (!deck || !file || file.isList || (name && name !== deck.name)) return false;
  const region = regionOf(deck) ?? regionOfFile(file.name) ?? '';
  const changes = changesOf(deck, await loadOwnChanges(id));
  const now = exportDeck(deck, await loadDeckFile(id), changes, region);
  return now.name === file.name && now.text === file.text;
}

/** Adds loaded decks. One that is here with the same cards stays, and so do its changes. */
export async function storeDecks(loaded: readonly LoadedDeck[]): Promise<void> {
  const decks = await loadDecks();
  const isHere = await Promise.all(loaded.map((deck) => isHereAlready(deck, decks)));
  await saveDecks(loaded.filter((_, i) => !isHere[i]));
}

/**
 * Finds what the user changed in a deck that came from a file, and keeps it as their changes on
 * top of the collection's newest list. Returns how many there are; null when nothing names the
 * deck, which a new edition needs.
 */
export async function compareDeck({ id }: Deck, typedName?: string): Promise<number | null> {
  const { offer, texts } = await fetchHistory(id);
  // Only now: the user can change or delete the deck while the collection is read.
  const [decks, file] = await Promise.all([loadDecks(), loadDeckFile(id)]);
  const deck = decks.find((other) => other.id === id);
  const region = file && regionOfFile(file.name);
  if (!deck || !region) throw new Error(`${id}: no file to compare`);
  const name = deck.name ?? offer?.name ?? typedName;
  if (!name) return null;
  const found = findChanges(deck, file.text, texts);
  await takeOverChanges({ id, name, region, file: offer?.file ?? file.name }, found);
  return countChanges(found);
}
