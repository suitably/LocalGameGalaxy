import React from 'react';
import { useTranslation } from 'react-i18next';
import { SettingSwitch, SettingToggleGroup } from '../../../components/settings';
import { LYRICS_MIN_FIT_OPTIONS } from '../gameplay/logic/lyricsFit';
import { CommitSlider } from './CommitSlider';
import { isSettingVisible, type SettingsSectionProps } from './settingsSectionTypes';

const LINE_OPTIONS = [0, 1, 2, 3].map((n) => ({ value: n, label: String(n) }));

/** Lyrics size, zoom animation, line count and position. */
export const LyricsSettingsSection: React.FC<SettingsSectionProps> = ({
  settings,
  onUpdateSetting,
  visibleKeys,
  commitMode = 'live',
}) => {
  const { t } = useTranslation();
  const show = (key: Parameters<typeof isSettingVisible>[1]) => isSettingVisible(visibleKeys, key);
  const setScale = (value: number) => onUpdateSetting('lyricsScale', value);
  return (
    <>
      {show('lyricsScale') && (
        <CommitSlider
          label={(scale) =>
            `${t('melodiq.settings_panel.lyrics_scale')}: ${Math.round(scale * 100)}%`
          }
          description={t('melodiq.settings_panel.lyrics_scale_desc')}
          value={settings.lyricsScale ?? 1.0}
          commitMode={commitMode}
          onValue={setScale}
          onCommit={commitMode === 'release' ? setScale : undefined}
          min={0.5}
          max={3.0}
          step={0.1}
          marks
          valueLabelDisplay="auto"
        />
      )}

      {show('enableLyricsZoom') && (
        <SettingSwitch
          checked={settings.enableLyricsZoom ?? false}
          onChange={(checked) => onUpdateSetting('enableLyricsZoom', checked)}
          label={t('melodiq.settings_panel.lyrics_zoom')}
          description={t('melodiq.settings_panel.lyrics_zoom_desc')}
        />
      )}

      {show('lyricsLines') && (
        <SettingToggleGroup
          title={t('melodiq.settings_panel.lyrics_lines')}
          value={settings.lyricsLines ?? 2}
          options={LINE_OPTIONS}
          onChange={(val) => onUpdateSetting('lyricsLines', val)}
          description={t('melodiq.settings_panel.lyrics_lines_desc')}
        />
      )}

      {show('lyricsRows') && (
        <SettingToggleGroup
          title={t('melodiq.settings_panel.lyrics_rows')}
          value={settings.lyricsRows ?? 2}
          options={[
            { value: 1, label: t('melodiq.settings_panel.lyrics_rows_one') },
            { value: 2, label: t('melodiq.settings_panel.lyrics_rows_two') },
          ]}
          onChange={(val) => onUpdateSetting('lyricsRows', val)}
          description={t('melodiq.settings_panel.lyrics_rows_desc')}
        />
      )}

      {show('lyricsMinFit') && (
        <SettingToggleGroup
          title={t('melodiq.settings_panel.lyrics_min_size')}
          value={settings.lyricsMinFit ?? 0.6}
          options={LYRICS_MIN_FIT_OPTIONS.map((fit) => ({
            value: fit,
            label: `${Math.round(fit * 100)}%`,
          }))}
          onChange={(val) => onUpdateSetting('lyricsMinFit', val)}
          description={t('melodiq.settings_panel.lyrics_min_size_desc')}
        />
      )}

      {show('lyricsPosition') && (
        <SettingToggleGroup
          title={t('melodiq.settings_panel.lyrics_position')}
          value={settings.lyricsPosition ?? 'bottom'}
          options={[
            { value: 'bottom', label: t('melodiq.settings_panel.lyrics_position_bottom') },
            { value: 'center', label: t('melodiq.settings_panel.lyrics_position_center') },
          ]}
          onChange={(val) => onUpdateSetting('lyricsPosition', val)}
          description={t('melodiq.settings_panel.lyrics_position_desc')}
        />
      )}
    </>
  );
};
