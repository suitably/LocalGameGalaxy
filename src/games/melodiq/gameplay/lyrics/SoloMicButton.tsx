import React from 'react';
import { alpha, Button } from '@mui/material';
import MicIcon from '@mui/icons-material/MicRounded';
import MicOffIcon from '@mui/icons-material/MicOffRounded';
import { useTranslation } from 'react-i18next';
import { TOUCH_TARGET } from '../../../../lib/touchTarget';
import { onHover } from '../../../../lib/hover';

interface SoloMicButtonProps {
  /** Lane colour of the song. */
  color: string;
  /** This phone sings the song. */
  active: boolean;
  onJoin: () => void;
  onLeave: () => void;
}

/**
 * Below a solo song's lyrics on a phone: join the song, or turn the mic off again. Named by what a
 * tap does; quiet while singing, so it does not compete with the lyrics.
 */
export const SoloMicButton: React.FC<SoloMicButtonProps> = ({ color, active, onJoin, onLeave }) => {
  const { t } = useTranslation();
  const tint = alpha(color, active ? 0 : 0.16);
  return (
    <Button
      onClick={active ? onLeave : onJoin}
      startIcon={active ? <MicOffIcon /> : <MicIcon />}
      sx={{
        minHeight: TOUCH_TARGET,
        px: 2,
        pointerEvents: 'auto',
        color,
        border: 1,
        borderColor: active ? alpha(color, 0.5) : color,
        bgcolor: tint,
        ...onHover({ bgcolor: alpha(color, 0.24) }, { bgcolor: tint }),
      }}
    >
      {t(active ? 'melodiq.mic_turn_off' : 'melodiq.sing_along')}
    </Button>
  );
};
