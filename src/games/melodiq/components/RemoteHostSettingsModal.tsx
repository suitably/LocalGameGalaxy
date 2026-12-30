import React from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useClientEngine } from '../phoneClientContext';
import { AudioSettingsSection } from './AudioSettingsSection';
import { DisplaySettingsSection } from './DisplaySettingsSection';
import { LyricsSettingsSection } from './LyricsSettingsSection';
import { HOST_SETTING_KEYS } from '../logic/hostSettingsRpc';
import type { SettingsState } from '../hooks/settingsContextCore';
import type { HostSettings } from '../types';
import type { MelodiqRoomTransport } from '../hooks/useMelodiqRoomTransport';
import { useRemoteHostSettings } from '../hooks/useRemoteHostSettings';

/**
 * Lightweight host settings for an admin phone. It never touches the phone's own settings or
 * storage: it asks with `settings.get` on open, every change is a `settings.set` room event, and
 * the host answers with its values (`settings.state`). `room` is the phone's room transport.
 */
export const RemoteHostSettingsModal: React.FC<{ room: MelodiqRoomTransport | null }> = ({
  room,
}) => {
  const { t } = useTranslation();
  const { isHostSettingsOpen, setHostSettingsOpen } = useClientEngine();
  const { settings: hostSettings, set } = useRemoteHostSettings(room, isHostSettingsOpen);

  return (
    <Dialog
      open={isHostSettingsOpen}
      onClose={() => setHostSettingsOpen(false)}
      fullWidth
      maxWidth="sm"
      scroll="paper"
    >
      <DialogTitle>{t('melodiq.remote_host.title')}</DialogTitle>
      <DialogContent dividers>
        {!hostSettings ? (
          <Typography color="text.secondary">{t('melodiq.remote_host.loading')}</Typography>
        ) : (
          <HostSettingsForm settings={hostSettings} set={set} />
        )}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setHostSettingsOpen(false)}>{t('common.close')}</Button>
      </DialogActions>
    </Dialog>
  );
};

const HostSettingsForm: React.FC<{
  settings: HostSettings;
  set: (patch: Partial<HostSettings>) => void;
}> = ({ settings, set }) => {
  const { t } = useTranslation();
  const onUpdateSetting = <K extends keyof SettingsState>(key: K, value: SettingsState[K]) =>
    set({ [key]: value } as Partial<HostSettings>);
  const sectionProps = {
    settings,
    onUpdateSetting,
    visibleKeys: HOST_SETTING_KEYS,
    commitMode: 'release',
  } as const;

  // The same groups and order as in the host's own settings (definition.tsx)
  const groups = [
    ['sound', AudioSettingsSection],
    ['lyrics', LyricsSettingsSection],
    ['screen', DisplaySettingsSection],
  ] as const;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {groups.map(([id, Section]) => (
        <Box key={id}>
          <Typography variant="h6" component="h3">
            {t(`melodiq.settings_panel.sections.${id}`)}
          </Typography>
          <Section {...sectionProps} />
        </Box>
      ))}
    </Box>
  );
};
