import React from 'react';
import { Typography } from '@mui/material';
import { InfoDialog } from '../../../../components/common/InfoDialog';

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
}) => (
  <InfoDialog open={open} onClose={onClose} title={title} maxWidth="xs">
    <Typography variant="body1">{description}</Typography>
  </InfoDialog>
);
