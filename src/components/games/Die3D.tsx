import React from 'react';
import { Box, Paper, type SxProps, type Theme } from '@mui/material';
import { PRESET_DIE_COLORS, type DieColorConfig } from './die3DCore';
import { transitionOf } from '../../lib/motion';
import { clickableProps } from '../../lib/a11y';
import { KEEP_COLORS } from '../../lib/themeForcedColors';

export interface Die3DProps {
  value?: number | string;
  color?: DieColorConfig | keyof typeof PRESET_DIE_COLORS;
  isRolling?: boolean;
  isSelected?: boolean;
  onClick?: () => void;
  disabled?: boolean;
  /** Accessible name ("Die 2: 5"); without it a screen reader only gets the value. */
  label?: string;
  /** Toggle state of a clickable die (held, selected). */
  pressed?: boolean;
  /** Short text above the value, so that the colour is not the only sign of which die it is. */
  mark?: string;
  sx?: SxProps<Theme>;
}

export const Die3D: React.FC<Die3DProps> = ({
  value,
  color = 'white',
  isRolling = false,
  isSelected = false,
  onClick,
  disabled = false,
  label,
  pressed,
  mark,
  sx,
}) => {
  const resolvedColor: DieColorConfig =
    typeof color === 'string' ? PRESET_DIE_COLORS[color] || PRESET_DIE_COLORS.white : color;

  const isClickable = Boolean(onClick && !disabled);

  return (
    <Paper
      elevation={isRolling ? 8 : isSelected ? 6 : 4}
      {...(isClickable && onClick
        ? { ...clickableProps(onClick), 'aria-pressed': pressed }
        : label && { role: 'img' })}
      aria-label={label}
      sx={{
        width: { xs: 44, sm: 52 },
        height: { xs: 44, sm: 52 },
        borderRadius: 3,
        bgcolor: resolvedColor.bg,
        color: resolvedColor.text,
        border: `2px solid ${resolvedColor.border || 'transparent'}`,
        display: 'flex',
        ...(mark && { flexDirection: 'column', lineHeight: 1 }),
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: { xs: '1.25rem', sm: '1.6rem' },
        fontWeight: 800,
        // tactile edge (DESIGN.md §5); selection uses the accent ring
        boxShadow: (theme) =>
          isSelected
            ? `0 0 0 3px ${theme.palette.secondary.main}, 0 4px 0 rgba(0, 0, 0, 0.35)`
            : '0 4px 0 rgba(0, 0, 0, 0.35)',
        transform: isRolling ? 'rotate(-6deg) scale(1.08)' : isSelected ? 'scale(1.1)' : 'none',
        transition: transitionOf(['transform', 'box-shadow', 'background-color', 'border-color']),
        cursor: isClickable ? 'pointer' : 'default',
        userSelect: 'none',
        WebkitTouchCallout: 'none',
        '&:active': isClickable ? { transform: 'scale(0.95)' } : {},
        ...KEEP_COLORS,
        ...sx,
      }}
    >
      {mark && (
        <Box component="span" aria-hidden sx={{ fontSize: '0.625rem', lineHeight: 1 }}>
          {mark}
        </Box>
      )}
      {value !== undefined ? value : '?'}
    </Paper>
  );
};
