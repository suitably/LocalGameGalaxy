import React from 'react';
import { Box } from '@mui/material';
import { transitionOf } from '../../../lib/motion';
import { clickableProps } from '../../../lib/a11y';

interface HintWordSlotsProps {
  slotCount: number;
  guess: string;
  wordMask?: string[];
  onSlotClick?: (index: number) => void;
  interactive?: boolean;
}

export const HintWordSlots: React.FC<HintWordSlotsProps> = ({
  slotCount,
  guess,
  wordMask,
  onSlotClick,
  interactive = true,
}) => {
  const guessChars = React.useMemo(() => {
    const chars: string[] = [];
    for (const ch of guess) {
      if (ch === 'ß' || ch === 'ẞ') {
        chars.push('S', 'S');
      } else {
        chars.push(ch.toUpperCase());
      }
    }
    return chars;
  }, [guess]);

  const renderSlot = (index: number) => {
    const char = guessChars[index] ?? '';
    if (char && char.trim() !== '') {
      return char;
    }
    if (Array.isArray(wordMask) && wordMask[index] != null) {
      return wordMask[index] === ' ' ? '·' : '_';
    }
    return '_';
  };

  return (
    <Box
      sx={{
        display: 'flex',
        gap: 1,
        justifyContent: 'center',
        flexWrap: 'wrap',
        cursor: interactive ? 'pointer' : 'default',
        py: 1,
      }}
    >
      {Array.from({ length: slotCount }).map((_, index) => {
        const isSpace = wordMask && wordMask[index] === ' ';
        if (isSpace) {
          return (
            <Box
              key={`space-${index}`}
              sx={{
                width: 20,
                height: 48,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.25rem',
                color: 'text.secondary',
              }}
            >
              •
            </Box>
          );
        }

        return (
          <Box
            key={`slot-${index}`}
            {...(interactive ? clickableProps(() => onSlotClick?.(index)) : {})}
            sx={{
              width: 38,
              height: 48,
              borderRadius: 2,
              border: '2px solid',
              borderColor: guessChars[index] ? 'primary.main' : 'divider',
              bgcolor: guessChars[index] ? 'primary.main' : 'background.paper',
              color: guessChars[index] ? 'primary.contrastText' : 'text.primary',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '1.375rem',
              fontWeight: 700,
              userSelect: 'none',
              transition: transitionOf([
                'background-color',
                'border-color',
                'color',
                'box-shadow',
                'transform',
              ]),
              boxShadow: guessChars[index] ? 2 : 0,
            }}
          >
            {renderSlot(index)}
          </Box>
        );
      })}
    </Box>
  );
};
