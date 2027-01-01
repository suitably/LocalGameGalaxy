import React from 'react';
import { TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { isRegion } from '../logic/newDeck';

interface RegionFieldProps {
  value: string;
  onChange: (region: string) => void;
}

/** Which country a deck is for, as the QR codes and the file names write it. */
export const RegionField: React.FC<RegionFieldProps> = ({ value, onChange }) => {
  const { t } = useTranslation();
  return (
    <TextField
      label={t('games.tunetrace.create.region')}
      helperText={t('games.tunetrace.create.region_hint')}
      value={value}
      error={value !== '' && !isRegion(value)}
      slotProps={{ htmlInput: { autoCapitalize: 'none', autoCorrect: 'off', maxLength: 8 } }}
      onChange={({ target }) => onChange(target.value.trim().toLowerCase())}
    />
  );
};
