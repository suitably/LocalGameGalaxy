/**
 * A party-room game with secrets: each device holds only its own view [ID: HOOK-PARTY-SEALED-GAME]
 *
 * The sealed counterpart of `usePartyRoomGame`: the host runs the game in a `SealedRoomPeer`
 * (kept across lobby visits by `retainRoomPeer`), guests send actions and receive the view sealed
 * for their seat. Shares the roster, following the host to the lobby, the wake lock and the
 * header back arrow with the other room games. Which device runs the game can change with the
 * room's host (`room.isHost`): a standby host goes on from the mirrored state (ADR-0015).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useHeaderLayout } from '../../../context/headerLayoutContextCore';
import { useWakeLock } from '../../../hooks/useWakeLock';
import { getRoomTransport } from '../../room-game';
import {
  SealedRoomPeer,
  deviceSealKeys,
  retainSealedPeer,
  type SealedGame,
} from '../../room-game/sealed';
import { keepSealedGame, keptSealedGame } from '../logic/sealedGameKeep';
import { useGameArrived, useStartsGame } from './useInheritedGame';
import { useFollowPartyLobby } from './useFollowPartyLobby';
import { usePartyRoomPlayers } from './usePartyRoomPlayers';

interface Options<S, A, V> {
  gameKey: string;
  roomId: string;
  game: SealedGame<S, A, V>;
  initialState: S;
  /** The host keeps the state for a reload of its page (`logic/sealedGameKeep.ts`). */
  keepOnReload?: boolean;
}

export function useSealedPartyGame<S, A, V>({
  gameKey,
  roomId,
  game,
  initialState,
  keepOnReload = false,
}: Options<S, A, V>) {
  const navigate = useNavigate();
  useFollowPartyLobby(roomId);
  useWakeLock(true);
  const party = usePartyRoomPlayers(roomId);
  const { myId } = party;
  // A host that got the room during this game waits for the game instead of dealing a new one.
  const openedAsHost = useStartsGame(roomId, party.isHost);
  const [, setTick] = useState(0);

  const peer = useMemo(() => {
    const channel = `${gameKey}-sealed_${roomId}`;
    return retainSealedPeer(
      `${channel}|${myId}|sealed`,
      roomId,
      openedAsHost,
      () =>
        new SealedRoomPeer<S, A, V>(game, {
          transport: getRoomTransport(roomId),
          channel,
          playerId: myId,
          isHost: openedAsHost,
          initialState:
            (keepOnReload && openedAsHost ? keptSealedGame<S>(roomId, channel) : null) ??
            initialState,
          onChange: () => {},
          // Only the device that runs the game calls it.
          onState: keepOnReload ? (state) => keepSealedGame(roomId, channel, state) : undefined,
          keyPair: deviceSealKeys(myId),
        }),
    );
  }, [gameKey, roomId, myId, openedAsHost, game, initialState, keepOnReload]);

  useEffect(() => {
    peer.update({ onChange: () => setTick((n) => n + 1) });
    peer.start();
    // A kept peer goes on without this page (`releaseRoomPeers` ends it).
    return () => peer.update({ onChange: () => {} });
  }, [peer]);

  useGameArrived(roomId, peer.isHost);

  const synced = peer.isSynced;
  // A guest keeps asking until the host sent its own view (the broker may still connect, or its
  // first hello went out before the host listened: then it already shows the table).
  useEffect(() => {
    const timer = setInterval(() => {
      if (peer.needsHello) void peer.hello();
    }, 2000);
    return () => clearInterval(timer);
  }, [peer]);

  // Header back arrow = party lobby; the game goes on while this device visits it (#657).
  const { setHomeAction } = useHeaderLayout();
  useEffect(() => {
    setHomeAction(() => navigate(`/party?room=${roomId}`));
    return () => setHomeAction(null);
  }, [navigate, roomId, setHomeAction]);

  const dispatch = useCallback((action: A) => peer.dispatch(action), [peer]);
  /** "Try again" while connecting: ask the host once more right away. */
  const retry = useCallback(() => void peer.hello(), [peer]);
  // The device that runs the game, which a host change can move.
  const room = { ...party, isHost: peer.isHost };
  return { room, view: peer.current, dispatch, synced, retry };
}
