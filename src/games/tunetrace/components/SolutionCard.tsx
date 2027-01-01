/**
 * Year, title and artist of a song after the guess [ID: GAME-TUNETRACE-SOLUTION]
 */
import React from 'react';
import { Card, Typography } from '@mui/material';
import type { Song } from '../logic/types';

export const SolutionCard: React.FC<{ song: Song }> = ({ song }) => (
  <Card variant="outlined" sx={{ p: 2, textAlign: 'center' }} role="status">
    {song.year && (
      <Typography variant="h3" component="p" color="primary">
        {song.year}
      </Typography>
    )}
    <Typography variant="h6" component="p" sx={{ overflowWrap: 'anywhere' }}>
      {song.title}
    </Typography>
    <Typography sx={{ overflowWrap: 'anywhere' }}>{song.artist}</Typography>
    {song.artistType && (
      <Typography variant="body2" color="text.secondary">
        {song.artistType}
      </Typography>
    )}
  </Card>
);
