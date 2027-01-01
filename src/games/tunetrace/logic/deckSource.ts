/**
 * The public collection of card decks on GitHub (MIT licence), read only when the user asks for it
 * [ID: GAME-TUNETRACE-DECK-SOURCE]
 */
import { decodeText } from './csv';
import { parseCatalogue, parseDeckCards } from './deckFiles';
import type { DeckOffer, LoadedDeck } from './types';

export const DECK_REPOSITORY = 'andygruber/songseeker-hitster-playlists';
export const DECK_SOURCE_URL = `https://github.com/${DECK_REPOSITORY}`;
const FILES = `https://raw.githubusercontent.com/${DECK_REPOSITORY}/main`;
const TIMEOUT_MS = 20_000;

async function fetchText(file: string): Promise<string> {
  const response = await fetch(`${FILES}/${file}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return decodeText(await response.arrayBuffer());
}

export async function fetchCatalogue(): Promise<DeckOffer[]> {
  const offers = parseCatalogue(await fetchText('playlists.csv'));
  if (!offers.length) throw new Error('The deck collection is empty');
  return offers;
}

async function fetchDeck({ id, name, file }: DeckOffer): Promise<LoadedDeck> {
  const text = await fetchText(file);
  const deck = parseDeckCards(text);
  if (!Object.keys(deck.cards).length) throw new Error(`${file}: no cards`);
  return { id, name, ...deck, file: { name: file, text } };
}

/** Fetches the decks side by side; one that fails does not stop the others. */
export async function fetchDecks(
  offers: readonly DeckOffer[],
): Promise<{ decks: LoadedDeck[]; failed: DeckOffer[] }> {
  const results = await Promise.allSettled(offers.map(fetchDeck));
  return {
    decks: results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])),
    failed: offers.filter((_, i) => results[i].status === 'rejected'),
  };
}
