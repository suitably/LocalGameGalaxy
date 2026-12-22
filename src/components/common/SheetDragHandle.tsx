import React, { useRef } from 'react';
import { Box } from '@mui/material';
import { isDismissDrag } from './sheetDrag';

/** Grab bar of a bottom sheet: pulling it down closes the sheet. The close button stays the accessible way. */
export const SheetDragHandle: React.FC<{ onDismiss: () => void }> = ({ onDismiss }) => {
  const startY = useRef<number | null>(null);
  return (
    <Box
      aria-hidden
      data-testid="sheet-drag-handle"
      onPointerDown={(e: React.PointerEvent<HTMLElement>) => {
        startY.current = e.clientY;
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerUp={(e: React.PointerEvent) => {
        if (isDismissDrag(startY.current, e.clientY)) onDismiss();
        startY.current = null;
      }}
      onPointerCancel={() => {
        startY.current = null;
      }}
      sx={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: 24,
        flexShrink: 0,
        cursor: 'grab',
        touchAction: 'none',
      }}
    >
      <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: 'divider' }} />
    </Box>
  );
};
