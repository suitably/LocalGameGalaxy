/**
 * Taking supply pieces and playing hand cards [ID: LOGIC-TABLETOP-PIECE-REDUCER]
 */
import type {
  CardWidget,
  HolderWidget,
  GridSnapDef,
  TabletopTableConfig,
  TabletopWidget,
} from '../types';
import { snapToGridCoords } from '../gridLogic';
import { findSnapTargetAt } from '../boardFilter';
import { removeFromHolderAndUpdateHand } from './holderMembership';
import { removeFromDecks } from './deckMembership';
import type { TabletopAction, TabletopGameState } from '../tabletopReducer';

export type PieceAction = Extract<
  TabletopAction,
  { type: 'TAKE_PIECE_FROM_SUPPLY' | 'PLAY_CARD_FROM_HAND' }
>;

/**
 * Where a supply piece or a hand card lands: its position (grid-snapped) and the deck or board
 * holder under its centre, if any. The reducer and the player lock check (#926) share it.
 */
export function pieceDrop(
  widgets: Record<string, TabletopWidget>,
  table: Pick<TabletopTableConfig, 'width' | 'height'>,
  action: PieceAction,
): { x: number; y: number; targetId?: string } | null {
  const isCard = action.type === 'PLAY_CARD_FROM_HAND';
  const id = isCard ? action.payload.cardId : action.payload.pieceId;
  const piece = widgets[id];
  if (!piece || (isCard && piece.type !== 'card')) return null;
  const at = isCard ? action.payload.position : action.payload.targetPosition;
  let x = at?.x ?? Math.round(table.width / 2);
  let y = at?.y ?? Math.round(table.height / 2 + 60);
  if (at && Array.isArray(piece.grid) && piece.grid.length > 0) {
    const snapped = snapToGridCoords(piece, x, y, piece.grid as GridSnapDef[]);
    if (snapped) ({ x, y } = snapped);
  }
  const width = piece.width || (isCard ? 80 : 56);
  const height = piece.height || (isCard ? 120 : 56);
  const targetId = findSnapTargetAt(widgets, x, y, width, height, isCard ? 'card' : 'token');
  return targetId ? { x, y, targetId } : { x, y };
}

export function pieceReducer(
  state: TabletopGameState,
  action: PieceAction,
  root: (state: TabletopGameState, action: TabletopAction) => TabletopGameState,
): TabletopGameState {
  switch (action.type) {
    case 'TAKE_PIECE_FROM_SUPPLY': {
      const { pieceId } = action.payload;
      const piece = state.game.widgets[pieceId];
      const drop = pieceDrop(state.game.widgets, state.game.table, action);
      if (!piece || !drop) return state;
      const { x: posX, y: posY, targetId: targetHolderId } = drop;

      const updatedWidgets = { ...state.game.widgets };
      removeFromDecks(updatedWidgets, pieceId);
      if (
        piece.parent &&
        updatedWidgets[piece.parent] &&
        updatedWidgets[piece.parent].type === 'holder'
      ) {
        const parentHolder = updatedWidgets[piece.parent] as HolderWidget;
        updatedWidgets[piece.parent] = {
          ...parentHolder,
          childIds: (parentHolder.childIds || []).filter((id) => id !== pieceId),
        };
      }

      if (targetHolderId) {
        return root(
          { ...state, game: { ...state.game, widgets: updatedWidgets } },
          { type: 'SNAP_TO_HOLDER', payload: { widgetId: pieceId, holderId: targetHolderId } },
        );
      }

      const maxZ = Math.max(
        10,
        ...Object.values(updatedWidgets).map((w) => (typeof w.zIndex === 'number' ? w.zIndex : 0)),
      );
      const previousParent = piece.parent || piece.supplyHolderId;

      updatedWidgets[pieceId] = {
        ...updatedWidgets[pieceId],
        parent: undefined,
        supplyHolderId: previousParent,
        x: posX,
        y: posY,
        zIndex: Math.max(5000, maxZ + 1),
        movable: true,
      };

      return {
        ...state,
        game: {
          ...state.game,
          widgets: updatedWidgets,
        },
      };
    }

    case 'PLAY_CARD_FROM_HAND': {
      const { cardId } = action.payload;
      const card = state.game.widgets[cardId] as CardWidget | undefined;
      const drop = pieceDrop(state.game.widgets, state.game.table, action);
      if (!card || !drop) return state;
      const { x: posX, y: posY, targetId } = drop;

      const widgets = { ...state.game.widgets };

      // Remove from any hand, parent holder or deck
      removeFromHolderAndUpdateHand(widgets, cardId);
      removeFromDecks(widgets, cardId);

      if (targetId) {
        return root(
          { ...state, game: { ...state.game, widgets } },
          { type: 'SNAP_TO_HOLDER', payload: { widgetId: cardId, holderId: targetId } },
        );
      }

      const maxZ = Math.max(
        10,
        ...Object.values(widgets).map((w) => (typeof w.zIndex === 'number' ? w.zIndex : 0)),
      );

      widgets[cardId] = {
        ...card,
        parent: undefined,
        inPile: false,
        pileId: undefined,
        x: posX,
        y: posY,
        zIndex: Math.max(5000, maxZ + 1),
        faceUp: true,
        activeFace: 1,
        movable: true,
      };

      return {
        ...state,
        game: {
          ...state.game,
          widgets,
        },
      };
    }
  }
}
