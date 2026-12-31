import React from 'react';
import { Box, Button, Typography } from '@mui/material';
import FolderOpenIcon from '@mui/icons-material/FolderOpenRounded';
import { useTranslation } from 'react-i18next';
import { SettingSwitch } from '../../../../components/settings';
import { useMelodiqSettings } from '../../hooks/settingsContextCore';
import { isDeviceSongHost } from '../../../../lib/deviceSongs';
import { DeviceSongOptions } from './DeviceSongOptions';
import { useSongs } from '../../hooks/useSongsCore';

/** What Melodiq adds to the invite: the score board's QR code, the songs on this device and the local song folder. */
export const ConnectionOptions: React.FC = () => {
  const { t } = useTranslation();
  const { settings, updateSetting } = useMelodiqSettings();
  const { localLibrary } = useSongs();
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <SettingSwitch
        checked={settings.showScoreboardQrCode}
        onChange={(on) => updateSetting('showScoreboardQrCode', on)}
        label={t('melodiq.settings_panel.show_scoreboard_qr')}
        description={t('melodiq.settings_panel.show_scoreboard_qr_desc')}
      />
      {isDeviceSongHost() && <DeviceSongOptions />}
      {localLibrary.isSupported && (
        <Box>
          <Button
            variant="outlined"
            startIcon={<FolderOpenIcon />}
            onClick={localLibrary.selectFolder}
          >
            {localLibrary.hasFolder
              ? t('melodiq.change_local_folder')
              : t('melodiq.open_local_folder')}
          </Button>
          <Typography variant="body2" color="text.secondary" mt={0.5}>
            {localLibrary.hasFolder
              ? `${localLibrary.folderName} (${localLibrary.localSongs.length} Songs)`
              : t('melodiq.local_folder_desc')}
          </Typography>
        </Box>
      )}
    </Box>
  );
};
