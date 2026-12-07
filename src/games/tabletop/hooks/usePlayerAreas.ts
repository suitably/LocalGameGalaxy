/**
 * The host's player areas: the room's players get the areas the host chose [ID: HOOK-TABLETOP-PLAYER-AREAS]
 *
 * #928: `setMode` applies the host's choice for every seated player of the room; a player who
 * joins later (or is renamed) gets the same areas on the host's next render. Rules and layout:
 * `logic/playerAreas.ts`.
 */
import { useEffect, useMemo } from 'react';
import type { Dispatch } from 'react';
import { usePartyRoomPlayers } from '../../../features/party/hooks/usePartyRoomPlayers';
import type { TabletopAction } from '../logic/tabletopReducer';
import type { TabletopGameDefinition } from '../logic/types';
import { applyPlayerAreas, type AreaSeat, type PlayerAreaMode } from '../logic/playerAreas';
import { DEFAULT_SEAT_COLORS } from '../logic/seatLogic';

export interface PlayerAreasMenu {
  mode: PlayerAreaMode;
  setMode: (mode: PlayerAreaMode) => void;
  /** The room's players by seat, for the list. */
  names: Record<number, string>;
}

export function usePlayerAreas(
  roomId: string,
  game: TabletopGameDefinition,
  dispatch: Dispatch<TabletopAction>,
): PlayerAreasMenu {
  const { players } = usePartyRoomPlayers(roomId);
  const seats = useMemo<AreaSeat[]>(
    () =>
      players.map((p) => ({ seat: p.seat, name: p.name, color: DEFAULT_SEAT_COLORS[p.seat + 1] })),
    [players],
  );
  const mode = game.playerAreas?.mode ?? 'off';
  // Same mode, so nothing moves: only missing areas are added and names follow renames.
  const outdated = mode !== 'off' && applyPlayerAreas(game, mode, seats) !== game;
  useEffect(() => {
    if (outdated) dispatch({ type: 'SET_PLAYER_AREAS', payload: { mode, seats } });
  }, [outdated, mode, seats, dispatch]);

  return {
    mode,
    setMode: (next) => dispatch({ type: 'SET_PLAYER_AREAS', payload: { mode: next, seats } }),
    names: Object.fromEntries(seats.map((s) => [s.seat, s.name])),
  };
}
