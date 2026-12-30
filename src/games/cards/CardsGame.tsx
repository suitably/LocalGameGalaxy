import React, { useState } from 'react';

import { useTranslation } from 'react-i18next';
import { SetupLayout } from '../../components/Layout/SetupLayout';
import { GameLayout } from '../../components/Layout/GameLayout';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { GameHelp } from '../../components/common/GameHelp';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { usePageTitle } from '../../context/titleContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { getAllCardGames } from './logic/gamesCatalogue';
import { isSavedCardGame, type SavedCardGame } from './logic/savedCardGame';
import { CardsLobby } from './components/CardsLobby';
import { SchwimmenGameView } from './components/SchwimmenGameView';
import { OhHellGameView } from './components/OhHellGameView';
import { UniversalScoreView } from './components/UniversalScoreView';

const gameOf = (id: string) => getAllCardGames().find((g) => g.id === id);

/** The score sheet left open the last time, if its game still exists. */
function loadSession(): SavedCardGame | null {
  const saved = storage.getValidated(STORAGE_KEYS.CARDS_CURRENT_GAME, isSavedCardGame, null);
  return saved && gameOf(saved.gameId) ? saved : null;
}

/**
 * Setup, then one of three trackers. An open sheet is saved after every change and opens again
 * after a reload or a way back to the hub; only "New game" returns to the setup (#1374).
 */
export const CardsGame: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.cards.title'));
  useWakeLock(true);

  const [session, setSession] = useState(loadSession);
  useScreenFocus(session?.gameId);
  const [lastGameId, setLastGameId] = useState<string>();
  const [confirmNewGame, setConfirmNewGame] = useState(false);

  const game = session && gameOf(session.gameId);
  const askNewGame = () => setConfirmNewGame(true);

  const startNewGame = () => {
    setConfirmNewGame(false);
    setLastGameId(session?.gameId);
    storage.remove(STORAGE_KEYS.CARDS_CURRENT_GAME);
    setSession(null);
  };

  return (
    <>
      {!session || !game ? (
        <SetupLayout>
          <GameHelp i18nKey="games.cards.help" />
          <CardsLobby
            initialGameId={lastGameId}
            onStartGame={(started, players) => setSession({ gameId: started.id, players })}
          />
        </SetupLayout>
      ) : (
        <GameLayout maxWidth="md">
          {game.trackerType === 'lives_elimination' ? (
            <SchwimmenGameView
              session={session}
              defaultLives={game.defaultLives || 3}
              onNewGame={askNewGame}
            />
          ) : game.trackerType === 'bids_and_tricks' ? (
            <OhHellGameView
              session={session}
              scoringRules={game.scoringRules}
              onNewGame={askNewGame}
            />
          ) : (
            <UniversalScoreView session={session} onNewGame={askNewGame} />
          )}
        </GameLayout>
      )}
      <ConfirmDialog
        open={confirmNewGame}
        title={t('games.cards.new_game_title')}
        message={t('games.cards.restart_message')}
        confirmText={t('games.cards.new_game')}
        confirmColor="error"
        onConfirm={startNewGame}
        onCancel={() => setConfirmNewGame(false)}
      />
    </>
  );
};
