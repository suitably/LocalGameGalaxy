/**
 * Knister in a party room: every phone shows its own sheet [ID: GAME-KNISTER-ROOM-VIEW]
 *
 * The party host runs `knisterRoomReducer`; everyone rolls the shared dice and places the same
 * sum on their own sheet (`modules/room-game`). With own dice the sum is entered, not rolled.
 */
import React, { useMemo, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../../context/titleContextCore';
import { GameLayout } from '../../components/Layout/GameLayout';
import {
  type RoomPlayer,
  usePartyRoomGame,
  RoomMarkers,
  PartyRoomConnecting,
  PartyRoomScoreboard,
  PartyHelpNotice,
  PartySheetPicker,
  PartyDicePicker,
  SkipAwayPlayers,
  loadOwnDice,
} from '../../modules/party';
import {
  INITIAL_KNISTER_ROOM,
  knisterRoomAllows,
  knisterRoomReducer,
  type KnisterRoomAction,
  type KnisterRoomState,
} from './logic/knisterRoom';
import { bestTotal, calculateBoardScores } from './logic/knisterScoring';
import { useKnisterHighScore } from './useKnisterHighScore';
import { KnisterBoard } from './components/KnisterBoard';
import { KnisterDiceRoller } from './components/KnisterDiceRoller';
import { KnisterGameOverModal } from './components/KnisterGameOverModal';
import { KnisterSpectatorView } from './components/KnisterSpectatorView';
import { KnisterSumEntry } from './components/KnisterSumEntry';

const start = (hostId: string, players: RoomPlayer[]): KnisterRoomAction => ({
  type: 'START',
  hostId,
  players,
  ownDice: loadOwnDice(),
});
const needsStart = (state: KnisterRoomState) => state.players.length === 0;

export const KnisterRoomGame: React.FC<{ roomId: string }> = ({ roomId }) => {
  const { t } = useTranslation();
  usePageTitle(t('games.knister.title'));
  const { room, state, dispatch, dispatchFor, helpable, synced } = usePartyRoomGame({
    gameKey: 'knister',
    roomId,
    reducer: knisterRoomReducer,
    authorize: knisterRoomAllows,
    initialState: INITIAL_KNISTER_ROOM,
    needsStart,
    start,
  });
  const [overClosed, setOverClosed] = useState(false);

  // A device that may help others can play their sheet too (`PartySheetPicker`).
  const [sheetOf, setSheetOf] = useState(room.myId);
  const own = state.players.find((p) => p.id === room.myId);
  // The record belongs to this device: only its own sheet counts for it.
  const ownScore = state.isGameOver && own ? bestTotal([own]) : null;
  const highScore = useKnisterHighScore(ownScore);
  const helped = helpable.some((p) => p.id === sheetOf) ? sheetOf : room.myId;
  const me = state.players.find((p) => p.id === helped) ?? own;
  const forOther = me !== undefined && me.id !== room.myId;
  const roll = state.currentRoll;
  const iPlaced = me ? state.placed.includes(me.id) : false;
  const waitingFor = useMemo(
    () => state.players.filter((p) => !state.placed.includes(p.id)).map((p) => p.name),
    [state.players, state.placed],
  );

  let status = '';
  if (roll && !iPlaced && forOther)
    status = `${t('party.help.sheetOf', { name: me.name })}: ${t('games.knister.room_place', { sum: roll.sum })}`;
  else if (roll && !iPlaced) status = t('games.knister.room_place', { sum: roll.sum });
  else if (roll) status = t('games.knister.room_waiting', { names: waitingFor.join(', ') });
  else if (!state.isGameOver && state.rollCount > 0) status = t('games.knister.room_roll');

  return (
    <GameLayout dense maxWidth="sm">
      {room.isHost && synced && state.players.length > 0 && (
        <PartyDicePicker
          ownDice={!!state.ownDice}
          onChange={(ownDice) => dispatch({ type: 'OWN_DICE', ownDice })}
        />
      )}
      {!synced || (!me && state.players.length === 0) ? (
        <PartyRoomConnecting label={t('games.knister.room_connecting')} />
      ) : !me ? (
        <KnisterSpectatorView state={state} />
      ) : (
        <>
          {room.isHost && roll && (
            <SkipAwayPlayers
              roomId={roomId}
              players={state.players.filter((p) => !state.placed.includes(p.id))}
              step={String(state.rollCount)}
              effect="knister"
              onSkip={(playerId) => dispatch({ type: 'SKIP', playerId })}
            />
          )}
          <PartyHelpNotice roomId={roomId} myId={room.myId} players={room.players} />
          <RoomMarkers roomId={roomId} myId={room.myId} to={forOther ? me.id : 'all'} />
          <PartySheetPicker
            myId={room.myId}
            helpable={helpable.filter((p) => state.players.some((x) => x.id === p.id))}
            value={helped}
            onChange={setSheetOf}
          />
          <PartyRoomScoreboard
            myId={room.myId}
            entries={state.players.map((p) => ({
              id: p.id,
              name: p.name,
              score: calculateBoardScores(p.grid).totalScore,
              pending: Boolean(roll) && !state.placed.includes(p.id),
            }))}
          />

          {state.ownDice ? (
            <KnisterSumEntry
              state={state}
              onSum={(sum) => dispatch({ type: 'SUM', sum, rollCount: state.rollCount })}
            />
          ) : (
            <Box sx={{ display: 'flex', justifyContent: 'center', mb: 1 }}>
              <KnisterDiceRoller
                currentRoll={roll}
                rollCount={state.rollCount}
                rollHistory={state.rollHistory}
                onRoll={(die1, die2) => dispatch({ type: 'ROLL', die1, die2 })}
                disabled={state.isGameOver || Boolean(roll)}
              />
            </Box>
          )}

          {status && (
            <Typography textAlign="center" fontWeight={700} color="primary.text">
              {status}
            </Typography>
          )}

          <KnisterBoard
            grid={me.grid}
            currentSum={roll && !iPlaced ? roll.sum : null}
            onCellClick={(row, col) =>
              roll &&
              !iPlaced &&
              dispatchFor(me.id, {
                type: 'PLACE',
                row,
                col,
                playerId: me.id,
                rollCount: state.rollCount,
                sum: roll.sum,
              })
            }
            disabled={state.isGameOver || !roll || iPlaced}
          />
        </>
      )}

      <KnisterGameOverModal
        open={state.isGameOver && !overClosed}
        players={state.players}
        highScore={highScore}
        ownScore={ownScore}
        onNewGame={() => {
          setOverClosed(false);
          dispatch({ type: 'NEW_GAME' });
        }}
        onClose={() => setOverClosed(true)}
      />
    </GameLayout>
  );
};
