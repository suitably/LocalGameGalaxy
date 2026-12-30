import React from 'react';
import {
  Box,
  Chip,
  Divider,
  List,
  ListItemButton,
  ListItemText,
  Paper,
  Radio,
  Stack,
  Typography,
} from '@mui/material';
import DoneAllRoundedIcon from '@mui/icons-material/DoneAllRounded';
import NotificationsActiveRoundedIcon from '@mui/icons-material/NotificationsActiveRounded';
import ShieldRoundedIcon from '@mui/icons-material/ShieldRounded';
import { useTranslation } from 'react-i18next';
import type { DeviceChannelStatus, NotificationChoice } from '../../lib/push/notificationChannels';

interface OptionRowProps {
  icon: React.ReactNode;
  title: string;
  badge?: string;
  text: string;
  selected: boolean;
  selectable: boolean;
  onSelect: () => void;
}

const OptionRow: React.FC<OptionRowProps> = ({
  icon,
  title,
  badge,
  text,
  selected,
  selectable,
  onSelect,
}) => (
  <ListItemButton
    role="radio"
    aria-checked={selected}
    aria-disabled={!selectable}
    selected={selected}
    disableRipple={!selectable}
    onClick={selectable ? onSelect : undefined}
    sx={{ alignItems: 'flex-start', gap: 1.5, px: 2, py: 1.5 }}
  >
    <Box sx={{ display: 'flex', pt: 0.25, opacity: selectable ? 1 : 0.5 }}>{icon}</Box>
    <ListItemText
      sx={{ m: 0 }}
      primary={
        <Stack
          direction="row"
          useFlexGap
          sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5 }}
        >
          <Typography
            variant="body1"
            sx={{ fontWeight: 600, color: selectable ? 'text.primary' : 'text.secondary' }}
          >
            {title}
          </Typography>
          {badge && <Chip size="small" color="primary" variant="outlined" label={badge} />}
        </Stack>
      }
      secondary={text}
    />
    <Radio
      checked={selected}
      disabled={!selectable}
      tabIndex={-1}
      disableRipple
      sx={{ p: 0, mt: 0.25 }}
      slotProps={{ input: { 'aria-hidden': true } }}
    />
  </ListItemButton>
);

interface NotificationOptionListProps {
  status: DeviceChannelStatus;
  recommended: NotificationChoice;
  selected: NotificationChoice | null;
  showNtfy: boolean;
  showBoth: boolean;
  onSelect: (choice: NotificationChoice) => void;
}

/** "How would you like to be notified?" with its options; the only place that asks. */
export const NotificationOptionList: React.FC<NotificationOptionListProps> = ({
  status,
  recommended,
  selected,
  showNtfy,
  showBoth,
  onSelect,
}) => {
  const { t } = useTranslation();
  const deviceSelectable = status === 'available' || status === 'active';
  const deviceText: Record<DeviceChannelStatus, string> = {
    active: t('settings.notify_device_allowed'),
    available: t('settings.notify_device_desc'),
    'install-first': t('guessart.pushIosInstall'),
    blocked: t('settings.notify_device_blocked'),
    unsupported: t('settings.notify_device_unsupported'),
  };
  const row = (choice: NotificationChoice, selectable: boolean) => ({
    badge: recommended === choice ? t('settings.notify_recommended') : undefined,
    selected: selected === choice,
    selectable,
    onSelect: () => onSelect(choice),
  });

  return (
    <>
      <Box>
        <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
          {t('settings.notify_choice_title')}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {t('settings.notify_choice_hint')}
        </Typography>
      </Box>

      <Paper variant="outlined" sx={{ borderRadius: 2, overflow: 'hidden' }}>
        <List role="radiogroup" aria-label={t('settings.notify_choice_title')} disablePadding>
          <OptionRow
            icon={<NotificationsActiveRoundedIcon color="primary" />}
            title={t('settings.notify_device_title')}
            text={deviceText[status]}
            {...row('device', deviceSelectable)}
          />
          {showNtfy && (
            <>
              <Divider component="li" />
              <OptionRow
                icon={<ShieldRoundedIcon color="info" />}
                title={t('settings.notify_ntfy_title')}
                text={t('settings.notify_ntfy_desc')}
                {...row('ntfy', true)}
              />
            </>
          )}
          {showBoth && (
            <>
              <Divider component="li" />
              <OptionRow
                icon={<DoneAllRoundedIcon color="success" />}
                title={t('settings.notify_both_title')}
                text={t('settings.notify_both_desc')}
                {...row('both', deviceSelectable)}
              />
            </>
          )}
        </List>
      </Paper>
    </>
  );
};
