/**
 * Whisperword (Flüsterwort): word guessing with hidden roles on one device [ID: GAME-WHISPERWORD]
 */
import React, { useEffect, useState } from 'react';
import { Box } from '@mui/material';
import { howToPlayItem } from '../../components/common/howToPlayItem';
import { useTranslation } from 'react-i18next';
import { useScreenFocus } from '../../components/Layout/useScreenFocus';
import { usePageTitle } from '../../context/titleContextCore';
import { useHeaderLayout } from '../../context/headerLayoutContextCore';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useLobbyPlayers } from '../../modules/player-management';
import { defaultPlayerNames } from '../../lib/defaultPlayerName';
import { STORAGE_KEYS } from '../../lib/storage';
import { GameLayout } from '../../components/Layout/GameLayout';
import { SetupLayout } from '../../components/Layout/SetupLayout';
import { SavedRoundCard } from '../../components/games/SavedRoundCard';
import { AccuseView } from './components/AccuseView';
import { GameHelpDialog } from '../../components/common/GameHelp';
import { QuestionView } from './components/QuestionView';
import { ResultView } from './components/ResultView';
import { RevealView } from './components/RevealView';
import { SetupView } from './components/SetupView';
import { WordPickView } from './components/WordPickView';
import { useWhisperwordState } from './hooks/useWhisperwordState';
import { MAX_PLAYERS, MIN_PLAYERS, revealOrder } from './logic/whisperword';

export const WhisperwordGame: React.FC = () => {
  const { t, i18n } = useTranslation();
  usePageTitle(t('games.whisperword.title'));

  const { players, addPlayer, removePlayer, renamePlayer } = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.WHISPERWORD_SETUP_PLAYERS,
    defaultPlayers: defaultPlayerNames(MIN_PLAYERS),
    minPlayers: MIN_PLAYERS,
    maxPlayers: MAX_PLAYERS,
  });
  const game = useWhisperwordState(players, i18n.language);
  const { state } = game;
  useWakeLock(state.phase !== 'lobby');
  const step = state.phase === 'reveal' ? state.index : 0;
  useScreenFocus(game.isWaiting ? 'saved' : `${state.phase}-${step}`);

  const [infoOpen, setInfoOpen] = useState(false);
  const { setMenuItems } = useHeaderLayout();
  useEffect(() => {
    setMenuItems([howToPlayItem(t, () => setInfoOpen(true), { showAlways: true })]);
    return () => setMenuItems([]);
  }, [t, setMenuItems]);

  const archivistName =
    state.phase === 'lobby' ? '' : (state.players.find((p) => p.role === 'archivist')?.name ?? '');

  const renderPhase = () => {
    if (game.isWaiting) {
      return <SavedRoundCard onContinue={game.continueRound} onNewRound={game.reset} />;
    }
    switch (state.phase) {
      case 'lobby':
        return (
          <SetupView
            players={players}
            settings={game.settings}
            onAddPlayer={addPlayer}
            onRemovePlayer={removePlayer}
            onRenamePlayer={renamePlayer}
            onChange={game.changeSettings}
            onStart={game.start}
          />
        );
      case 'pick':
        return (
          <WordPickView
            archivistName={archivistName}
            options={state.options}
            onPick={game.pickWord}
          />
        );
      case 'reveal': {
        const player = revealOrder(state.players)[state.index];
        return (
          <RevealView key={player.id} player={player} word={state.word} onDone={game.nextReveal} />
        );
      }
      case 'questions':
        return (
          <QuestionView
            archivistName={archivistName}
            word={state.word}
            timerSeconds={state.settings.timerSeconds}
            clock={state.clock}
            onClock={game.saveClock}
            answers={state.answers}
            onAnswer={game.answer}
            onSolved={game.solved}
            onTimeUp={game.timeUp}
          />
        );
      case 'accuse':
        return <AccuseView players={state.players} end={state.end} onAccuse={game.accuse} />;
      case 'result':
        return (
          <ResultView
            players={state.players}
            word={state.word}
            winner={state.winner}
            accusedId={state.accusedId}
            onPlayAgain={game.reset}
          />
        );
    }
  };

  return (
    <>
      {state.phase === 'lobby' && !game.isWaiting ? (
        <SetupLayout>{renderPhase()}</SetupLayout>
      ) : (
        <GameLayout maxWidth="sm">
          <Box sx={{ py: 2 }}>{renderPhase()}</Box>
        </GameLayout>
      )}
      <GameHelpDialog
        i18nKey="games.whisperword.info"
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
      />
    </>
  );
};
