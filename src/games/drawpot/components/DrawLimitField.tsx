/**
 * Number of draws per person, free to edit while focused [ID: DRAWPOT-DRAW-LIMIT]
 */
import React, { useState } from 'react';
import { TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';

const MIN = 1;
const MAX = 500;

/** What the pot gets for the typed text; empty or invalid text is the minimum. */
const toLimit = (text: string): number =>
  Math.max(MIN, Math.min(MAX, Math.floor(Number(text)) || MIN));

export const DrawLimitField: React.FC<{
  /** Null = unlimited; the field is disabled then. */
  value: number | null;
  onChange: (value: number) => void;
}> = ({ value, onChange }) => {
  const { t } = useTranslation();
  // The typed text while editing, so that an empty field stays empty until it is left.
  const [draft, setDraft] = useState<string | null>(null);

  return (
    <TextField
      type="number"
      size="small"
      label={t('drawpot.settings.maxDraws')}
      value={draft ?? value ?? ''}
      disabled={value === null}
      onChange={(e) => {
        setDraft(e.target.value);
        onChange(toLimit(e.target.value));
      }}
      onBlur={() => setDraft(null)}
      slotProps={{ htmlInput: { min: MIN, max: MAX } }}
      sx={{ width: 140 }}
    />
  );
};
