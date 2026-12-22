import { useCallback, useEffect, useMemo } from 'react';
import { adoptHost, useRoomReducer } from '../../../modules/room-game';
import { usePartyRoomPlayers } from '../../../modules/party';
import {
  initialStoryRoom,
  storyActorId,
  storyRoomAllows,
  storyRoomReducer,
  type StoryRoomAction,
  type StoryRoomState,
} from '../logic/storyRoom';

/**
 * Storyteller live in a party room [ID: HOOK-STORY-ROOM]: the party host runs the shared story
 * (`storyRoom.ts`), writers follow the room's seat order.
 */
export function useStoryRoom(roomId: string, language: string) {
  // Every device holds the whole state, so a new host goes on from its own copy (ADR-0015).
  const room = usePartyRoomPlayers(roomId, { liveHost: true });
  const { myId, isHost } = room;
  const initialState = useMemo(() => initialStoryRoom(isHost ? myId : ''), [isHost, myId]);
  const adoptState = useCallback((s: StoryRoomState) => adoptHost(s, myId), [myId]);
  const { state, dispatch, synced } = useRoomReducer<StoryRoomState, StoryRoomAction>({
    gameKey: 'storyteller',
    roomId,
    playerId: room.myId,
    isHost: room.isHost,
    reducer: storyRoomReducer,
    authorize: storyRoomAllows,
    initialState,
    adoptState,
  });

  // The host starts the story once at least two players are in the room.
  const roster = room.players;
  useEffect(() => {
    if (!room.isHost || state.game || roster.length < 2) return;
    dispatch({
      type: 'start',
      players: roster.map((p) => ({ id: p.id, name: p.name })),
      language,
    });
  }, [room.isHost, state.game, roster, language, dispatch]);

  const submitTurn = useCallback(
    async (text: string, timeSpentSeconds?: number) =>
      dispatch({ type: 'submit', text, timeSpentSeconds }),
    [dispatch],
  );
  const finishStory = useCallback(async () => dispatch({ type: 'finish' }), [dispatch]);

  return {
    ...room,
    state,
    synced,
    isMyTurn: storyActorId(state) === room.myId,
    submitTurn,
    finishStory,
    skipPlayer: (playerId: string) => dispatch({ type: 'skip', playerId }),
  };
}
