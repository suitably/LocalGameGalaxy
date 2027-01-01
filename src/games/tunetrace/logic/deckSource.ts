/**
 * The public collection of card decks on GitHub (MIT licence), read only when the user asks for it
 * [ID: GAME-TUNETRACE-DECK-SOURCE]
 */
import { decodeText } from './csv';
import { parseCatalogue, parseDeckCards } from './deckFiles';
import type { DeckOffer, LoadedDeck } from './types';

export const DECK_REPOSITORY = 'andygruber/songseeker-hitster-playlists';
export const DECK_SOURCE_URL = `https://github.com/${DECK_REPOSITORY}`;
const FILES = `https://raw.githubusercontent.com/${DECK_REPOSITORY}`;
const COMMITS = `https://api.github.com/repos/${DECK_REPOSITORY}/commits`;
/** The most GitHub lists at once. */
const PAGE = 100;
const AT_ONCE = 8;
const TIMEOUT_MS = 20_000;

const request = (address: string) =>
  fetch(address, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  });

async function read(response: Response, file: string): Promise<string> {
  if (!response.ok) throw new Error(`${file}: HTTP ${response.status}`);
  return decodeText(await response.arrayBuffer());
}

const fetchText = async (file: string) => read(await request(`${FILES}/main/${file}`), file);

export async function fetchCatalogue(): Promise<DeckOffer[]> {
  const offers = parseCatalogue(await fetchText('playlists.csv'));
  if (!offers.length) throw new Error('The deck collection is empty');
  return offers;
}

async function fetchDeck({ id, name, file }: DeckOffer): Promise<LoadedDeck> {
  const text = await fetchText(file);
  const deck = parseDeckCards(text);
  if (!Object.keys(deck.cards).length) throw new Error(`${file}: no cards`);
  return { id, name, ...deck, file: { name: file, text, isList: true } };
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

/** The file as it was after a commit; null when the commit deleted it. */
async function fetchVersion(file: string, sha: string): Promise<string | null> {
  const response = await request(`${FILES}/${sha}/${file}`);
  return response.status === 404 ? null : read(response, file);
}

/** Every version of the deck's file, oldest first; `offer` is absent if there is no such deck. */
export async function fetchHistory(id: string): Promise<{ offer?: DeckOffer; texts: string[] }> {
  const offer = (await fetchCatalogue()).find((deck) => deck.id === id);
  if (!offer) return { texts: [] };
  const commits: string[] = [];
  for (let page = 1; commits.length === (page - 1) * PAGE; page++) {
    const query = new URLSearchParams({
      path: offer.file,
      per_page: String(PAGE),
      page: String(page),
    });
    const answer = await read(await request(`${COMMITS}?${query}`), offer.file);
    const found = JSON.parse(answer) as Array<{ sha: string }>;
    commits.push(...found.map(({ sha }) => sha));
    if (!found.length) break;
  }
  const texts: string[] = [];
  const oldestFirst = commits.reverse();
  for (let i = 0; i < oldestFirst.length; i += AT_ONCE) {
    const some = oldestFirst.slice(i, i + AT_ONCE);
    const versions = await Promise.all(some.map((sha) => fetchVersion(offer.file, sha)));
    texts.push(...versions.filter((text) => text !== null));
  }
  if (!texts.length) throw new Error(`${offer.file}: no versions`);
  return { offer, texts };
}
