/**
 * Editor actions: patch, add and delete widgets, change the table [ID: LOGIC-TABLETOP-EDIT-REDUCER]
 */
import type { TabletopAction, TabletopGameState } from '../tabletopReducer';
import { addWidgets, deleteWidgets, patchWidgets, updateTable } from '../widgetEdits';
import { sanitizeLockedHandRequests } from '../playerLocks';
import { applyPlayerAreas, isPlayerAreaMode } from '../playerAreas';

export type EditAction = Extract<
  TabletopAction,
  {
    type:
      | 'PATCH_WIDGETS'
      | 'ADD_WIDGET'
      | 'ADD_WIDGETS'
      | 'DELETE_WIDGETS'
      | 'UPDATE_TABLE'
      | 'LOCK_HAND_REQUESTS'
      | 'SET_PLAYER_AREAS';
  }
>;

export function editReducer(state: TabletopGameState, action: EditAction): TabletopGameState {
  const game = (() => {
    switch (action.type) {
      case 'PATCH_WIDGETS':
        return patchWidgets(state.game, action.payload.patches);
      case 'ADD_WIDGET':
        return addWidgets(state.game, [action.payload.widget]);
      case 'ADD_WIDGETS':
        return addWidgets(state.game, action.payload.widgets);
      case 'DELETE_WIDGETS':
        return deleteWidgets(state.game, action.payload.ids);
      case 'UPDATE_TABLE':
        return updateTable(state.game, action.payload.changes);
      case 'LOCK_HAND_REQUESTS': {
        // `[]`, not `undefined`: a delta travels as JSON, which drops an `undefined` field, so the
        // phones would keep the old locks. Saves drop the empty list (`validateAndSanitizeGame`).
        const lockedHandRequests = sanitizeLockedHandRequests(action.payload.kinds) ?? [];
        const before = state.game.lockedHandRequests ?? [];
        if (String(lockedHandRequests) === String(before)) return state.game;
        return { ...state.game, lockedHandRequests };
      }
      case 'SET_PLAYER_AREAS': {
        const { mode, seats } = action.payload;
        return isPlayerAreaMode(mode) && Array.isArray(seats)
          ? applyPlayerAreas(state.game, mode, seats)
          : state.game;
      }
    }
  })();
  return game === state.game ? state : { ...state, game };
}
