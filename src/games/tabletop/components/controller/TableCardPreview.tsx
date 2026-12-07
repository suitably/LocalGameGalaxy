/**
 * The card on top of the main play pile, as a phone shows it [ID: COMP-TABLETOP-TABLE-CARD-PREVIEW]
 *
 * #926: an image card used to show its image URL as text; it now shows the card face, like the
 * hand does (`PlayingCardFace`, the device's cached asset copy).
 */
import React from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { CardWidget } from '../../logic/types';
import { PlayingCardFace } from '../widgets/PlayingCardFace';

export const TableCardPreview: React.FC<{ card: CardWidget }> = ({ card }) => {
  const { t } = useTranslation();
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, mb: 2 }}>
      <Typography variant="caption" color="text.secondary" textTransform="uppercase">
        {t('games.tabletop.current_table_card')}
      </Typography>
      <Box
        sx={{
          width: 120,
          height: 180,
          borderRadius: 2,
          overflow: 'hidden',
          border: '2px solid',
          borderColor: 'primary.main',
          bgcolor: 'background.paper',
        }}
      >
        <PlayingCardFace
          frontContent={card.frontContent}
          backContent={card.backContent}
          isFaceUp={card.faceUp !== false}
          label={card.label}
          width={120}
          height={180}
        />
      </Box>
    </Box>
  );
};
