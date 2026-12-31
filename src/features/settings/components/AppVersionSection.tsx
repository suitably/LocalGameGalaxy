import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@mui/material';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import { Capacitor } from '@capacitor/core';
import { useTranslation } from 'react-i18next';
import { SettingsSection } from '../../../components/settings';
import { useNotify } from '../../../hooks/notifyContextCore';
import { findAppUpdate } from '../../../lib/appUpdate';

/**
 * About page: installed version and the button that fetches the newest one (#2500). The Android
 * app brings its web build along, so there is nothing to fetch there.
 */
export const AppVersionSection: React.FC = () => {
  const { t } = useTranslation();
  const notify = useNotify();
  const [step, setStep] = useState<'idle' | 'checking' | 'downloading'>('idle');
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const update = async () => {
    setStep('checking');
    try {
      const found = await findAppUpdate(() => setStep('downloading'));
      // Whoever went on to a game meanwhile is asked there instead (`useAppUpdate`).
      if (!open.current) return;
      if (found) found.load();
      else notify(t('app_version.newest'), 'success');
    } catch {
      if (open.current) notify(t('app_version.failed'), 'error');
    }
    setStep('idle');
  };

  const installed = t('app_version.installed', { version: __APP_VERSION__ });
  const isNative = Capacitor.isNativePlatform();
  return (
    <SettingsSection
      id="app-version"
      title={t('app_version.title')}
      description={isNative ? installed : `${installed} ${t('app_version.desc')}`}
      icon={<RefreshRoundedIcon color="primary" />}
    >
      {!isNative && (
        <Button
          variant="outlined"
          startIcon={<RefreshRoundedIcon />}
          loading={step !== 'idle'}
          loadingPosition="start"
          onClick={() => void update()}
        >
          {t(`app_version.${step}`)}
        </Button>
      )}
    </SettingsSection>
  );
};
