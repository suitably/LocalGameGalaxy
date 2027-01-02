/**
 * The pile deck that lies in a holder [ID: LOGIC-TABLETOP-HOLDER-PILE]
 *
 * PlayingCards.io / VirtualTabletop holders can carry a pile (`hasPileChild`). Every card such a
 * holder gets belongs to that pile, and the pile's cards count as the holder's contents.
 */
import type { DeckWidget, HolderWidget, TabletopWidget } from './types';
import { isHandHolder } from './handHolder';

type Widgets = Record<string, TabletopWidget>;

type Frame = Pick<TabletopWidget, 'x' | 'y' | 'width' | 'height'>;

/** Whether the centre of `piece` lies on `holder`. */
export function liesOn(piece: Frame, holder: Frame): boolean {
  const cx = piece.x + piece.width / 2;
  const cy = piece.y + piece.height / 2;
  return (
    cx >= holder.x &&
    cx <= holder.x + holder.width &&
    cy >= holder.y &&
    cy <= holder.y + holder.height
  );
}

const decksOf = (widgets: Widgets) =>
  Object.values(widgets).filter((w): w is DeckWidget => w.type === 'deck');

/**
 * The deck in `holder`: the one whose `parent` it is, else the one whose centre lies on it
 * (imports drop `parent`).
 */
export function deckOnHolder(widgets: Widgets, holder: TabletopWidget): DeckWidget | undefined {
  const decks = decksOf(widgets);
  return decks.find((d) => d.parent === holder.id) ?? decks.find((d) => liesOn(d, holder));
}

const area = (w: TabletopWidget) => w.width * w.height;

/**
 * The pile that takes the cards put into `holder`; a hand shows its cards and has none. Stricter
 * than `deckOnHolder`, because a card put into the wrong pile is hidden there: a pile on a smaller
 * holder (one that lies on a mat) belongs to that one, and of several piles none is taken.
 */
export function pileOfHolder(widgets: Widgets, holder: HolderWidget): DeckWidget | undefined {
  if (!holder.hasPileChild || isHandHolder(holder)) return undefined;
  const decks = decksOf(widgets);
  const named = decks.find((d) => d.parent === holder.id);
  if (named) return named;
  const smaller = Object.values(widgets).filter(
    (w) => w.type === 'holder' && w.id !== holder.id && area(w) < area(holder),
  );
  const piles = decks.filter(
    (d) => d.isPile && liesOn(d, holder) && !smaller.some((h) => liesOn(d, h)),
  );
  return piles.length === 1 ? piles[0] : undefined;
}

/** The holder `deck` lies in: its `parent`, else the smallest one under its centre. */
export function holderOfDeck(widgets: Widgets, deck: TabletopWidget): HolderWidget | undefined {
  const holders = Object.values(widgets).filter((w): w is HolderWidget => w.type === 'holder');
  return (
    holders.find((h) => h.id === deck.parent) ??
    holders.filter((h) => liesOn(deck, h)).sort((a, b) => area(a) - area(b))[0]
  );
}

/** Ids of everything in `holder`, the cards of its pile last. */
export function holderContents(widgets: Widgets, holder: HolderWidget): string[] {
  const childIds = holder.childIds ?? [];
  const pile = pileOfHolder(widgets, holder);
  return pile ? [...childIds.filter((id) => id !== pile.id), ...pile.cardIds] : childIds;
}
