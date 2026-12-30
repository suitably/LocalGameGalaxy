/**
 * Draw pot settings: mode, removal, draws per person, visibility [ID: DRAWPOT-SETTINGS-FIELDS]
 */
import React from 'react';
import { DrawLimitField } from './DrawLimitField';
import {
  Card,
  FormControlLabel,
  Stack,
  Switch,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { SettingSwitch } from '../../../components/settings';
import type { CreatePotForm } from '../hooks/useCreatePotForm';

export const PotSettingsFields: React.FC<{ form: CreatePotForm }> = ({ form }) => {
  const { t } = useTranslation();
  const santa = form.mode === 'secret-santa';
  return (
    <Card variant="outlined" sx={{ p: 2, borderRadius: 3 }}>
      <Stack spacing={2}>
        <ToggleButtonGroup
          exclusive
          fullWidth
          size="small"
          value={form.mode}
          onChange={(_, v) => v && form.setMode(v)}
          aria-label={t('drawpot.settings.mode')}
        >
          <ToggleButton value="pot">{t('drawpot.settings.modePot')}</ToggleButton>
          <ToggleButton value="secret-santa">{t('drawpot.settings.modeSanta')}</ToggleButton>
        </ToggleButtonGroup>
        <Typography variant="body2" color="text.secondary">
          {santa ? t('drawpot.settings.modeSantaHint') : t('drawpot.settings.modePotHint')}
        </Typography>
        {!santa && (
          <>
            <SettingSwitch
              strong
              checked={form.removeDrawn}
              onChange={form.setRemoveDrawn}
              label={t('drawpot.settings.removeDrawn')}
              description={
                form.removeDrawn
                  ? t('drawpot.settings.removeDrawnOn')
                  : t('drawpot.settings.removeDrawnOff')
              }
            />
            <SettingSwitch
              strong
              checked={form.multiDraw}
              onChange={form.setMultiDraw}
              label={t('drawpot.settings.multiDraw')}
              description={t('drawpot.settings.multiDrawHint')}
            />
            {form.multiDraw && (
              <Stack direction="row" spacing={2} alignItems="center" pl={6}>
                <DrawLimitField value={form.maxDraws} onChange={form.setMaxDraws} />
                <FormControlLabel
                  control={
                    <Switch
                      size="small"
                      checked={form.maxDraws === null}
                      onChange={(e) => form.setMaxDraws(e.target.checked ? null : 3)}
                    />
                  }
                  label={t('drawpot.settings.unlimited')}
                />
              </Stack>
            )}
            <SettingSwitch
              strong
              checked={form.showEntries}
              onChange={form.setShowEntries}
              label={t('drawpot.settings.showEntries')}
              description={t('drawpot.settings.showEntriesHint')}
            />
          </>
        )}
        <SettingSwitch
          strong
          checked={form.hostSeesResults}
          onChange={form.setHostSeesResults}
          label={t('drawpot.settings.hostSeesResults')}
          description={t('drawpot.settings.hostSeesResultsHint')}
        />
      </Stack>
    </Card>
  );
};
