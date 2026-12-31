import { useState, useReducer, type ReactNode } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../../context/titleContextCore';
import { tabletopReducer } from './logic/tabletopReducer';
import { validateAndSanitizeGame } from './logic/gameValidator';
import { deleteTabletopSession, sessionKey } from './logic/tabletopStorage';
import { TabletopEditor } from './components/editor/TabletopEditor';
import { HandDockStrip } from './components/surface/HandDockStrip';
import { TabletopControllerView } from './components/controller/TabletopControllerView';
import { TabletopLobbyView } from './components/views/TabletopLobbyView';
import { useTabletopSync } from './hooks/useTabletopSync';
import { useLuaRuntime } from './hooks/useLuaRuntime';
import { usePartyLobbyReturn } from './hooks/usePartyLobbyReturn';
import { useTabletopAutosave } from './hooks/useTabletopAutosave';
import { AssetUrlContext, useAssetUrls } from './hooks/useAssetUrls';
import { TabletopPassAndPlay } from './components/views/TabletopPassAndPlay';
import { TableGameMenu } from './components/views/TableGameMenu';
import { gameListRoute, parseTabletopRoute, tableLoadView } from './logic/tabletopRoute';
import { TabletopHostView } from './components/views/TabletopHostView';
import { TabletopScreenView } from './components/views/TabletopScreenView';
import { TableLoadScreen } from './components/views/TableLoadScreen';
import type { TabletopGameDefinition } from './logic/types';
import { useFollowPartyLobby, PartyGameWait } from '../../modules/party';
import { useTableHost } from './hooks/useTableHost';
import { useTableLoad } from './hooks/useTableLoad';
import { BackupTooLargeNotice } from './components/BackupTooLargeNotice';

export function TabletopGame() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const route = parseTabletopRoute(searchParams);
  const { roomId, gameId, isLocal, isScreen, isSpectator, seat, isHost: routeIsHost } = route;

  const toGameList = () => navigate(gameListRoute(gameId));

  usePageTitle(t('games.tabletop.title'));

  const [tableSettingsOpen, setTableSettingsOpen] = useState(false);
  const saveKey = sessionKey(roomId, gameId);

  const [gameState, dispatch] = useReducer(tabletopReducer, {
    game: validateAndSanitizeGame({ id: gameId, name: t('games.tabletop.loading') }),
    flyingCards: [],
  });

  const { returnToLobby } = usePartyLobbyReturn(roomId);
  const { origin, loading, error, reloadGame, setError, dealFresh } = useTableLoad({
    gameId,
    roomId,
    isLocal,
    ownsState: isLocal || routeIsHost,
    saveKey,
    dispatch,
  });
  const { isHost, tooLarge } = useTableHost({
    roomId,
    gameId,
    routeIsHost,
    game: gameState.game,
    ready: !loading,
    dispatch,
    onTable: () => setError(null),
    dealFresh,
  });
  useFollowPartyLobby(roomId, !isHost);
  /** Host and local play own the state, so they save and resume it; phones get snapshots. */
  const ownsState = isLocal || isHost;

  useTabletopAutosave(saveKey, gameId, gameState.game, ownsState && !loading && !error);

  const loadSavedTable = (game: TabletopGameDefinition) =>
    dispatch({ type: 'LOAD_GAME', payload: game });

  const restartGame = async () => {
    await deleteTabletopSession(saveKey);
    void reloadGame();
  };

  const lua = useLuaRuntime(gameState.game, dispatch, ownsState && !loading && !error, seat);
  const { broadcastAction, syncedDispatch } = useTabletopSync({
    roomId,
    isHost,
    game: gameState.game,
    dispatch: lua.dispatch,
    onReturnToLobby: returnToLobby,
    seat,
    spectator: isSpectator,
    ready: !loading,
    onSnapshot: () => setError(null),
  });
  // this device's cached copies of the game's images (#693)
  const resolveAsset = useAssetUrls(gameState.game);
  // A new host waiting for the table of the old one gets a way to start again (ADR-0015).
  const wait = roomId && !isHost && (
    <Box position="absolute" top={8} left={8} right={8} zIndex="modal">
      <PartyGameWait roomId={roomId} />
    </Box>
  );
  const withAssets = (node: ReactNode) => (
    <AssetUrlContext.Provider value={resolveAsset}>
      {wait}
      {isHost && tooLarge && <BackupTooLargeNotice />}
      {node}
    </AssetUrlContext.Provider>
  );

  const loadView = tableLoadView({
    route: { roomId, isHost },
    loading,
    failed: Boolean(error),
  });
  if (loadView !== 'table') {
    return withAssets(<TableLoadScreen view={loadView} error={error} onBack={toGameList} />);
  }

  // Owner views (host, local play): full header menu; the table settings dialog sits in the editor
  const ownerMenu = {
    game: gameState.game,
    origin,
    onLoad: loadSavedTable,
    onRestart: restartGame,
    onOpenTableSettings: () => setTableSettingsOpen(true),
    lua: lua.lua,
  };
  const tableSettings = {
    tableSettingsOpen,
    onCloseTableSettings: () => setTableSettingsOpen(false),
  };

  // 1. In Room: host (shared table on this device, or playing a seat while a TV shows the table)
  if (roomId && isHost) {
    const backToLobby = () => {
      broadcastAction({ type: 'RETURN_TO_LOBBY' });
      returnToLobby();
    };
    return withAssets(
      <TabletopHostView
        {...{ roomId, gameId, seat, broadcastAction, syncedDispatch, dispatch, ownerMenu }}
        state={gameState}
        tableSettings={tableSettings}
        onBackToLobby={backToLobby}
      />,
    );
  }

  // 1b. In Room: read-only table on a TV (`role=screen`)
  if (roomId && isScreen) {
    return withAssets(<TabletopScreenView state={gameState} dispatch={dispatch} origin={origin} />);
  }

  // 2. In Room: Smartphone Controller Mode (`role=spectator`: no seat, no hand, no drawing)
  if (roomId && (seat !== null || isSpectator)) {
    return withAssets(
      <>
        <TableGameMenu game={gameState.game} origin={origin} />
        <TabletopControllerView
          state={gameState}
          dispatch={syncedDispatch}
          mySeat={seat}
          readOnly={isSpectator}
          onFlickCardToTable={(cardId, targetHolderId) => {
            broadcastAction({
              type: 'FLICK_CARD_TO_TABLE',
              cardId,
              targetHolderId,
              senderSeat: seat ?? undefined,
            });
            dispatch({ type: 'ANIMATE_CARD_TO_TABLE', payload: { cardId, targetHolderId } });
          }}
        />
      </>,
    );
  }

  // 3. Local Single Device Pass-and-Play
  if (isLocal) {
    return withAssets(
      <Box display="flex" flexDirection="column" width="100%" height="100%" overflow="hidden">
        <Box flex={1} position="relative" minHeight={0}>
          <TableGameMenu {...ownerMenu} onBack={toGameList} />
          <TabletopEditor
            state={gameState}
            dispatch={syncedDispatch}
            hideSeatSelector
            {...tableSettings}
          />
          <TabletopPassAndPlay state={gameState} dispatch={syncedDispatch} />
        </Box>
        <HandDockStrip state={gameState} dispatch={syncedDispatch} />
      </Box>,
    );
  }

  // 4. Default: Lobby View
  return (
    <TabletopLobbyView
      onOpen={(route) => navigate(route)}
      workshopId={searchParams.get('workshop')}
    />
  );
}
