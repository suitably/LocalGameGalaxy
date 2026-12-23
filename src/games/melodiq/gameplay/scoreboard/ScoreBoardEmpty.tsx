import React from 'react';
import { useTranslation } from 'react-i18next';
import { Box, Button, Typography } from '@mui/material';
import MicIcon from '@mui/icons-material/MicRounded';
import { TOUCH_TARGET } from '../../../../lib/touchTarget';
import { ScoreBoardQrCode } from '../ScoreBoardQrCode';

interface ScoreBoardEmptyProps {
  next?: { title: string; artist: string };
  /** Host only: asks who sings (this device's microphone or phones). */
  onChooseSinger?: () => void;
}

/** Shown when nobody sang: why there is no score, what comes next, and the join QR code. */
export const ScoreBoardEmpty: React.FC<ScoreBoardEmptyProps> = ({ next, onChooseSinger }) => {
  const { t } = useTranslation();
  return (
    <Box sx={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', mx: -2, px: 2 }}>
      {/* Auto margins centre the content, and a low screen can still scroll to its top */}
      <Box
        sx={{
          m: 'auto',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: 3,
        }}
      >
        <Typography variant="h4" sx={{ color: 'text.primary' }}>
          {t('melodiq.scoreboard.song_finished')}
        </Typography>
        {onChooseSinger && (
          <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.5 }}>
            <Typography sx={{ color: 'text.primary' }}>
              {t('melodiq.singer_question.nobody_scored')}
            </Typography>
            <Button
              variant="outlined"
              startIcon={<MicIcon />}
              onClick={onChooseSinger}
              sx={{ minHeight: TOUCH_TARGET }}
            >
              {t('melodiq.singer_question.choose_singer')}
            </Button>
          </Box>
        )}
        {next ? (
          <Box
            sx={{
              p: { xs: 3, md: 6 },
              bgcolor: 'background.paper',
              borderRadius: 5,
              border: 1,
              borderColor: 'divider',
            }}
          >
            <Typography variant="h6" sx={{ color: 'text.secondary', mb: 2 }}>
              {t('melodiq.scoreboard.up_next')}
            </Typography>
            <Typography variant="h2" sx={{ color: 'primary.text', mb: 1 }}>
              {next.title}
            </Typography>
            <Typography variant="h4" sx={{ color: 'text.primary' }}>
              {next.artist}
            </Typography>
          </Box>
        ) : (
          <Typography variant="body1" sx={{ color: 'text.secondary' }}>
            {t('melodiq.scoreboard.queue_empty')}
          </Typography>
        )}
        <ScoreBoardQrCode sx={{ maxWidth: 440, width: '100%', textAlign: 'left' }} />
      </Box>
    </Box>
  );
};
