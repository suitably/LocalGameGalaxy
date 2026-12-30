import React, { useState } from 'react';
import { Button, Stack } from '@mui/material';
import OpenInNewRoundedIcon from '@mui/icons-material/OpenInNewRounded';
import { useTranslation } from 'react-i18next';
import type { DeviceChannelStatus, NotificationChoice } from '../../lib/push/notificationChannels';
import { NotificationOptionList } from './NotificationOptionList';

interface NotificationChannelChooserProps {
  status: DeviceChannelStatus;
  recommended: NotificationChoice;
  showNtfy: boolean;
  /** The stored choice, `null` while nothing was chosen. */
  chosen: NotificationChoice | null;
  ntfyUrl: string;
  /** Must trigger the system permission prompt directly (it needs the tap as user gesture). */
  onEnableDevice: (choice: 'device' | 'both') => void;
  onChooseNtfy: () => void;
  onDismiss: () => void;
}

const buttonSx = { textTransform: 'none', fontWeight: 700 } as const;

/**
 * Asks how the user wants to be notified before the browser's own permission prompt appears, so
 * a "no" here never burns the one-time system prompt.
 */
export const NotificationChannelChooser: React.FC<NotificationChannelChooserProps> = ({
  status,
  recommended,
  showNtfy,
  chosen,
  ntfyUrl,
  onEnableDevice,
  onChooseNtfy,
  onDismiss,
}) => {
  const { t } = useTranslation();
  const deviceSelectable = status === 'available' || status === 'active';
  // Only what was tapped here is kept; until then the stored choice shows, also when it changes.
  const [picked, setPicked] = useState<NotificationChoice | null>(null);
  const offered = (choice: NotificationChoice | null) =>
    choice === 'device' || showNtfy ? choice : null;
  const selected = picked ?? offered(chosen) ?? offered(recommended);

  return (
    <Stack spacing={2} sx={{ width: '100%' }}>
      <NotificationOptionList
        status={status}
        recommended={recommended}
        selected={selected}
        showNtfy={showNtfy}
        // Setting up both takes the settings page; here it only shows when it is the stored choice.
        showBoth={showNtfy && chosen === 'both'}
        onSelect={setPicked}
      />

      <Stack spacing={0.5}>
        {selected === 'ntfy' ? (
          <Button
            fullWidth
            size="large"
            variant="contained"
            component="a"
            href={ntfyUrl}
            target="_blank"
            rel="noopener noreferrer"
            endIcon={<OpenInNewRoundedIcon />}
            onClick={onChooseNtfy}
            sx={buttonSx}
          >
            {t('settings.ntfy_subscribe_btn')}
          </Button>
        ) : (
          <Button
            fullWidth
            size="large"
            variant="contained"
            disabled={!selected || !deviceSelectable}
            onClick={selected ? () => onEnableDevice(selected) : undefined}
            sx={buttonSx}
          >
            {t('settings.notify_continue')}
          </Button>
        )}
        <Button fullWidth color="inherit" onClick={onDismiss} sx={buttonSx}>
          {t('settings.notify_not_now')}
        </Button>
      </Stack>
    </Stack>
  );
};
