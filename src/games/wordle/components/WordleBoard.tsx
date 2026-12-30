/**
 * WordleBoard.tsx - 6x5 Grid of Animated Letter Tiles
 */

import React from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { HiddenStatus } from '../../../components/feedback/HiddenStatus';
import type { EvaluatedLetter, LetterStatus } from '../logic/types';
import { statusLabelKey, tileStyle } from './tileStyles';
import { transitionOf } from '../../../lib/motion';

/** Regular layout: never taller than what is left of the viewport after header, toggle and keyboard. */
const fit = (px: number) => `min(${px}px, max(28px, calc((100dvh - 440px) / 6)))`;
const TILE = { xs: fit(52), sm: fit(60), md: fit(64) };
/** Side by side: as high as the window allows; 390px of its width stay for the keyboard and gaps. */
const COMPACT_TILE = 'max(28px, min(80px, calc((100dvh - 108px) / 6), calc((100vw - 390px) / 5)))';

interface WordleBoardProps {
  guesses: string[];
  evaluations: EvaluatedLetter[][];
  currentInput: string;
  isShaking?: boolean;
  /** Controls beside the board: tiles sized from the viewport height so all 6 rows fit. */
  compact?: boolean;
}

export const WordleBoard: React.FC<WordleBoardProps> = ({
  guesses,
  evaluations,
  currentInput,
  isShaking = false,
  compact = false,
}) => {
  const { t } = useTranslation();
  const rows = Array.from({ length: 6 });
  const rowName = (index: number) => t('wordle.row_label', { number: index + 1 });
  const last = guesses.length - 1;
  const lastResult = evaluations[last]
    ?.map((tile) => `${tile.char} ${t(statusLabelKey(tile.status))}`)
    .join(', ');

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        gap: compact ? 0.5 : 1,
        alignItems: 'center',
        justifyContent: 'center',
        my: compact ? 0 : 2,
      }}
    >
      <HiddenStatus>{lastResult && `${rowName(last)}: ${lastResult}`}</HiddenStatus>
      {rows.map((_, rowIndex) => {
        const isPastRow = rowIndex < guesses.length;
        const isCurrentRow = rowIndex === guesses.length;

        let rowChars: { char: string; status: LetterStatus }[] = [];

        if (isPastRow) {
          const evalRow = evaluations[rowIndex] || [];
          rowChars = evalRow.map((e) => ({ char: e.char, status: e.status }));
        } else if (isCurrentRow) {
          rowChars = Array.from({ length: 5 }, (_, i) => ({
            char: currentInput[i] || '',
            status: currentInput[i] ? 'tbd' : 'empty',
          }));
        } else {
          rowChars = Array.from({ length: 5 }, () => ({ char: '', status: 'empty' }));
        }

        return (
          <Box
            key={rowIndex}
            role="group"
            aria-label={rowName(rowIndex)}
            sx={{
              display: 'flex',
              gap: compact ? 0.5 : 1,
              animation: isCurrentRow && isShaking ? 'shake 0.5s ease-in-out' : undefined,
              '@keyframes shake': {
                '0%, 100%': { transform: 'translateX(0)' },
                '20%, 60%': { transform: 'translateX(-6px)' },
                '40%, 80%': { transform: 'translateX(6px)' },
              },
            }}
          >
            {rowChars.map((tile, colIndex) => {
              const style = tileStyle(tile.status);
              const isFilled = Boolean(tile.char);

              return (
                <Box
                  key={colIndex}
                  role="img"
                  aria-label={`${tile.char || '-'}: ${t(statusLabelKey(tile.status))}`}
                  sx={{
                    width: compact ? COMPACT_TILE : TILE,
                    height: compact ? COMPACT_TILE : TILE,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: compact
                      ? `max(1.4rem, calc(${COMPACT_TILE} * 0.4))`
                      : { xs: '1.6rem', sm: '1.85rem', md: '2rem' },
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    userSelect: 'none',
                    borderRadius: 2,
                    border: '2px solid',
                    ...style,
                    borderColor:
                      isFilled && tile.status === 'tbd' ? 'text.primary' : style.borderColor,
                    transform: isFilled && isCurrentRow ? 'scale(1.04)' : 'none',
                    transition: transitionOf([
                      'background-color',
                      'border-color',
                      'color',
                      'transform',
                    ]),
                  }}
                >
                  {tile.char}
                </Box>
              );
            })}
          </Box>
        );
      })}
    </Box>
  );
};
