import React from 'react';
import { Box, Card, Paper, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ExcalidrawViewer } from '../../../modules/drawing';
import type { GarticGameState } from '../types';
import { GarticDrawingPending } from './GarticDrawingPending';
import { DRAWING_UNAVAILABLE } from '../logic/garticDrawings';
import { PlayerAvatar } from '../../../components/common/PlayerAvatar';

type AlbumStep = GarticGameState['books'][number]['steps'][number];

/** As tall as the phone allows while the caption below still fits next to the controls. */
const DRAWING_HEIGHT = 'clamp(240px, 52dvh, 480px)';

interface AlbumStepCardProps {
  step: AlbumStep;
  isInitial: boolean;
}

export const AlbumStepCard: React.FC<AlbumStepCardProps> = ({ step, isInitial }) => {
  const { t } = useTranslation();

  return (
    <Card
      variant="outlined"
      sx={{ borderRadius: 3, borderColor: isInitial ? 'primary.main' : 'divider' }}
    >
      {/* Tight on phones so text and drawing get the screen (#880). */}
      <Box sx={{ p: { xs: 1, sm: 2 } }}>
        <Box display="flex" alignItems="center" gap={1} mb={{ xs: 0.75, sm: 1.5 }}>
          <PlayerAvatar
            name={step.authorName}
            color="primary.main"
            size={24}
            sx={{ fontSize: '0.75rem', fontWeight: 'normal' }}
          />
          <Typography variant="subtitle2" fontWeight={800}>
            {step.authorName}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {step.type === 'prompt'
              ? isInitial
                ? `• ${t('guessart.originalPrompt')}`
                : `• ${t('guessart.guess')}`
              : `• ${t('guessart.drawing')}`}
          </Typography>
        </Box>

        {step.type === 'prompt' ? (
          <Paper
            variant="outlined"
            sx={{
              p: { xs: 1.25, sm: 2 },
              bgcolor: isInitial ? 'action.selected' : 'action.hover',
              borderRadius: 2,
            }}
          >
            <Typography
              variant="body1"
              fontWeight={700}
              color={isInitial ? 'primary.text' : 'text.primary'}
            >
              "{step.content}"
            </Typography>
          </Paper>
        ) : (
          <Box
            sx={{
              borderRadius: 2,
              border: '1px solid',
              borderColor: 'divider',
              overflow: 'hidden',
              bgcolor: 'background.paper',
            }}
          >
            {step.content && step.content !== DRAWING_UNAVAILABLE ? (
              <ExcalidrawViewer data={step.content} animate={false} height={DRAWING_HEIGHT} />
            ) : (
              <GarticDrawingPending content={step.content} height={DRAWING_HEIGHT} />
            )}
          </Box>
        )}
      </Box>
    </Card>
  );
};
