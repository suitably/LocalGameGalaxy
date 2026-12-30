import React, { useCallback, useState } from 'react';
import { Alert, Button } from '@mui/material';
import NotificationsOffRoundedIcon from '@mui/icons-material/NotificationsOffRounded';
import { useTranslation } from 'react-i18next';
import { pushClient } from '../../lib/push/pushClient';
import { recommendedChoice } from '../../lib/push/notificationChannels';
import { DeviceChannelActiveAlert } from './DeviceChannelActiveAlert';
import { NotificationChannelChooser } from './NotificationChannelChooser';
import { pushAlertSx } from './pushAlertSx';
import { useNotificationChannel } from './useNotificationChannel';

interface PushNotificationBannerProps {
  gameId?: string;
  playerId?: string;
  showNtfyOption?: boolean;
  /** Replaces the collapsed "notifications are off" row, e.g. to close a surrounding dialog. */
  onDismiss?: () => void;
  /** Called once the user turned on the device channel or picked ntfy. */
  onChosen?: () => void;
}

export const PushNotificationBanner: React.FC<PushNotificationBannerProps> = ({
  showNtfyOption = true,
  onDismiss,
  onChosen,
}) => {
  const { t } = useTranslation();
  const { status, chosen, choose, enableDevice } = useNotificationChannel();
  const [dismissed, setDismissed] = useState(false);

  const handleEnable = useCallback(
    async (choice: 'device' | 'both') => {
      if (await enableDevice(choice)) onChosen?.();
    },
    [enableDevice, onChosen],
  );

  const handleChooseNtfy = useCallback(() => {
    choose('ntfy');
    onChosen?.();
  }, [choose, onChosen]);

  // Allowed here, but the messages go to the ntfy app: then this device gets none.
  if (status === 'active' && chosen !== 'ntfy') return <DeviceChannelActiveAlert />;

  if (dismissed) {
    return (
      <Alert
        icon={<NotificationsOffRoundedIcon />}
        severity="info"
        variant="outlined"
        sx={pushAlertSx}
        action={
          <Button
            size="small"
            onClick={() => setDismissed(false)}
            sx={{ textTransform: 'none', fontWeight: 700, whiteSpace: 'nowrap' }}
          >
            {t('settings.notify_set_up')}
          </Button>
        }
      >
        {t('settings.notify_off')}
      </Alert>
    );
  }

  return (
    <NotificationChannelChooser
      status={status}
      recommended={recommendedChoice(status)}
      showNtfy={showNtfyOption}
      chosen={chosen}
      ntfyUrl={pushClient.getUserNtfyUrl()}
      onEnableDevice={handleEnable}
      onChooseNtfy={handleChooseNtfy}
      onDismiss={onDismiss ?? (() => setDismissed(true))}
    />
  );
};
