import React from 'react';
import { useTranslation } from 'react-i18next';
import { SettingSwitch } from '../../../components/settings';
import { isSettingVisible, type SettingsSectionProps } from './settingsSectionTypes';

/** Note names and scoreboard QR code switches. */
export const DisplaySettingsSection: React.FC<SettingsSectionProps> = ({
  settings,
  onUpdateSetting,
  visibleKeys,
}) => {
  const { t } = useTranslation();
  return (
    <>
      {isSettingVisible(visibleKeys, 'showNoteLabels') && (
        <SettingSwitch
          checked={settings.showNoteLabels ?? false}
          onChange={(checked) => onUpdateSetting('showNoteLabels', checked)}
          label={t('melodiq.settings_panel.show_pitch')}
        />
      )}
      {isSettingVisible(visibleKeys, 'showScoreboardQrCode') && (
        <SettingSwitch
          checked={settings.showScoreboardQrCode ?? false}
          onChange={(checked) => onUpdateSetting('showScoreboardQrCode', checked)}
          label={t('melodiq.settings_panel.show_scoreboard_qr')}
        />
      )}
    </>
  );
};
