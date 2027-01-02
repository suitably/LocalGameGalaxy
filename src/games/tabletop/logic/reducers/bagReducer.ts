/**
 * Drawing pieces from bags [ID: LOGIC-TABLETOP-BAG-REDUCER]
 */
import type { TabletopWidget, HolderWidget, BagWidget } from '../types';
import type { TabletopAction, TabletopGameState } from '../tabletopReducer';
import { addDrawnToHolder } from './holderMembership';
import { localId } from '../../../../lib/secureRandom';

export type BagAction = Extract<TabletopAction, { type: 'DRAW_FROM_BAG' }>;

/** Takes the next piece out of `bag` (mutates the map); its id, undefined when the bag is empty. */
function takePiece(
  widgets: Record<string, TabletopWidget>,
  bag: BagWidget,
  spawnedId?: string,
): string | undefined {
  if (bag.isInfinite) {
    if (!bag.templateWidget) return undefined;
    const id = spawnedId || localId('tok');
    const maxZ = Math.max(1, ...Object.values(widgets).map((w) => w.zIndex || 0));
    widgets[id] = { ...bag.templateWidget, id, zIndex: maxZ + 1 };
    return id;
  }
  const drawnId = bag.itemIds?.at(-1);
  if (!drawnId) return undefined;
  const itemIds = (bag.itemIds ?? []).filter((id) => id !== drawnId);
  widgets[bag.id] = { ...bag, itemIds, itemCount: itemIds.length } as BagWidget;
  return drawnId;
}

export function bagReducer(state: TabletopGameState, action: BagAction): TabletopGameState {
  switch (action.type) {
    case 'DRAW_FROM_BAG': {
      const { bagId, targetHolderId, position, spawnedId } = action.payload;
      const bag = state.game.widgets[bagId];
      if (!bag || bag.type !== 'bag') return state;

      const widgets: Record<string, TabletopWidget> = { ...state.game.widgets };
      const pieceId = takePiece(widgets, bag as BagWidget, spawnedId);
      if (!pieceId) return state;

      // A bag may list an id whose widget is gone.
      const piece = widgets[pieceId];
      if (piece) {
        widgets[pieceId] = {
          ...piece,
          parent: undefined,
          x: position?.x ?? bag.x + bag.width + 16,
          y: position?.y ?? bag.y,
          movable: true,
          pinned: false,
        };
        const target = position ? undefined : widgets[targetHolderId ?? ''];
        // A holder that was in the bag itself does not go into itself.
        if (target?.type === 'holder' && target.id !== pieceId) {
          addDrawnToHolder(widgets, target as HolderWidget, pieceId);
        }
      }

      return { ...state, game: { ...state.game, widgets, updatedAt: Date.now() } };
    }
  }
}
