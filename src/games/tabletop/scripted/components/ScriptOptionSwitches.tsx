/**
 * The table settings a script offers (house rules, aids), in the setup and the settings dialog [ID: COMP-TABLETOP-SCRIPT-OPTIONS]
 */
import React from 'react';
import { Stack } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SettingSwitch } from '../../../../components/settings';
import { optionOn, type AnyGameScript, type ScriptOptions } from '../logic/scriptTypes';

interface ScriptOptionSwitchesProps {
  script: AnyGameScript;
  value: ScriptOptions;
  /** Missing: the switches are shown disabled. */
  onChange?: (next: ScriptOptions) => void;
}

export const ScriptOptionSwitches: React.FC<ScriptOptionSwitchesProps> = ({
  script,
  value,
  onChange,
}) => {
  const { t } = useTranslation();
  if (!script.options?.length) return null;
  return (
    <Stack gap={0.5} sx={{ mb: 2 }}>
      {script.options.map((option) => (
        <div key={option.id}>
          <SettingSwitch
            checked={optionOn(script.options, value, option.id)}
            disabled={!onChange}
            onChange={(on) => onChange?.({ ...value, [option.id]: on })}
            label={t(`games.tabletop.scripted.${option.label}`)}
            description={option.hint && t(`games.tabletop.scripted.${option.hint}`)}
          />
        </div>
      ))}
    </Stack>
  );
};
