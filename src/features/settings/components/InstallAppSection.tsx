import React from 'react';
import { Button } from '@mui/material';
import InstallMobileIcon from '@mui/icons-material/InstallMobileRounded';
import { useTranslation } from 'react-i18next';
import { PWAInstallDialog } from '../../../components/pwa';
import { SettingsSection } from '../../../components/settings';
import { usePWAInstall } from '../../../hooks/usePWAInstall';

/** About page: installs the app, also after the hub's banner was closed. Hidden when it cannot be installed. */
export const InstallAppSection: React.FC = () => {
  const { t } = useTranslation();
  const { isStandalone, isInstallable, installApp, showIOSGuide, setShowIOSGuide } =
    usePWAInstall();
  if (isStandalone || !isInstallable) return null;
  return (
    <SettingsSection
      id="install-app"
      title={t('app.install_pwa')}
      description={t('app.install_pwa_settings')}
      icon={<InstallMobileIcon color="primary" />}
    >
      <Button variant="outlined" startIcon={<InstallMobileIcon />} onClick={installApp}>
        {t('app.install_pwa_short')}
      </Button>
      <PWAInstallDialog open={showIOSGuide} onClose={() => setShowIOSGuide(false)} />
    </SettingsSection>
  );
};
