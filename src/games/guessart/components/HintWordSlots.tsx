import React from 'react';
import { Box } from '@mui/material';
import { transitionOf } from '../../../lib/motion';
import { clickableProps } from '../../../lib/a11y';
import { fillSlots } from '../logic/hintLetters';

interface HintWordSlotsProps {
  /** `GuessArtRound.wordMask`: one entry per slot, a space for a gap. */
  mask: string[];
  guess: string;
  /** Tapping a filled slot removes the character at this position of the guess. */
  onRemoveLetter: (index: number) => void;
}

export const HintWordSlots: React.FC<HintWordSlotsProps> = ({ mask, guess, onRemoveLetter }) => {
  return (
    <Box
      sx={{
        display: 'flex',
        gap: 1,
        justifyContent: 'center',
        flexWrap: 'wrap',
        cursor: 'pointer',
        py: 1,
      }}
    >
      {fillSlots(mask, guess).map((slot, index) => {
        if (slot === 'gap') {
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
            {...clickableProps(() => slot && onRemoveLetter(slot.index))}
            sx={{
              width: 38,
              height: 48,
              borderRadius: 2,
              border: '2px solid',
              borderColor: slot ? 'primary.main' : 'divider',
              bgcolor: slot ? 'primary.main' : 'background.paper',
              color: slot ? 'primary.contrastText' : 'text.primary',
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
              boxShadow: slot ? 2 : 0,
            }}
          >
            {slot?.letter ?? '_'}
          </Box>
        );
      })}
    </Box>
  );
};
