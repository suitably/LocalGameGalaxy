/**
 * Gartic Phone Game State Hook [ID: GARTIC-HOOK-GAMESTATE]
 *
 * Runs the game on the shared room transport (`useRoomReducer`, gameKey `garticphone`): the
 * party host applies every action, guests send theirs and render the host's state. The roster
 * comes from `usePartyRoomPlayers`. Drawings travel beside the state (`useRoomBlobs`): the state
 * names them, and the returned `gameState` has them put back.
 */

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { createInitialGarticState, getPlayerTaskForRound } from '../garticEngine';
import { emptyGarticState, garticRoomAllows, garticRoomReducer } from '../logic/garticRoom';
import type { GarticRoomAction } from '../logic/garticRoom';
import {
  garticDrawingContent,
  garticDrawingRefs,
  withGarticDrawings,
} from '../logic/garticDrawings';
import { parseGameUrlParams } from '../../../modules/sharing';
import { adoptHost, useRoomBlobs, useRoomReducer } from '../../../modules/room-game';
import {
  usePartyRoomPlayers,
  universalPartyManager,
  getOrCreatePlayerName,
  useOnPlayerReturn,
} from '../../../modules/party';
import type { GarticGameState, GarticPlayer } from '../types';

interface UseGarticGameStateOptions {
  initialRoomId?: string;
}

/** Without a room code the game runs on this device only (the device is its own host). */
const LOCAL_ROOM = 'LOCAL';

export function useGarticGameState({ initialRoomId }: UseGarticGameStateOptions = {}) {
  const roomId = useMemo(() => {
    const params = parseGameUrlParams();
    const room = params.get('room') || params.get('roomId') || initialRoomId;
    return room?.toUpperCase().trim() || universalPartyManager.getRoomState()?.roomId || LOCAL_ROOM;
  }, [initialRoomId]);

  // Every device holds the whole state, so a new host goes on from its own copy (ADR-0015).
  const room = usePartyRoomPlayers(roomId, { liveHost: true });
  const myPlayerId = room.myId;
  const myPlayerName = room.me?.name ?? getOrCreatePlayerName();
  const isHost = roomId === LOCAL_ROOM || room.isHost;

  // The host's roster is read when this device becomes host; later arrivals are joined below.
  const initialState = useMemo<GarticGameState>(() => {
    if (!isHost) return emptyGarticState(roomId);
    const roster: GarticPlayer[] = room.players.map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      ready: true,
    }));
    const activeGameId = universalPartyManager.getRoomState()?.gameId || undefined;
    return createInitialGarticState(myPlayerId, myPlayerName, roomId, roster, activeGameId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, roomId]);

  const adoptState = useCallback((s: GarticGameState) => adoptHost(s, myPlayerId), [myPlayerId]);

  const {
    state: roomState,
    rev,
    dispatch,
    synced,
  } = useRoomReducer<GarticGameState, GarticRoomAction>({
    gameKey: 'garticphone',
    roomId,
    playerId: myPlayerId,
    isHost,
    reducer: garticRoomReducer,
    authorize: garticRoomAllows,
    initialState,
    adoptState,
    // A party game goes on while players visit the lobby (#657); a local one ends with its page.
    keepAlive: roomId !== LOCAL_ROOM,
  });

  const { blobs, version } = useRoomBlobs({
    gameKey: 'garticphone',
    roomId,
    playerId: myPlayerId,
    isHost,
    keepAlive: roomId !== LOCAL_ROOM,
  });
  useEffect(() => {
    // Not the placeholder before the first real state: it names nothing and would release all.
    if (rev > 0) blobs.need(garticDrawingRefs(roomState));
  }, [blobs, roomState, rev]);
  // A given-up drawing is asked for again once someone who may hold it is back.
  useOnPlayerReturn(roomId, () => blobs.retryLost());
  const gameState = useMemo(
    () =>
      withGarticDrawings(
        roomState,
        (ref) => blobs.get(ref),
        (ref) => blobs.isLost(ref),
      ),
    // `version` changes when a drawing arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [roomState, blobs, version],
  );

  // The host's first action: it gives the state revision 1, which guests then accept. A host
  // that comes back from the lobby finds its running game (rev > 0) and must not deal again.
  const dealt = useRef(false);
  useEffect(() => {
    if (!isHost || dealt.current) return;
    dealt.current = true;
    if (rev === 0) dispatch({ type: 'restart' });
  }, [isHost, rev, dispatch]);

  const roster = room.players;
  useEffect(() => {
    if (!isHost) return;
    roster
      .filter((p) => !gameState.players.some((g) => g.id === p.id))
      .forEach((p) =>
        dispatch({
          type: 'join',
          player: { id: p.id, name: p.name, isHost: p.isHost, ready: true },
        }),
      );
  }, [isHost, roster, gameState.players, dispatch]);

  const myPlayer = gameState.players.find((p) => p.id === myPlayerId);
  const { taskType, previousStep, hasSubmitted } = getPlayerTaskForRound(gameState, myPlayerId);

  return {
    gameState,
    synced,
    roomId,
    myPlayerId,
    myPlayerName,
    myPlayer,
    isHost,
    taskType,
    previousStep,
    hasSubmitted,
    submitStep: (content: string) =>
      dispatch({
        type: 'stepSubmit',
        playerId: myPlayerId,
        // A drawing goes out first, on its own; the state only names it.
        content: taskType === 'drawing' ? garticDrawingContent(blobs.put(content)) : content,
        roundIndex: gameState.roundIndex,
      }),
    /** A room's host; on a single device everyone is at the screen. */
    isPartyHost: roomId !== LOCAL_ROOM && room.isHost,
    /** Host: goes on without a player who is away. */
    skipPlayer: (playerId: string) => dispatch({ type: 'skip', playerId }),
    /** Host: deals the next game to who is in the room now, not to who left during the last. */
    restartGame: () => dispatch({ type: 'restart', playerIds: roster.map((p) => p.id) }),
    updateRevealState: (bookIndex: number, stepIndex: number) =>
      dispatch({ type: 'reveal', bookIndex, stepIndex }),
    /** Host: ends the round for everyone and reopens the lobby. */
    endGame: () => {
      dispatch({ type: 'forceEnd' });
      universalPartyManager.returnToLobby(roomId);
    },
  };
}
