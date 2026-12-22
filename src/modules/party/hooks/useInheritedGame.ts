/**
 * Opening a game with secrets on a device that became host while it ran [ID: HOOK-PARTY-INHERITED-GAME]
 * (ADR-0015)
 *
 * The device that launched a game deals it when its page opens. A device that got the room during
 * the game must not: the old host may still run it and would drop it for the new one.
 */
import { useEffect, useMemo } from 'react';
import { universalPartyManager } from '../logic/universalPartyManager';

/** Whether this page, opened by the room's host or not, may start the game from the beginning. */
export function useStartsGame(roomId: string, openedAsHost: boolean): boolean {
  useEffect(() => universalPartyManager.resumeInheritedGame(roomId), [roomId]);
  return useMemo(
    () => openedAsHost && !universalPartyManager.inheritsGame(roomId),
    [roomId, openedAsHost],
  );
}

/** Notes that this device runs the game now, so a reload of the page is an ordinary host's again. */
export function useGameArrived(roomId: string, runsGame: boolean): void {
  useEffect(() => {
    if (runsGame) universalPartyManager.gameArrived(roomId);
  }, [roomId, runsGame]);
}
