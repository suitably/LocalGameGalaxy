import React, { useState } from 'react';
import { Alert, Box, Button } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { recommendedChoice, type NotificationChoice } from '../../lib/push/notificationChannels';
import { getNtfyServerUrl, setNtfyServerUrl } from '../../lib/push/pushSettings';
import { DeviceChannelActiveAlert } from './DeviceChannelActiveAlert';
import { NotificationOptionList } from './NotificationOptionList';
import { NotificationServerSettings } from './NotificationServerSettings';
import { NtfySettingsSection } from './NtfySettingsSection';
import { pushAlertSx } from './pushAlertSx';
import { useNotificationChannel } from './useNotificationChannel';

/** One question, what the answer needs, and the servers behind it (#2363). */
export const NotificationSettings: React.FC = () => {
  const { t } = useTranslation();
  const { status, chosen, choose, enableDevice } = useNotificationChannel();
  const [ntfyServerUrl, setServerUrl] = useState(getNtfyServerUrl);

  const select = (choice: NotificationChoice) => {
    if (choice === 'ntfy') choose(choice);
    else void enableDevice(choice);
  };

  const usesDevice = chosen === 'device' || chosen === 'both';
  const usesNtfy = chosen === 'ntfy' || chosen === 'both';

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2.5 }}>
      <NotificationOptionList
        status={status}
        recommended={recommendedChoice(status)}
        selected={chosen}
        showNtfy
        showBoth
        onSelect={select}
      />

      {usesDevice && status === 'active' && <DeviceChannelActiveAlert />}
      {usesDevice && status === 'available' && (
        <Alert
          severity="warning"
          variant="outlined"
          sx={pushAlertSx}
          action={
            <Button
              size="small"
              color="inherit"
              onClick={() => select(chosen)}
              sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap' }}
            >
              {t('settings.notify_allow')}
            </Button>
          }
        >
          {t('settings.notify_permission_missing')}
        </Alert>
      )}

      {/* The key drops a test result that belongs to another server. */}
      {usesNtfy && <NtfySettingsSection key={ntfyServerUrl} serverUrl={ntfyServerUrl} />}

      <NotificationServerSettings
        ntfyServerUrl={ntfyServerUrl}
        onNtfyServerUrlChange={(url) => {
          setServerUrl(url);
          setNtfyServerUrl(url);
        }}
      />
    </Box>
  );
};
