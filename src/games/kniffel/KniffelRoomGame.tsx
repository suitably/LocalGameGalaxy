/**
 * Kniffel in a party room: shared dice and score sheet on every device [ID: GAME-KNIFFEL-ROOM-VIEW]
 *
 * The party host runs `kniffelRoomReducer`; the player whose turn it is rolls and scores on their
 * own device, everyone else watches the same dice and sheet. A device without a seat is the table
 * screen (read-only).
 */
import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import UndoIcon from '@mui/icons-material/UndoRounded';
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
import {
  INITIAL_KNIFFEL_ROOM,
  kniffelRoomAllows,
  kniffelRoomReducer,
  rulesChangeable,
  type KniffelRoomAction,
  type KniffelRoomState,
  filledBoxes,
  undoableBy,
} from './logic/kniffelRoom';
import { getTotalScore } from './logic/kniffelScoring';
import { KniffelRoomTable } from './components/KniffelRoomTable';
import { KniffelRulesPicker } from './components/KniffelRulesPicker';
import { loadKniffelRoomRules } from './components/kniffelRulesStorage';

const start = (hostId: string, players: RoomPlayer[]): KniffelRoomAction => ({
  type: 'START',
  hostId,
  players,
  rules: loadKniffelRoomRules(),
  ownDice: loadOwnDice(),
});
const needsStart = (state: KniffelRoomState) => state.players.length === 0;
const actorOf = (state: KniffelRoomState) =>
  state.isGameOver ? null : (state.players[state.activePlayerIndex]?.id ?? null);

export const KniffelRoomGame: React.FC<{ roomId: string }> = ({ roomId }) => {
  const { t } = useTranslation();
  usePageTitle(t('games.kniffel.title'));
  const { room, state, dispatch, dispatchFor, helpable, synced, canAct, actingFor } =
    usePartyRoomGame({
      gameKey: 'kniffel',
      roomId,
      reducer: kniffelRoomReducer,
      authorize: kniffelRoomAllows,
      initialState: INITIAL_KNIFFEL_ROOM,
      needsStart,
      start,
      actorOf,
    });

  if (!synced || state.players.length === 0)
    return (
      <GameLayout dense maxWidth="md">
        <PartyRoomConnecting label={t('games.kniffel.room_connecting')} />
      </GameLayout>
    );

  const active = state.players[state.activePlayerIndex];
  const rules = state.rules ?? 'kniffel';
  const lastEntryBy = undoableBy(state);
  const mayUndo = lastEntryBy === room.myId || helpable.some((p) => p.id === lastEntryBy);
  const status = actingFor
    ? t('games.kniffel.room_playing_for', { name: active?.name ?? '' })
    : canAct
      ? t('games.kniffel.room_your_turn')
      : t('games.kniffel.room_turn_of', { name: active?.name ?? '' });
  const scores = state.players.map((p) => ({
    id: p.id,
    name: p.name,
    score: getTotalScore({ ...p.scores }, rules),
  }));

  return (
    <GameLayout dense maxWidth="md">
      {room.isHost && active && !state.isGameOver && (
        <SkipAwayPlayers
          roomId={roomId}
          players={[active]}
          step={`${state.activePlayerIndex}:${filledBoxes(state.players)}`}
          effect="kniffel"
          onSkip={(playerId) => dispatch({ type: 'SKIP', playerId })}
        />
      )}
      <PartyHelpNotice roomId={roomId} myId={room.myId} players={room.players} />
      <RoomMarkers
        roomId={roomId}
        myId={room.myId}
        to={active && active.id !== room.myId && !state.isGameOver ? active.id : 'all'}
      />
      {state.isGameOver ? (
        <FinalRanking title={t('games.kniffel.game_over')} players={scores}>
          {room.isHost && (
            <Button
              variant="contained"
              color="primary"
              onClick={() => dispatch({ type: 'NEW_GAME' })}
              sx={{ mt: 1 }}
            >
              {t('games.kniffel.play_again')}
            </Button>
          )}
        </FinalRanking>
      ) : (
        <>
          <PartyRoomScoreboard
            myId={room.myId}
            entries={scores.map((s) => ({ ...s, pending: s.id === active?.id }))}
          />
          <Typography textAlign="center" fontWeight={700} color="primary.text" mb={1}>
            {status}
          </Typography>
        </>
      )}

      {room.isHost && rulesChangeable(state) && (
        <KniffelRulesPicker rules={rules} onChange={(r) => dispatch({ type: 'RULES', rules: r })} />
      )}

      {room.isHost && (
        <PartyDicePicker
          ownDice={!!state.ownDice}
          onChange={(ownDice) => dispatch({ type: 'OWN_DICE', ownDice })}
        />
      )}
      {lastEntryBy && mayUndo && (
        <Box textAlign="center" mb={1}>
          <Button
            startIcon={<UndoIcon />}
            onClick={() => dispatchFor(lastEntryBy, { type: 'UNDO', tableNo: state.tableNo })}
          >
            {t('games.kniffel.undo_tooltip')}
          </Button>
        </Box>
      )}

      <KniffelRoomTable state={state} dispatch={dispatch} canAct={canAct} />
    </GameLayout>
  );
};
