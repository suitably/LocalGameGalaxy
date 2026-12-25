import React from 'react';
import { Card, CardContent, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { InvitePlayersButton } from '../../../modules/party';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';

/** Setup header: play live in a party room, or ("Play over days") with the players below. */
export const PlayModeCard: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Card variant="outlined">
      <CardContent sx={{ p: SETUP_CARD_PADDING }}>
        <Stack spacing={1.5}>
          <Typography variant="h6">{t('guessart.liveTitle')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('guessart.liveDesc')}
          </Typography>
          <InvitePlayersButton game="guessart" />
          <Typography variant="body2" color="text.secondary">
            {t('guessart.overDaysDesc')}
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
};
