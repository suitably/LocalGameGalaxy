/**
 * Floating Portal Drag Overlay for Tabletop Board items [ID: COMP-TABLETOP-BOARD-DRAG-OVERLAY]
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { Box } from '@mui/material';
import type { CardWidget, TokenWidget, DieWidget, TabletopWidget } from '../../logic/types';
import { CardWidgetView } from '../widgets/CardWidgetView';
import { TokenWidgetView } from '../widgets/TokenWidgetView';
import { DieWidgetView } from '../widgets/DieWidgetView';
import { ObscuredPlaceholder } from './ObscuredPlaceholder';
import { useDragFrame, type DragFrame, type DragFrameStore } from '../../hooks/dragFrameStore';
import { useDockBounds } from '../../hooks/useDockBounds';
import { darkTokens } from '../../../../lib/themeTokens';

const selectPointer = (frame: DragFrame | null) => frame?.pointer ?? null;

interface BoardDragOverlayProps {
  widget: TabletopWidget | null;
  /** Live pointer of the drag; only this overlay re-renders on a pointer move (#684). */
  dragFrames: DragFrameStore;
  grabOffset: { x: number; y: number };
  scale: number;
  /** Inside a hidden zone the viewer may not see: show a placeholder only (#551). */
  obscured?: boolean;
}

export const BoardDragOverlay: React.FC<BoardDragOverlayProps> = ({
  widget,
  dragFrames,
  grabOffset,
  scale,
  obscured = false,
}) => {
  const pointerPos = useDragFrame(dragFrames, selectPointer);
  const { dockTop } = useDockBounds();
  if (!widget || !pointerPos) return null;

  const isOverDock = pointerPos.y >= dockTop;
  const effectiveScale = isOverDock ? Math.max(scale, 0.85) : scale;
  const left = pointerPos.x - grabOffset.x * (effectiveScale / (scale || 1));
  const top = pointerPos.y - grabOffset.y * (effectiveScale / (scale || 1));

  const rotation =
    'rotation' in widget && typeof (widget as { rotation?: number }).rotation === 'number'
      ? (widget as { rotation?: number }).rotation || 0
      : 0;

  return createPortal(
    <Box
      // A composited translate moves without a repaint of the table; a new `sx` value per
      // pointer move would also insert a CSS rule each time (#684).
      style={{ transform: `translate3d(${left}px, ${top}px, 0)` }}
      sx={{
        position: 'fixed',
        left: 0,
        top: 0,
        willChange: 'transform',
        pointerEvents: 'none',
        zIndex: 9999999,
        transformOrigin: 'top left',
        filter: `drop-shadow(${darkTokens.overlayShadow})`,
      }}
    >
      <Box
        sx={{
          width: widget.width,
          height: widget.height,
          transform: `scale(${effectiveScale}) rotate(${rotation}deg)`,
          transformOrigin: 'top left',
          position: 'relative',
          // Over a drop target: accent ring on the dark table, no coloured glow.
          outline: isOverDock ? `3px solid ${darkTokens.accent.main}` : 'none',
          borderRadius: 1,
        }}
      >
        {obscured && <ObscuredPlaceholder sx={{ position: 'absolute', inset: 0 }} />}
        {!obscured && widget.type === 'card' && (
          <CardWidgetView widget={{ ...(widget as CardWidget), x: 0, y: 0 }} isDragging={false} />
        )}
        {!obscured && widget.type === 'token' && (
          <TokenWidgetView widget={{ ...(widget as TokenWidget), x: 0, y: 0 }} isDragging={true} />
        )}
        {!obscured && widget.type === 'die' && (
          <DieWidgetView widget={{ ...(widget as DieWidget), x: 0, y: 0 }} isDragging={true} />
        )}
      </Box>
    </Box>,
    document.body,
  );
};
