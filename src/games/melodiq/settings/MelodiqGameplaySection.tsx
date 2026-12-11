import React from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SettingsResetButton } from '../../../components/settings';
import { GameSettingsPanel } from '../components/GameSettingsPanel';
import { useMelodiqSettings } from '../hooks/settingsContextCore';
import { resetSettingsState } from '../hooks/settingsStorage';
import { initMelodiqI18n } from '../i18n';

initMelodiqI18n();

/** Melodiq host gameplay settings with "reset to defaults" (profiles stay untouched). */
export const MelodiqGameplaySection: React.FC = () => {
  const { t } = useTranslation();
  const { settings, updateSetting, resetSettings } = useMelodiqSettings();

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      <GameSettingsPanel settings={settings} onUpdateSetting={updateSetting} />
      <Box>
        <SettingsResetButton
          onReset={() => resetSettings(resetSettingsState(settings))}
          confirmMessage={t('melodiq.settings_panel.reset_confirm')}
        />
      </Box>
    </Box>
  );
};
