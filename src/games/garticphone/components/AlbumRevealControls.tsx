import React from 'react';
import { Box, Button, Chip, Typography } from '@mui/material';
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import ReplayRoundedIcon from '@mui/icons-material/ReplayRounded';
import SlideshowRoundedIcon from '@mui/icons-material/SlideshowRounded';
import { useTranslation } from 'react-i18next';

interface AlbumRevealControlsProps {
  isHost: boolean;
  bookIndex: number;
  revealedStepsCount: number;
  totalSteps: number;
  isBookFullyRevealed: boolean;
  hasNextBook: boolean;
  onPrev: () => void;
  onNext: () => void;
  onRestartGame: () => void;
}

/** Navigation bar pinned below the album scroll area: only the host can step back/forward or restart; leaving is the header back arrow. */
export const AlbumRevealControls: React.FC<AlbumRevealControlsProps> = ({
  isHost,
  bookIndex,
  revealedStepsCount,
  totalSteps,
  isBookFullyRevealed,
  hasNextBook,
  onPrev,
  onNext,
  onRestartGame,
}) => {
  const { t } = useTranslation();
  const progress = (
    <Typography variant="body2" fontWeight={700} color="text.secondary">
      {revealedStepsCount} / {totalSteps}
      <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
        {' '}
        {t('guessart.steps', 'Schritte')}
      </Box>
    </Typography>
  );

  return (
    <Box
      data-testid="album-controls"
      sx={{
        flexShrink: 0,
        px: { xs: 0.5, sm: 2.5 },
        pt: 1,
        pb: { xs: 0.5, sm: 1 },
        borderTop: '1px solid',
        borderColor: 'divider',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 1,
      }}
    >
      {isHost ? (
        <>
          <Button
            variant="outlined"
            aria-label={t('gartic.stepBack', 'Schritt zurück')}
            onClick={onPrev}
            disabled={bookIndex === 0 && revealedStepsCount === 1}
            sx={{ minWidth: 48, px: { xs: 1, sm: 2 }, gap: 1 }}
          >
            <ArrowBackRoundedIcon />
            <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' } }}>
              {t('common.back', 'Zurück')}
            </Box>
          </Button>

          {progress}

          {isBookFullyRevealed && !hasNextBook ? (
            <Button
              variant="contained"
              color="primary"
              startIcon={<ReplayRoundedIcon />}
              onClick={onRestartGame}
            >
              {t('guessart.newGarticGame', 'Neues Spiel')}
            </Button>
          ) : (
            <Button
              variant="contained"
              color="primary"
              endIcon={<ArrowForwardRoundedIcon />}
              onClick={onNext}
              sx={{ fontWeight: 700 }}
            >
              {isBookFullyRevealed
                ? t('guessart.nextAlbum', 'Nächstes Album')
                : t('guessart.revealNext', 'Weiter aufdecken')}
            </Button>
          )}
        </>
      ) : (
        <>
          <Chip
            icon={<SlideshowRoundedIcon />}
            label={t('gartic.hostControlsShow', 'Der Host steuert die Album-Show')}
            color="secondary"
            variant="outlined"
            sx={{ fontWeight: 700, minWidth: 0 }}
          />
          {progress}
        </>
      )}
    </Box>
  );
};
