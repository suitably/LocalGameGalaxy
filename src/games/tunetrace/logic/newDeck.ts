/**
 * What a deck the user creates needs [ID: GAME-TUNETRACE-NEW-DECK]
 */
import { deckId } from './cards';
import type { CreatedDeck, SongCard } from './types';

/** As in the QR codes: two letters for a country, or "nordics". */
export const isRegion = (text: string): boolean => /^[a-z]{2,8}$/.test(text);

/** What the user types; the code is empty for a deck whose cards name only the region. */
export interface NewDeckFields {
  name: string;
  region: string;
  code: string;
}

export const isDeckCode = (text: string): boolean => /^[a-z0-9]*$/i.test(text.trim());

/** What the fields say, or null while something is missing or wrong. */
export function newDeck({ name, region, code }: NewDeckFields): CreatedDeck | null {
  const country = region.trim().toLowerCase();
  if (!name.trim() || !isRegion(country) || !isDeckCode(code)) return null;
  return { id: deckId(code.trim() || country), name: name.trim(), region: country };
}

/** The fields with what a scanned card says; the short codes do not name a region. */
export const withCard = (
  fields: NewDeckFields,
  { deck, region = fields.region }: SongCard,
): NewDeckFields => ({ ...fields, region, code: deck === region ? '' : deck });
