/**
 * Slim row back into the open party room, only while one is open [ID: COMP-HUB-OPEN-ROOM]
 */
import React from 'react';
import { Box, Button, Card, Typography } from '@mui/material';
import CelebrationRoundedIcon from '@mui/icons-material/CelebrationRounded';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import type { OpenPartyRoom } from '../party/hooks/useOpenPartyRoom';

export const HubOpenRoom: React.FC<{ room: OpenPartyRoom }> = ({ room }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <Card
      variant="outlined"
      sx={{ px: 2, py: 1, mb: 2, borderRadius: 3, display: 'flex', alignItems: 'center', gap: 1.5 }}
    >
      <CelebrationRoundedIcon color="primary" />
      <Box flex={1} minWidth={0}>
        <Typography variant="body1" component="h2" fontWeight={700}>
          {room.name ?? `${t('party.room')} ${room.roomId}`}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('hub.openRoom.players', { count: room.players })}
        </Typography>
      </Box>
      <Button
        variant="contained"
        aria-label={t('party.backToLobby')}
        onClick={() => navigate(`/party?room=${encodeURIComponent(room.roomId)}`)}
        sx={{ minHeight: 44 }}
      >
        {t('hub.openRoom.back')}
      </Button>
    </Card>
  );
};
