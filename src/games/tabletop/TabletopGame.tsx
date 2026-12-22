import { useState, useCallback, useReducer, type ReactNode } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../../context/titleContextCore';
import { useAsyncResource } from '../../hooks/useAsyncResource';
import { tabletopReducer } from './logic/tabletopReducer';
import { validateAndSanitizeGame } from './logic/gameValidator';
import { deleteTabletopSession, sessionKey } from './logic/tabletopStorage';
import { resolveTableGame, type TableOrigin } from './logic/gameSource';
import { createGameSourceLoaders } from './logic/gameSourceLoaders';
import { decksToShuffleOnStart } from './logic/startShuffle';
import { localizeLabels } from './logic/localizeLabels';
import { ruleScriptOf } from './scripted/logic/scriptExport';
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
import { parseTabletopRoute, tableLoadView } from './logic/tabletopRoute';
import { TabletopHostView } from './components/views/TabletopHostView';
import { TabletopScreenView } from './components/views/TabletopScreenView';
import { TableLoadScreen } from './components/views/TableLoadScreen';
import type { TabletopGameDefinition } from './logic/types';
import { useFollowPartyLobby, recordPlayedTabletop } from '../../modules/party';

export function TabletopGame() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const { roomId, gameId, isLocal, isHost, isScreen, isSpectator, seat } =
    parseTabletopRoute(searchParams);

  usePageTitle(t('games.tabletop.title'));

  const [origin, setOrigin] = useState<TableOrigin | null>(null);
  const [tableSettingsOpen, setTableSettingsOpen] = useState(false);
  /** Host and local play own the state, so they save and resume it; phones get snapshots. */
  const ownsState = isLocal || isHost;
  const saveKey = sessionKey(roomId, gameId);

  const [gameState, dispatch] = useReducer(tabletopReducer, {
    game: validateAndSanitizeGame({ id: gameId, name: 'Lade Spiel...' }),
    flyingCards: [],
  });

  const { returnToLobby } = usePartyLobbyReturn(roomId);
  useFollowPartyLobby(roomId);

  // Load Game Definition (Built-in or IndexedDB); `restartGame` loads it again
  const loadGame = useCallback(
    async () => {
      // session → device game → starter JSON → server; a local template replaces the original
      const resolved = await resolveTableGame(
        gameId,
        createGameSourceLoaders(gameId, ownsState ? saveKey : null),
      );
      // A game file naming a built-in rule script plays with enforced rules.
      const scriptId = resolved && ruleScriptOf(resolved.game);
      if (scriptId) {
        const next = new URLSearchParams(searchParams);
        next.set('gameId', scriptId);
        navigate({ search: next.toString() }, { replace: true });
        return;
      }
      if (!resolved) throw new Error(t('games.tabletop.load_error', { gameId }));
      setOrigin(resolved.origin);
      const game = localizeLabels(resolved.game, (key, options) => String(t(key, options)));
      if (roomId && ownsState && (resolved.origin === 'device' || resolved.origin === 'server')) {
        // the untranslated name, so two hosts with other languages name the game alike
        const { name, author, updatedAt } = resolved.game;
        void recordPlayedTabletop(roomId, {
          id: gameId,
          origin: resolved.origin,
          name,
          author,
          updatedAt,
        });
      }
      dispatch({ type: 'LOAD_GAME', payload: game });
      // Phones take the host's state; only the owner deals a fresh game (#670).
      if (ownsState) {
        for (const deckId of decksToShuffleOnStart(game, resolved.startedFrom)) {
          dispatch({ type: 'SHUFFLE_DECK', payload: { deckId } });
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- saveKey/ownsState derive from these
    [gameId, roomId, isLocal],
  );
  const table = useAsyncResource<void>(roomId || isLocal ? loadGame : null, undefined);
  const { loading, reload: reloadGame, setError } = table;
  const error = table.error
    ? table.error instanceof Error
      ? table.error.message
      : String(table.error)
    : null;

  useTabletopAutosave(saveKey, gameState.game, ownsState && !loading && !error);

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
  const withAssets = (node: ReactNode) => (
    <AssetUrlContext.Provider value={resolveAsset}>{node}</AssetUrlContext.Provider>
  );

  const loadView = tableLoadView({
    route: { roomId, isHost },
    loading,
    failed: Boolean(error),
  });
  if (loadView !== 'table') {
    return (
      <TableLoadScreen view={loadView} error={error} onBack={() => navigate('/games/tabletop')} />
    );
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
    return withAssets(<TabletopScreenView state={gameState} origin={origin} />);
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
          <TableGameMenu {...ownerMenu} onBack={() => navigate('/games/tabletop')} />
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
