/**
 * "Pass the phone, tap to reveal" card for one player's secret [ID: CMP-SECRET-REVEAL-CARD]
 *
 * The content stays hidden until the reveal button is tapped. The reveal state lives in the
 * card, so give it a `key` per player: the next one then starts with a closed card.
 *
 * The open card has no per-role look on purpose: people hold it up in a circle, so a colour or a
 * different outline gives the role away (#1286). Keep the content alike for every role, too.
 */
import React, { useRef, useState } from 'react';
import { Button, Paper, Stack, Typography } from '@mui/material';
import type { SxProps, Theme } from '@mui/material';
import VisibilityIcon from '@mui/icons-material/VisibilityRounded';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffRounded';
import CheckIcon from '@mui/icons-material/CheckRounded';
import { useScreenFocus } from '../Layout/useScreenFocus';

interface SecretRevealCardProps {
  /** Who the phone goes to; shown while the card is closed. */
  title?: React.ReactNode;
  /** Second line of the closed card. */
  hiddenHint?: React.ReactNode;
  /** Picture above the title of the closed card. */
  hiddenIcon?: React.ReactNode;
  revealLabel: string;
  /** The secret; only rendered once revealed. */
  children: React.ReactNode;
  /** Shows a confirm button under the secret. Omit when the content confirms itself. */
  onDone?: () => void;
  confirmLabel?: string;
  confirmIcon?: React.ReactNode;
  /** Offers to close the card again; for cards a player keeps and re-reads. */
  hideLabel?: string;
  /** Outer spacing. */
  sx?: SxProps<Theme>;
}

const BUTTON_SX = { minHeight: 48 };

const toSxArray = (sx: SxProps<Theme> | undefined) => (Array.isArray(sx) ? sx : [sx]);

export const SecretRevealCard: React.FC<SecretRevealCardProps> = ({
  title,
  hiddenHint,
  hiddenIcon,
  revealLabel,
  children,
  onDone,
  confirmLabel,
  confirmIcon = <CheckIcon />,
  hideLabel,
  sx,
}) => {
  const [revealed, setRevealed] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  useScreenFocus(revealed, card);
  const canConfirm = revealed && onDone && confirmLabel;

  return (
    <Paper
      ref={card}
      variant="outlined"
      sx={[
        { maxWidth: 'sm', mx: 'auto', p: 4, borderRadius: 3, textAlign: 'center' },
        ...toSxArray(sx),
      ]}
    >
      <Stack spacing={3} alignItems="center">
        {revealed ? (
          <Stack spacing={2} alignItems="center" sx={{ width: '100%' }}>
            {children}
          </Stack>
        ) : (
          <>
            {hiddenIcon}
            {title && <Typography variant="h5">{title}</Typography>}
            {hiddenHint && <Typography color="text.secondary">{hiddenHint}</Typography>}
          </>
        )}
        {(!revealed || hideLabel || canConfirm) && (
          <Stack direction="row" gap={1} flexWrap="wrap" justifyContent="center">
            {!revealed && (
              <Button
                variant="contained"
                size="large"
                startIcon={<VisibilityIcon />}
                onClick={() => setRevealed(true)}
                sx={BUTTON_SX}
              >
                {revealLabel}
              </Button>
            )}
            {revealed && hideLabel && (
              <Button
                variant="outlined"
                size="large"
                color="inherit"
                startIcon={<VisibilityOffIcon />}
                onClick={() => setRevealed(false)}
                sx={BUTTON_SX}
              >
                {hideLabel}
              </Button>
            )}
            {canConfirm && (
              <Button
                variant="contained"
                size="large"
                startIcon={confirmIcon}
                onClick={onDone}
                sx={BUTTON_SX}
              >
                {confirmLabel}
              </Button>
            )}
          </Stack>
        )}
      </Stack>
    </Paper>
  );
};
