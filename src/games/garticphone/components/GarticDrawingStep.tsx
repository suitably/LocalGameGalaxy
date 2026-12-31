import React from 'react';
import { Box, Paper, Typography } from '@mui/material';
import BrushRoundedIcon from '@mui/icons-material/BrushRounded';
import LockRoundedIcon from '@mui/icons-material/LockRounded';
import { useTranslation } from 'react-i18next';
import { DraftedDrawingCanvas, SHORT_LANDSCAPE_MEDIA } from '../../../modules/drawing';

interface GarticDrawingStepProps {
  promptText: string;
  draft: React.ComponentProps<typeof DraftedDrawingCanvas>['draft'];
  onSubmitDrawing: (canvasData: string) => void;
}

export const GarticDrawingStep: React.FC<GarticDrawingStepProps> = ({
  promptText,
  draft,
  onSubmitDrawing,
}) => {
  const { t } = useTranslation();

  // Dynamic font scaling for long prompts so they are always 100% visible
  const fontSize =
    promptText.length > 50 ? '0.78rem' : promptText.length > 30 ? '0.88rem' : '0.98rem';

  // Styled matching GuessArt's Secret Word Banner with responsive prompt scaling.
  // On a phone the caption gets its own row, so the prompt keeps the full width (#878); on a phone
  // in landscape the banner sits beside the canvas, above the submit button (#909).
  const banner = (
    <Paper
      elevation={0}
      data-testid="gartic-draw-banner"
      sx={{
        px: { xs: 1.2, sm: 2 },
        py: 0.6,
        mb: 1,
        borderRadius: 3,
        bgcolor: 'primary.main',
        color: 'primary.contrastText',
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        alignItems: { xs: 'stretch', sm: 'center' },
        justifyContent: 'space-between',
        gap: { xs: 0.3, sm: 0.8 },
        [SHORT_LANDSCAPE_MEDIA]: { flexDirection: 'column', alignItems: 'stretch', mb: 0 },
      }}
    >
      <Box
        display="flex"
        alignItems="center"
        gap={0.8}
        sx={{ flex: { sm: 1 }, minWidth: 0, [SHORT_LANDSCAPE_MEDIA]: { flexWrap: 'wrap' } }}
      >
        <BrushRoundedIcon sx={{ fontSize: 18, flexShrink: 0 }} />
        <Typography variant="body2" fontWeight={700} sx={{ flexShrink: 0, fontSize: '0.875rem' }}>
          {t('guessart.drawWordPrompt')}
        </Typography>
        <Box
          sx={{
            display: 'inline-flex',
            alignItems: 'center',
            bgcolor: 'background.paper',
            color: 'text.primary',
            px: 1,
            py: 0.3,
            borderRadius: 2,
            boxShadow: 0,
            fontWeight: 800,
            fontSize,
            lineHeight: 1.2,
            wordBreak: 'break-word',
            minWidth: 0,
            [SHORT_LANDSCAPE_MEDIA]: { flexBasis: '100%' },
          }}
        >
          "{promptText}"
        </Box>
      </Box>

      <Box
        display="flex"
        alignItems="center"
        gap={0.5}
        sx={{
          opacity: 0.9,
          minWidth: 0,
          maxWidth: { sm: '45%' },
          [SHORT_LANDSCAPE_MEDIA]: { maxWidth: 'none' },
        }}
      >
        <LockRoundedIcon sx={{ fontSize: 14, flexShrink: 0 }} />
        <Typography
          variant="caption"
          fontWeight={600}
          noWrap
          sx={{ fontSize: '0.75rem', [SHORT_LANDSCAPE_MEDIA]: { whiteSpace: 'normal' } }}
        >
          {t('guessart.secretWordOnlyYou')}
        </Typography>
      </Box>
    </Paper>
  );

  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: 'column',
        flexGrow: 1,
        minHeight: 0,
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <DraftedDrawingCanvas
        draft={draft}
        keepSentDraft
        header={banner}
        onSubmit={async (data) => onSubmitDrawing(data)}
      />
    </Box>
  );
};
