/**
 * Shared "− value +" stepper [ID: COMPONENT-NUMBER-STEPPER]
 *
 * Two icon buttons around a number. Clamps to `min`/`max`, disables the button at
 * the bound, announces the value politely. Buttons keep the theme's 48px touch target.
 */
import React from 'react';
import { Box, IconButton, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import RemoveIcon from '@mui/icons-material/RemoveRounded';
import { useTranslation } from 'react-i18next';

export interface NumberStepperProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  /** Accessible names; default to the translated `common.a11y.decrease` / `increase`. */
  decrementLabel?: string;
  incrementLabel?: string;
  size?: 'small' | 'medium';
  /** `outlined` draws a divider-coloured border around the control. */
  variant?: 'plain' | 'outlined';
}

export const NumberStepper: React.FC<NumberStepperProps> = ({
  value,
  onChange,
  min = -Infinity,
  max = Infinity,
  step = 1,
  disabled = false,
  decrementLabel,
  incrementLabel,
  size = 'small',
  variant = 'plain',
}) => {
  const { t } = useTranslation();
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  return (
    <Box
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        ...(variant === 'outlined' && {
          border: '1px solid',
          borderColor: 'divider',
          borderRadius: 2,
        }),
      }}
    >
      <IconButton
        size={size}
        aria-label={decrementLabel ?? t('common.a11y.decrease', 'Decrease')}
        onClick={() => onChange(clamp(value - step))}
        disabled={disabled || value <= min}
      >
        <RemoveIcon />
      </IconButton>
      <Typography
        aria-live="polite"
        sx={{ mx: 2, minWidth: '1.5rem', textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}
      >
        {value}
      </Typography>
      <IconButton
        size={size}
        aria-label={incrementLabel ?? t('common.a11y.increase', 'Increase')}
        onClick={() => onChange(clamp(value + step))}
        disabled={disabled || value >= max}
      >
        <AddIcon />
      </IconButton>
    </Box>
  );
};
