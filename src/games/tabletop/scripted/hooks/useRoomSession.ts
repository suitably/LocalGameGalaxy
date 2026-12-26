/**
 * A scripted card game in a party room [ID: HOOK-TABLETOP-SCRIPT-ROOM]
 *
 * The party host runs `sessionReducer` in a `SealedRoomPeer` and keeps the game across reloads
 * and lobby visits (`retainRoomPeer`). Every other device sends its moves and only ever holds
 * the packet the host sealed for its seat (Q24); a standby host also gets the whole state to go on
 * from if the host is lost (ADR-0015), and never shows it.
 */
import { useEffect, useMemo, useState } from 'react';
import { getRoomTransport } from '../../../../modules/room-game';
import { deviceSealKeys, retainSealedPeer } from '../../../../modules/room-game/sealed';
import { useGameArrived, usePartyRoomPlayers, useStartsGame } from '../../../../modules/party';
import { SealedRoomPeer } from '../logic/sealedRoomPeer';
import { allowedFromPacket } from '../logic/sealedViews';
import { emptySession, type SessionAction } from '../logic/session';
import { loadHandled, loadSession, saveSession } from '../logic/sessionStore';

export function useRoomSession(scriptId: string, roomId: string) {
  const party = usePartyRoomPlayers(roomId);
  const { myId } = party;
  // A host that got the room during this game waits for the game instead of dealing a new one.
  const openedAsHost = useStartsGame(roomId, party.isHost);
  const [, setTick] = useState(0);
  const peer = useMemo(() => {
    const channel = `cards-${scriptId}_${roomId}`;
    return retainSealedPeer(
      `${channel}|${myId}|sealed`,
      roomId,
      openedAsHost,
      () =>
        new SealedRoomPeer({
          transport: getRoomTransport(roomId),
          channel,
          playerId: myId,
          isHost: openedAsHost,
          initialState: openedAsHost ? loadSession(scriptId, roomId) : emptySession(scriptId),
          initialHandled: openedAsHost ? loadHandled(scriptId, roomId) : undefined,
          onChange: () => {},
          keyPair: deviceSealKeys(myId),
          // Only the device that runs the game calls it.
          onState: (state, handled) => saveSession(roomId, state, Date.now(), handled),
        }),
    );
  }, [scriptId, roomId, myId, openedAsHost]);

  useEffect(() => {
    peer.update({ onChange: () => setTick((n) => n + 1) });
    peer.start();
    // A kept peer goes on without this page (`releaseRoomPeers` ends it).
    return () => peer.update({ onChange: () => {} });
  }, [peer]);

  useGameArrived(roomId, peer.isHost);

  const packet = peer.current;
  const synced = peer.isSynced;
  // A guest keeps asking until the host sealed its seat (the broker may still connect, or its first
  // hello went out before the host listened: then the public table already shows).
  useEffect(() => {
    const timer = setInterval(() => {
      if (peer.needsHello) void peer.hello();
    }, 2000);
    return () => clearInterval(timer);
  }, [peer]);

  const players = packet?.players ?? [];
  const helped = peer.helped;
  const seat = players.findIndex((p) => p.id === myId);
  const allowed = useMemo(() => (packet ? allowedFromPacket(packet) : () => false), [packet]);
  return {
    // The device that runs the game, which a host change can move.
    room: { ...party, isHost: peer.isHost },
    packet,
    dispatch: (action: SessionAction) => peer.dispatch(action),
    synced,
    seat: seat >= 0 ? seat : null,
    allowed,
    /** Packets of the players this device helps, by their player id. */
    helped,
  };
}
