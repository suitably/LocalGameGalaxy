/**
 * SudokuNumpad.tsx - Touch Number Pad and Action Toolbar
 */

import React, { useEffect } from 'react';
import { alpha, Box, Button, IconButton, Stack, Typography, Tooltip } from '@mui/material';
import UndoRoundedIcon from '@mui/icons-material/UndoRounded';
import BackspaceOutlinedIcon from '@mui/icons-material/BackspaceRounded';
import EditRoundedIcon from '@mui/icons-material/EditRounded';
import LightbulbOutlinedIcon from '@mui/icons-material/LightbulbRounded';
import { useTranslation } from 'react-i18next';
import { onHover } from '../../../lib/hover';
import { isGameKey, isPageKey } from '../../../lib/keyboard';

interface SudokuNumpadProps {
  onNumber: (num: number) => void;
  onErase: () => void;
  onUndo: () => void;
  onHint: () => void;
  isPencilMode: boolean;
  onTogglePencil: () => void;
  remainingCounts: Record<number, number>;
  disabled?: boolean;
  /** Two rows of digits at every width: the pad stands in a column beside the board. */
  narrow?: boolean;
}

const SudokuNumpadView: React.FC<SudokuNumpadProps> = ({
  onNumber,
  onErase,
  onUndo,
  onHint,
  isPencilMode,
  onTogglePencil,
  remainingCounts,
  disabled = false,
  narrow = false,
}) => {
  const { t } = useTranslation();

  // Physical keyboard support
  useEffect(() => {
    if (disabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isPageKey(e)) return;
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        onUndo();
        return;
      }
      if (!isGameKey(e)) return;

      const num = parseInt(e.key, 10);
      if (num >= 1 && num <= 9) {
        e.preventDefault();
        onNumber(num);
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault();
        onErase();
      } else if (e.key.toLowerCase() === 'n' || e.key.toLowerCase() === 'p') {
        e.preventDefault();
        onTogglePencil();
      } else if (e.key.toLowerCase() === 'h') {
        e.preventDefault();
        onHint();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onNumber, onErase, onTogglePencil, onUndo, onHint, disabled]);

  return (
    <Box sx={{ width: '100%', maxWidth: { xs: 360, sm: 440, md: 480 }, mx: 'auto', mt: 2 }}>
      {/* Action Toolbar */}
      <Stack direction="row" justifyContent="space-around" sx={{ mb: 1.5 }}>
        <Tooltip title={t('sudoku.actions.undo')}>
          <IconButton
            onClick={onUndo}
            disabled={disabled}
            sx={{ bgcolor: (theme) => alpha(theme.palette.text.primary, 0.08) }}
          >
            <UndoRoundedIcon />
          </IconButton>
        </Tooltip>

        <Tooltip title={t('sudoku.actions.erase')}>
          <IconButton
            onClick={onErase}
            disabled={disabled}
            sx={{ bgcolor: (theme) => alpha(theme.palette.text.primary, 0.08) }}
          >
            <BackspaceOutlinedIcon />
          </IconButton>
        </Tooltip>

        <Tooltip title={t('sudoku.actions.notes')}>
          <Button
            variant={isPencilMode ? 'contained' : 'outlined'}
            color={isPencilMode ? 'primary' : 'inherit'}
            startIcon={<EditRoundedIcon />}
            onClick={onTogglePencil}
            disabled={disabled}
            size="small"
            sx={{ borderRadius: 2, fontWeight: 700 }}
          >
            {isPencilMode ? t('sudoku.notes_on') : t('sudoku.notes_off')}
          </Button>
        </Tooltip>

        <Tooltip title={t('sudoku.actions.hint')}>
          <IconButton
            onClick={onHint}
            disabled={disabled}
            sx={{ bgcolor: (theme) => alpha(theme.palette.text.primary, 0.08) }}
          >
            <LightbulbOutlinedIcon color="warning" />
          </IconButton>
        </Tooltip>
      </Stack>

      {/* 1-9 Number Row / Grid */}
      <Box
        sx={{
          display: 'grid',
          gridTemplateColumns: { xs: 'repeat(5, 1fr)', sm: `repeat(${narrow ? 5 : 9}, 1fr)` },
          gap: { xs: 0.5, sm: 1 },
        }}
      >
        {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => {
          const remaining = remainingCounts[num] ?? 0;
          const isDone = remaining === 0;

          return (
            <Button
              key={num}
              data-digit={num}
              disabled={disabled || isDone}
              onClick={() => onNumber(num)}
              variant="contained"
              sx={{
                minWidth: 0,
                height: { xs: 56, sm: 54 },
                p: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                bgcolor: isDone ? 'background.default' : 'background.paper',
                color: isDone ? 'text.disabled' : 'primary.text',
                border: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.1)}`,
                borderRadius: 2,
                ...onHover({
                  bgcolor: 'primary.main',
                  color: 'primary.contrastText',
                }),
              }}
            >
              <Typography
                sx={{ fontSize: { xs: '1.2rem', sm: '1.4rem' }, fontWeight: 800, lineHeight: 1 }}
              >
                {num}
              </Typography>
              <Typography
                sx={{
                  fontSize: '0.75rem',
                  color: isDone ? 'text.disabled' : 'text.secondary',
                  lineHeight: 1,
                  mt: 0.3,
                }}
              >
                {remaining}
              </Typography>
            </Button>
          );
        })}
      </Box>
    </Box>
  );
};

/** Memoized: the timer re-renders the page every second. */
export const SudokuNumpad = React.memo(SudokuNumpadView);
