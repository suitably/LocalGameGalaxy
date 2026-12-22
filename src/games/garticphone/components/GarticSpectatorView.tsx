/**
 * Gartic Phone for a device that is not in the game [ID: GARTIC-SPECTATOR]
 *
 * Pick a player and follow their round: the step they answer and, once sent, their answer (#659).
 */
import React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SpectatorPlayerPicker } from '../../../components/games/SpectatorPlayerPicker';
import { useSpectatorSelection } from '../../../hooks/useSpectatorSelection';
import { getGarticParticipants, isPlayerFinishedCurrentRound } from '../garticEngine';
import { garticSpectatorView } from '../logic/spectatorView';
import type { GarticGameState } from '../types';
import { AlbumStepCard } from './AlbumStepCard';

export const GarticSpectatorView: React.FC<{ state: GarticGameState }> = ({ state }) => {
  const { t } = useTranslation();
  const players = getGarticParticipants(state);
  const { watched, watch } = useSpectatorSelection(players.map((p) => p.id));
  const view = watched ? garticSpectatorView(state, watched) : null;
  const name = state.players.find((p) => p.id === watched)?.name ?? '';
  const doneIds = players.filter((p) => isPlayerFinishedCurrentRound(state, p.id)).map((p) => p.id);

  const taskLabel =
    view?.task === 'prompt'
      ? t('gartic.spectatorTaskPrompt', { name })
      : view?.task === 'drawing'
        ? t('gartic.spectatorTaskDrawing', { name })
        : t('gartic.spectatorTaskGuessing', { name });

  return (
    <Box sx={{ overflowY: 'auto', flex: 1, minHeight: 0 }}>
      <SpectatorPlayerPicker
        players={players}
        watched={watched}
        onWatch={watch}
        doneIds={doneIds}
      />
      {view && (
        <Stack gap={1.5} sx={{ px: 1, pb: 2, maxWidth: 640, mx: 'auto' }}>
          <Typography variant="h6" fontWeight={800}>
            {taskLabel}
          </Typography>
          {view.received && (
            <AlbumStepCard step={view.received} isInitial={view.received.roundIndex === 0} />
          )}
          {view.sent ? (
            <AlbumStepCard step={view.sent} isInitial={view.task === 'prompt'} />
          ) : (
            <Typography color="text.secondary">{t('gartic.spectatorWorking')}</Typography>
          )}
        </Stack>
      )}
    </Box>
  );
};
