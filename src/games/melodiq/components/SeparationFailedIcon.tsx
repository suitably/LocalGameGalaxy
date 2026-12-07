import React from 'react';
import type { SxProps, Theme } from '@mui/material';
import MicOffIcon from '@mui/icons-material/MicOffRounded';
import { useTranslation } from 'react-i18next';
import type { SeparationFailure } from '../logic/separationFailure';
import { separationFailureText } from './separationFailureText';

/**
 * Red mic-off mark of a song whose vocal separation failed (#944); its title says why. The
 * song's action menu offers the retry. Renders nothing without a failure.
 */
export const SeparationFailedIcon: React.FC<{
  failure?: SeparationFailure;
  sx?: SxProps<Theme>;
}> = ({ failure, sx }) => {
  const { t } = useTranslation();
  if (!failure) return null;
  return (
    <MicOffIcon
      color="error"
      titleAccess={separationFailureText(t, failure)}
      sx={[{ fontSize: '1em', verticalAlign: '-0.125em' }, ...(Array.isArray(sx) ? sx : [sx])]}
    />
  );
};
