/**
 * Which widgets an action touches [ID: LOGIC-TABLETOP-TOUCHED-WIDGETS]
 */
import type { TabletopAction } from './tabletopReducer';
import type { DeckWidget, TabletopWidget } from './types';
import { isHandHolderWidget } from './handHolder';

type Widgets = Record<string, TabletopWidget>;

/** Widgets an action reads or changes, and the holders it puts something into. */
export function touchedIds(
  action: TabletopAction,
  widgets: Widgets,
): { ids: string[]; into: string[] } {
  switch (action.type) {
    case 'MOVE_WIDGET':
      return { ids: [action.payload.id], into: [] };
    case 'FLIP_CARD':
    case 'ROTATE_CARD':
    case 'RETURN_CARD_TO_DECK':
    case 'PLAY_CARD_FROM_HAND':
      return { ids: [action.payload.cardId], into: [] };
    case 'SHUFFLE_DECK':
      return { ids: [action.payload.deckId, ...(action.payload.newCardIds ?? [])], into: [] };
    case 'DRAW_CARD': {
      const { cardId, targetHolderId, position } = action.payload;
      // Without target or position the reducer falls back to the first hand holder.
      const fallback = Object.values(widgets).find(isHandHolderWidget);
      const into = targetHolderId ?? (position ? undefined : fallback?.id);
      return { ids: cardId ? [cardId] : [], into: into ? [into] : [] };
    }
    case 'DRAW_FROM_BAG':
      return {
        ids: [],
        into: action.payload.targetHolderId ? [action.payload.targetHolderId] : [],
      };
    case 'SNAP_TO_HOLDER':
      // The target may be a card (stacking): it must not lie in another seat's hand.
      return {
        ids: [action.payload.widgetId, action.payload.holderId],
        into: [action.payload.holderId],
      };
    case 'STACK_CARDS':
      return { ids: [action.payload.cardId, action.payload.targetId], into: [] };
    case 'SET_STACK_DISPLAY':
      return { ids: [action.payload.deckId], into: [] };
    case 'ANIMATE_CARD_TO_TABLE':
      return { ids: [action.payload.cardId], into: [action.payload.targetHolderId] };
    case 'TAKE_PIECE_FROM_SUPPLY':
      return { ids: [action.payload.pieceId], into: [] };
    case 'MOVE_WIDGETS':
    case 'FLIP_WIDGETS':
    case 'ROTATE_WIDGETS':
      return { ids: action.payload.ids, into: [] };
    case 'SCALE_WIDGETS':
    case 'RESET_WIDGET_SCALE':
    case 'SET_Z_ORDER':
      return { ids: action.payload.widgetIds, into: [] };
    case 'SET_WIDGET_SHOW_ALWAYS':
    case 'NEXT_STATE':
    case 'SET_STATE':
      return { ids: [action.payload.widgetId], into: [] };
    case 'RUN_ROUTINE':
      return { ids: [action.payload.buttonId], into: [] };
    default:
      return { ids: [], into: [] };
  }
}

/**
 * Widgets an action takes from where they lie, changes or looks at. What it only drops something
 * onto (a holder, deck or card as target) is not one of them.
 */
export function takenIds(action: TabletopAction, widgets: Widgets): string[] {
  switch (action.type) {
    case 'DRAW_CARD':
    case 'DEAL':
      return [action.payload.deckId];
    case 'DRAW_FROM_BAG':
      return [action.payload.bagId];
    case 'SNAP_TO_HOLDER':
      return [action.payload.widgetId];
    case 'STACK_CARDS':
      return [action.payload.cardId];
    default:
      return touchedIds(action, widgets).ids;
  }
}

/** The widget whose place counts for `id`: a card in a deck lies where the deck is. */
export function placedWidget(widgets: Widgets, id: string): TabletopWidget | undefined {
  const inDeck = Object.values(widgets).find(
    (w) => w.type === 'deck' && (w as DeckWidget).cardIds?.includes(id),
  );
  return inDeck ?? widgets[id];
}
