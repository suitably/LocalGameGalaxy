/**
 * SudokuGame.tsx - Main Sudoku Game View & Screen Coordinator
 */

import React, { useState } from 'react';
import {
  Box,
  Typography,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Stack,
} from '@mui/material';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import { useTranslation } from 'react-i18next';
import { useBoardLayout } from '../../hooks/useBreakpoint';
import { useWakeLock } from '../../hooks/useWakeLock';
import { usePageTitle } from '../../context/titleContextCore';
import { GameLayout } from '../../components/Layout/GameLayout';
import { useSudoku } from './hooks/useSudoku';
import { SudokuHeader } from './components/SudokuHeader';
import { SudokuGrid } from './components/SudokuGrid';
import { SudokuNumpad } from './components/SudokuNumpad';
import { SudokuVictoryModal } from './components/SudokuVictoryModal';
import { ConfirmDialog } from '../../components/common/ConfirmDialog';
import { useSudokuHeaderActions } from './hooks/useSudokuHeaderActions';
import { hasSudokuProgress } from './logic/progress';
import type { SudokuDifficulty } from './logic/types';

export const SudokuGame: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('games.sudoku.title'));

  const layout = useBoardLayout();
  const landscape = layout !== 'stacked';
  const [helpOpen, setHelpOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [pendingDifficulty, setPendingDifficulty] = useState<SudokuDifficulty | null>(null);
  useSudokuHeaderActions({
    onOpenStats: () => setStatsOpen(true),
    onOpenHelp: () => setHelpOpen(true),
  });

  const {
    state,
    stats,
    remainingCounts,
    startNewGame,
    selectCell,
    inputNumber,
    eraseCell,
    undo,
    useHint,
    togglePencilMode,
    togglePause,
  } = useSudoku('medium');
  useWakeLock(!state.isPaused && !state.isCompleted && !state.isGameOver);

  // Closing the result leaves the finished board on screen; a new game brings a new grid.
  const [closedResult, setClosedResult] = useState<typeof state.grid | null>(null);
  const isOver = state.isCompleted || state.isGameOver;
  const resultClosed = closedResult === state.grid;

  // Switching difficulty starts a new board; ask first when that would discard progress.
  const handleChangeDifficulty = (diff: SudokuDifficulty) => {
    if (hasSudokuProgress(state)) setPendingDifficulty(diff);
    else startNewGame(diff);
  };

  const headerEl = (
    <SudokuHeader
      difficulty={state.difficulty}
      onChangeDifficulty={handleChangeDifficulty}
      mistakes={state.mistakes}
      maxMistakes={state.maxMistakes}
      timeElapsed={state.timeElapsed}
      isPaused={state.isPaused}
      onTogglePause={togglePause}
    />
  );
  const gridEl = (
    <SudokuGrid
      layout={layout}
      grid={state.grid}
      selectedCell={state.selectedCell}
      onSelectCell={selectCell}
      isPaused={state.isPaused}
    />
  );
  const numpadEl = resultClosed ? (
    <Button
      variant="contained"
      size="large"
      startIcon={<ReplayRoundedIcon />}
      onClick={() => startNewGame(state.difficulty)}
      sx={{ mt: 2 }}
    >
      {t('sudoku.new_game')}
    </Button>
  ) : (
    <SudokuNumpad
      onNumber={inputNumber}
      onErase={eraseCell}
      onUndo={undo}
      onHint={useHint}
      isPencilMode={state.isPencilMode}
      onTogglePencil={togglePencilMode}
      remainingCounts={remainingCounts}
      narrow={layout === 'beside'}
      disabled={state.isPaused || state.isCompleted || state.isGameOver}
    />
  );

  return (
    <GameLayout maxWidth={layout === 'beside' ? 'lg' : 'md'} disablePadding>
      <Box
        sx={{
          width: '100%',
          display: 'flex',
          flexDirection: landscape ? 'row' : 'column',
          alignItems: landscape ? 'flex-start' : 'center',
          justifyContent: landscape ? 'center' : undefined,
          gap: landscape ? 2 : 0,
          py: { xs: 1.5, sm: 2.5 },
          // Paper is too narrow for both: the controls go below a large board.
          '@media print': { flexDirection: 'column', alignItems: 'center' },
        }}
      >
        {landscape ? (
          <>
            {gridEl}
            <Box
              sx={{
                flex: '1 1 0',
                minWidth: 0,
                maxWidth: 360,
                '@media print': { flex: 'none', width: '100%' },
              }}
            >
              {headerEl}
              {numpadEl}
            </Box>
          </>
        ) : (
          <>
            {headerEl}
            {gridEl}
            {numpadEl}
          </>
        )}

        <ConfirmDialog
          open={pendingDifficulty !== null}
          title={t('sudoku.confirm_new.title')}
          message={t('sudoku.confirm_new.message', {
            difficulty: pendingDifficulty ? t(`sudoku.difficulty.${pendingDifficulty}`) : '',
          })}
          confirmText={t('sudoku.confirm_new.confirm')}
          confirmColor="error"
          onConfirm={() => {
            if (pendingDifficulty) startNewGame(pendingDifficulty);
            setPendingDifficulty(null);
          }}
          onCancel={() => setPendingDifficulty(null)}
        />

        {/* Victory / Game Over Modal */}
        <SudokuVictoryModal
          open={isOver && !resultClosed}
          onClose={() => setClosedResult(state.grid)}
          isWon={state.isCompleted}
          difficulty={state.difficulty}
          timeElapsed={state.timeElapsed}
          bestTime={stats.bestTime[state.difficulty]}
          mistakes={state.mistakes}
          hintsUsed={state.hintsUsed}
          onNewGame={() => startNewGame(state.difficulty)}
        />

        {/* Stats Modal */}
        <Dialog open={statsOpen} onClose={() => setStatsOpen(false)} maxWidth="xs" fullWidth>
          <DialogTitle sx={{ fontWeight: 800 }}>{t('sudoku.stats.title')}</DialogTitle>
          <DialogContent>
            <Stack spacing={1.5} sx={{ my: 1 }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography variant="body2">{t('sudoku.stats.played')}:</Typography>
                <Typography variant="body2" sx={{ fontWeight: 800 }}>
                  {stats.played}
                </Typography>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography variant="body2">{t('sudoku.stats.completed')}:</Typography>
                <Typography variant="body2" sx={{ fontWeight: 800, color: 'success.main' }}>
                  {stats.completed}
                </Typography>
              </Box>

              <Typography variant="subtitle2" sx={{ fontWeight: 700, mt: 2 }}>
                {t('sudoku.stats.best_times')}
              </Typography>
              {(['easy', 'medium', 'hard', 'expert'] as const).map((diff) => (
                <Box key={diff} sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography variant="body2" color="text.secondary">
                    {t(`sudoku.difficulty.${diff}`)}:
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 700, fontFamily: 'monospace' }}>
                    {stats.bestTime[diff] !== null
                      ? `${Math.floor(stats.bestTime[diff]! / 60)}m ${stats.bestTime[diff]! % 60}s`
                      : '-'}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setStatsOpen(false)}>{t('common.close')}</Button>
          </DialogActions>
        </Dialog>

        {/* Help Dialog */}
        <Dialog open={helpOpen} onClose={() => setHelpOpen(false)} maxWidth="xs">
          <DialogTitle sx={{ fontWeight: 800 }}>{t('common.how_to_play')}</DialogTitle>
          <DialogContent sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            <Typography variant="body2">{t('sudoku.help.p1')}</Typography>
            <Typography variant="body2">{t('sudoku.help.p2')}</Typography>
            <Typography variant="body2">{t('sudoku.help.p3')}</Typography>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setHelpOpen(false)}>{t('common.close')}</Button>
          </DialogActions>
        </Dialog>
      </Box>
    </GameLayout>
  );
};
