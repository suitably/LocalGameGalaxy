import type { CardLookup, Deck, SongCard } from './types';

/** `www.hitstergame.com/de/00001`, `…/de/aaaa0007/00001`, `…/de-aaaa0007/1`. */
const CARD_URL =
  /^(?:https?:\/\/)?(?:www\.)?hitstergame\.com\/([a-z]{2,8})(?:-[a-z]{2})?(?:[/-]([a-z]+\d+))?\/(\d{1,5})\/?(?:[?#].*)?$/i;
const NORDICS_URL =
  /^(?:https?:\/\/)?app\.hitster(nordics)\.com\/resources\/songs\/(\d{1,5})\/?(?:[?#].*)?$/i;
/** Short code on self-made cards: `<deck>/<number>`. */
const SHORT_CODE = /^([a-z0-9]+)\/(\d{1,5})$/i;

/** The first German deck: its cards name only the country, the TuneTrace lists give it a code. */
const REGION_OF_DECK: Record<string, string> = { aaaa0002: 'de' };

/** One id per deck, however a list or a card writes it. */
export function deckId(code: string): string {
  const id = code.toLowerCase();
  return REGION_OF_DECK[id] ?? id;
}

export const cardNumber = (digits: string): string => digits.padStart(5, '0');

/** Deck, song number and region of a card's QR code, or null when it is some other code. */
export function parseCard(text: string): SongCard | null {
  const code = text.trim();
  const url = CARD_URL.exec(code);
  if (url) {
    const region = url[1].toLowerCase();
    return { deck: deckId(url[2] ?? region), number: cardNumber(url[3]), region };
  }
  const nordics = NORDICS_URL.exec(code);
  if (nordics) {
    const region = nordics[1].toLowerCase();
    return { deck: region, number: cardNumber(nordics[2]), region };
  }
  const short = SHORT_CODE.exec(code);
  return short && { deck: deckId(short[1]), number: cardNumber(short[2]) };
}

export function lookUpCard(text: string, decks: readonly Deck[]): CardLookup {
  const card = parseCard(text);
  if (!card) return { type: 'no_card' };
  const deck = decks.find(({ id }) => id === card.deck);
  if (!deck) return { type: 'unknown_deck', card };
  const song = deck.cards[card.number];
  if (song) return { type: 'song', song };
  // Only cards of the user so far: the collection may have the deck's list by now.
  return { type: deck.isOwn ? 'unknown_deck' : 'unknown_song', card };
}
