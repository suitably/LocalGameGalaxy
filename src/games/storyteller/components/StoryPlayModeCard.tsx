import React from 'react';
import { Card, CardContent, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { InvitePlayersButton } from '../../../modules/party';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';

/** Lobby header: write live in a party room, or ("Play over days") with the players below. */
export const StoryPlayModeCard: React.FC = () => {
  const { t } = useTranslation();
  return (
    <Card variant="outlined">
      <CardContent sx={{ p: SETUP_CARD_PADDING }}>
        <Stack spacing={1.5}>
          <Typography variant="h6">{t('storyteller.liveTitle')}</Typography>
          <Typography variant="body2" color="text.secondary">
            {t('storyteller.liveDesc')}
          </Typography>
          <InvitePlayersButton game="storyteller" />
          <Typography variant="body2" color="text.secondary">
            {t('storyteller.overDaysDesc')}
          </Typography>
        </Stack>
      </CardContent>
    </Card>
  );
};
