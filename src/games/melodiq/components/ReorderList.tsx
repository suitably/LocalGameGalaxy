import React, { useRef } from 'react';
import { List, type SxProps, type Theme } from '@mui/material';
import {
  DragDropContext,
  Droppable,
  type DragStart,
  type DragUpdate,
  type DropResult,
  type ResponderProvided,
} from '@hello-pangea/dnd';
import { useTranslation } from 'react-i18next';

interface ReorderListProps {
  droppableId: string;
  /** The entries in their order; `id` is the `draggableId` of the entry's row. */
  items: { id: string; name: string }[];
  onMove: (fromIndex: number, toIndex: number) => void;
  sx?: SxProps<Theme>;
  /** One `Draggable` row per item, with a `ReorderHandle`. */
  children: React.ReactNode;
}

/**
 * A list whose rows are put in order by dragging. Tells screen readers how that works and what
 * happens in the app language; the library's own texts are English only.
 */
export const ReorderList: React.FC<ReorderListProps> = ({
  droppableId,
  items,
  onMove,
  sx,
  children,
}) => {
  const { t } = useTranslation();
  // Kept from the start: the entry can leave the list while it is dragged (its song starts)
  const draggedName = useRef('');

  const say = (provided: ResponderProvided, key: string, index: number) =>
    provided.announce(
      t(`melodiq.reorder.${key}`, {
        name: draggedName.current,
        position: index + 1,
        total: items.length,
      }),
    );

  const handleDragStart = (start: DragStart, provided: ResponderProvided) => {
    draggedName.current = items.find((item) => item.id === start.draggableId)?.name ?? '';
    say(provided, 'lifted', start.source.index);
  };

  const handleDragUpdate = ({ destination, source }: DragUpdate, provided: ResponderProvided) =>
    say(provided, destination ? 'moved' : 'outside', (destination ?? source).index);

  const handleDragEnd = ({ destination, source }: DropResult, provided: ResponderProvided) => {
    say(provided, destination ? 'dropped' : 'cancelled', (destination ?? source).index);
    if (destination && destination.index !== source.index) onMove(source.index, destination.index);
  };

  return (
    <DragDropContext
      dragHandleUsageInstructions={t('melodiq.reorder.instructions')}
      onDragStart={handleDragStart}
      onDragUpdate={handleDragUpdate}
      onDragEnd={handleDragEnd}
    >
      <Droppable droppableId={droppableId}>
        {(provided) => (
          <List disablePadding {...provided.droppableProps} ref={provided.innerRef} sx={sx}>
            {children}
            {provided.placeholder}
          </List>
        )}
      </Droppable>
    </DragDropContext>
  );
};
