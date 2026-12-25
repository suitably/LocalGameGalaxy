import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  Button,
  Typography,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
} from '@mui/material';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import type { ApiKeyPermissions } from '../hooks/useServerApiKeys';
import { PermissionSwitches } from './PermissionSwitches';
import { NO_PERMISSIONS } from './permissionFlags';

interface Props {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, permissions: ApiKeyPermissions) => Promise<void>;
}

export const CreateKeyDialog: React.FC<Props> = ({ open, onClose, onCreate }) => {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [permissions, setPermissions] = useState<ApiKeyPermissions>(NO_PERMISSIONS);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset the form when the dialog opens (adjust state during render, no effect).
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setName('');
      setPermissions(NO_PERMISSIONS);
      setCreating(false);
      setError(null);
    }
  }

  const handleCreate = async () => {
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await onCreate(name, permissions);
      onClose();
    } catch (e) {
      setError(companionErrorText(t, e, t('server.admin.error_create_failed')));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>{t('server.admin.create_title')}</DialogTitle>
      <DialogContent>
        <TextField
          autoFocus
          fullWidth
          label={t('server.admin.key_name_label')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          sx={{ mt: 1, mb: 2 }}
        />
        <Typography variant="subtitle2" sx={{ mb: 1, fontWeight: 'bold' }}>
          {t('server.admin.key_permissions')}
        </Typography>
        <PermissionSwitches value={permissions} onChange={setPermissions} />
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button onClick={handleCreate} variant="contained" disabled={creating || !name.trim()}>
          {t('server.admin.create')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
