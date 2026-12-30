/**
 * Full-screen cover between two players on one device [ID: MOD-PASS-AND-PLAY-COVER]
 *
 * Opaque, so hands and other private content of the previous player stay hidden until the
 * next player taps. Other players can be picked on the cover. Keyboard focus and keys stay on the
 * cover, so nobody plays a move in the game behind it (#1579).
 */
import React from 'react';
import { Box, Button, Chip, IconButton, Stack, Typography } from '@mui/material';
import FocusTrap from '@mui/material/Unstable_TrapFocus';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import { useTranslation } from 'react-i18next';
import type { HandoverPlayer } from './handover';
import { safeBottom, safeTop } from '../../lib/safeArea';
import { KEEP_COLORS } from '../../lib/themeForcedColors';

interface HandoverCoverProps {
  player: HandoverPlayer;
  /** Other players offered as "someone else is up". Omit for games with a fixed turn order. */
  players?: HandoverPlayer[];
  onReveal: () => void;
  onRetarget?: (playerId: string) => void;
  /** Close button; omit when the cover must only open through the reveal button. */
  onCancel?: () => void;
}

export const HandoverCover: React.FC<HandoverCoverProps> = ({
  player,
  players = [],
  onReveal,
  onRetarget,
  onCancel,
}) => {
  const { t } = useTranslation();
  /** Games listen for keys on `window`; Escape only closes a cover that has a close button. */
  const handleKeyDown = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Escape') onCancel?.();
  };
  return (
    <FocusTrap open>
      <Box
        role="dialog"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        aria-modal="true"
        aria-label={t('common.passAndPlay.coverTitle', { name: player.name })}
        sx={{
          position: 'fixed',
          inset: 0,
          zIndex: (theme) => theme.zIndex.modal + 10,
          bgcolor: 'background.default',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 3,
          px: 2,
          pt: safeTop(16),
          pb: safeBottom(16),
          textAlign: 'center',
          outline: 'none',
        }}
      >
        {onCancel && (
          <IconButton
            onClick={onCancel}
            aria-label={t('common.cancel')}
            sx={{ position: 'absolute', top: safeTop(8), right: 8 }}
          >
            <CloseRoundedIcon />
          </IconButton>
        )}

        <Box
          sx={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            bgcolor: player.color || 'primary.main',
            border: 3,
            borderColor: 'background.paper',
            boxShadow: 0,
            ...KEEP_COLORS,
          }}
        />
        <Typography variant="h4" component="p" fontWeight={800} sx={{ wordBreak: 'break-word' }}>
          {t('common.passAndPlay.coverTitle', { name: player.name })}
        </Typography>

        <Button
          autoFocus
          variant="contained"
          size="large"
          onClick={onReveal}
          sx={{
            minHeight: 56,
            minWidth: 240,
            borderRadius: 3,
            fontSize: '1.1rem',
            fontWeight: 800,
          }}
        >
          {t('common.passAndPlay.reveal', { name: player.name })}
        </Button>

        {onRetarget && players.length > 2 && (
          <Stack spacing={1} alignItems="center">
            <Typography variant="body2" color="text.secondary">
              {t('common.passAndPlay.otherPlayer')}
            </Typography>
            <Stack direction="row" flexWrap="wrap" justifyContent="center" gap={1}>
              {players
                .filter((p) => p.id !== player.id)
                .map((p) => (
                  <Chip
                    key={p.id}
                    label={p.name}
                    onClick={() => onRetarget(p.id)}
                    sx={{
                      minHeight: 44,
                      px: 1,
                      fontWeight: 700,
                      borderLeft: 6,
                      borderColor: p.color || 'divider',
                    }}
                  />
                ))}
            </Stack>
          </Stack>
        )}
      </Box>
    </FocusTrap>
  );
};
