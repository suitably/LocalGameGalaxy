import { NotificationChoiceDialog } from '../../components/push/NotificationChoiceDialog';
import React, { useState, useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { SetupLayout } from '../../components/Layout/SetupLayout';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { usePageTitle } from '../../context/titleContextCore';
import { useNotify } from '../../hooks/notifyContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useStorytellerLobby } from './hooks/useStorytellerLobby';
import { StoryLobby } from './components/StoryLobby';
import { StoryActiveView } from './components/StoryActiveView';
import { isStorySnapshotNewer, LocalStoryEngine } from './logic/engine';
import {
  storyPublisher,
  storytellerMailboxService,
  type StorytellerSyncMessage,
} from './logic/mailboxService';
import { useMultiChannelSync } from '../../modules/sync';
import { JoinLinkNotice, parseGameUrlParams } from '../../modules/sharing';
import { StoryRoomGame } from './components/StoryRoomGame';
import type { StoryEntry, StoryGameRecord, StoryGameSnapshot, StoryTurnOptions } from './types';
import { useStoryJoinLink } from './hooks/useStoryJoinLink';
import { GameHelp } from '../../components/common/GameHelp';
import { useStorySeats } from './hooks/useStorySeats';
import { notifyAfterOwnTurn, notifyIncomingTurn, storyTurnPushes } from './logic/storyTurnNotify';

const StorytellerLocalGame: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const notify = useNotify();
  usePageTitle(t('games.storyteller.title'));

  const [activeGameId, setActiveGameId] = useState<string | null>(null);
  const [game, setGame] = useState<StoryGameRecord | null>(null);
  const [entries, setEntries] = useState<StoryEntry[]>([]);
  const [gameLoading, setGameLoading] = useState<boolean>(false);
  const [readerOpen, setReaderOpen] = useState(false);

  const {
    lobbyPlayers,
    modifiers,
    activeGames,
    addPlayer,
    removePlayer,
    renamePlayer,
    updateModifier,
    createGame,
    deleteGame,
    loadActiveGames,
  } = useStorytellerLobby();

  const isGameActive = Boolean(activeGameId || game);
  useWakeLock(isGameActive);
  useScreenFocus(game?.id);

  const showSnapshot = useCallback((newGame: StoryGameRecord, newEntries: StoryEntry[]) => {
    setGame(newGame);
    setEntries(newEntries);
    setActiveGameId(newGame.id);
  }, []);

  // Shared player links: import the story and take the player's seat here
  const { joinStatus, dropFailedLink } = useStoryJoinLink(async (joinedGame, joinedEntries) => {
    showSnapshot(joinedGame, joinedEntries);
    await loadActiveGames();
  });

  const handleBack = useCallback(() => {
    setActiveGameId(null);
    setGame(null);
    setEntries([]);
    loadActiveGames();
    navigate('/games/storyteller');
  }, [loadActiveGames, navigate]);

  // Realtime BroadcastChannel & MQTT sync
  const { publish } = useMultiChannelSync<StorytellerSyncMessage>({
    channelId: activeGameId,
    broadcastPrefix: 'storyteller_channel',
    mailbox: storytellerMailboxService,
    onMessage: async (msg, source) => {
      if (!msg || typeof msg !== 'object') return;

      const importState = async (snapshot: StoryGameSnapshot) => {
        const res = await LocalStoryEngine.importSnapshot(snapshot);
        if (source === 'mqtt') {
          storyPublisher.received(res.game.id);
          if (res.ahead) storyPublisher.request(res.game.id); // repairs what the broker keeps
        }
        // Also when it was stored already: it may have come while no screen heard it (#2313).
        const isShown = game?.id === res.game.id;
        const updated = res.updated || (isShown && isStorySnapshotNewer(res, game, entries));
        if (updated) {
          setGame(res.game);
          setEntries(res.entries);
        }
        return { ...res, updated };
      };

      if (msg.type === 'STORY_SYNC' && msg.snapshot) {
        const res = await importState(msg.snapshot);
        if (res.updated) {
          noteJoined(res.joined);
          // Tell the next writer if they play on this device and the app is in the background
          if (source === 'mqtt') notifyIncomingTurn(res.game, res.entries).catch(() => {});
        }
      } else if (msg.type === 'STORY_FINISH') {
        if (msg.snapshot) await importState(msg.snapshot);
        setReaderOpen(true);
      }
    },
  });

  useEffect(() => {
    if (!activeGameId) return;
    const ends = [storyPublisher.watch(activeGameId), storyTurnPushes.watch(activeGameId)];
    return () => ends.forEach((end) => end());
  }, [activeGameId]);

  /** A new story or turn: published at once over BroadcastChannel & MQTT Mailbox. */
  const broadcastSnapshot = useCallback(
    (newGame: StoryGameRecord, newEntries: StoryEntry[]) => {
      showSnapshot(newGame, newEntries);
      publish({ type: 'STORY_SYNC', snapshot: { game: newGame, entries: newEntries } }, newGame.id);
    },
    [publish, showSnapshot],
  );

  /** Seats and names: published once this device knows the current story (#1381). */
  const shareSnapshot = useCallback(
    (newGame: StoryGameRecord, newEntries: StoryEntry[]) => {
      showSnapshot(newGame, newEntries);
      storyPublisher.request(newGame.id);
    },
    [showSnapshot],
  );

  const { noteJoined, isCurrentTurnLocal, claimPlayer, toggleCurrentTurn } = useStorySeats(
    game,
    shareSnapshot,
  );

  const handleStartGame = async (options: {
    name?: string;
    language: string;
    modifiers: typeof modifiers;
  }) => {
    setGameLoading(true);
    try {
      const record = await createGame(options);
      dropFailedLink();
      broadcastSnapshot(record, []);
    } catch (err) {
      console.error('Failed to start the story', err);
      notify(t('storyteller.startFailed'), 'error');
    } finally {
      setGameLoading(false);
    }
  };

  const handleResumeGame = async (id: string) => {
    setGameLoading(true);
    try {
      const snap = await LocalStoryEngine.getGameSnapshot(id);
      // Not published: this copy may be older than what the broker keeps (#1381).
      dropFailedLink();
      showSnapshot(snap.game, snap.entries);
    } finally {
      setGameLoading(false);
    }
  };

  const handleSubmitTurn = async (text: string, options?: StoryTurnOptions) => {
    if (!game) return;
    setGameLoading(true);
    try {
      const snap = await LocalStoryEngine.submitTurn(game.id, { text, ...options });
      notifyAfterOwnTurn(snap).catch(() => {});
      broadcastSnapshot(snap.game, snap.entries);
    } finally {
      setGameLoading(false);
    }
  };

  const handleFinishStory = async () => {
    if (!game) return;
    setGameLoading(true);
    try {
      const snap = await LocalStoryEngine.finishStory(game.id);
      notifyAfterOwnTurn(snap).catch(() => {});
      broadcastSnapshot(snap.game, snap.entries);

      publish({ type: 'STORY_FINISH', snapshot: snap }, game.id);

      setReaderOpen(true);
    } finally {
      setGameLoading(false);
    }
  };

  if (!game) {
    return (
      <SetupLayout>
        <GameHelp i18nKey="games.storyteller.help" />
        <JoinLinkNotice status={joinStatus} failedText={t('storyteller.joinFailed')} />
        <StoryLobby
          players={lobbyPlayers}
          modifiers={modifiers}
          activeGames={activeGames}
          onAddPlayer={addPlayer}
          onRemovePlayer={removePlayer}
          onRenamePlayer={renamePlayer}
          onUpdateModifier={updateModifier}
          onStartGame={handleStartGame}
          onResumeGame={handleResumeGame}
          onDeleteGame={deleteGame}
        />
      </SetupLayout>
    );
  }

  return (
    <>
      {game.players.some((p) => p.isRemote) && <NotificationChoiceDialog />}
      <StoryActiveView
        game={game}
        entries={entries}
        gameLoading={gameLoading}
        readerOpen={readerOpen}
        setReaderOpen={setReaderOpen}
        isCurrentTurnLocal={isCurrentTurnLocal}
        claimPlayer={claimPlayer}
        toggleCurrentTurn={toggleCurrentTurn}
        onExit={handleBack}
        onSubmitTurn={handleSubmitTurn}
        onFinishStory={handleFinishStory}
        shareSnapshot={shareSnapshot}
      />
    </>
  );
};

/** `?room=<CODE>` writes live in the party room; without it the per-player "Play over days" flow runs. */
export const StorytellerGame: React.FC = () => {
  const { i18n } = useTranslation();
  const room = parseGameUrlParams().get('room')?.toUpperCase().trim();
  if (!room) return <StorytellerLocalGame />;
  return <StoryRoomGame roomId={room} language={i18n.language.startsWith('de') ? 'de' : 'en'} />;
};
