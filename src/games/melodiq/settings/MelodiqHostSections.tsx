import React from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SettingSlider, SettingSwitch, SettingToggleGroup } from '../../../components/settings';
import { AudioSettingsSection } from '../components/AudioSettingsSection';
import { AutoplaySettings } from '../components/AutoplaySettings';
import { DisplaySettingsSection } from '../components/DisplaySettingsSection';
import { FallbackBackgroundField } from '../components/FallbackBackgroundField';
import { LyricsSettingsSection } from '../components/LyricsSettingsSection';
import { YouTubeConsentSetting } from '../components/YouTubeConsentSetting';
import { useMelodiqSettings } from '../hooks/settingsContextCore';

/**
 * The host's settings, one component per card of `definition.tsx` (#2365). They share this file,
 * so they load together and no card pushes the others down later.
 */
const Stack: React.FC<React.PropsWithChildren> = ({ children }) => (
  <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{children}</Box>
);

/** Playback mode, volumes and microphone delay: what a host changes during a party. */
export const MelodiqSoundSection: React.FC = () => {
  const { settings, updateSetting } = useMelodiqSettings();
  return (
    <Stack>
      <AudioSettingsSection settings={settings} onUpdateSetting={updateSetting} />
    </Stack>
  );
};

export const MelodiqLyricsSection: React.FC = () => {
  const { settings, updateSetting } = useMelodiqSettings();
  return (
    <Stack>
      <LyricsSettingsSection settings={settings} onUpdateSetting={updateSetting} />
    </Stack>
  );
};

/** Background, note lines and QR code of the stage. */
export const MelodiqScreenSection: React.FC = () => {
  const { t } = useTranslation();
  const { settings, updateSetting } = useMelodiqSettings();
  return (
    <Stack>
      <SettingSwitch
        checked={settings.hideBackgroundVideo}
        onChange={(checked) => updateSetting('hideBackgroundVideo', checked)}
        label={t('melodiq.settings_panel.hide_video')}
      />
      <YouTubeConsentSetting />
      <FallbackBackgroundField
        value={settings.fallbackBackgroundUrl || ''}
        onChange={(url) => updateSetting('fallbackBackgroundUrl', url)}
      />
      <DisplaySettingsSection settings={settings} onUpdateSetting={updateSetting} />
    </Stack>
  );
};

/** Points of golden notes and the delay before the next song. */
export const MelodiqScoringSection: React.FC = () => {
  const { t } = useTranslation();
  const { settings, updateSetting } = useMelodiqSettings();
  return (
    <Stack>
      <SettingSlider
        label={`${t('melodiq.settings_panel.golden_multiplier')}: ${settings.goldenNoteMultiplier}x`}
        description={t('melodiq.settings_panel.golden_multiplier_desc')}
        value={settings.goldenNoteMultiplier}
        onChange={(_, val) => updateSetting('goldenNoteMultiplier', val as number)}
        min={1.0}
        max={5.0}
        step={0.5}
        marks
        valueLabelDisplay="auto"
      />
      <AutoplaySettings
        noPlayersDelay={settings.autoplayNoPlayersDelay}
        withPlayersDelay={settings.autoplayWithPlayersDelay}
        onNoPlayersDelayChange={(s) => updateSetting('autoplayNoPlayersDelay', s)}
        onWithPlayersDelayChange={(s) => updateSetting('autoplayWithPlayersDelay', s)}
      />
    </Stack>
  );
};

/** View and card size of the song library. */
export const MelodiqSongListSection: React.FC = () => {
  const { t } = useTranslation();
  const { settings, updateSetting } = useMelodiqSettings();
  const p = (key: string) => t(`melodiq.settings_panel.${key}`);
  return (
    <Stack>
      <SettingToggleGroup
        pill
        title={p('default_view')}
        value={settings.defaultViewMode || 'list'}
        options={[
          { value: 'list', label: p('list_view') },
          { value: 'grid', label: p('grid_view') },
        ]}
        onChange={(val) => updateSetting('defaultViewMode', val)}
        description={p('default_view_desc')}
      />
      <SettingToggleGroup
        pill
        title={p('card_size')}
        value={settings.cardSize}
        options={[
          { value: 'small', label: p('small') },
          { value: 'medium', label: p('medium') },
          { value: 'large', label: p('large') },
          { value: 'custom', label: p('custom') },
        ]}
        onChange={(val) => updateSetting('cardSize', val)}
      />
      {settings.cardSize === 'custom' && (
        <SettingSlider
          label={`${p('max_items')}: ${settings.customTarget}`}
          description={p('max_items_desc')}
          value={settings.customTarget}
          onChange={(_, val) => updateSetting('customTarget', val as number)}
          min={1}
          max={12}
          step={1}
          marks
          valueLabelDisplay="auto"
        />
      )}
    </Stack>
  );
};

export { MelodiqAdvancedSection } from './MelodiqAdvancedSection';
