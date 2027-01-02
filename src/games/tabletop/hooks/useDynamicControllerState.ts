/**
 * Dynamic Controller State Extractor [ID: HOOK-TABLETOP-CONTROLLER-STATE]
 */
import { useMemo } from 'react';
import type {
  TabletopGameDefinition,
  CardWidget,
  DeckWidget,
  HolderWidget,
  DieWidget,
  CounterWidget,
} from '../logic/types';
import { pileOfHolder } from '../logic/holderPile';
import { isLockedForPlayers } from '../logic/playerLocks';

export interface DynamicControllerState {
  myHandCards: CardWidget[];
  myHolders: HolderWidget[];
  publicDecks: DeckWidget[];
  dropTargets: HolderWidget[];
  publicDice: DieWidget[];
  myCounters: CounterWidget[];
  topDiscardCard: CardWidget | null;
}

export function useDynamicControllerState(
  game: TabletopGameDefinition,
  mySeat: number | null,
): DynamicControllerState {
  return useMemo(() => {
    const myHolders: HolderWidget[] = [];
    const publicDecks: DeckWidget[] = [];
    const dropTargets: HolderWidget[] = [];
    const publicDice: DieWidget[] = [];
    const myCounters: CounterWidget[] = [];

    const widgets = game.widgets || {};

    for (const w of Object.values(widgets)) {
      const isMyHand = w.type === 'holder' && w.isHand && mySeat !== null && w.ownerSeat === mySeat;
      // The host locked it for players (#926): no button, no play target (the own hand stays).
      if (isLockedForPlayers(w) && !isMyHand) continue;
      if (w.type === 'holder') {
        const h = w as HolderWidget;
        // Spectators (mySeat null) own no hand.
        if (isMyHand) {
          myHolders.push(h);
        } else if (h.dropTarget) {
          dropTargets.push(h);
        }
      } else if (w.type === 'deck') {
        publicDecks.push(w as DeckWidget);
      } else if (w.type === 'die') {
        publicDice.push(w as DieWidget);
      } else if (w.type === 'counter') {
        const c = w as CounterWidget;
        if (c.ownerSeat === undefined || c.ownerSeat === mySeat) {
          myCounters.push(c);
        }
      }
    }

    // Collect all cards in my holders
    const myCardIds = new Set<string>();
    for (const h of myHolders) {
      for (const cId of h.childIds || []) {
        myCardIds.add(cId);
      }
    }

    const myHandCards: CardWidget[] = [];
    for (const id of myCardIds) {
      const card = widgets[id];
      if (card && card.type === 'card') {
        myHandCards.push(card as CardWidget);
      }
    }

    // Find top card on main discard pile
    let topDiscardCard: CardWidget | null = null;
    const mainDropTarget = dropTargets[0];
    if (mainDropTarget) {
      // A holder with a pile keeps its cards there (#2701); a face-down pile shows none of them.
      const pile = pileOfHolder(widgets, mainDropTarget);
      const ids = pile?.faceUp ? pile.cardIds : (mainDropTarget.childIds ?? []);
      const card = widgets[ids[ids.length - 1]];
      if (card && card.type === 'card') {
        topDiscardCard = card as CardWidget;
      }
    }

    return {
      myHandCards,
      myHolders,
      publicDecks,
      dropTargets,
      publicDice,
      myCounters,
      topDiscardCard,
    };
  }, [game, mySeat]);
}
