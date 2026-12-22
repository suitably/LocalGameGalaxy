/**
 * Text size of this device [ID: COMP-SETTINGS-TEXT-SIZE]
 */
import React, { useState } from 'react';
import { ToggleButton, ToggleButtonGroup, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { TEXT_SIZES, loadTextSize, saveTextSize, type TextSize } from '../../../lib/textSize';

export const TextSizeSetting: React.FC = () => {
  const { t } = useTranslation();
  const [size, setSize] = useState(loadTextSize);
  const choose = (next: TextSize | null) => {
    if (!next) return;
    saveTextSize(next);
    setSize(next);
  };

  return (
    <>
      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>
        {t('settings.text_size_title')}
      </Typography>
      <ToggleButtonGroup
        exclusive
        fullWidth
        value={size}
        onChange={(_, next: TextSize | null) => choose(next)}
        aria-label={t('settings.text_size_title')}
      >
        {TEXT_SIZES.map((value) => (
          <ToggleButton key={value} value={value}>
            {t(`settings.text_size_${value}`)}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </>
  );
};
