/**
 * The pile deck that lies in a holder [ID: LOGIC-TABLETOP-HOLDER-PILE]
 *
 * PlayingCards.io / VirtualTabletop holders can carry a pile (`hasPileChild`). Every card such a
 * holder gets belongs to that pile, and the pile's cards count as the holder's contents.
 */
import type { DeckWidget, HolderWidget, TabletopWidget } from './types';
import { isHandHolder } from './handHolder';

type Widgets = Record<string, TabletopWidget>;

/**
 * The deck in `holder`: the one whose `parent` it is, else the one whose centre lies on it
 * (imports drop `parent`).
 */
export function deckOnHolder(widgets: Widgets, holder: TabletopWidget): DeckWidget | undefined {
  const decks = Object.values(widgets).filter((w): w is DeckWidget => w.type === 'deck');
  const on = (d: DeckWidget) => {
    const cx = d.x + d.width / 2;
    const cy = d.y + d.height / 2;
    return (
      cx >= holder.x &&
      cx <= holder.x + holder.width &&
      cy >= holder.y &&
      cy <= holder.y + holder.height
    );
  };
  return decks.find((d) => d.parent === holder.id) ?? decks.find(on);
}

/** The pile that takes the cards put into `holder`; a hand shows its cards and has none. */
export function pileOfHolder(widgets: Widgets, holder: HolderWidget): DeckWidget | undefined {
  return holder.hasPileChild && !isHandHolder(holder) ? deckOnHolder(widgets, holder) : undefined;
}
