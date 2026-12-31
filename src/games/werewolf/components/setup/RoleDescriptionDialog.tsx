import React from 'react';
import { Box, Button, Dialog, DialogTitle, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { roleLabel } from '../../logic/roleLabel';
import type { RoleDefinition } from '../../logic/types';
import { RoleIcon } from '../RoleIcon';

interface RoleDescriptionDialogProps {
  /** As the setup lists it: a built-in role changed in the role editor with its changes. */
  role: RoleDefinition | null;
  onClose: () => void;
}

export const RoleDescriptionDialog: React.FC<RoleDescriptionDialogProps> = ({ role, onClose }) => {
  const { t } = useTranslation();
  const label = role && roleLabel(role.id, [role], t);
  return (
    <Dialog open={Boolean(role)} onClose={onClose} maxWidth="xs" fullWidth>
      {role && label && (
        <Box sx={{ p: 3, textAlign: 'center' }}>
          <Typography variant="h3" gutterBottom>
            <RoleIcon icon={role.icon} fontSize="inherit" />
          </Typography>
          <DialogTitle variant="h5" gutterBottom sx={{ p: 0 }}>
            {label.name}
          </DialogTitle>
          <Typography variant="body1" sx={{ whiteSpace: 'pre-wrap', mb: 3 }}>
            {label.description}
          </Typography>
          <Button variant="outlined" fullWidth onClick={onClose}>
            {t('common.close')}
          </Button>
        </Box>
      )}
    </Dialog>
  );
};
