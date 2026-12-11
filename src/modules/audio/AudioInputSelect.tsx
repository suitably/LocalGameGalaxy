import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MenuItem, TextField } from '@mui/material';
import { MicrophoneManager } from './MicrophoneManager';
import { DEFAULT_INPUT_DEVICE, pickInputDevice } from './pickInputDevice';

interface AudioInputSelectProps {
  /** Selected device id; `''` is the system default microphone. */
  value: string;
  onChange: (deviceId: string) => void;
  /** Device preselected once the list is known (see `pickInputDevice`). */
  preferredId?: string;
  disabled?: boolean;
}

/** Dropdown of the available audio inputs. Asks for permission once so labels are filled. */
export const AudioInputSelect: React.FC<AudioInputSelectProps> = ({
  value,
  onChange,
  preferredId,
  disabled,
}) => {
  const { t } = useTranslation();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let list = await MicrophoneManager.getDevices();
        if (list.some((d) => !d.label)) {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((track) => track.stop());
          list = await MicrophoneManager.getDevices();
        }
        if (!alive) return;
        setDevices(list);
        onChange(
          pickInputDevice(
            list.map((d) => d.deviceId),
            preferredId,
          ),
        );
      } catch (e) {
        console.error('Could not load media devices', e);
      }
    })();
    return () => {
      alive = false;
    };
    // Runs once: the preselection must not override later user choices.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const real = devices.filter((d) => d.deviceId && d.deviceId !== 'default');
  const known = value === DEFAULT_INPUT_DEVICE || real.some((d) => d.deviceId === value);

  return (
    <TextField
      select
      fullWidth
      size="small"
      disabled={disabled}
      label={t('latencyCalibrator.device_label')}
      value={known ? value : DEFAULT_INPUT_DEVICE}
      onChange={(e) => onChange(e.target.value)}
      slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
    >
      <MenuItem value={DEFAULT_INPUT_DEVICE}>{t('latencyCalibrator.device_default')}</MenuItem>
      {real.map((d, i) => (
        <MenuItem key={d.deviceId} value={d.deviceId}>
          {d.label || t('latencyCalibrator.device_unnamed', { n: i + 1 })}
        </MenuItem>
      ))}
    </TextField>
  );
};
