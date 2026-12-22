/**
 * `RoomBlobs` of a party room as a hook [ID: MOD-ROOM-GAME-BLOBS-HOOK]
 *
 * Channel `<gameKey>_<roomId>_blobs` on the room transport. Like the state peer, the store
 * outlives the page with `keepAlive`, so a player who visits the lobby still collects content and
 * a host there still answers requests. Its key has no role: a new host keeps what it collected.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { RoomBlobs } from './roomBlobs';
import { retainRoomPeer } from './roomPeerRegistry';
import { getRoomTransport } from './roomTransport';

export interface UseRoomBlobsOptions {
  gameKey: string;
  roomId: string;
  playerId: string;
  isHost: boolean;
  keepAlive?: boolean;
}

export function useRoomBlobs({
  gameKey,
  roomId,
  playerId,
  isHost,
  keepAlive = true,
}: UseRoomBlobsOptions): { blobs: RoomBlobs; version: number } {
  const blobs = useMemo(() => {
    const channel = `${gameKey}_${roomId}_blobs`;
    const create = () =>
      new RoomBlobs({ transport: getRoomTransport(roomId), channel, playerId, isHost: false });
    return keepAlive ? retainRoomPeer(`${channel}|${playerId}`, roomId, create) : create();
  }, [gameKey, roomId, playerId, keepAlive]);

  useEffect(() => {
    blobs.setHost(isHost);
  }, [blobs, isHost]);

  useEffect(() => {
    blobs.start();
    return () => {
      if (!keepAlive) blobs.stop();
    };
  }, [blobs, keepAlive]);

  const version = useSyncExternalStore(blobs.onChange, blobs.version, blobs.version);
  return { blobs, version };
}
