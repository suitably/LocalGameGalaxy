import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Alert,
  alpha,
  Box,
  Typography,
  Button,
  List,
  ListItem,
  ListItemText,
  Switch,
  LinearProgress,
  IconButton,
  TextField,
} from '@mui/material';
import EditIcon from '@mui/icons-material/EditRounded';
import CheckIcon from '@mui/icons-material/CheckRounded';
import { enableOnlyMicrophone, requestAudioInputs } from './audioInputs';
import { MicrophoneAccessRequest } from './MicrophoneAccessRequest';
import { MicrophoneManager } from './MicrophoneManager';
import { useMicrophoneAccess } from './useMicrophoneAccess';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { EmptyState } from '../../components/common/EmptyState';

const MicVolumeMeter: React.FC<{ deviceId: string }> = ({ deviceId }) => {
  const [volume, setVolume] = useState(0);

  useEffect(() => {
    let active = true;
    let animationFrame: number;
    const mic = new MicrophoneManager();

    const startMic = async () => {
      try {
        // start(deviceId, initialVolume, initialMuted)
        await mic.start(deviceId);

        const updateVolume = () => {
          if (!active) return;
          const v = mic.getCurrentVolume();
          // RMS ranges roughly 0 to 1, but typical voice is lower. Scale it up for visuals.
          setVolume(Math.min(100, v * 300));
          animationFrame = requestAnimationFrame(updateVolume);
        };
        updateVolume();
      } catch (e) {
        console.error('Failed to start mic meter', e);
      }
    };

    startMic();

    return () => {
      active = false;
      cancelAnimationFrame(animationFrame);
      mic.stop();
    };
  }, [deviceId]);

  return (
    <Box sx={{ width: 100, ml: 2, mr: 2 }}>
      <LinearProgress
        variant="determinate"
        value={volume}
        sx={{
          height: 8,
          borderRadius: 5,
          bgcolor: (theme) => alpha(theme.palette.text.primary, 0.1),
          '& .MuiLinearProgress-bar': {
            transition: 'transform 0.05s linear', // Make it fast and snappy
          },
        }}
      />
    </Box>
  );
};

/** Audio input devices: enable, rename and level meter (shared by app settings; keys MELODIQ_MIC_*). */
export const AudioInputSettings: React.FC = () => {
  const { t } = useTranslation();
  const { access, allow } = useMicrophoneAccess();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  /** `denied`: the permission was refused; `unavailable`: no microphone could be opened. */
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'denied' | 'unavailable'>(
    'loading',
  );
  const [enabledMics, setEnabledMics] = useState<string[]>(() => {
    try {
      const stored = storage.getJson<string[]>(STORAGE_KEYS.MELODIQ_MIC_SLOTS, []);
      return stored.filter((id: string) => id);
    } catch {
      return [];
    }
  });
  const [customNames, setCustomNames] = useState<Record<string, string>>(() => {
    try {
      return storage.getJson<Record<string, string>>(STORAGE_KEYS.MELODIQ_MIC_NAMES, {});
    } catch {
      return {};
    }
  });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');

  const loadDevices = async () => {
    try {
      const { devices: found } = await requestAudioInputs();
      setDevices(found);
      setLoadState('ready');
      const enabled = enableOnlyMicrophone(found);
      if (enabled) setEnabledMics(enabled);
    } catch (e) {
      console.error('Could not load media devices', e);
      setDevices([]);
      const refused = e instanceof Error && e.name === 'NotAllowedError';
      setLoadState(refused ? 'denied' : 'unavailable');
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (access === 'open') loadDevices();
  }, [access]);

  const saveName = (deviceId: string) => {
    const newNames = { ...customNames, [deviceId]: editValue };
    setCustomNames(newNames);
    storage.setJson(STORAGE_KEYS.MELODIQ_MIC_NAMES, newNames);
    setEditingId(null);
  };

  const toggleMic = (deviceId: string) => {
    let newEnabled = [...enabledMics];
    if (newEnabled.includes(deviceId)) {
      newEnabled = newEnabled.filter((id) => id !== deviceId);
    } else {
      newEnabled.push(deviceId);
    }
    setEnabledMics(newEnabled);
    storage.setJson(STORAGE_KEYS.MELODIQ_MIC_SLOTS, newEnabled);
  };

  return (
    <Box>
      {access === 'open' && (
        <Box sx={{ display: 'flex', justifyContent: 'flex-end', mb: 2 }}>
          <Button variant="outlined" size="small" onClick={loadDevices}>
            {t('settings.audio.refresh')}
          </Button>
        </Box>
      )}

      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        {t('settings.audio.hint_enable')}
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
        {t('settings.audio.hint_order')}
      </Typography>

      {access === 'ask' && <MicrophoneAccessRequest onAllow={allow} />}
      {(loadState === 'denied' || loadState === 'unavailable') && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {t(`settings.audio.mic_${loadState}`)}
        </Alert>
      )}
      {loadState === 'ready' && devices.length === 0 && (
        <EmptyState dense message={t('settings.audio.no_devices')} />
      )}

      <List sx={{ bgcolor: 'background.paper', borderRadius: 2 }}>
        {devices.map((d, index) => {
          const isEnabled = enabledMics.includes(d.deviceId);
          const orderIndex = enabledMics.indexOf(d.deviceId);
          const isEditing = editingId === d.deviceId;
          const displayName =
            customNames[d.deviceId] || d.label || t('settings.audio.unknown_device');

          let subtext = t('settings.audio.disabled');
          if (isEnabled) {
            subtext = t('settings.audio.active', { n: orderIndex + 1 });
          }

          return (
            <ListItem key={d.deviceId} divider={index < devices.length - 1}>
              {isEditing ? (
                <Box sx={{ flexGrow: 1, display: 'flex', alignItems: 'center', mr: 2 }}>
                  <TextField
                    size="small"
                    fullWidth
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') saveName(d.deviceId);
                    }}
                    autoFocus
                    slotProps={{
                      htmlInput: {
                        'aria-label': `${t('settings.audio.rename_device')}: ${displayName}`,
                      },
                    }}
                  />
                  <IconButton onClick={() => saveName(d.deviceId)} aria-label={t('common.save')}>
                    <CheckIcon />
                  </IconButton>
                </Box>
              ) : (
                <>
                  <ListItemText
                    primary={displayName}
                    secondary={subtext}
                    sx={{ color: isEnabled ? 'text.primary' : 'text.disabled' }}
                  />
                  <IconButton
                    size="small"
                    aria-label={t('settings.audio.rename_device')}
                    onClick={() => {
                      setEditingId(d.deviceId);
                      setEditValue(displayName);
                    }}
                    sx={{ mr: 1, opacity: isEnabled ? 1 : 0.5 }}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                </>
              )}
              {isEnabled && !isEditing && <MicVolumeMeter deviceId={d.deviceId} />}
              <Switch edge="end" checked={isEnabled} onChange={() => toggleMic(d.deviceId)} />
            </ListItem>
          );
        })}
      </List>
    </Box>
  );
};
