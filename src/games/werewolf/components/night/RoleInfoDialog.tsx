import React from 'react';
import { Button, Dialog, DialogActions, DialogContent, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { DialogTitleBar } from '../../../../components/common/DialogTitleBar';

interface RoleInfoDialogProps {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
}

export const RoleInfoDialog: React.FC<RoleInfoDialogProps> = ({
  open,
  title,
  description,
  onClose,
}) => {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs">
      <DialogTitleBar title={title} onClose={onClose} />
      <DialogContent>
        <Typography variant="body1">{description}</Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  );
};
