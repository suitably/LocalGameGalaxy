import React, { useEffect, useRef, useState } from 'react';
import { Box } from '@mui/material';
import type { DieWidget } from '../../logic/types';
import { DRAG_THRESHOLD_PX } from '../../logic/tableGestures';
import { onHover } from '../../../../lib/hover';

interface DieWidgetViewProps {
  widget: DieWidget;
  onRoll?: () => void;
  isDragging?: boolean;
  onPointerDown?: (e: React.PointerEvent) => void;
}

const ROLL_ANIMATION_MS = 400;

/**
 * True while the roll animation plays. It starts when the die's `rollCount` grows, so every
 * device that shows the die spins it — also the host when a phone rolled (#925).
 */
const useRollAnimation = (rollCount = 0): boolean => {
  const [seen, setSeen] = useState(rollCount);
  const [rolling, setRolling] = useState(false);
  if (seen !== rollCount) {
    setSeen(rollCount);
    if (rollCount > seen) setRolling(true);
  }
  useEffect(() => {
    if (!rolling) return;
    const timer = setTimeout(() => setRolling(false), ROLL_ANIMATION_MS);
    return () => clearTimeout(timer);
  }, [rolling, seen]);
  return rolling;
};

export const DieWidgetView: React.FC<DieWidgetViewProps> = ({
  widget,
  onRoll,
  isDragging,
  onPointerDown,
}) => {
  const rolling = useRollAnimation(widget.rollCount);
  // Dragging a die never rolls it: a click only counts if the pointer stayed put.
  const downAt = useRef<{ x: number; y: number } | null>(null);
  const val = Math.min(6, Math.max(1, widget.currentValue || 1));
  const dieColor = widget.color || '#ffffff';
  const pipColor = widget.pipColor || '#dc2626';

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const start = downAt.current;
    downAt.current = null;
    if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) >= DRAG_THRESHOLD_PX) return;
    onRoll?.();
  };

  const PIP_PATTERNS: Record<number, number[][]> = {
    1: [[1, 1]],
    2: [
      [0, 0],
      [2, 2],
    ],
    3: [
      [0, 0],
      [1, 1],
      [2, 2],
    ],
    4: [
      [0, 0],
      [0, 2],
      [2, 0],
      [2, 2],
    ],
    5: [
      [0, 0],
      [0, 2],
      [1, 1],
      [2, 0],
      [2, 2],
    ],
    6: [
      [0, 0],
      [0, 2],
      [1, 0],
      [1, 2],
      [2, 0],
      [2, 2],
    ],
  };

  const activePips = PIP_PATTERNS[val] || PIP_PATTERNS[1];

  return (
    <Box
      onPointerDown={(e) => {
        downAt.current = { x: e.clientX, y: e.clientY };
        onPointerDown?.(e);
      }}
      onClick={handleClick}
      style={{ left: widget.x, top: widget.y }}
      sx={{
        position: 'absolute',
        width: widget.width,
        height: widget.height,
        zIndex: widget.zIndex + (isDragging ? 100 : 0),
        bgcolor: dieColor,
        borderRadius: 2,
        boxShadow: isDragging ? 8 : 4,
        border: '1.5px solid rgba(0,0,0,0.15)',
        cursor: 'pointer',
        userSelect: 'none',
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 1fr)',
        gridTemplateRows: 'repeat(3, 1fr)',
        p: 0.8,
        boxSizing: 'border-box',
        transition: 'transform 0.4s cubic-bezier(0.175, 0.885, 0.32, 1.275)',
        transform: rolling ? 'rotate(360deg) scale(1.2)' : isDragging ? 'scale(1.1)' : 'none',
        ...onHover({
          boxShadow: 6,
        }),
      }}
    >
      {[0, 1, 2].map((r) =>
        [0, 1, 2].map((c) => {
          const isPip = activePips.some(([pr, pc]) => pr === r && pc === c);
          return (
            <Box
              key={`${r}-${c}`}
              sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {isPip && (
                <Box
                  sx={{
                    width: Math.max(6, widget.width / 5.5),
                    height: Math.max(6, widget.height / 5.5),
                    borderRadius: '50%',
                    bgcolor: pipColor,
                    boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.5)',
                  }}
                />
              )}
            </Box>
          );
        }),
      )}
    </Box>
  );
};
