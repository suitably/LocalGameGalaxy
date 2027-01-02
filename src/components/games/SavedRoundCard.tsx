/**
 * First screen after a reload in the middle of a pass-the-phone round [ID: CMP-SAVED-ROUND-CARD]
 *
 * Neutral on purpose: whoever holds the phone now must not see a role, a word or whose turn it is.
 * A game without secrets brings its own texts and shows the score as `children`.
 */
import React from 'react';
import { Button, Paper, Stack, Typography } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import { useTranslation } from 'react-i18next';

interface SavedRoundCardProps {
  title?: string;
  hint?: string;
  newLabel?: string;
  children?: React.ReactNode;
  onContinue: () => void;
  /** Gives the saved round up and goes to the setup. */
  onNewRound: () => void;
}

export const SavedRoundCard: React.FC<SavedRoundCardProps> = ({
  title,
  hint,
  newLabel,
  children,
  onContinue,
  onNewRound,
}) => {
  const { t } = useTranslation();
  const ownHint = title === undefined ? t('common.savedRound.hint') : hint;
  return (
    <Paper
      variant="outlined"
      sx={{ maxWidth: 'sm', mx: 'auto', p: 4, borderRadius: 3, textAlign: 'center' }}
    >
      <Stack spacing={2}>
        <Typography variant="h5">{title ?? t('common.savedRound.title')}</Typography>
        {ownHint && <Typography color="text.secondary">{ownHint}</Typography>}
        {children}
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
          {newLabel ?? t('common.savedRound.new')}
        </Button>
      </Stack>
    </Paper>
  );
};
