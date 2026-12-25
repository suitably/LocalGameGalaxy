import React from 'react';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../common/ConfirmDialog';
import type { ConnectionReplaceGuard } from './useConnectionReplaceGuard';

export const ReplaceConnectionDialog: React.FC<{ guard: ConnectionReplaceGuard }> = ({ guard }) => {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      open={guard.replacing !== null}
      title={t('server.setup.replace_title')}
      message={t('server.setup.replace_message', { url: guard.replacing ?? '' })}
      confirmText={t('server.setup.replace_confirm')}
      confirmColor="warning"
      onConfirm={guard.accept}
      onCancel={guard.cancel}
    />
  );
};
