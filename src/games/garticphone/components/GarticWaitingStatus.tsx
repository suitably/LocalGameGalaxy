import React from 'react';
import { pieceColorForSlot } from '../../../lib/themeTokens';
import {
  Box,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  List,
  ListItem,
  ListItemAvatar,
  Typography,
} from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import HourglassTopRoundedIcon from '@mui/icons-material/HourglassTopRounded';
import { useTranslation } from 'react-i18next';
import { getGarticParticipants, getGarticRoundTask, getGarticWaitingFor } from '../garticEngine';
import type { GarticGameState, GarticTask } from '../types';
import { transitionOf } from '../../../lib/motion';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';

interface GarticWaitingStatusProps {
  state: GarticGameState;
  myPlayerId: string;
}

export const GarticWaitingStatus: React.FC<GarticWaitingStatusProps> = ({ state, myPlayerId }) => {
  const { t } = useTranslation();

  const players = getGarticParticipants(state);
  const waitingFor = new Set(getGarticWaitingFor(state).map((p) => p.id));
  const totalCount = players.length;
  const finishedCount = totalCount - waitingFor.size;
  const working: Record<GarticTask, string> = {
    prompt: t('gartic.playerWriting'),
    drawing: t('gartic.playerDrawing'),
    guessing: t('gartic.playerGuessing'),
  };

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        // Without a width of its own the card would grow with the longest name.
        width: '100%',
        minWidth: 0,
        height: '100%',
        minHeight: 0,
        px: { xs: 1, sm: 2 },
        py: 2,
      }}
    >
      <Card
        sx={{
          width: '100%',
          maxWidth: 480,
          borderRadius: 3,
          boxShadow: '0 8px 32px rgba(0, 0, 0, 0.12)',
          bgcolor: 'background.paper',
          border: '1.5px solid',
          borderColor: 'divider',
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
          {/* Header */}
          <Box
            display="flex"
            flexDirection="column"
            alignItems="center"
            textAlign="center"
            mb={2.5}
          >
            <CircularProgress color="secondary" size={40} thickness={4.5} sx={{ mb: 1.5 }} />
            <Typography variant="h6" fontWeight={800} gutterBottom>
              {t('gartic.waitingHeader')}
            </Typography>
            <Chip
              label={t('gartic.waitingProgress', { done: finishedCount, total: totalCount })}
              color="primary"
              variant="outlined"
              size="small"
              sx={{ fontWeight: 700 }}
            />
          </Box>

          {/* Players Status List */}
          <List disablePadding>
            {players.map((player, idx) => {
              const isDone = !waitingFor.has(player.id);
              const isMe = player.id === myPlayerId;

              return (
                <ListItem
                  key={player.id}
                  sx={{
                    gap: 1,
                    px: 1.5,
                    py: 1,
                    my: 0.75,
                    borderRadius: 3,
                    bgcolor: isDone
                      ? 'success.main' + '12'
                      : isMe
                        ? 'action.selected'
                        : 'action.hover',
                    border: '1px solid',
                    borderColor: isDone ? 'success.main' : isMe ? 'primary.main' : 'divider',
                    transition: transitionOf(['background-color', 'border-color']),
                  }}
                >
                  <ListItemAvatar sx={{ minWidth: 0 }}>
                    <PlayerAvatar
                      name={player.name}
                      color={pieceColorForSlot(idx)}
                      size={36}
                      sx={{ color: 'piece.contrastText', fontWeight: 800, fontSize: '0.875rem' }}
                    />
                  </ListItemAvatar>
                  {/* Name and status share the row: a long name is shortened, never covered. */}
                  <Typography
                    fontWeight={700}
                    variant="body2"
                    noWrap
                    sx={{ flex: '0 1 auto', minWidth: 0 }}
                  >
                    {player.name}
                  </Typography>
                  {isMe && (
                    <Typography fontWeight={700} variant="body2" sx={{ flexShrink: 0 }}>
                      ({t('common.you')})
                    </Typography>
                  )}
                  <Chip
                    icon={
                      isDone ? (
                        <CheckCircleRoundedIcon fontSize="small" />
                      ) : (
                        <HourglassTopRoundedIcon
                          fontSize="small"
                          sx={{ animation: 'spin 2s linear infinite' }}
                        />
                      )
                    }
                    label={
                      isDone
                        ? t('gartic.playerDone')
                        : working[getGarticRoundTask(state, player.id)?.task ?? 'prompt']
                    }
                    color={isDone ? 'success' : 'default'}
                    variant={isDone ? 'filled' : 'outlined'}
                    size="small"
                    sx={{ fontWeight: 700, ml: 'auto', flexShrink: 0 }}
                  />
                </ListItem>
              );
            })}
          </List>
        </CardContent>
      </Card>
    </Box>
  );
};
