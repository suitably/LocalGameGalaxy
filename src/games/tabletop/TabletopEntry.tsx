/**
 * Entry of the Spieltisch route [ID: GAME-TABLETOP-ENTRY]
 *
 * Scripted card games (`scripted/`: the rules are enforced) open their own table; everything
 * else is the free tabletop engine (`TabletopGame`). Both read the room key of a TV link.
 */
import { useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { captureInviteKey } from '../../modules/sync/roomKeys';
import { TabletopGame } from './TabletopGame';
import {
  LocalScriptedGame,
  RoomScriptedGame,
  ScreenScriptedGame,
  isScriptedGame,
} from './scripted';

export function TabletopEntry() {
  const [searchParams] = useSearchParams();
  const { search, hash } = useLocation();
  // A TV gets the room key only from its link (#2474). Stored while rendering: the table below
  // opens the room's channel in its effects, which run before those of this component.
  useMemo(() => captureInviteKey(search, hash), [search, hash]);
  const gameId = searchParams.get('gameId');
  const roomId = searchParams.get('room');
  if (gameId && isScriptedGame(gameId)) {
    if (roomId && searchParams.get('role') === 'screen') {
      return <ScreenScriptedGame scriptId={gameId} roomId={roomId} />;
    }
    if (roomId) return <RoomScriptedGame scriptId={gameId} roomId={roomId} />;
    if (searchParams.get('local') === '1') return <LocalScriptedGame scriptId={gameId} />;
  }
  return <TabletopGame />;
}
