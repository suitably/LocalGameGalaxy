import React, { useState } from 'react';
import { Box, Typography, Button, sliderClasses } from '@mui/material';
import SpeedIcon from '@mui/icons-material/SpeedRounded';
import { useTranslation } from 'react-i18next';
import { ScrollSafeSlider } from '../../../components/common/ScrollSafeSlider';
import { SettingToggleGroup } from '../../../components/settings';
import { LatencyCalibratorDialog } from './LatencyCalibratorDialog';
import { CommitSlider } from './CommitSlider';
import { isSettingVisible, type SettingsSectionProps } from './settingsSectionTypes';
import { MIC_LATENCY_MAX_MS, MIC_LATENCY_MIN_MS } from '../logic/micLatency';
import { callDirectVolume } from '../logic/playbackActions';

const LATENCY_MARKS = [0, 100, 250, 500].map((value) => ({ value, label: `${value}ms` }));

type VolumeKey = 'songVolume' | 'vocalsVolume' | 'masterVolume';

/** Playback mode, volumes and microphone latency. */
export const AudioSettingsSection: React.FC<SettingsSectionProps> = ({
  settings,
  onUpdateSetting,
  visibleKeys,
  commitMode = 'live',
}) => {
  const { t } = useTranslation();
  const [calibratorOpen, setCalibratorOpen] = useState(false);
  const mode = settings.audioPlaybackMode ?? 'separated';
  const isOriginal = mode === 'original';
  const show = (key: Parameters<typeof isSettingVisible>[1]) => isSettingVisible(visibleKeys, key);

  const volumeSlider = (key: VolumeKey, label: string, disabled = false) =>
    show(key) && (
      <CommitSlider
        label={(percent) => `${label}: ${percent}%`}
        value={Math.round((settings[key] ?? 1) * 100)}
        min={0}
        max={100}
        disabled={disabled}
        commitMode={commitMode}
        // Direct volume lets the player follow the drag without a settings round trip
        onValue={(percent) => callDirectVolume({ [key]: percent / 100 })}
        onCommit={(percent) => onUpdateSetting(key, percent / 100)}
      />
    );

  return (
    <>
      {show('audioPlaybackMode') && (
        <SettingToggleGroup
          title={t('melodiq.settings_panel.audio_playback_mode')}
          value={mode}
          options={[
            { value: 'separated', label: t('melodiq.settings_panel.mode_separated') },
            { value: 'original', label: t('melodiq.settings_panel.mode_original') },
          ]}
          onChange={(val) => onUpdateSetting('audioPlaybackMode', val)}
          description={
            mode === 'separated'
              ? t('melodiq.settings_panel.mode_separated_desc')
              : t('melodiq.settings_panel.mode_original_desc')
          }
        />
      )}

      {volumeSlider('songVolume', t('melodiq.settings_panel.song_volume'))}
      {show('vocalsVolume') && (
        <Box sx={{ opacity: isOriginal ? 0.5 : 1 }}>
          {volumeSlider(
            'vocalsVolume',
            t('melodiq.settings_panel.vocals_volume') +
              (isOriginal ? ` (${t('melodiq.settings_panel.disabled_in_original_mode')})` : ''),
            isOriginal,
          )}
        </Box>
      )}
      {volumeSlider('masterVolume', t('melodiq.settings_panel.master_volume'))}

      {show('micLatency') && (
        <Box sx={{ mt: 2 }}>
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 2,
              mb: 0.5,
            }}
          >
            <Typography gutterBottom sx={{ mb: 0, fontVariantNumeric: 'tabular-nums' }}>
              {t('melodiq.settings_panel.mic_latency')}: {settings.micLatency ?? 0} ms
            </Typography>
            <Button
              size="small"
              variant="outlined"
              startIcon={<SpeedIcon />}
              onClick={() => setCalibratorOpen(true)}
              sx={{ flexShrink: 0 }}
            >
              {t('melodiq.settings_panel.calibrate')}
            </Button>
          </Box>
          <ScrollSafeSlider
            aria-label={t('melodiq.settings_panel.mic_latency')}
            getAriaValueText={(value) => `${value} ms`}
            value={settings.micLatency ?? 0}
            onChange={(_, val) => onUpdateSetting('micLatency', val as number)}
            min={MIC_LATENCY_MIN_MS}
            max={MIC_LATENCY_MAX_MS}
            step={5}
            marks={LATENCY_MARKS}
            valueLabelDisplay="auto"
            sx={{
              width: '100%',
              // MUI centres a label on its mark; the last one would leave the card (#2428)
              [`& .${sliderClasses.markLabel}[data-index="${LATENCY_MARKS.length - 1}"]`]: {
                transform: 'translateX(-100%)',
              },
            }}
          />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            {t('melodiq.settings_panel.mic_latency_desc')}
          </Typography>
          <LatencyCalibratorDialog open={calibratorOpen} onClose={() => setCalibratorOpen(false)} />
        </Box>
      )}
    </>
  );
};
