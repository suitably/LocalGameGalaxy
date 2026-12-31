import type { DeckOffer } from './types';

/** Regions as headings, the user's own first; the collection's order within each. */
export function groupByRegion(
  offers: readonly DeckOffer[],
  own: string,
): Array<{ region: string; offers: DeckOffer[] }> {
  const regions = [...new Set(offers.map((offer) => offer.region))];
  regions.sort((a, b) => Number(b === own) - Number(a === own));
  return regions.map((region) => ({
    region,
    offers: offers.filter((offer) => offer.region === region),
  }));
}

/** Ticked at the start: the decks of the user's own region that are not on the device yet. */
export const suggestedDecks = (
  offers: readonly DeckOffer[],
  own: string,
  present: ReadonlySet<string>,
): Set<string> =>
  new Set(offers.filter((o) => o.region === own && !present.has(o.id)).map((o) => o.id));

/** Ticks or unticks `ids` together. */
export function toggleDecks(
  chosen: ReadonlySet<string>,
  ids: readonly string[],
  on: boolean,
): Set<string> {
  const next = new Set(chosen);
  for (const id of ids) {
    if (on) next.add(id);
    else next.delete(id);
  }
  return next;
}
