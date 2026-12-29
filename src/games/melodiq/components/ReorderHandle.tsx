import React from 'react';
import { Box } from '@mui/material';
import type { SvgIconProps } from '@mui/material/SvgIcon';
import type { DraggableProvidedDragHandleProps } from '@hello-pangea/dnd';
import DragHandleIcon from '@mui/icons-material/DragHandleRounded';
import { useTranslation } from 'react-i18next';
import { TOUCH_TARGET } from '../../../lib/touchTarget';

interface ReorderHandleProps {
  /** `provided.dragHandleProps` of the row's `Draggable`. */
  dragHandleProps: DraggableProvidedDragHandleProps | null;
  /** What the row stands for: the song or the singer. */
  name: string;
  iconSize?: SvgIconProps['fontSize'];
  /** Margins (theme spacing) that take the target's extra width from the row's padding. */
  ml: number;
  mr?: number;
}

/** The grip of a row in a `ReorderList`, as large as a touch target. */
export const ReorderHandle: React.FC<ReorderHandleProps> = ({
  dragHandleProps,
  name,
  iconSize,
  ml,
  mr = 0,
}) => {
  const { t } = useTranslation();
  return (
    <Box
      {...dragHandleProps}
      aria-label={t('melodiq.reorder.handle', { name })}
      sx={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        minWidth: TOUCH_TARGET,
        minHeight: TOUCH_TARGET,
        ml,
        mr,
        color: 'text.secondary',
        cursor: 'grab',
        touchAction: 'none',
        userSelect: 'none',
      }}
    >
      <DragHandleIcon fontSize={iconSize} />
    </Box>
  );
};
