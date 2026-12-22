import React from 'react';
import { Button, IconButton } from '@mui/material';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweepRounded';
import { useTranslation } from 'react-i18next';
import { useIsPhone } from '../../../hooks/useBreakpoint';

/** "Clear queue" in the sheet header: icon only on phones, so the title keeps its room. */
export const QueueClearButton: React.FC<{ onClick: () => void }> = ({ onClick }) => {
  const { t } = useTranslation();
  const isPhone = useIsPhone();
  const label = t('melodiq.queue_drawer.clear');
  if (isPhone) {
    return (
      <IconButton aria-label={label} color="error" onClick={onClick}>
        <DeleteSweepIcon />
      </IconButton>
    );
  }
  return (
    <Button
      size="small"
      color="error"
      onClick={onClick}
      startIcon={<DeleteSweepIcon />}
      sx={{ borderRadius: 999, textTransform: 'none' }}
    >
      {label}
    </Button>
  );
};
