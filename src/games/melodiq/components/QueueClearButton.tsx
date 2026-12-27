import React, { useState } from 'react';
import { Button, IconButton } from '@mui/material';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweepRounded';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { useIsPhone } from '../../../hooks/useBreakpoint';

interface QueueClearButtonProps {
  /** Songs that would be removed, named in the question. */
  count: number;
  onConfirm: () => void;
  /** Button text; "Clear" by default. */
  label?: string;
}

/**
 * "Clear queue" with its confirmation: the queue holds every guest's wishes. Icon only on phones,
 * so a header keeps its room.
 */
export const QueueClearButton: React.FC<QueueClearButtonProps> = ({ count, onConfirm, label }) => {
  const { t } = useTranslation();
  const isPhone = useIsPhone();
  const [asking, setAsking] = useState(false);
  const text = label ?? t('melodiq.queue_drawer.clear');
  return (
    <>
      {isPhone ? (
        <IconButton aria-label={text} color="error" onClick={() => setAsking(true)}>
          <DeleteSweepIcon />
        </IconButton>
      ) : (
        <Button
          size="small"
          color="error"
          onClick={() => setAsking(true)}
          startIcon={<DeleteSweepIcon />}
          sx={{ borderRadius: 999, textTransform: 'none' }}
        >
          {text}
        </Button>
      )}
      <ConfirmDialog
        open={asking}
        title={t('melodiq.queue_drawer.clear_title')}
        message={t('melodiq.queue_drawer.clear_message', { count })}
        confirmText={text}
        confirmColor="error"
        onConfirm={() => {
          setAsking(false);
          onConfirm();
        }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
};
