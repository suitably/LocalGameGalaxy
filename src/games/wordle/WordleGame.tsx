/**
 * WordleGame.tsx - Main Wordle Game View & Screen Coordinator
 */

import React from 'react';
import { Alert, Box, Button, ButtonGroup } from '@mui/material';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from '../../context/titleContextCore';
import { useGameSettingsHost } from '../../context/GameSettingsContext';
import { GameLayout } from '../../components/Layout/GameLayout';
import { useWordleScreen } from './hooks/useWordleScreen';
import { WordleBoard } from './components/WordleBoard';
import { WordleKeyboard } from './components/WordleKeyboard';
import { WordleStatsModal } from './components/WordleStatsModal';
import { WordleDuelModal } from './components/WordleDuelModal';
import { WordleHistoryModal } from './components/WordleHistoryModal';
import { WordleHelpDialog } from './components/WordleHelpDialog';
import { WordleToast } from './components/WordleToast';
import { useBoardLayout } from '../../hooks/useBreakpoint';
import { useWakeLock } from '../../hooks/useWakeLock';
import { useWordleHeaderActions } from './hooks/useWordleHeaderActions';

export const WordleGame: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.wordle.title'));

  const {
    state,
    stats,
    keyStatuses,
    language,
    reloadDictionaryOnly,
    openDialog,
    open,
    close,
    addLetter,
    removeLetter,
    submitGuess,
    switchMode,
    startNewGame,
  } = useWordleScreen();

  useGameSettingsHost({ onClose: reloadDictionaryOnly });
  useWordleHeaderActions(open);

  const finished = state.status !== 'playing';
  useWakeLock(!finished);
  // Phone held sideways or low window: board left, controls and keyboard right, no page scroll.
  const sideBySide = useBoardLayout() !== 'stacked';

  const board = (
    <WordleBoard
      guesses={state.guesses}
      evaluations={state.evaluations}
      currentInput={state.currentInput}
      isShaking={state.invalidWordShake}
      compact={sideBySide}
    />
  );

  return (
    <GameLayout dense maxWidth={sideBySide ? 'md' : 'sm'} disablePadding>
      <Box
        sx={{
          width: '100%',
          display: 'flex',
          flexDirection: sideBySide ? 'row' : 'column',
          alignItems: 'center',
          justifyContent: sideBySide ? 'center' : undefined,
          gap: sideBySide ? 2 : 0,
          py: sideBySide ? 0.5 : { xs: 1.5, sm: 2.5 },
        }}
      >
        {sideBySide && board}
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            width: '100%',
            ...(sideBySide && { flex: 1, minWidth: 0, maxWidth: 500 }),
          }}
        >
          <ButtonGroup size="small" variant="outlined" sx={{ mb: 1.5 }}>
            <Button
              variant={state.mode === 'daily' ? 'contained' : 'outlined'}
              aria-pressed={state.mode === 'daily'}
              onClick={() => switchMode('daily')}
            >
              {t('wordle.mode.daily')}
            </Button>
            <Button
              variant={state.mode === 'practice' ? 'contained' : 'outlined'}
              aria-pressed={state.mode === 'practice'}
              onClick={() => switchMode('practice')}
            >
              {t('wordle.mode.practice')}
            </Button>
          </ButtonGroup>

          {state.mode === 'duel' && (
            <Alert severity="info" sx={{ width: '100%', mb: 1.5, py: 0.2 }}>
              {t('wordle.duel.active_banner')}
            </Alert>
          )}

          {state.message && <WordleToast message={state.message} status={state.status} />}

          {!sideBySide && board}

          {finished && state.mode !== 'daily' && (
            <Button
              variant="contained"
              startIcon={<ReplayRoundedIcon />}
              onClick={() => startNewGame('practice')}
              sx={{ mb: 1, fontWeight: 700 }}
            >
              {t('wordle.new_word')}
            </Button>
          )}

          <Box sx={{ mt: 'auto', width: '100%' }}>
            <WordleKeyboard
              onChar={addLetter}
              onDelete={removeLetter}
              onEnter={submitGuess}
              keyStatuses={keyStatuses}
              language={language}
              disabled={finished}
              compact={sideBySide}
            />
          </Box>
        </Box>

        <WordleStatsModal
          open={openDialog === 'stats'}
          onClose={close}
          stats={stats}
          gameStatus={state.status}
          targetWord={state.targetWord}
          evaluations={state.evaluations}
          mode={state.mode}
          dateKey={state.dateKey}
          onPlayAgain={state.mode !== 'daily' ? () => startNewGame('practice') : undefined}
        />
        <WordleDuelModal open={openDialog === 'duel'} onClose={close} />
        <WordleHistoryModal open={openDialog === 'history'} onClose={close} language={language} />
        <WordleHelpDialog open={openDialog === 'help'} onClose={close} />
      </Box>
    </GameLayout>
  );
};
