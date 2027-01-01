/**
 * A deck as the editor shows it, as files of the collection [ID: GAME-TUNETRACE-DECK-EXPORT]
 */
import { addToCatalogue, CATALOGUE_HEADER, deckFileName, newDeckCsv } from './additions';
import { changeDeckCsv, type FileChanges } from './changeCsv';
import { isRegion } from './newDeck';
import type { Deck, TextFile } from './types';

/** An export asks nobody, so the cells about a new video stay empty. */
const NO_VIDEOS = new Map<string, never>();

/** The region for the deck's file name; undefined when nothing on this device names it. */
export function regionOf(deck: Deck): string | undefined {
  const added = Object.values(deck.cards).find((song) => song.added?.region)?.added?.region;
  // The list of a deck without a code: its id is the region.
  const ofList = !deck.isOwn && isRegion(deck.id) ? deck.id : undefined;
  return deck.region ?? added ?? ofList;
}

/** The cards that are in the deck, by number; those that were taken out are not. */
export const presentCards = ({ cards, incomplete }: Deck) =>
  Object.entries({ ...incomplete, ...cards })
    .map(([number, song]) => ({ number, song }))
    .sort((a, b) => Number(a.number) - Number(b.number));

/**
 * The deck's file. With `file`, the one the deck was read from, only the cells of `changes`
 * differ from it; otherwise it has what this device knows about the cards.
 */
export function exportDeck(
  deck: Deck,
  file: TextFile | null,
  changes: FileChanges,
  region: string,
): TextFile {
  if (file) {
    return { name: file.name, text: changeDeckCsv(file.text, file.text, changes, NO_VIDEOS) };
  }
  return { name: deckFileName(region, deck.id), text: newDeckCsv(presentCards(deck)) };
}

/** The collection keeps the name of a deck in a list of all decks; here one with this deck. */
export const exportName = (file: string, name: string): TextFile => ({
  name: 'playlists.csv',
  text: addToCatalogue(CATALOGUE_HEADER, [{ file, name }]),
});
