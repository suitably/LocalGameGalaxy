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
import { createLocalBeepSampler, LatencyCalibratorPanel } from '../../../modules/audio/latency';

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
          <LatencyCalibratorPanel
            deviceId=""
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
