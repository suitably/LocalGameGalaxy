import React from 'react';
import { Box, CircularProgress, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DRAWING_UNAVAILABLE } from '../logic/garticDrawings';

/** Shown in place of a drawing that is still on its way to this device, or was given up. */
export const GarticDrawingPending: React.FC<{ content: string; height?: string }> = ({
  content,
  height = '100%',
}) => {
  const { t } = useTranslation();
  const lost = content === DRAWING_UNAVAILABLE;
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
      {!lost && <CircularProgress size={32} />}
      <Typography variant="body2" color="text.secondary">
        {t(lost ? 'gartic.drawingUnavailable' : 'gartic.drawingLoading')}
      </Typography>
    </Box>
  );
};
