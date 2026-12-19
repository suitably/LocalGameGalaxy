import React from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent } from '@mui/material';
import AutoFixHighIcon from '@mui/icons-material/AutoFixHighRounded';
import { ServerSetupWizard } from '../ServerSetupWizard';
import { DialogTitleBar } from '../../common/DialogTitleBar';

interface ServerSetupDialogProps {
  open: boolean;
  onClose: () => void;
}

export const ServerSetupDialog: React.FC<ServerSetupDialogProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitleBar
        icon={<AutoFixHighIcon color="primary" />}
        title={t('server.setup.dialog_title', 'Server einrichten & anpassen')}
        sx={{ pb: 1 }}
        onClose={onClose}
      />
      <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
        <ServerSetupWizard isDialog />
      </DialogContent>
    </Dialog>
  );
};
