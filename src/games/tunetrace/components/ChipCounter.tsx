/**
 * One player's chips with minus and plus [ID: GAME-TUNETRACE-CHIP-COUNTER]
 */
import React from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import RemoveIcon from '@mui/icons-material/RemoveRounded';
import { useTranslation } from 'react-i18next';

interface ChipCounterProps {
  name: string;
  count: number;
  onChange: (by: number) => void;
}

const TOUCH = { width: 44, height: 44 };

export const ChipCounter: React.FC<ChipCounterProps> = ({ name, count, onChange }) => {
  const { t } = useTranslation();
  return (
    <Box
      role="group"
      aria-label={t('games.tunetrace.chips.of', { name })}
      sx={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}
    >
      <IconButton
        aria-label={t('games.tunetrace.chips.less', { name })}
        disabled={count === 0}
        onClick={() => onChange(-1)}
        sx={TOUCH}
      >
        <RemoveIcon />
      </IconButton>
      <Typography
        role="status"
        aria-label={t('games.tunetrace.chips.count', { count })}
        sx={{
          minWidth: 32,
          textAlign: 'center',
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        {count}
      </Typography>
      <IconButton
        aria-label={t('games.tunetrace.chips.more', { name })}
        onClick={() => onChange(1)}
        sx={TOUCH}
      >
        <AddIcon />
      </IconButton>
    </Box>
  );
};
