import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import type { LyricsOffers, PullRequest } from '../../../../lib/companion/libraryShareApi';
import { aiSyncedOnly, lyricsRequest } from '../../../../lib/companion/lyricsOfferLogic';

interface LyricsOfferSummaryProps {
  state: LyricsOffers | null;
  disabled: boolean;
  onStart: (requests: PullRequest[]) => void;
}

/** Above the list: how the comparison stands, and one action for all AI-synced lyrics. */
export const LyricsOfferSummary: React.FC<LyricsOfferSummaryProps> = ({
  state,
  disabled,
  onStart,
}) => {
  const { t } = useTranslation();
  if (!state || (!state.checking && state.offers.length === 0 && state.failed === 0)) return null;
  const synced = aiSyncedOnly(state.offers);
  return (
    <Box sx={{ mb: 2 }}>
      {state.checking && (
        <Typography variant="body2" color="text.secondary" role="status">
          {t('server.library_share.lyrics.checking', {
            checked: state.checked,
            total: state.total,
          })}
        </Typography>
      )}
      {state.failed > 0 && (
        <Typography variant="body2" color="warning.main">
          {t('server.library_share.lyrics.failed', { count: state.failed })}
        </Typography>
      )}
      {state.offers.length > 0 && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
          {t('server.library_share.lyrics.hint')}
        </Typography>
      )}
      {synced.length > 0 && (
        <Button
          variant="outlined"
          disabled={disabled}
          onClick={() => onStart(synced.map(lyricsRequest))}
        >
          {t('server.library_share.lyrics.take_all', { count: synced.length })}
        </Button>
      )}
    </Box>
  );
};
