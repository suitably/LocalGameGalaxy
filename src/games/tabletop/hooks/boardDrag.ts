/**
 * One press-drag-release on the table canvas, in table units [ID: LOGIC-TABLETOP-BOARD-DRAG]
 *
 * Shared by the editor's resize/rotate handles and by hidden zones (move, resize, draw). Points
 * are read from the live canvas, so zooming with the wheel while dragging stays exact.
 */
import type React from 'react';
import { DRAG_THRESHOLD_PX } from '../logic/tableGestures';

export const BOARD_CANVAS_ID = 'tabletop-board-canvas';

interface BoardPoint {
  x: number;
  y: number;
}

export interface BoardDrag {
  from: BoardPoint;
  to: BoardPoint;
  /** The pointer has travelled far enough to be a drag; false for a tap. */
  moved: boolean;
}

interface BoardDragHandlers {
  onMove: (drag: BoardDrag, e: PointerEvent) => void;
  onEnd: (drag: BoardDrag, e: PointerEvent) => void;
  /** Interrupted (pointer cancelled or `stop` called): nothing may be committed. */
  onCancel: () => void;
}

/** Table coordinates of a client position; follows the canvas' pan and zoom. */
function toBoardPoint(clientX: number, clientY: number): BoardPoint {
  const canvas = document.getElementById(BOARD_CANVAS_ID);
  const rect = canvas?.getBoundingClientRect();
  const unitsPerPx = canvas?.offsetWidth && rect?.width ? canvas.offsetWidth / rect.width : 1;
  return {
    x: (clientX - (rect?.left ?? 0)) * unitsPerPx,
    y: (clientY - (rect?.top ?? 0)) * unitsPerPx,
  };
}

/** Follows the pressing pointer until it lifts; the returned function cancels the drag. */
export function startBoardDrag(
  start: Pick<React.PointerEvent, 'clientX' | 'clientY' | 'pointerId'>,
  handlers: BoardDragHandlers,
): () => void {
  const { clientX, clientY, pointerId } = start;
  const from = toBoardPoint(clientX, clientY);
  let moved = false;

  const dragAt = (e: PointerEvent): BoardDrag => {
    moved ||= Math.hypot(e.clientX - clientX, e.clientY - clientY) >= DRAG_THRESHOLD_PX;
    return { from, to: toBoardPoint(e.clientX, e.clientY), moved };
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId === pointerId) handlers.onMove(dragAt(e), e);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return;
    detach();
    handlers.onEnd(dragAt(e), e);
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId === pointerId) stop();
  };
  const detach = () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
  };
  const stop = () => {
    detach();
    handlers.onCancel();
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  return stop;
}
