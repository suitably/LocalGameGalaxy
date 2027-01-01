/**
 * Songs and lives of a game together [ID: GAME-TUNETRACE-TOGETHER-SCORE]
 */
import React from 'react';
import { Box, Chip, Stack } from '@mui/material';
import FavoriteIcon from '@mui/icons-material/FavoriteRounded';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorderRounded';
import { useTranslation } from 'react-i18next';
import { LIVES } from '../logic/timeline';

interface TogetherScoreProps {
  songs: number;
  lives: number;
}

export const TogetherScore: React.FC<TogetherScoreProps> = ({ songs, lives }) => {
  const { t } = useTranslation();
  return (
    <Stack direction="row" spacing={2} sx={{ justifyContent: 'center', alignItems: 'center' }}>
      <Chip variant="outlined" label={t('games.tunetrace.together.songs', { count: songs })} />
      <Box
        role="img"
        aria-label={t('games.tunetrace.together.lives', { count: lives, max: LIVES })}
        sx={{ display: 'flex' }}
      >
        {Array.from({ length: LIVES }, (_, i) =>
          i < lives ? (
            <FavoriteIcon key={i} color="error" />
          ) : (
            <FavoriteBorderIcon key={i} color="disabled" />
          ),
        )}
      </Box>
    </Stack>
  );
};
