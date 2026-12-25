/**
 * Viewer seat, spectator flag and hand for surface and dock [ID: HOOK-TABLETOP-SEAT-VIEW]
 */
import { useMemo } from 'react';
import type { Dispatch } from 'react';
import type { TabletopGameState, TabletopAction } from '../logic/tabletopReducer';
import { resolveRoomSeatView, resolveSeatView } from '../logic/seatLogic';

const NO_DISPATCH: Dispatch<TabletopAction> = () => {};

/**
 * `access.readOnly` marks a spectator device (`role=spectator`); the returned `dispatch` is then
 * a no-op, so no widget interaction can change the table; only the seat picker (a local view
 * choice) keeps the real one. `access.roomSeat` is the seat the room gave this device (`null`:
 * none); without it the chosen seat widget counts. `zoneSeat` owns hidden zones and areas.
 */
export function useSeatView(
  state: TabletopGameState,
  access?: { readOnly?: boolean; roomSeat?: number | null; dispatch: Dispatch<TabletopAction> },
) {
  const { widgets } = state.game;
  const roomSeat = access?.roomSeat;
  const view = useMemo(
    () =>
      roomSeat === undefined
        ? resolveSeatView(widgets, state.currentSeatId)
        : resolveRoomSeatView(widgets, roomSeat),
    [widgets, state.currentSeatId, roomSeat],
  );
  const isSpectator = view.isSpectator || Boolean(access?.readOnly);
  return {
    ...view,
    zoneSeat: roomSeat === undefined ? view.activeSeat?.index : (roomSeat ?? undefined),
    isSpectator,
    dispatch: isSpectator || !access ? NO_DISPATCH : access.dispatch,
  };
}
