/**
 * Covers the table while a new hidden zone is drawn [ID: GAME-TABLETOP-ZONE-DRAW-LAYER]
 *
 * Dragging selects the area; a tap places a zone of the default size there. A second finger is an
 * attempt to zoom, not to draw: it drops the draft without a zone.
 */
import React, { useEffect, useRef, useState } from 'react';
import { alpha, Box } from '@mui/material';
import { zoneRectAround, zoneRectBetween, type ZoneRect } from '../../logic/hiddenZoneLogic';
import { startBoardDrag } from '../../hooks/boardDrag';

interface ZoneDrawLayerProps {
  table: { width: number; height: number };
  /** Zoom of the table: the outline keeps its width on the screen. */
  scale: number;
  /** Whether a new zone may lie there; the draft is red where not. */
  isFree: (rect: ZoneRect) => boolean;
  onDraw: (rect: ZoneRect) => void;
}

export const ZoneDrawLayer: React.FC<ZoneDrawLayerProps> = ({ table, scale, isFree, onDraw }) => {
  const [draft, setDraft] = useState<ZoneRect | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  useEffect(() => () => stopRef.current?.(), []);

  const handlePointerDown = (e: React.PointerEvent) => {
    e.stopPropagation(); // never pans the table below
    if (!e.isPrimary) stopRef.current?.();
    if (!e.isPrimary || e.button > 0) return;
    e.preventDefault();
    stopRef.current?.();
    stopRef.current = startBoardDrag(e, {
      onMove: ({ from, to, moved }) => moved && setDraft(zoneRectBetween(table, from, to)),
      onEnd: ({ from, to, moved }) => {
        stopRef.current = null;
        setDraft(null);
        onDraw(moved ? zoneRectBetween(table, from, to) : zoneRectAround(table, from));
      },
      onCancel: () => {
        stopRef.current = null;
        setDraft(null);
      },
    });
  };

  const tone = draft && !isFree(draft) ? 'error' : 'secondary';
  return (
    <Box
      data-testid="zone-draw-layer"
      onPointerDown={handlePointerDown}
      onContextMenu={(e) => e.preventDefault()}
      sx={{
        position: 'absolute',
        inset: 0,
        zIndex: 9500,
        cursor: 'crosshair',
        touchAction: 'none',
      }}
    >
      {draft && (
        <Box
          style={{ left: draft.x, top: draft.y, width: draft.width, height: draft.height }}
          sx={{
            position: 'absolute',
            border: `${2 / scale}px dashed`,
            borderColor: `${tone}.main`,
            bgcolor: (theme) => alpha(theme.palette[tone].main, 0.25),
          }}
        />
      )}
    </Box>
  );
};
