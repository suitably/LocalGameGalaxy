import React from 'react';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  FormControlLabel,
  Switch,
  Typography,
} from '@mui/material';
import ExpandMoreIcon from '@mui/icons-material/ExpandMoreRounded';
import { useTranslation } from 'react-i18next';
import { SettingsResetButton } from '../../../components/settings';
import { CustomLayoutsEditor } from '../components/CustomLayoutsEditor';
import { useMelodiqSettings } from '../hooks/settingsContextCore';
import { resetSettingsState } from '../hooks/settingsStorage';

const DEV_SWITCHES = [
  ['showDebugOverlay', 'show_debug'],
  ['showDevSlider', 'show_dev_slider'],
  ['showVideoErrors', 'show_video_errors'],
] as const;

const Part: React.FC<React.PropsWithChildren<{ title: string }>> = ({ title, children }) => (
  <Accordion sx={{ '&:before': { display: 'none' } }}>
    <AccordionSummary expandIcon={<ExpandMoreIcon />}>
      <Typography variant="subtitle2" component="span">
        {title}
      </Typography>
    </AccordionSummary>
    <AccordionDetails sx={{ display: 'flex', flexDirection: 'column' }}>
      {children}
    </AccordionDetails>
  </Accordion>
);

/** Singer lanes, developer options, and the reset of all host settings (profiles stay). */
export const MelodiqAdvancedSection: React.FC = () => {
  const { t } = useTranslation();
  const { settings, updateSetting, resetSettings } = useMelodiqSettings();
  const p = (key: string) => t(`melodiq.settings_panel.${key}`);

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <Part title={p('custom_layouts')}>
        <CustomLayoutsEditor
          layouts={settings.customLayouts}
          onChange={(layouts) => updateSetting('customLayouts', layouts)}
        />
      </Part>
      <Part title={p('dev_options')}>
        {DEV_SWITCHES.map(([key, labelKey]) => (
          <FormControlLabel
            key={key}
            control={
              <Switch
                checked={settings[key]}
                onChange={(e) => updateSetting(key, e.target.checked)}
              />
            }
            label={p(labelKey)}
          />
        ))}
      </Part>
      <Box>
        <SettingsResetButton
          onReset={() => resetSettings(resetSettingsState(settings))}
          confirmMessage={p('reset_confirm')}
        />
      </Box>
    </Box>
  );
};
