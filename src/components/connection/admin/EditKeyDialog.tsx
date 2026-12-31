import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Button, Dialog, DialogTitle, DialogContent, DialogActions } from '@mui/material';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import type { ApiKey, ApiKeyPermissions } from '../hooks/useServerApiKeys';
import { PermissionSwitches } from './PermissionSwitches';
import { NO_PERMISSIONS, pickPermissions } from './permissionFlags';

interface Props {
  keyData: ApiKey | null;
  onClose: () => void;
  onSave: (id: string, permissions: ApiKeyPermissions) => Promise<void>;
}

export const EditKeyDialog: React.FC<Props> = ({ keyData, onClose, onSave }) => {
  const { t } = useTranslation();
  const [permissions, setPermissions] = useState<ApiKeyPermissions>(NO_PERMISSIONS);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Load the key's permissions when a different key is opened (adjust state during render).
  const [prevKeyData, setPrevKeyData] = useState(keyData);
  if (keyData !== prevKeyData) {
    setPrevKeyData(keyData);
    if (keyData) {
      setPermissions(pickPermissions(keyData));
      setSaving(false);
      setError(null);
    }
  }

  const handleSave = async () => {
    if (!keyData) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(keyData.id, permissions);
      onClose();
    } catch (e) {
      setError(companionErrorText(t, e, t('server.admin.error_update_failed')));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!keyData} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>
        {t('server.admin.edit_permissions')} – {keyData?.name}
      </DialogTitle>
      <DialogContent>
        <PermissionSwitches value={permissions} onChange={setPermissions} />
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>{t('common.cancel')}</Button>
        <Button onClick={handleSave} variant="contained" disabled={saving}>
          {t('server.admin.save')}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
