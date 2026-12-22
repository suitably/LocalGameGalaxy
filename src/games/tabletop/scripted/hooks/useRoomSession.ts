/**
 * A scripted card game in a party room [ID: HOOK-TABLETOP-SCRIPT-ROOM]
 *
 * The party host runs `sessionReducer` in a `SealedRoomPeer` and keeps the game across reloads
 * and lobby visits (`retainRoomPeer`). Every other device sends its moves and only ever holds
 * the packet the host sealed for its seat (Q24), never the whole state.
 */
import { useEffect, useMemo, useState } from 'react';
import { getRoomTransport, retainRoomPeer } from '../../../../modules/room-game';
import { usePartyRoomPlayers } from '../../../../modules/party';
import { SealedRoomPeer } from '../logic/sealedRoomPeer';
import { allowedFromPacket } from '../logic/sealedViews';
import { emptySession, type SessionAction } from '../logic/session';
import { loadSession, saveSession } from '../logic/sessionStore';

export function useRoomSession(scriptId: string, roomId: string) {
  const room = usePartyRoomPlayers(roomId);
  const [, setTick] = useState(0);
  const peer = useMemo(() => {
    const channel = `cards-${scriptId}_${roomId}`;
    return retainRoomPeer(
      `${channel}|${room.myId}|${room.isHost ? 'host' : 'guest'}|sealed`,
      roomId,
      () =>
        new SealedRoomPeer({
          transport: getRoomTransport(roomId),
          channel,
          playerId: room.myId,
          isHost: room.isHost,
          initialState: room.isHost ? loadSession(scriptId, roomId) : emptySession(scriptId),
          onChange: () => {},
        }),
    );
  }, [scriptId, roomId, room.myId, room.isHost]);

  useEffect(() => {
    peer.update({
      onChange: () => setTick((n) => n + 1),
      onState: room.isHost ? (state) => saveSession(roomId, state) : undefined,
    });
    peer.start();
    // A kept peer goes on without this page (`releaseRoomPeers` ends it).
    return () => peer.update({ onChange: () => {} });
  }, [peer, room.isHost, roomId]);

  const packet = peer.current;
  const synced = peer.isSynced;
  // A guest keeps asking until the host sealed its seat (the broker may still connect, or its first
  // hello went out before the host listened: then the public table already shows).
  useEffect(() => {
    if (room.isHost) return;
    const timer = setInterval(() => {
      if (peer.needsHello) void peer.hello();
    }, 2000);
    return () => clearInterval(timer);
  }, [room.isHost, peer]);

  const players = packet?.players ?? [];
  const helped = peer.helped;
  const seat = players.findIndex((p) => p.id === room.myId);
  const allowed = useMemo(() => (packet ? allowedFromPacket(packet) : () => false), [packet]);
  return {
    room,
    packet,
    dispatch: (action: SessionAction) => peer.dispatch(action),
    synced,
    seat: seat >= 0 ? seat : null,
    allowed,
    /** Packets of the players this device helps, by their player id. */
    helped,
  };
}
