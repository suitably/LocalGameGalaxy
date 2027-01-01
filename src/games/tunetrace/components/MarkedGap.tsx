/**
 * A gap of the timeline that somebody chose [ID: GAME-TUNETRACE-MARKED-GAP]
 */
import React from 'react';
import { Button, Paper, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';
import type { GapMark } from '../logic/gapMarks';

export const MarkedGap: React.FC<GapMark & { label: string }> = ({
  name,
  badge,
  color,
  onTakeBack,
  label,
}) => {
  const { t } = useTranslation();
  return (
    <Paper
      component="li"
      variant="outlined"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        minHeight: 44,
        px: 1.5,
        borderWidth: 2,
        borderColor: onTakeBack ? 'secondary.main' : 'primary.main',
      }}
    >
      <PlayerAvatar name={badge} color={color} size={28} sx={{ fontSize: '0.875rem' }} />
      <Typography variant="body2" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>
        <b>{name}</b>: {label}
      </Typography>
      {onTakeBack && (
        <Button
          size="small"
          aria-label={t('games.tunetrace.chips.take_back_of', { name })}
          onClick={onTakeBack}
          sx={{ minHeight: 44, flexShrink: 0 }}
        >
          {t('games.tunetrace.chips.take_back')}
        </Button>
      )}
    </Paper>
  );
};
