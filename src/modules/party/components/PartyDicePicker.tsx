/**
 * The host picks the dice of a party room's dice game [ID: COMP-PARTY-DICE-PICKER]
 *
 * "App dice" rolls on the devices; with "own dice" everyone rolls real dice at the table and the
 * devices only keep the score sheets (#2615). Can be switched during the game; the choice is kept
 * on the host's device for the next one.
 */
import React from 'react';
import { Box, ToggleButton, ToggleButtonGroup } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { saveOwnDice } from '../logic/ownDice';

export const PartyDicePicker: React.FC<{
  ownDice: boolean;
  onChange: (ownDice: boolean) => void;
}> = ({ ownDice, onChange }) => {
  const { t } = useTranslation();
  return (
    <Box textAlign="center" mb={1}>
      <ToggleButtonGroup
        exclusive
        size="small"
        value={ownDice}
        aria-label={t('party.dice.label')}
        onChange={(_, value: boolean | null) => {
          if (value === null) return;
          saveOwnDice(value);
          onChange(value);
        }}
      >
        <ToggleButton value={false} sx={{ px: 2 }}>
          {t('party.dice.app')}
        </ToggleButton>
        <ToggleButton value={true} sx={{ px: 2 }}>
          {t('party.dice.own')}
        </ToggleButton>
      </ToggleButtonGroup>
    </Box>
  );
};
