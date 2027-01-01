import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { LyricsOffer } from '../../../../lib/companion/libraryShareApi';
import { changedText } from '../../../../lib/companion/lyricsOfferLogic';

interface LyricsOfferDetailsProps {
  offer: LyricsOffer;
  name: string;
  disabled: boolean;
  onTake: () => void;
}

/** Below a song's row: what is known about both lyrics, and the choice to take theirs. */
export const LyricsOfferDetails: React.FC<LyricsOfferDetailsProps> = ({
  offer,
  name,
  disabled,
  onTake,
}) => {
  const { t, i18n } = useTranslation();
  const { theirs, ours } = offer;
  return (
    <Box
      component="li"
      sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap', pl: 4.5, pb: 1 }}
    >
      <Box sx={{ flex: '1 1 12rem', overflowWrap: 'anywhere' }}>
        {theirs.aiSync && (
          <Typography variant="body2">
            {t('server.library_share.lyrics.ai_theirs', { device: theirs.aiSync })}
          </Typography>
        )}
        {ours.aiSync && (
          <Typography variant="body2">
            {t('server.library_share.lyrics.ai_ours', { device: ours.aiSync })}
          </Typography>
        )}
        <Typography variant="caption" color="text.secondary">
          {t('server.library_share.lyrics.changed', {
            theirs: changedText(theirs.changedAt, i18n.language),
            ours: changedText(ours.changedAt, i18n.language),
          })}
        </Typography>
      </Box>
      <Button
        size="small"
        variant="outlined"
        onClick={onTake}
        disabled={disabled}
        aria-label={t('server.library_share.lyrics.take_label', { name })}
      >
        {t('server.library_share.lyrics.take')}
      </Button>
    </Box>
  );
};
