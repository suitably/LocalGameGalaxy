import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Typography,
} from '@mui/material';
import SpeedIcon from '@mui/icons-material/SpeedRounded';
import { useTranslation } from 'react-i18next';
import { useMelodiqSettings } from '../hooks/settingsContextCore';
import { clampMicLatency } from '../logic/micLatency';
import { AudioInputSelect } from '../../../modules/audio';
import { STORAGE_KEYS } from '../../../lib/storage';
import { createLocalBeepSampler, LatencyCalibratorPanel } from '../../../modules/audio/latency';
import { readSlotList } from '../logic/persistedState';

interface LatencyCalibratorDialogProps {
  open: boolean;
  onClose: () => void;
}

/** Host side: this device plays the beep and its own microphone measures it. */
export const LatencyCalibratorDialog: React.FC<LatencyCalibratorDialogProps> = ({
  open,
  onClose,
}) => {
  const { t } = useTranslation();
  const { updateSetting } = useMelodiqSettings();
  const [detectedLatency, setDetectedLatency] = useState<number | null>(null);
  const [deviceId, setDeviceId] = useState('');
  // The microphone Melodiq sings with for the first local singer is the first enabled slot.
  const currentMic = useMemo(
    () => readSlotList(STORAGE_KEYS.MELODIQ_MIC_SLOTS).find(Boolean) ?? '',
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [open],
  );
  const sampler = useMemo(() => createLocalBeepSampler(), []);

  useEffect(() => () => sampler.dispose(), [sampler]);

  const handleClose = () => {
    setDetectedLatency(null);
    sampler.dispose();
    onClose();
  };

  const handleApply = () => {
    if (detectedLatency === null) return;
    updateSetting('micLatency', clampMicLatency(detectedLatency));
    handleClose();
  };

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <SpeedIcon color="primary" />
        {t('melodiq.settings_panel.latency_calibrator_title')}
      </DialogTitle>

      <DialogContent dividers>
        <Typography variant="body2" color="text.secondary">
          {t('melodiq.settings_panel.latency_calibrator_help')}
        </Typography>
        {open && (
          <AudioInputSelect
            value={deviceId}
            onChange={(id) => {
              setDeviceId(id);
              setDetectedLatency(null);
            }}
            preferredId={currentMic}
          />
        )}
        {open && (
          <LatencyCalibratorPanel
            deviceId={deviceId}
            onComplete={setDetectedLatency}
            measureOneSample={sampler.measureOneSample}
          />
        )}
      </DialogContent>

      <DialogActions>
        <Button onClick={handleClose}>{t('common.cancel')}</Button>
        {detectedLatency !== null && (
          <Button variant="contained" onClick={handleApply}>
            {t('common.save')} ({detectedLatency} ms)
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
