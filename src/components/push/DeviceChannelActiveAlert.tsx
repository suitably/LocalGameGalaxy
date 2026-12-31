import React from 'react';
import { Alert, Button } from '@mui/material';
import CheckCircleRoundedIcon from '@mui/icons-material/CheckCircleRounded';
import { useTranslation } from 'react-i18next';
import { localNotificationPresenter } from '../../lib/notifications';
import { pushAlertSx } from './pushAlertSx';

/** This device shows notifications; the button sends one to try it. */
export const DeviceChannelActiveAlert: React.FC = () => {
  const { t } = useTranslation();
  const sendTest = () =>
    void localNotificationPresenter.showNotification({
      title: t('guessart.notificationTitle'),
      body: t('guessart.pushTestBody'),
      icon: '/pwa/icon_full.png',
    });

  return (
    <Alert
      icon={<CheckCircleRoundedIcon />}
      severity="success"
      variant="outlined"
      sx={pushAlertSx}
      action={
        <Button
          size="small"
          variant="outlined"
          color="success"
          onClick={sendTest}
          sx={{ textTransform: 'none', fontWeight: 600, whiteSpace: 'nowrap' }}
        >
          {t('guessart.pushTestButton')}
        </Button>
      }
    >
      {t('guessart.pushEnabled')}
    </Alert>
  );
};
