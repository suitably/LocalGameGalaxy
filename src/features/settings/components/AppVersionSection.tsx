import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '@mui/material';
import RefreshRoundedIcon from '@mui/icons-material/RefreshRounded';
import { Capacitor } from '@capacitor/core';
import { useTranslation } from 'react-i18next';
import { SettingsSection } from '../../../components/settings';
import { useNotify } from '../../../hooks/notifyContextCore';
import { findAppUpdate, onAppUpdate, readyAppUpdate, type AppUpdate } from '../../../lib/appUpdate';
import { appBuildDate, appVersion } from '../../../lib/appVersion';
import { formatDate } from '../../../lib/utils/formatDate';

/**
 * About page: installed version with its date (#2502) and the button that looks for a newer one, then
 * offers to load it (#2500). The Android app brings its web build along, so there is nothing to look
 * for there.
 */
export const AppVersionSection: React.FC = () => {
  const { t, i18n } = useTranslation();
  const notify = useNotify();
  const [step, setStep] = useState<'idle' | 'checking' | 'downloading'>('idle');
  const [found, setFound] = useState<AppUpdate | null>(null);
  // The page's own word comes first: another tab may have activated the build meanwhile.
  const available = useSyncExternalStore(onAppUpdate, readyAppUpdate) ?? found;
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);

  const look = async () => {
    setStep('checking');
    try {
      const newer = await findAppUpdate(() => setStep('downloading'));
      // Whoever left meanwhile is asked on the hub (`useAppUpdate`).
      if (!open.current) return;
      setFound(newer);
      if (!newer) notify(t('app_version.newest'), 'success');
    } catch {
      if (open.current) notify(t('app_version.failed'), 'error');
    }
    setStep('idle');
  };

  const date = formatDate(appBuildDate(), i18n.language, { dateStyle: 'long' });
  const installed = date
    ? t('app_version.installed_dated', { version: appVersion(), date })
    : t('app_version.installed', { version: appVersion() });
  const isNative = Capacitor.isNativePlatform();
  const hint = available ? t('common.updateReady') : !isNative && t('app_version.desc');
  const busy = !available && step !== 'idle';
  return (
    <SettingsSection
      id="app-version"
      title={t('app_version.title')}
      description={hint ? `${installed} ${hint}` : installed}
      icon={<RefreshRoundedIcon color="primary" />}
    >
      {(available || !isNative) && (
        <Button
          variant={available ? 'contained' : 'outlined'}
          startIcon={<RefreshRoundedIcon />}
          loading={busy}
          loadingPosition="start"
          onClick={() => (available ? available.load() : void look())}
        >
          {available ? t('common.reloadPage') : t(`app_version.${step}`)}
        </Button>
      )}
    </SettingsSection>
  );
};
