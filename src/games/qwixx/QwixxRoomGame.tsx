/**
 * Qwixx in a party room: own sheet on every device, shared dice and scoreboard
 * [ID: GAME-QWIXX-ROOM-VIEW]
 *
 * The party host runs `qwixxRoomReducer`. A device with a seat plays its own sheet
 * (`QwixxRoomPlayer`); a device without one is the table screen: scoreboard and dice only.
 */
import React from 'react';
import { Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../../context/titleContextCore';
import { GameLayout } from '../../components/Layout/GameLayout';
import { FinalRanking } from '../../components/games/FinalRanking';
import {
  type RoomPlayer,
  usePartyRoomGame,
  RoomMarkers,
  PartyRoomConnecting,
  PartyRoomScoreboard,
  PartyHelpNotice,
  PartyDicePicker,
  SkipAwayPlayers,
  loadOwnDice,
} from '../../modules/party';
import { generateUUID } from '../../lib/uuid';
import {
  closedRows,
  INITIAL_QWIXX_ROOM,
  qwixxRoomAllows,
  qwixxRoomReducer,
  type QwixxRoomAction,
  type QwixxRoomState,
} from './logic/qwixxRoom';
import { QwixxDiceRoller } from './components/QwixxDiceRoller';
import { QwixxRoomPlayer } from './components/QwixxRoomPlayer';
import { useQwixxRoomStatus } from './useQwixxRoomStatus';

const start = (hostId: string, players: RoomPlayer[]): QwixxRoomAction => ({
  type: 'START',
  hostId,
  gameId: generateUUID(),
  players,
  ownDice: loadOwnDice(),
});
const needsStart = (state: QwixxRoomState) => state.players.length === 0;
/** Whose action is awaited: the roller, until they rolled (a helper may roll for them). */
const actorOf = (state: QwixxRoomState) =>
  state.rolled || state.isGameOver ? null : (state.players[state.rollerIndex]?.id ?? null);
const noop = () => {};

export const QwixxRoomGame: React.FC<{ roomId: string }> = ({ roomId }) => {
  const { t } = useTranslation();
  usePageTitle(t('games.qwixx.title'));
  const { room, state, dispatch, synced, actingFor } = usePartyRoomGame({
    gameKey: 'qwixx',
    roomId,
    reducer: qwixxRoomReducer,
    authorize: qwixxRoomAllows,
    initialState: INITIAL_QWIXX_ROOM,
    needsStart,
    start,
    actorOf,
  });
  const ownStatus = useQwixxRoomStatus(state, room.myId);
  const rollingFor = state.players.find((p) => p.id === actingFor);
  const status = rollingFor ? t('party.help.rollingFor', { name: rollingFor.name }) : ownStatus;

  if (!synced || state.players.length === 0)
    return (
      <GameLayout dense maxWidth="md">
        <PartyRoomConnecting label={t('games.qwixx.room_connecting')} />
      </GameLayout>
    );

  const scores = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    score: state.boards[p.id]?.total ?? 0,
  }));
  const isPlayer = state.players.some((p) => p.id === room.myId);
  return (
    <GameLayout dense maxWidth="md">
      {room.isHost && !state.isGameOver && (
        <SkipAwayPlayers
          roomId={roomId}
          // Waited for: everyone who has not marked the roll, else whoever rolls next.
          players={state.players.filter((p, i) =>
            state.rolled ? !state.done.includes(p.id) : i === state.rollerIndex,
          )}
          step={`${state.rollerIndex}:${state.rolled}:${state.rollNo}:${Object.values(state.dice).join('')}`}
          effect="qwixx"
          onSkip={(playerId) => dispatch({ type: 'SKIP', playerId })}
        />
      )}
      <PartyHelpNotice roomId={roomId} myId={room.myId} players={room.players} />
      <RoomMarkers roomId={roomId} myId={room.myId} to={actingFor ?? 'all'} />
      {state.isGameOver ? (
        <FinalRanking title={t('games.qwixx.room_game_over')} players={scores}>
          {room.isHost && (
            <Button
              variant="contained"
              color="primary"
              onClick={() => dispatch({ type: 'NEW_GAME', gameId: generateUUID() })}
              sx={{ mt: 1 }}
            >
              {t('games.qwixx.new_game')}
            </Button>
          )}
        </FinalRanking>
      ) : (
        <>
          <PartyRoomScoreboard
            myId={room.myId}
            entries={scores.map((s) => ({
              ...s,
              pending: state.rolled && !state.done.includes(s.id),
            }))}
          />
          <Typography textAlign="center" fontWeight={700} color="primary.text" mb={1}>
            {status}
          </Typography>
        </>
      )}

      {room.isHost && (
        <PartyDicePicker
          ownDice={!!state.ownDice}
          onChange={(ownDice) => dispatch({ type: 'OWN_DICE', ownDice })}
        />
      )}

      {isPlayer ? (
        <QwixxRoomPlayer
          key={state.gameId}
          roomId={roomId}
          myId={room.myId}
          state={state}
          dispatch={dispatch}
          rollForOther={actingFor !== null}
        />
      ) : (
        !state.ownDice && (
          <QwixxDiceRoller
            dice={state.dice}
            isRolling={false}
            onRoll={noop}
            disabled
            removedDice={closedRows(state)}
          />
        )
      )}
    </GameLayout>
  );
};
