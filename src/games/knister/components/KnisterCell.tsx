import React from 'react';
import { alpha, Box, Paper, Typography } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import { fontFamilies } from '../../../lib/themeTokens';
import { onHover } from '../../../lib/hover';
import { transitionOf } from '../../../lib/motion';

interface KnisterCellProps {
  value: number | null;
  /** Cell lies on the main or anti diagonal (counts double). */
  onDiagonal: boolean;
  isCenter: boolean;
  interactive: boolean;
  /** A sum (roll or selected number) is waiting to be placed. */
  hasActiveSum: boolean;
  activeSum: number | null;
  isTargetPicker: boolean;
  onActivate: () => void;
  /** Name for party "tap here" markers (`data-room-target`). */
  target?: string;
  /** Accessible name: position plus value. */
  ariaLabel: string;
}

export const KnisterCell: React.FC<KnisterCellProps> = ({
  value,
  onDiagonal,
  isCenter,
  interactive,
  hasActiveSum,
  activeSum,
  isTargetPicker,
  onActivate,
  target,
  ariaLabel,
}) => {
  const isEmpty = value === null;
  const offersPlacement = hasActiveSum && interactive;
  const highlighted = isTargetPicker || offersPlacement;

  return (
    <Paper
      component="button"
      type="button"
      elevation={0}
      data-room-target={target}
      aria-label={ariaLabel}
      disabled={!interactive}
      onClick={() => interactive && onActivate()}
      sx={{
        p: 0,
        m: 0,
        width: '100%',
        appearance: 'none',
        '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: 2 },
        aspectRatio: '1',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: fontFamilies.display,
        fontVariantNumeric: 'tabular-nums',
        fontSize: { xs: '1.25rem', sm: '1.6rem', md: '1.85rem' },
        fontWeight: 800,
        borderRadius: 2,
        cursor: interactive ? 'pointer' : 'default',
        bgcolor: (theme) =>
          !isEmpty
            ? 'background.paper'
            : isTargetPicker
              ? alpha(theme.palette.warning.main, 0.25)
              : offersPlacement
                ? alpha(theme.palette.warning.main, 0.12)
                : theme.palette.action.hover,
        // The stronger tint of the picker and of hover needs the stronger ink (4.5:1, #2370).
        color: isEmpty && !isTargetPicker ? 'text.secondary' : 'text.primary',
        border: '2px solid',
        borderColor: highlighted ? 'warning.main' : onDiagonal ? 'secondary.main' : 'divider',
        transition: transitionOf(['background-color', 'border-color', 'transform']),
        position: 'relative',
        userSelect: 'none',
        WebkitTouchCallout: 'none',
        WebkitTapHighlightColor: 'transparent',
        ...onHover(
          interactive
            ? {
                transform: 'scale(1.06)',
                bgcolor: (theme) =>
                  hasActiveSum
                    ? alpha(theme.palette.warning.main, 0.25)
                    : theme.palette.action.selected,
                borderColor: hasActiveSum ? 'warning.main' : 'primary.main',
                color: 'text.primary',
              }
            : {},
        ),
        '&:active': interactive ? { transform: 'scale(0.96)' } : {},
      }}
    >
      {value !== null ? (
        value
      ) : offersPlacement ? (
        <Typography
          variant="caption"
          // Regular weight sets it apart from a placed number, which is bold and larger.
          sx={{ fontSize: { xs: '0.85rem', sm: '1.15rem' }, fontWeight: 400 }}
        >
          {activeSum}
        </Typography>
      ) : interactive ? (
        <AddIcon
          sx={{
            opacity: 0.15,
            fontSize: { xs: '1rem', sm: '1.25rem' },
            color: 'text.secondary',
            transition: transitionOf(['opacity']),
            ...onHover({ opacity: 0.5 }),
          }}
        />
      ) : null}

      {onDiagonal && (
        <Box
          sx={{
            position: 'absolute',
            top: 2,
            right: 2,
            width: isCenter ? 8 : 5,
            height: isCenter ? 8 : 5,
            borderRadius: '50%',
            bgcolor: 'secondary.main',
          }}
        />
      )}
    </Paper>
  );
};
