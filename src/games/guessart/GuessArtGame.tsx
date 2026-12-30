import { NotificationChoiceDialog } from '../../components/push/NotificationChoiceDialog';
import { useCallback, useEffect } from 'react';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { GameHelp } from '../../components/common/GameHelp';
import { howToPlayItem } from '../../components/common/howToPlayItem';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { usePageTitle } from '../../context/titleContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useGuessArtLobby } from './hooks/useGuessArtLobby';
import { useGuessArtUrlParam } from './hooks/useGuessArtUrlParam';
import { useGuessArtGame } from './hooks/useGuessArtGame';
import { useGuessArtJoinLink } from './hooks/useGuessArtJoinLink';
import { JoinLinkNotice } from './components/JoinLinkNotice';
import { useGuessArtTurnSeat } from './hooks/useGuessArtTurnSeat';
import { GameSetup } from './components/GameSetup';
import { GuessArtSessionView } from './components/GuessArtSessionView';
import { GuessArtDialogs } from './components/GuessArtDialogs';
import { useGuessArtDialogState } from './hooks/useGuessArtDialogState';
import { useCompletedRound } from './hooks/useCompletedRound';
import { useGuessArtShareDialog } from './hooks/useGuessArtShareDialog';
import { cleanWindowUrlQuery, parseGameUrlParams } from '../../modules/sharing';
import { GuessArtRoomGame } from './components/GuessArtRoomGame';
import { playerAssignment } from './logic/playerAssignment';

const GuessArtLocalGame: React.FC = () => {
  const { t, i18n } = useTranslation();
  usePageTitle(t('games.guessart.title'));
  const { setMenuItems } = useHeaderLayout();

  const { activeGameId, setActiveGameId } = useGuessArtUrlParam();
  const {
    historyGameId,
    historyOpen,
    setHistoryOpen,
    catalogueEditorOpen,
    setCatalogueEditorOpen,
    editGameRecord,
    editDialogOpen,
    setEditDialogOpen,
    infoOpen,
    setInfoOpen,
    handleOpenHistory,
    handleOpenEdit,
    handleCloseInfo,
  } = useGuessArtDialogState();
  const language = i18n.language.startsWith('de') ? 'de' : 'en';

  const {
    lobbyPlayers,
    addPlayer,
    togglePlayerRemote,
    removePlayer,
    renamePlayer,
    activeGames,
    createGame,
    updateGameDetails: updateGameDetailsLobby,
    deleteGame,
    loadActiveGames,
  } = useGuessArtLobby();

  const {
    game,
    round,
    loading: gameLoading,
    selectWord,
    submitDrawing,
    submitGuess,
    requestHint,
    updateGameDetails: updateGameDetailsActive,
    refresh,
  } = useGuessArtGame(activeGameId, language);
  // A running game has its own header menu and clears it when it ends: then the setup's comes back.
  const inGame = Boolean(activeGameId && game);
  useEffect(() => {
    if (inGame) return;
    setMenuItems([howToPlayItem(t, () => setInfoOpen(true), { showAlways: true })]);
    return () => setMenuItems([]);
  }, [inGame, t, setMenuItems, setInfoOpen]);
  const seat = useGuessArtTurnSeat(game, round, refresh);
  const { triggerLocalUpdate } = seat;

  const reloadAfterPlayersChanged = useCallback(
    () => (activeGameId ? refresh() : loadActiveGames()),
    [activeGameId, refresh, loadActiveGames],
  );
  const {
    shareDialogOpen,
    shareDialogGame,
    shareDialogRound,
    handlePlayersChanged,
    handleOpenShareLinks,
    handleCloseShare,
  } = useGuessArtShareDialog(
    language,
    [game, ...activeGames],
    triggerLocalUpdate,
    reloadAfterPlayersChanged,
  );

  const joinStatus = useGuessArtJoinLink(language, async (gameId) => {
    triggerLocalUpdate();
    await loadActiveGames();
    setActiveGameId(gameId);
  });

  useWakeLock(Boolean(activeGameId));
  useScreenFocus(activeGameId && game && `${game.id}-${round?.roundNumber}-${round?.status}`);

  const handleStartGame = async (options: {
    name?: string;
    language: string;
    manualWordMode: boolean;
  }) => {
    const record = await createGame(options);
    setActiveGameId(record.id);
  };

  const handleSaveGameDetails = async (payload: {
    name?: string;
    players?: { id: string; name: string }[];
  }) => {
    if (activeGameId) {
      await updateGameDetailsActive(payload);
    } else if (editGameRecord) {
      await updateGameDetailsLobby(editGameRecord.id, payload, language);
    }
    setEditDialogOpen(false);
  };

  const completedRound = useCompletedRound(game, round, submitGuess, refresh);

  const historyPlayers =
    game?.players || activeGames.find((g) => g.id === historyGameId)?.players || [];

  const handleExitActiveGame = useCallback(() => {
    cleanWindowUrlQuery();
    setActiveGameId(null);
    loadActiveGames();
  }, [loadActiveGames]);

  const dialogProps = {
    infoOpen,
    onCloseInfo: handleCloseInfo,
    catalogueEditorOpen,
    onCloseCatalogue: () => setCatalogueEditorOpen(false),
    historyOpen,
    onCloseHistory: () => setHistoryOpen(false),
    historyPlayers,
    editDialogOpen,
    onCloseEdit: () => setEditDialogOpen(false),
    onSaveEdit: handleSaveGameDetails,
    shareDialogOpen,
    onCloseShare: handleCloseShare,
    onPlayerChanged: handlePlayersChanged,
    shareGame: shareDialogGame,
    shareRound: shareDialogRound,
  };

  // Lobby Setup View
  if (!activeGameId || !game) {
    return (
      <Box sx={{ width: '100%', height: '100%', overflowY: 'auto' }}>
        <JoinLinkNotice status={joinStatus} />
        <GameSetup
          players={lobbyPlayers}
          onAddPlayer={addPlayer}
          onToggleRemote={togglePlayerRemote}
          onRemovePlayer={removePlayer}
          onRenamePlayer={renamePlayer}
          onStartGame={handleStartGame}
          activeGames={activeGames}
          onResumeGame={(id) => setActiveGameId(id)}
          onDeleteGame={deleteGame}
          onOpenHistory={handleOpenHistory}
          onEditGame={handleOpenEdit}
          onOpenShareLinks={(g) => handleOpenShareLinks(g, null)}
          onOpenCatalogue={() => setCatalogueEditorOpen(true)}
        />
        <GuessArtDialogs
          {...dialogProps}
          editGame={editGameRecord}
          isHost={
            editGameRecord?.players[0]
              ? playerAssignment.isLocal(editGameRecord, editGameRecord.players[0].id)
              : true
          }
          localPlayerIds={editGameRecord ? playerAssignment.localPlayerIds(editGameRecord) : []}
          historyGameId={historyGameId}
        />
      </Box>
    );
  }

  // Active Game Session View
  return (
    <>
      {game.players.some((p) => p.isRemote) && <NotificationChoiceDialog />}
      <GuessArtSessionView
        game={game}
        round={round}
        gameLoading={gameLoading}
        language={language}
        seat={seat}
        completedRound={completedRound}
        actions={{ selectWord, submitDrawing, requestHint, refresh }}
        onExit={handleExitActiveGame}
        onOpenHistory={() => handleOpenHistory(activeGameId)}
        onEditGame={() => handleOpenEdit(game)}
        onOpenRules={() => setInfoOpen(true)}
        onOpenCatalogue={() => setCatalogueEditorOpen(true)}
        onOpenShareLinks={() => handleOpenShareLinks(game, round)}
      >
        <GuessArtDialogs
          {...dialogProps}
          editGame={editGameRecord || game}
          isHost={seat.isHost}
          localPlayerIds={seat.localPlayerIds}
          historyGameId={historyGameId || activeGameId}
        />
      </GuessArtSessionView>
    </>
  );
};

/** `?room=<CODE>` plays live in the party room; without it the per-player "Play over days" flow runs. */
export const GuessArtGame: React.FC = () => {
  const { i18n } = useTranslation();
  const room = parseGameUrlParams().get('room')?.toUpperCase().trim();
  if (!room) return <GuessArtLocalGame />;
  return (
    <>
      <GameHelp i18nKey="games.guessart.room.help" />
      <GuessArtRoomGame roomId={room} language={i18n.language.startsWith('de') ? 'de' : 'en'} />
    </>
  );
};
