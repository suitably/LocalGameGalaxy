import React, { useCallback, useId, useState } from 'react';
import {
  Box,
  Button,
  Typography,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Paper,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useClientEngine } from '../phoneClientContext';
import { MicrophoneManager } from '../audio/MicrophoneManager';
import { MicrophoneAccessRequest, useMicrophoneAccess } from '../../../modules/audio';
import { RemoteLatencyCalibrator } from './RemoteLatencyCalibrator';
import { LiveMicTest } from './LiveMicTest';
import { MIC_GAIN_DEFAULT } from '../logic/clientProfile';
import { singerColor } from '../logic/singerColor';
import { KEEP_COLORS } from '../../../lib/themeForcedColors';

type DisplayMode = 'lyrics' | 'self' | 'all';

interface ClientSettingsProps {
  /** Called after Save / on Cancel. Omit when embedded in a settings section (no back button). */
  onBack?: () => void;
  /** Label of the back button (default: Cancel). */
  backLabel?: string;
}

export const ClientSettings: React.FC<ClientSettingsProps> = ({ onBack, backLabel }) => {
  const { t } = useTranslation();
  const microphoneLabelId = useId();
  const displayModeLabelId = useId();
  const { clientProfile, updateClientProfile, sendClientCommand, activeSongId } = useClientEngine();

  const [name, setName] = useState(clientProfile.name);
  const [hue, setHue] = useState(clientProfile.hue);
  const [deviceId, setDeviceId] = useState(clientProfile.micDeviceId || '');
  const [displayMode, setDisplayMode] = useState<DisplayMode>(
    clientProfile.displayMode || 'lyrics',
  );
  const [latency, setLatency] = useState(clientProfile.latency || 0);
  const [micGain, setMicGain] = useState(clientProfile.micGain ?? MIC_GAIN_DEFAULT);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const { access, allow } = useMicrophoneAccess();
  // The level meter opens the microphone; the names are readable once it has (#2201)
  const loadDevices = useCallback(async () => {
    // Without HTTPS the browser has no device list at all; the level meter says what is wrong
    setDevices(await MicrophoneManager.getDevices().catch(() => []));
  }, []);

  const handleSave = () => {
    updateClientProfile({
      name,
      hue,
      micDeviceId: deviceId || undefined,
      displayMode,
      latency,
      micGain,
    });
    onBack?.();
  };

  return (
    <Box
      sx={{ p: { xs: 1.5, sm: 2 }, minHeight: '100%', display: 'flex', flexDirection: 'column' }}
    >
      <Paper
        sx={{ p: { xs: 2, sm: 3 }, display: 'flex', flexDirection: 'column', gap: 2.5, flex: 1 }}
      >
        <TextField
          label={t('melodiq.name')}
          value={name}
          onChange={(e) => setName(e.target.value)}
          variant="outlined"
          fullWidth
        />

        <Box>
          <Typography gutterBottom color="text.secondary" sx={{ mb: 1 }}>
            {t('melodiq.color')}
          </Typography>
          <input
            type="range"
            aria-label={t('melodiq.color')}
            min="0"
            max="360"
            value={hue}
            onChange={(e) => setHue(Number(e.target.value))}
            style={{ width: '100%' }}
          />
          <Box
            sx={{
              mt: 2,
              width: '100%',
              height: 40,
              borderRadius: 2,
              // The piece colour the host and the TV show for this hue
              bgcolor: singerColor(hue),
              ...KEEP_COLORS,
            }}
          />
        </Box>

        {access === 'ask' && <MicrophoneAccessRequest onAllow={allow} />}
        {access === 'open' && (
          <FormControl fullWidth sx={{ mt: 2 }}>
            <InputLabel id={microphoneLabelId}>{t('melodiq.microphone')}</InputLabel>
            <Select
              labelId={microphoneLabelId}
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              label={t('melodiq.microphone')}
            >
              <MenuItem value="">
                <em>{t('melodiq.default_mic')}</em>
              </MenuItem>
              {devices.map((d) => (
                <MenuItem key={d.deviceId} value={d.deviceId}>
                  {d.label || `Microphone (ID: ${d.deviceId.substring(0, 5)})`}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}

        <FormControl fullWidth sx={{ mt: 2 }}>
          <InputLabel id={displayModeLabelId}>{t('melodiq.display_mode')}</InputLabel>
          <Select
            labelId={displayModeLabelId}
            value={displayMode}
            onChange={(e) => setDisplayMode(e.target.value as DisplayMode)}
            label={t('melodiq.display_mode')}
          >
            <MenuItem value="lyrics">{t('melodiq.display_lyrics_only')}</MenuItem>
            <MenuItem value="self">{t('melodiq.display_self_pitch')}</MenuItem>
            <MenuItem value="all">{t('melodiq.display_all_pitch')}</MenuItem>
          </Select>
        </FormControl>

        <Box sx={{ mt: 2, p: 2, bgcolor: 'action.disabledBackground', borderRadius: 2 }}>
          <Typography variant="subtitle1" sx={{ mb: 1 }}>
            {t('melodiq.settings_panel.sync_latency')}
          </Typography>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mb: 2, fontVariantNumeric: 'tabular-nums' }}
          >
            {t('melodiq.settings_panel.latency_offset', {
              ms: latency,
            })}
          </Typography>
          {activeSongId ? (
            <Typography variant="body2" color="error">
              {t('melodiq.settings_panel.calibrate_blocked')}
            </Typography>
          ) : (
            <RemoteLatencyCalibrator
              deviceId={deviceId}
              sendClientCommand={sendClientCommand}
              onComplete={(ms) => setLatency(ms)}
            />
          )}
        </Box>

        {access === 'open' && (
          <LiveMicTest
            deviceId={deviceId}
            gain={micGain}
            onGainChange={setMicGain}
            onSettled={loadDevices}
          />
        )}

        <Box sx={{ flex: 1 }} />

        <Box sx={{ display: 'flex', gap: 2, mt: 2 }}>
          {onBack && (
            <Button variant="outlined" onClick={onBack} fullWidth>
              {backLabel ?? t('common.cancel')}
            </Button>
          )}
          <Button variant="contained" onClick={handleSave} fullWidth>
            {t('common.save')}
          </Button>
        </Box>
      </Paper>
    </Box>
  );
};
