import React from 'react';
import { Box, Button, FormControlLabel, Switch, Typography } from '@mui/material';
import FolderOpenIcon from '@mui/icons-material/FolderOpenRounded';
import { useTranslation } from 'react-i18next';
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
      <Box>
        <FormControlLabel
          control={
            <Switch
              checked={settings.showScoreboardQrCode}
              onChange={(e) => updateSetting('showScoreboardQrCode', e.target.checked)}
            />
          }
          label={t('melodiq.settings_panel.show_scoreboard_qr')}
        />
        <Typography variant="caption" color="text.secondary" display="block">
          {t('melodiq.settings_panel.show_scoreboard_qr_desc')}
        </Typography>
      </Box>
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
          <Typography variant="caption" color="text.secondary" display="block" mt={0.5}>
            {localLibrary.hasFolder
              ? `${localLibrary.folderName} (${localLibrary.localSongs.length} Songs)`
              : t('melodiq.local_folder_desc')}
          </Typography>
        </Box>
      )}
    </Box>
  );
};
