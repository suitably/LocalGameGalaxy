import React from 'react';
import { alpha, Box, Chip, Tooltip, Typography } from '@mui/material';
import BrushRoundedIcon from '@mui/icons-material/BrushRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import { useTranslation } from 'react-i18next';
import type { GuessArtRound } from '../logic/types';
import { useIsDesktop, useIsPhone } from '../../../hooks/useBreakpoint';

interface GuessArtHeaderTitleProps {
  round: GuessArtRound;
  isDrawing: boolean;
  isCurrentTurnLocal: boolean;
  currentDrawer: string;
  currentGuesser: string;
  effectiveGameName?: string | null;
}

const TurnRole: React.FC<{ text: string; active: boolean }> = ({ text, active }) => (
  <Typography
    noWrap
    sx={{
      fontSize: { xs: '0.75rem', sm: '1rem' },
      lineHeight: { xs: 1.35, sm: 1.5 },
      fontWeight: active ? 800 : 500,
      color: active ? 'text.primary' : 'text.secondary',
    }}
  >
    {text}
  </Typography>
);

/** The word for the drawer; for everyone else the round, who draws and who guesses. */
export const GuessArtHeaderTitle: React.FC<GuessArtHeaderTitleProps> = ({
  round,
  isDrawing,
  isCurrentTurnLocal,
  currentDrawer,
  currentGuesser,
  effectiveGameName,
}) => {
  const { t } = useTranslation();
  const isSmallScreen = useIsPhone();
  const isMediumUp = useIsDesktop();

  const draws = t('guessart.headerDraws', { name: currentDrawer });
  const guesses = t('guessart.headerGuesses', { name: currentGuesser });

  const isLocalDrawingActive =
    isDrawing && isCurrentTurnLocal && round.status === 'drawing' && Boolean(round.word);

  if (isLocalDrawingActive && round.word) {
    return (
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: { xs: 0.8, sm: 1.5 },
          minWidth: 0,
          flexWrap: 'nowrap',
        }}
      >
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 0.6,
            bgcolor: 'primary.main',
            color: 'primary.contrastText',
            px: { xs: 1, sm: 1.5 },
            py: 0.4,
            borderRadius: 2,
            boxShadow: '0 2px 6px rgba(0,0,0,0.25)',
            minWidth: 0,
          }}
        >
          <BrushRoundedIcon sx={{ fontSize: { xs: 16, sm: 18 }, flexShrink: 0 }} />
          <Typography
            variant="caption"
            fontWeight={800}
            sx={{
              display: { xs: 'none', sm: 'inline-block' },
              textTransform: 'uppercase',
              letterSpacing: 0.5,
              fontSize: '0.75rem',
              flexShrink: 0,
            }}
          >
            {t('guessart.drawWordPrompt')}
          </Typography>
          <Typography
            variant="body2"
            fontWeight={900}
            sx={{
              // Phones have room for about ten letters: longer words get smaller and wrap.
              fontSize: { xs: round.word.length > 9 ? '0.75rem' : '0.92rem', sm: '1.05rem' },
              lineHeight: 1.2,
              letterSpacing: { xs: 0, sm: 0.5 },
              textTransform: 'uppercase',
              overflow: 'hidden',
              overflowWrap: 'anywhere',
              display: '-webkit-box',
              WebkitLineClamp: { xs: 3, sm: 2 },
              WebkitBoxOrient: 'vertical',
              maxWidth: { sm: '260px', md: '520px' },
            }}
          >
            {round.word}
          </Typography>
          <Tooltip title={t('guessart.secretWordOnlyYou')}>
            <LockRoundedIcon sx={{ fontSize: { xs: 13, sm: 15 }, opacity: 0.85, flexShrink: 0 }} />
          </Tooltip>
        </Box>

        <Chip
          label={t('guessart.roundHeader', { round: round.roundNumber })}
          size="small"
          variant="outlined"
          sx={{
            fontSize: '0.75rem',
            height: { xs: 22, sm: 24 },
            borderColor: (theme) => alpha(theme.palette.text.primary, 0.2),
            display: { xs: 'none', xs_plus: 'inline-flex', sm: 'inline-flex' },
            flexShrink: 0,
          }}
        />

        {isMediumUp && (
          <Typography
            variant="caption"
            sx={{ color: 'text.secondary', fontWeight: 600, flexShrink: 0 }}
          >
            {guesses}
          </Typography>
        )}
      </Box>
    );
  }

  // Non-drawing or remote drawing state
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.8, sm: 1.2 }, minWidth: 0 }}>
      {/* Phones: two lines. The player whose turn it is stands out. */}
      <Box sx={{ display: { xs: 'block', sm: 'flex' }, gap: 0.75, minWidth: 0 }}>
        <TurnRole text={draws} active={isDrawing} />
        {!isSmallScreen && <Typography color="text.secondary">–</Typography>}
        <TurnRole text={guesses} active={!isDrawing} />
      </Box>

      <Chip
        label={
          isSmallScreen
            ? `R${round.roundNumber}`
            : t('guessart.roundHeader', { round: round.roundNumber })
        }
        size="small"
        variant="outlined"
        sx={{ fontSize: '0.75rem', height: { xs: 20, sm: 24 }, flexShrink: 0 }}
      />

      {effectiveGameName && isMediumUp && (
        <Chip
          label={effectiveGameName}
          size="small"
          variant="filled"
          sx={{ fontSize: '0.75rem', height: 22, bgcolor: 'action.selected', flexShrink: 0 }}
        />
      )}
    </Box>
  );
};
