/**
 * Read-only observer of a scripted room game, for a TV [ID: HOOK-TABLETOP-SCRIPT-SCREEN]
 *
 * Joins the host's `SealedRoomPeer` channel as a guest with a throw-away id that is no party
 * member and no seat: the host answers with the public table packet only (never a hand, and not
 * proven to come from the host, because a TV has no key the room knows), and
 * the hook exposes no way to send a move.
 */
import { useEffect, useMemo, useState } from 'react';
import { getRoomTransport, retainRoomPeer } from '../../../../modules/room-game';
import { SealedRoomPeer } from '../logic/sealedRoomPeer';
import { emptySession } from '../logic/session';
import { localId } from '../../../../lib/secureRandom';

const randomId = () => localId('screen');

export function useScreenSession(scriptId: string, roomId: string) {
  const [screenId] = useState(randomId);
  const [, setTick] = useState(0);
  const peer = useMemo(() => {
    const channel = `cards-${scriptId}_${roomId}`;
    return retainRoomPeer(
      `${channel}|${screenId}|screen|sealed`,
      roomId,
      () =>
        new SealedRoomPeer({
          keyPair: undefined,
          transport: getRoomTransport(roomId),
          channel,
          playerId: screenId,
          isHost: false,
          initialState: emptySession(scriptId),
          onChange: () => {},
          watchOnly: true,
        }),
    );
  }, [scriptId, roomId, screenId]);

  useEffect(() => {
    peer.update({ onChange: () => setTick((n) => n + 1) });
    peer.start();
    return () => peer.stop();
  }, [peer]);

  const synced = peer.isSynced;
  useEffect(() => {
    if (synced) return;
    const timer = setInterval(() => void peer.hello(), 2000);
    return () => clearInterval(timer);
  }, [synced, peer]);

  return { packet: peer.current, synced };
}
