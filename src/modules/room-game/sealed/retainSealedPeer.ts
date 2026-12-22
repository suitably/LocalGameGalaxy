import { retainRoomPeer, takeRoomPeer } from '../roomPeerRegistry';

/**
 * The kept peer of a sealed room game on this device, or a new one from `create`
 * [ID: MODULE-ROOM-SEALED-RETAIN]. One key per device whatever its role, because the role can
 * change with the room's host. A device that opens the game as the room's host (`asHost`) with
 * nothing to go on from starts it afresh.
 */
export function retainSealedPeer<P extends { stop(): void; readonly canContinue: boolean }>(
  key: string,
  roomId: string,
  asHost: boolean,
  create: () => P,
): P {
  const kept = retainRoomPeer(key, roomId, create);
  if (!asHost || kept.canContinue) return kept;
  takeRoomPeer(key)?.stop();
  return retainRoomPeer(key, roomId, create);
}
