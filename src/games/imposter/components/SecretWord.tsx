/**
 * What the open card says: the word, or "imposter" with the hint [ID: COMP-IMPOSTER-SECRET-WORD]
 *
 * Both roles get the same lines, sizes and colours: the phone is held up in a circle, and anything
 * that differs at a glance gives the imposter away (#1286).
 */
import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

/** Two lines are always reserved, so a hint that wraps does not make the card taller. */
const CLUE_SX = {
  minHeight: '2.5em',
  display: 'grid',
  placeContent: 'center',
  overflowWrap: 'anywhere',
} as const;

export const SecretWord: React.FC<{
  imposter: boolean;
  /** The word, or the hint for an imposter. */
  clue: string;
}> = ({ imposter, clue }) => {
  const { t } = useTranslation();
  return (
    <Box>
      <Typography variant="h6">
        {imposter
          ? t('games.imposter.handover.you_are_imposter')
          : t('games.imposter.handover.your_word')}
      </Typography>
      <Typography variant="h4" component="p" sx={CLUE_SX}>
        {imposter ? t('games.imposter.handover.imposter_hint', { hint: clue }) : clue}
      </Typography>
    </Box>
  );
};
