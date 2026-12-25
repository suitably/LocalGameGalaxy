/** Asks before a key is deleted: its device loses the server, and the token cannot come back. */
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { ConfirmDialog } from '../../common/ConfirmDialog';
import type { ApiKey } from '../hooks/useServerApiKeys';

interface Props {
  keyData: ApiKey | null;
  onClose: () => void;
  onDelete: (id: string) => Promise<void>;
}

export const DeleteKeyDialog: React.FC<Props> = ({ keyData, onClose, onDelete }) => {
  const { t } = useTranslation();
  const notify = useNotify();
  // the name stays in the text while the dialog fades out
  const [name, setName] = useState('');
  if (keyData && keyData.name !== name) setName(keyData.name);

  const confirm = async () => {
    if (!keyData) return;
    onClose();
    try {
      await onDelete(keyData.id);
    } catch (e) {
      notify(companionErrorText(t, e, t('server.admin.error_delete_failed')), 'error');
    }
  };

  return (
    <ConfirmDialog
      open={keyData !== null}
      title={t('server.admin.delete_key')}
      message={t('server.admin.delete_confirm', { name })}
      confirmText={t('common.delete')}
      confirmColor="error"
      onConfirm={() => void confirm()}
      onCancel={onClose}
    />
  );
};
