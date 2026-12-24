/**
 * First screen after a reload in the middle of a pass-the-phone round [ID: CMP-SAVED-ROUND-CARD]
 *
 * Neutral on purpose: whoever holds the phone now must not see a role, a word or whose turn it is.
 */
import React from 'react';
import { Button, Paper, Stack, Typography } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import { useTranslation } from 'react-i18next';

interface SavedRoundCardProps {
  onContinue: () => void;
  /** Gives the saved round up and goes to the setup. */
  onNewRound: () => void;
}

export const SavedRoundCard: React.FC<SavedRoundCardProps> = ({ onContinue, onNewRound }) => {
  const { t } = useTranslation();
  return (
    <Paper
      variant="outlined"
      sx={{ maxWidth: 'sm', mx: 'auto', p: 4, borderRadius: 3, textAlign: 'center' }}
    >
      <Stack spacing={2}>
        <Typography variant="h5">{t('common.savedRound.title')}</Typography>
        <Typography color="text.secondary">{t('common.savedRound.hint')}</Typography>
        <Button
          variant="contained"
          size="large"
          startIcon={<PlayArrowIcon />}
          onClick={onContinue}
          sx={{ minHeight: 48 }}
        >
          {t('common.savedRound.continue')}
        </Button>
        <Button color="inherit" onClick={onNewRound} sx={{ minHeight: 48 }}>
          {t('common.savedRound.new')}
        </Button>
      </Stack>
    </Paper>
  );
};
