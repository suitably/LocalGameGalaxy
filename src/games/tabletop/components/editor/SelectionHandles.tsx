/**
 * Resize and rotate handles on the selected widget [ID: COMP-TABLETOP-SELECTION-HANDLES]
 *
 * Rendered into the table canvas (portal), so they share its pan/zoom transform. The change is
 * previewed locally while dragging and committed as one `PATCH_WIDGETS` on release, which keeps
 * undo to one step and sync traffic to one delta.
 */
import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Box } from '@mui/material';
import type { TabletopWidget } from '../../logic/types';
import type { WidgetPatch } from '../../logic/widgetEdits';
import { resizeBy, rotationFromPointer } from '../../logic/handleMath';
import { BOARD_CANVAS_ID, startBoardDrag } from '../../hooks/boardDrag';

interface SelectionHandlesProps {
  widget: TabletopWidget;
  onCommit: (patch: WidgetPatch) => void;
}

type Preview = { width: number; height: number; rotation: number };

const HANDLE = 16;

const rotationOf = (w: TabletopWidget) =>
  'rotation' in w && typeof w.rotation === 'number' ? w.rotation : 0;

export const SelectionHandles: React.FC<SelectionHandlesProps> = ({ widget, onCommit }) => {
  // The surface is mounted before edit mode can select anything, so the canvas exists here.
  const [canvas] = useState(() => document.getElementById(BOARD_CANVAS_ID));
  const [preview, setPreview] = useState<Preview | null>(null);

  if (!canvas) return null;
  const view = preview ?? {
    width: widget.width,
    height: widget.height,
    rotation: rotationOf(widget),
  };

  const startDrag = (e: React.PointerEvent, kind: 'resize' | 'rotate') => {
    e.stopPropagation();
    e.preventDefault();
    const center = { x: widget.x + widget.width / 2, y: widget.y + widget.height / 2 };
    let latest: Preview = view;

    startBoardDrag(e, {
      onMove: ({ from, to }, ev) => {
        latest =
          kind === 'resize'
            ? { ...view, ...resizeBy(widget, to.x - from.x, to.y - from.y, ev.shiftKey) }
            : { ...view, rotation: rotationFromPointer(center, to, !ev.altKey) };
        setPreview(latest);
      },
      onEnd: () => {
        setPreview(null);
        onCommit(
          kind === 'resize'
            ? { width: latest.width, height: latest.height }
            : ({ rotation: latest.rotation } as WidgetPatch),
        );
      },
      onCancel: () => setPreview(null),
    });
  };

  const handleSx = {
    position: 'absolute',
    width: HANDLE,
    height: HANDLE,
    bgcolor: 'secondary.main',
    border: '2px solid',
    borderColor: 'background.default',
    boxShadow: 2,
    pointerEvents: 'auto',
    touchAction: 'none',
  } as const;

  return createPortal(
    <Box
      sx={{
        position: 'absolute',
        left: widget.x,
        top: widget.y,
        width: view.width,
        height: view.height,
        transform: `rotate(${view.rotation}deg)`,
        outline: preview ? '2px dashed' : 'none',
        outlineColor: 'secondary.main',
        pointerEvents: 'none',
        zIndex: 999999,
      }}
    >
      <Box
        onPointerDown={(e) => startDrag(e, 'resize')}
        sx={{
          ...handleSx,
          right: -HANDLE / 2,
          bottom: -HANDLE / 2,
          cursor: 'nwse-resize',
          borderRadius: 2,
        }}
      />
      <Box
        onPointerDown={(e) => startDrag(e, 'rotate')}
        sx={{
          ...handleSx,
          left: '50%',
          top: -HANDLE * 2.5,
          ml: `${-HANDLE / 2}px`,
          cursor: 'grab',
          borderRadius: '50%',
        }}
      />
    </Box>,
    canvas,
  );
};
