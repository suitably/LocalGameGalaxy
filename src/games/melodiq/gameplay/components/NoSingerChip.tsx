import React from 'react';
import { Chip } from '@mui/material';
import MicOffIcon from '@mui/icons-material/MicOffRounded';
import { useTranslation } from 'react-i18next';
import { invisibleHitArea } from '../../../../lib/touchTarget';
import { onHover } from '../../../../lib/hover';

/** In place of the scores while nobody sings; opens the question who does (#1285). */
export const NoSingerChip: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const { t } = useTranslation();
  const scrim = { bgcolor: 'rgba(0,0,0,0.55)' };
  return (
    <Chip
      size="small"
      variant="outlined"
      icon={<MicOffIcon />}
      label={t('melodiq.singer_question.no_singer')}
      onClick={onClick}
      sx={{
        // Like the transport buttons: light on a dark scrim, whatever the video shows
        color: 'common.white',
        '& .MuiChip-icon': { color: 'inherit' },
        ...scrim,
        ...onHover({ bgcolor: 'rgba(0,0,0,0.7)' }, scrim),
        ...invisibleHitArea(),
        position: 'absolute',
        top: 12,
        right: 12,
        // Above the transport layer, which spans the stage
        zIndex: 40,
        pointerEvents: 'auto',
      }}
    />
  );
};
