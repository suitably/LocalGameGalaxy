import React from 'react';
import { Box, Stack, Typography } from '@mui/material';
import BrushRoundedIcon from '@mui/icons-material/BrushRounded';
import PsychologyRoundedIcon from '@mui/icons-material/PsychologyRounded';
import LightbulbRoundedIcon from '@mui/icons-material/LightbulbRounded';
import { useTranslation } from 'react-i18next';
import { InfoDialog } from '../../../components/common/InfoDialog';

interface GameInfoDialogProps {
  open: boolean;
  onClose: () => void;
}

export const GameInfoDialog: React.FC<GameInfoDialogProps> = ({ open, onClose }) => {
  const { t } = useTranslation();

  return (
    <InfoDialog open={open} onClose={onClose} title={t('guessart.rulesTitle')}>
      <Typography variant="body2" color="text.secondary" paragraph>
        {t('guessart.rulesIntro')}
      </Typography>

      <Stack spacing={2}>
        <Box display="flex" gap={1.5} alignItems="flex-start">
          <BrushRoundedIcon color="primary" sx={{ mt: 0.3 }} />
          <Box>
            <Typography variant="subtitle1" fontWeight={700}>
              {t('guessart.step1Title')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('guessart.step1Desc')}
            </Typography>
          </Box>
        </Box>

        <Box display="flex" gap={1.5} alignItems="flex-start">
          <PsychologyRoundedIcon color="secondary" sx={{ mt: 0.3 }} />
          <Box>
            <Typography variant="subtitle1" fontWeight={700}>
              {t('guessart.step2Title')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('guessart.step2Desc')}
            </Typography>
          </Box>
        </Box>

        <Box display="flex" gap={1.5} alignItems="flex-start">
          <LightbulbRoundedIcon sx={{ color: 'warning.main', mt: 0.3 }} />
          <Box>
            <Typography variant="subtitle1" fontWeight={700}>
              {t('guessart.step3Title')}
            </Typography>
            <Typography variant="body2" color="text.secondary">
              {t('guessart.step3Desc')}
            </Typography>
          </Box>
        </Box>
      </Stack>
    </InfoDialog>
  );
};
