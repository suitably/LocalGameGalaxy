/**
 * SudokuGrid.tsx - 9x9 Interactive Grid with 3x3 Block Borders and Smart Highlighting
 */

import React, { useRef } from 'react';
import { alpha, Box, Typography, useTheme } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { SudokuCell, SudokuGridData } from '../logic/types';
import type { BoardLayout } from '../../../hooks/useBreakpoint';
import { onHover } from '../../../lib/hover';
import { transitionOf } from '../../../lib/motion';
import { FORCED_COLORS } from '../../../lib/themeForcedColors';

/** What a screen reader says about a cell, beyond its position. */
function cellLabelKey(cell: SudokuCell): string {
  if (cell.isError) return 'sudoku.cellWrong';
  if (cell.isInitial) return 'sudoku.cellGiven';
  if (cell.value > 0) return 'sudoku.cell';
  return cell.notes.length > 0 ? 'sudoku.cellNotes' : 'sudoku.cellEmpty';
}

interface SudokuGridProps {
  grid: SudokuGridData;
  selectedCell: { row: number; col: number } | null;
  onSelectCell: (row: number, col: number) => void;
  isPaused?: boolean;
  layout?: BoardLayout;
}

/**
 * The height left by the header and the paddings, or by the controls too when they are stacked.
 * `beside` keeps 320px (and the gap) for the controls; `stacked` scrolls rather than shrink further.
 */
const BOARD_WIDTH = {
  sideways: 'min(100%, calc(100dvh - 96px))',
  beside: 'min(720px, calc(100% - 336px), calc(100dvh - 104px))',
  stacked: { xs: 'min(100%, 360px)', sm: 'min(100%, clamp(320px, calc(100dvh - 440px), 720px))' },
} satisfies Record<BoardLayout, unknown>;

const SudokuGridView: React.FC<SudokuGridProps> = ({
  grid,
  selectedCell,
  onSelectCell,
  isPaused = false,
  layout = 'stacked',
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const { palette } = theme;
  const gridRef = useRef<HTMLDivElement>(null);
  const tabStop = selectedCell ?? { row: 0, col: 0 };

  const handleCellKeyDown = (e: React.KeyboardEvent, row: number, col: number) => {
    const delta: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    const nr = Math.min(8, Math.max(0, row + d[0]));
    const nc = Math.min(8, Math.max(0, col + d[1]));
    onSelectCell(nr, nc);
    gridRef.current?.querySelector<HTMLElement>(`[data-cell="${nr}-${nc}"]`)?.focus();
  };

  const selectedValue = selectedCell ? grid[selectedCell.row][selectedCell.col].value : 0;

  return (
    <Box
      ref={gridRef}
      role="grid"
      aria-rowcount={9}
      aria-colcount={9}
      sx={{
        containerType: 'inline-size',
        display: 'grid',
        gridTemplateColumns: 'repeat(9, 1fr)',
        gap: '1px',
        width: BOARD_WIDTH[layout],
        '@media print': { width: 'min(100%, 600px)' },
        flexShrink: 0,
        aspectRatio: '1 / 1',
        bgcolor: 'background.paper',
        border: (theme) => `3px solid ${theme.palette.secondary.main}`,
        borderRadius: 2,
        overflow: 'hidden',
        userSelect: 'none',
        position: 'relative',
      }}
    >
      {isPaused && (
        <Box
          sx={{
            position: 'absolute',
            inset: 0,
            bgcolor: (theme) => alpha(theme.palette.background.default, 0.95),
            zIndex: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Typography variant="h5" sx={{ fontWeight: 800, color: 'secondary.main' }}>
            {t('sudoku.paused')}
          </Typography>
        </Box>
      )}

      {grid.map((row, rIdx) => (
        // `contents`: the rows are there for screen readers, the CSS grid sees only the cells.
        <Box key={rIdx} role="row" aria-rowindex={rIdx + 1} sx={{ display: 'contents' }}>
          {row.map((cell, cIdx) => {
            const isSelected = selectedCell?.row === rIdx && selectedCell?.col === cIdx;
            const isSameRow = selectedCell?.row === rIdx;
            const isSameCol = selectedCell?.col === cIdx;
            const isSameBlock =
              selectedCell &&
              Math.floor(selectedCell.row / 3) === Math.floor(rIdx / 3) &&
              Math.floor(selectedCell.col / 3) === Math.floor(cIdx / 3);

            const isSameNumber = selectedValue > 0 && cell.value === selectedValue;
            const isRelated = isSameRow || isSameCol || isSameBlock;

            // 3x3 block borders
            const blockBorder = `2px solid ${palette.text.disabled}`;
            const borderRight = cIdx % 3 === 2 && cIdx !== 8 ? blockBorder : undefined;
            const borderBottom = rIdx % 3 === 2 && rIdx !== 8 ? blockBorder : undefined;

            let cellBg = palette.background.paper;
            if (cell.isError) {
              cellBg = alpha(palette.error.main, 0.35);
            } else if (isSelected) {
              cellBg = palette.secondary.main;
            } else if (isSameNumber) {
              cellBg = alpha(palette.secondary.main, 0.3);
            } else if (isRelated) {
              cellBg = palette.action.hover;
            }

            return (
              <Box
                key={`${rIdx}-${cIdx}`}
                role="gridcell"
                data-cell={`${rIdx}-${cIdx}`}
                aria-rowindex={rIdx + 1}
                aria-colindex={cIdx + 1}
                aria-selected={isSelected}
                aria-label={t(cellLabelKey(cell), {
                  row: rIdx + 1,
                  col: cIdx + 1,
                  value: cell.value,
                  notes: cell.notes.join(', '),
                })}
                aria-invalid={cell.isError || undefined}
                tabIndex={tabStop.row === rIdx && tabStop.col === cIdx ? 0 : -1}
                onClick={() => onSelectCell(rIdx, cIdx)}
                onFocus={() => {
                  if (!isSelected) onSelectCell(rIdx, cIdx);
                }}
                onKeyDown={(e) => handleCellKeyDown(e, rIdx, cIdx)}
                sx={{
                  outline: 'none',
                  '&:focus-visible': {
                    outline: (th) => `3px solid ${th.palette.primary.main}`,
                    outlineOffset: '-3px',
                    zIndex: 1,
                  },
                  [FORCED_COLORS]: {
                    '&[aria-selected="true"]': {
                      outline: '3px solid Highlight',
                      outlineOffset: '-3px',
                    },
                  },
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  bgcolor: cellBg,
                  borderRight,
                  borderBottom,
                  cursor: 'pointer',
                  transition: transitionOf(['background-color']),
                  ...onHover({
                    filter: 'brightness(1.2)',
                  }),
                }}
              >
                {cell.value > 0 ? (
                  <Typography
                    sx={{
                      fontSize: 'clamp(0.75rem, 5.6cqw, 2.5rem)',
                      lineHeight: 1,
                      fontWeight: cell.isInitial ? 800 : 600,
                      // Colour alone does not tell a wrong digit.
                      textDecoration: cell.isError ? 'underline wavy' : undefined,
                      color: cell.isError
                        ? 'error.main'
                        : isSelected
                          ? 'secondary.contrastText'
                          : cell.isInitial
                            ? 'text.primary'
                            : 'secondary.main',
                    }}
                  >
                    {cell.value}
                  </Typography>
                ) : cell.notes.length > 0 ? (
                  <Box
                    sx={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(3, 1fr)',
                      gridTemplateRows: 'repeat(3, 1fr)',
                      width: '100%',
                      height: '100%',
                      p: 0.3,
                    }}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((noteNum) => (
                      <Typography
                        key={noteNum}
                        sx={{
                          fontSize: 'clamp(0.4rem, 2.3cqw, 1rem)',
                          lineHeight: 1,
                          fontWeight: 700,
                          textAlign: 'center',
                          color: isSelected ? 'secondary.contrastText' : 'text.secondary',
                          visibility: cell.notes.includes(noteNum) ? 'visible' : 'hidden',
                        }}
                      >
                        {noteNum}
                      </Typography>
                    ))}
                  </Box>
                ) : null}
              </Box>
            );
          })}
        </Box>
      ))}
    </Box>
  );
};

/** Memoized: the timer re-renders the page every second. */
export const SudokuGrid = React.memo(SudokuGridView);
