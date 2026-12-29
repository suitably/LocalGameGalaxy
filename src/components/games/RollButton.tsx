/**
 * Roll button of the dice games [ID: CMP-ROLL-BUTTON]
 *
 * While it is `inactive` it looks disabled and ignores presses, but is not `disabled`: the browser
 * takes the focus from a disabled button, and every roll disables it for the animation (#2212).
 */
import React from 'react';
import { Button, type ButtonProps } from '@mui/material';
import CasinoIcon from '@mui/icons-material/CasinoRounded';

interface RollButtonProps extends Omit<ButtonProps, 'disabled' | 'className'> {
  inactive: boolean;
  onClick: () => void;
  /** Marker target of the party room. */
  'data-room-target': string;
}

export const RollButton: React.FC<RollButtonProps> = ({ inactive, onClick, sx, ...props }) => (
  <Button
    variant="contained"
    color="primary"
    startIcon={<CasinoIcon />}
    {...props}
    aria-disabled={inactive}
    className={inactive ? 'Mui-disabled' : undefined}
    onClick={() => {
      if (!inactive) onClick();
    }}
    sx={[
      { fontWeight: 'bold', minHeight: 48, borderRadius: 2 },
      ...(Array.isArray(sx) ? sx : [sx]),
    ]}
  />
);
