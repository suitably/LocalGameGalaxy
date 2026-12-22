import React from 'react';
import { Box, CircularProgress, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';

/** Shown in place of a drawing that is still on its way to this device. */
export const GarticDrawingPending: React.FC<{ height?: string }> = ({ height = '100%' }) => {
  const { t } = useTranslation();
  return (
    <Box
      role="status"
      sx={{
        height,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 1,
      }}
    >
      <CircularProgress size={32} />
      <Typography variant="body2" color="text.secondary">
        {t('gartic.drawingLoading')}
      </Typography>
    </Box>
  );
};
