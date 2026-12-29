import React, { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ScrollSafeSlider } from '../../../components/common/ScrollSafeSlider';
import { MicrophoneManager, type PitchResult } from '../audio/MicrophoneManager';
import { microphoneFailureOf, type MicrophoneFailure } from '../../../modules/audio';
import { getNoteName } from '../gameplay/logic/pitchLayout';
import { MIC_GAIN_MAX, MIC_GAIN_MIN, micGainFactor } from '../logic/clientProfile';
import { KEEP_COLORS } from '../../../lib/themeForcedColors';

interface LiveMicTestProps {
  deviceId: string;
  /** Input gain in percent (0–200). */
  gain: number;
  onGainChange: (percent: number) => void;
  /** The microphone has opened or failed to; keep the function stable, a new one reopens it. */
  onSettled: () => void;
}

/** Volume meter, detected note and input-gain slider for the selected microphone. */
export const LiveMicTest: React.FC<LiveMicTestProps> = ({
  deviceId,
  gain,
  onGainChange,
  onSettled,
}) => {
  const { t } = useTranslation();
  const [volume, setVolume] = useState(0);
  const [pitch, setPitch] = useState<PitchResult | null>(null);
  const [failure, setFailure] = useState<MicrophoneFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  const micRef = useRef<MicrophoneManager | null>(null);
  const gainRef = useRef(micGainFactor(gain));

  useEffect(() => {
    gainRef.current = micGainFactor(gain);
    micRef.current?.setGain(gainRef.current);
  }, [gain]);

  useEffect(() => {
    let mounted = true;
    let animFrame = 0;
    let lastTime = 0;
    const mic = new MicrophoneManager();
    micRef.current = mic;

    mic
      .start(deviceId || undefined, gainRef.current)
      .then(() => {
        if (!mounted) {
          mic.stop();
          return;
        }
        onSettled();

        const loop = () => {
          if (!mounted) return;
          const now = performance.now();
          if (now - lastTime > 33) {
            setVolume(mic.getCurrentVolume());
            setPitch(mic.getPitch());
            lastTime = now;
          }
          animFrame = requestAnimationFrame(loop);
        };
        loop();
      })
      .catch((err) => {
        console.warn('MicTest failed to start:', err);
        if (!mounted) return;
        setFailure(microphoneFailureOf(err));
        onSettled();
      });

    return () => {
      mounted = false;
      cancelAnimationFrame(animFrame);
      if (micRef.current === mic) micRef.current = null;
      mic.stop();
      setFailure(null);
    };
  }, [deviceId, attempt, onSettled]);

  return (
    <Box sx={{ mt: 3, p: 2, bgcolor: 'action.disabledBackground', borderRadius: 2 }}>
      <Typography variant="caption" color="text.secondary" sx={{ mb: 1, display: 'block' }}>
        {t('melodiq.settings_panel.live_test')}
      </Typography>
      {failure && (
        <Alert
          severity="warning"
          sx={{ mb: 1 }}
          action={
            <Button color="inherit" onClick={() => setAttempt((n) => n + 1)}>
              {t('melodiq.mic_failed.retry')}
            </Button>
          }
        >
          {t(failure === 'denied' ? 'melodiq.mic_failed.denied' : 'melodiq.mic_failed.unavailable')}
        </Alert>
      )}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
        <Box
          sx={{
            flex: 1,
            height: 10,
            bgcolor: 'action.selected',
            borderRadius: 5,
            overflow: 'hidden',
          }}
        >
          <Box
            sx={{
              width: `${Math.min(100, volume * 100)}%`,
              height: '100%',
              bgcolor: 'success.main',
              transition: 'width 0.1s',
              ...KEEP_COLORS,
            }}
          />
        </Box>
        <Typography
          sx={{
            minWidth: 50,
            textAlign: 'right',
            fontFamily: 'monospace',
            fontVariantNumeric: 'tabular-nums',
            color: pitch ? 'secondary.main' : 'text.secondary',
          }}
        >
          {pitch ? getNoteName(pitch.note) : '--'}
        </Typography>
      </Box>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        {t('melodiq.settings_panel.mic_gain', {
          percent: gain,
        })}
      </Typography>
      <ScrollSafeSlider
        value={gain}
        min={MIC_GAIN_MIN}
        max={MIC_GAIN_MAX}
        step={5}
        marks={[{ value: 100 }]}
        onChange={(_, v) => onGainChange(Array.isArray(v) ? v[0] : v)}
        aria-label={t('melodiq.settings_panel.mic_gain_label')}
        valueLabelDisplay="auto"
        valueLabelFormat={(v) => `${v} %`}
      />
      <Typography variant="caption" color="text.secondary">
        {t('melodiq.settings_panel.mic_gain_hint')}
      </Typography>
    </Box>
  );
};
