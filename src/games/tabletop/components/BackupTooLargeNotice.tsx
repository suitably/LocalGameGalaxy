/** Tells the host once that this table has no backup [ID: GAME-TABLETOP-BACKUP-NOTICE] */
import React, { useState } from 'react';
import { Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { NoticeShell } from '../../../components/common/NoticeShell';

export const BackupTooLargeNotice: React.FC = () => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <NoticeShell
      title={t('party.standby.tableTooLargeTitle')}
      actions={<Button onClick={() => setOpen(false)}>{t('common.close')}</Button>}
    >
      <Typography variant="body2">{t('party.standby.tableTooLarge')}</Typography>
    </NoticeShell>
  );
};
