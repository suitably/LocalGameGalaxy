import React from 'react';
import { Box, Typography } from '@mui/material';
import DevicesIcon from '@mui/icons-material/DevicesRounded';
import { useTranslation } from 'react-i18next';

/** Marks a song that is on another of the owner's devices with that device's name. */
export const RemoteOriginTag: React.FC<{ name: string }> = ({ name }) => {
  const { t } = useTranslation();
  const label = t('melodiq.remote_library.on_device', { name });
  return (
    <Box
      component="span"
      title={label}
      aria-label={label}
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        minWidth: 0,
        maxWidth: '10rem',
        px: 0.5,
        borderRadius: 2,
        bgcolor: 'action.selected',
        color: 'text.secondary',
      }}
    >
      <DevicesIcon sx={{ fontSize: '0.875rem' }} />
      <Typography variant="caption" component="span" noWrap sx={{ fontSize: '0.75rem' }}>
        {name}
      </Typography>
    </Box>
  );
};
