import React from 'react';
import { useTranslation } from 'react-i18next';
import { useServerSetupLink } from '../../hooks/useServerSetupLink';
import { serverHost } from '../../lib/companion/serverAddress';
import { ConfirmDialog } from '../common/ConfirmDialog';

/** Asks before a link or QR code changes the companion server of this device (#1389). */
export const ServerSetupPrompt: React.FC = () => {
  const { t } = useTranslation();
  const { pending, accept, decline } = useServerSetupLink();
  if (!pending) return null;

  return (
    <ConfirmDialog
      open
      title={t('server.setup_link.title', { host: serverHost(pending.serverUrl) })}
      message={t('server.setup_link.desc', { url: pending.serverUrl })}
      confirmText={t('server.pairing.connect')}
      onConfirm={accept}
      onCancel={decline}
    />
  );
};
