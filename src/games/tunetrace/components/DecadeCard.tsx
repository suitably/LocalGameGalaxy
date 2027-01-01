/**
 * For whom the right decade is enough in the game with timelines [ID: GAME-TUNETRACE-DECADE]
 */
import React, { useId } from 'react';
import { Box, Card, Chip, Typography } from '@mui/material';
import CheckIcon from '@mui/icons-material/CheckRounded';
import { useTranslation } from 'react-i18next';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';
import type { DecadePlayers } from '../hooks/useDecadePlayers';

interface DecadeCardProps {
  names: readonly string[];
  decade: DecadePlayers;
  /** Whether the players share timelines in teams. */
  inTeams: boolean;
}

export const DecadeCard: React.FC<DecadeCardProps> = ({ names, decade, inTeams }) => {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
      <Typography id={titleId} variant="h6" component="h2">
        {t('games.tunetrace.timeline.decade_title')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {t('games.tunetrace.timeline.decade_hint')}
        {inTeams && ` ${t('games.tunetrace.timeline.decade_hint_teams')}`}
      </Typography>
      <Box
        role="group"
        aria-labelledby={titleId}
        sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}
      >
        {names.map((name) => {
          const isMarked = decade.has(name);
          return (
            <Chip
              key={name}
              clickable
              color={isMarked ? 'primary' : 'default'}
              variant={isMarked ? 'filled' : 'outlined'}
              icon={isMarked ? <CheckIcon /> : undefined}
              aria-pressed={isMarked}
              label={name}
              onClick={() => decade.toggle(name)}
              sx={{ height: 44, maxWidth: '100%' }}
            />
          );
        })}
      </Box>
    </Card>
  );
};
