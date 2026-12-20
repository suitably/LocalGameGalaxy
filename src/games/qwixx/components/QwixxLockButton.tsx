import React from 'react';
import { useTranslation } from 'react-i18next';
import { ButtonBase } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import LockIcon from '@mui/icons-material/LockRounded';
import LockOpenIcon from '@mui/icons-material/LockOpenRounded';
import type { RowColor } from '../logic/types';
import { getRowTone } from './rowTone';
import { transitionOf } from '../../../lib/motion';

interface QwixxLockButtonProps {
  color: RowColor;
  isLocked: boolean;
  /** Locked by crossing the lock number (+1 cross); otherwise closed by another player. */
  hasBonus: boolean;
  canLock: boolean;
  disabled?: boolean;
  /** Height on phones, matching the row's cells. */
  phoneHeight?: number;
  /** Short landscape: 32px tall slot. */
  compact?: boolean;
  onLock: () => void;
  onUnlock: () => void;
}

export const QwixxLockButton: React.FC<QwixxLockButtonProps> = ({
  color,
  isLocked,
  hasBonus,
  canLock,
  disabled = false,
  phoneHeight = 48,
  compact = false,
  onLock,
  onUnlock,
}) => {
  const { t } = useTranslation();
  const theme = useTheme();
  const tone = getRowTone(theme, color);
  // Always tappable: a row another player closed is closed here too, just without the bonus.
  const highlighted = isLocked || canLock;
  const label = isLocked
    ? t('common.a11y.unlock_row')
    : canLock
      ? t('common.a11y.lock_row')
      : t('games.qwixx.close_row_by_other');
  const lockIconSize = compact ? 18 : { xs: 'min(18px, 4.6vw)', sm: 24, md: 28 };
  const lockedBorder = hasBonus ? `2px solid ${tone.ink}` : `2px dashed ${tone.ink}`;

  return (
    <ButtonBase
      onClick={isLocked ? onUnlock : onLock}
      disabled={disabled}
      aria-label={label}
      title={label}
      sx={{
        // Phones: shares the row width like the cells, so it is a rounded slot, not a circle.
        flex: compact ? 1 : { xs: 1, sm: 'none' },
        minWidth: 0,
        width: compact ? 'auto' : { xs: 'auto', sm: 38, md: 46 },
        maxWidth: compact ? 40 : { xs: 48, sm: 'none' },
        height: compact ? 32 : { xs: phoneHeight, sm: 40, md: 48 },
        borderRadius: compact ? 2 : { xs: 2, sm: '50%' },
        bgcolor: highlighted ? tone.button : tone.muted,
        color: highlighted ? tone.ink : alpha(tone.ink, 0.5),
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: isLocked ? lockedBorder : 'none',
        transition: transitionOf(['background-color', 'color', 'border-color']),
        animation: canLock ? 'qwixxLockPulse 1.5s infinite' : 'none',
        '@keyframes qwixxLockPulse': {
          '0%, 100%': { transform: 'scale(1)' },
          '50%': { transform: 'scale(1.08)' },
        },
      }}
    >
      {isLocked ? (
        <LockIcon sx={{ fontSize: lockIconSize }} />
      ) : (
        <LockOpenIcon sx={{ fontSize: lockIconSize }} />
      )}
    </ButtonBase>
  );
};
