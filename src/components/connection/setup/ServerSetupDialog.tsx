import React from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent } from '@mui/material';
import { useIsPhone } from '../../../hooks/useBreakpoint';
import { ServerSetupWizard } from '../ServerSetupWizard';
import { DialogTitleBar } from '../../common/DialogTitleBar';

interface ServerSetupDialogProps {
  open: boolean;
  onClose: () => void;
}

export const ServerSetupDialog: React.FC<ServerSetupDialogProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const phone = useIsPhone();
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth fullScreen={phone}>
      <DialogTitleBar title={t('server.setup.dialog_title')} sx={{ pb: 1 }} onClose={onClose} />
      <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
        <ServerSetupWizard />
      </DialogContent>
    </Dialog>
  );
};
