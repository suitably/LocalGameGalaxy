/**
 * Werewolf in a party room: sealed game plus the host's chores [ID: HOOK-WEREWOLF-ROOM]
 *
 * The device that opened the room runs the game: it keeps the roster in step during setup, runs
 * the wolves' timer and narrates by voice (nightfall, every role it calls, the morning, the
 * vote). Its player decides nothing the others don't. Each device holds only its own view (`werewolfRoomView`).
 */
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useSealedPartyGame } from '../../../modules/party';
import type { SealedGame } from '../../../modules/room-game/sealed';
import type { NightAction, Role } from '../logic/types';
import {
  INITIAL_WEREWOLF_ROOM,
  werewolfRoomAllows,
  werewolfRoomReducer,
  type WerewolfRoomAction,
  type WerewolfRoomState,
} from '../logic/werewolfRoom';
import { roomNewsText } from '../logic/roomNewsText';
import { werewolfRoomView, type WerewolfRoomView } from '../logic/werewolfRoomView';
import { useTTS } from './useTTS';

const GAME: SealedGame<WerewolfRoomState, WerewolfRoomAction, WerewolfRoomView> = {
  reducer: werewolfRoomReducer,
  allows: werewolfRoomAllows,
  playerIds: (state) => state.game.players.map((p) => p.id),
  viewFor: werewolfRoomView,
};

/** The narrator's line for what the room shows now, or `null`. */
export function narration(view: WerewolfRoomView, t: TFunction) {
  const name = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? '';
  // Only the latest: whatever came before it was said in the phase in between
  const latest = view.news.at(-1);
  const news = latest ? roomNewsText(latest, view, t) : '';
  const say = (...parts: string[]) => parts.filter(Boolean).join(' ');
  switch (view.phase) {
    case 'NIGHT':
      if (!view.calling) return null;
      return say(
        // The first call of a night opens it.
        ...(view.callIndex === 0 ? [news, t('games.werewolf.room.narrate_night')] : []),
        t('games.werewolf.room.narrate_call', { role: t(`games.werewolf.roles.${view.calling}`) }),
      );
    case 'DAY':
      return say(
        view.victims.length > 0
          ? t('games.werewolf.room.narrate_day', {
              names: view.victims.map(name),
              count: view.victims.length,
            })
          : t('games.werewolf.room.narrate_day_none'),
        news,
      );
    case 'VOTING':
      return t('games.werewolf.room.narrate_vote');
    case 'HUNTER_SHOT':
      return say(news, t('games.werewolf.room.narrate_hunter', { name: name(view.hunter) }));
    default:
      return null;
  }
}

export function useWerewolfRoom(roomId: string) {
  const { t } = useTranslation();
  const { room, view, dispatch, synced, retry } = useSealedPartyGame({
    gameKey: 'werewolf',
    roomId,
    game: GAME,
    initialState: INITIAL_WEREWOLF_ROOM,
  });
  const isHost = room.isHost;
  const myId = room.myId;
  const tts = useTTS();

  // The roster follows the room until the game starts (the reducer ignores it afterwards).
  const roster = room.players;
  useEffect(() => {
    if (isHost && roster.length > 0)
      dispatch({
        type: 'SETUP',
        hostId: myId,
        players: roster.map(({ id, name }) => ({ id, name })),
      });
  }, [isHost, myId, roster, dispatch]);

  // The host narrates; nobody else speaks, so the room hears one voice.
  const line = view ? narration(view, t) : null;
  const { speak } = tts;
  useEffect(() => {
    if (isHost && line) speak(line);
  }, [isHost, line, speak]);

  // The wolves' timer: started when they are called, closes the pack vote when it runs out.
  const wolvesCalled = view?.calling === 'WEREWOLF';
  const packEndsAt = view?.packEndsAt ?? null;
  useEffect(() => {
    if (!isHost || !wolvesCalled) return;
    if (packEndsAt === null) {
      dispatch({ type: 'PACK_TIMER', at: Date.now() });
      return;
    }
    const timer = setTimeout(
      () => dispatch({ type: 'END_PACK_VOTE' }),
      Math.max(0, packEndsAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [isHost, wolvesCalled, packEndsAt, dispatch]);

  const start = useCallback(
    (roles: Role[], narrator: boolean) => dispatch({ type: 'START', roles, narrator }),
    [dispatch],
  );
  const nightAction = useCallback(
    (action: NightAction) => dispatch({ type: 'NIGHT_ACTION', playerId: myId, action }),
    [dispatch, myId],
  );
  const nightSkip = useCallback(
    () => dispatch({ type: 'NIGHT_SKIP', playerId: myId }),
    [dispatch, myId],
  );

  return {
    room,
    view,
    dispatch,
    synced,
    retry,
    isHost,
    myId,
    line,
    tts,
    start,
    nightAction,
    nightSkip,
  };
}
