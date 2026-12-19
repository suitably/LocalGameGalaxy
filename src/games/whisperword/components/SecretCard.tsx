/**
 * "Pass the device to …" card that shows its private content only after a tap [ID: GAME-WHISPERWORD-SECRET-CARD]
 */
import React, { useState } from 'react';
import { Button, Paper, Stack, Typography } from '@mui/material';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import { useTranslation } from 'react-i18next';

interface SecretCardProps {
  playerName: string;
  /** Shown under the name while the card is still closed. */
  hint?: string;
  children: React.ReactNode;
}

export const SecretCard: React.FC<SecretCardProps> = ({ playerName, hint, children }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);

  return (
    <Paper variant="outlined" sx={{ maxWidth: 'sm', mx: 'auto', p: 4, borderRadius: 3 }}>
      <Stack spacing={3} alignItems="center" textAlign="center">
        {open ? (
          children
        ) : (
          <>
            <Typography variant="h5">
              {t('games.whisperword.pass_to', { name: playerName })}
            </Typography>
            {hint && <Typography color="text.secondary">{hint}</Typography>}
            <Button
              variant="contained"
              size="large"
              startIcon={<VisibilityIcon />}
              onClick={() => setOpen(true)}
            >
              {t('games.whisperword.show')}
            </Button>
          </>
        )}
      </Stack>
    </Paper>
  );
};
