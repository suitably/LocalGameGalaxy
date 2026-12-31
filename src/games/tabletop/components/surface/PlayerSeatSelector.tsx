/**
 * Floating TTS-style player seat selector [ID: GAME-TABLETOP-SEAT-SELECTOR]
 */
import React from 'react';
import { alpha, Box, Tooltip, IconButton, Typography } from '@mui/material';
import DashboardCustomizeIcon from '@mui/icons-material/DashboardCustomizeRounded';
import CheckIcon from '@mui/icons-material/CheckRounded';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import { useTranslation } from 'react-i18next';
import type { SeatWidget } from '../../logic/types';
import { isSpectatorSeat, resolveSeatColor, SPECTATOR_SEAT_ID } from '../../logic/seatLogic';
import { seatNumber } from '../../logic/seatIndex';
import { invisibleHitArea } from '../../../../lib/touchTarget';
import { clickableProps } from '../../../../lib/a11y';
import { onHover } from '../../../../lib/hover';
import { FORCED_COLORS, KEEP_COLORS } from '../../../../lib/themeForcedColors';

interface PlayerSeatSelectorProps {
  seats: SeatWidget[];
  currentSeatId?: string;
  /** Absent when the seat is fixed: the chips are shown but cannot be pressed. */
  onSelectSeat?: (seatId: string) => void;
  onToggleHud?: () => void;
}

export const PlayerSeatSelector: React.FC<PlayerSeatSelectorProps> = ({
  seats,
  currentSeatId,
  onSelectSeat,
  onToggleHud,
}) => {
  const { t } = useTranslation();

  if (seats.length === 0) return null;

  /** Tooltip of a chip, which is also its name for a screen reader. */
  const chipName = (seat: SeatWidget): string => {
    const name = seat.label || t('games.tabletop.playerN', { n: seatNumber(seat.index) });
    if (seat.player) return t('games.tabletop.seat_taken', { seat: name, name: seat.player });
    if (seat.id === currentSeatId) return t('games.tabletop.seat_you', { seat: name });
    return onSelectSeat ? t('games.tabletop.seat_free', { seat: name }) : name;
  };

  return (
    <Box
      sx={{
        position: 'absolute',
        top: 14,
        left: 14,
        zIndex: 1000,
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        bgcolor: (theme) => alpha(theme.palette.background.default, 0.88),
        border: (theme) => `1px solid ${alpha(theme.palette.text.primary, 0.18)}`,
        borderRadius: 3,
        px: 1.2,
        py: 0.6,
        boxShadow: '0 6px 20px rgba(0,0,0,0.5)',
        userSelect: 'none',
      }}
    >
      <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 700, mr: 0.5 }}>
        {t('games.tabletop.seat')}:
      </Typography>

      {seats.map((seat) => {
        const isCurrent = currentSeatId === seat.id;
        const color = resolveSeatColor(seat);
        const label = seat.player || seat.label || `P${seatNumber(seat.index)}`;

        return (
          <Tooltip key={seat.id} title={chipName(seat)}>
            <Box
              {...(onSelectSeat ? clickableProps(() => onSelectSeat(seat.id)) : {})}
              sx={{
                width: 28,
                height: 28,
                ...invisibleHitArea(),
                borderRadius: '50%',
                bgcolor: color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: onSelectSeat ? 'pointer' : 'default',
                border: isCurrent ? '2.5px solid' : '1.5px solid',
                borderColor: isCurrent ? 'text.primary' : 'divider',
                boxShadow: isCurrent ? 'none' : '0 2px 4px rgba(0,0,0,0.4)',
                transform: isCurrent ? 'scale(1.15)' : 'scale(1)',
                transition: 'transform 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease',
                ...(onSelectSeat
                  ? onHover({ transform: 'scale(1.2)', borderColor: 'text.primary' })
                  : {}),
                ...KEEP_COLORS,
              }}
            >
              {isCurrent ? (
                <CheckIcon
                  sx={{ fontSize: 16, color: (theme) => theme.palette.getContrastText(color) }}
                />
              ) : (
                <Typography
                  sx={{
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    color: (theme) => theme.palette.getContrastText(color),
                    lineHeight: 1,
                  }}
                >
                  {label.slice(0, 2).toUpperCase()}
                </Typography>
              )}
            </Box>
          </Tooltip>
        );
      })}

      {onSelectSeat && (
        <Tooltip title={t('games.tabletop.spectatorSeat')}>
          <IconButton
            size="small"
            onClick={() => onSelectSeat(SPECTATOR_SEAT_ID)}
            aria-pressed={isSpectatorSeat(currentSeatId)}
            aria-label={t('games.tabletop.spectator')}
            sx={{
              p: 0.5,
              color: isSpectatorSeat(currentSeatId) ? 'text.primary' : 'text.secondary',
              border: isSpectatorSeat(currentSeatId) ? '2px solid' : '1px solid transparent',
              // A transparent border would be drawn there.
              [FORCED_COLORS]: {
                borderColor: isSpectatorSeat(currentSeatId) ? 'CanvasText' : 'Canvas',
              },
            }}
          >
            <VisibilityIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      )}

      {onToggleHud && (
        <Tooltip title={t('games.tabletop.playerHud')}>
          <IconButton
            size="small"
            onClick={onToggleHud}
            sx={{
              ml: 0.5,
              color: 'text.secondary',
              p: 0.5,
              ...onHover({
                bgcolor: (theme) => alpha(theme.palette.text.primary, 0.15),
                color: 'text.primary',
              }),
            }}
          >
            <DashboardCustomizeIcon sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
      )}
    </Box>
  );
};
