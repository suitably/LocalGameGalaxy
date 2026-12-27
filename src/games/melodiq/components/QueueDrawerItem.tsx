import React from 'react';
import {
  Box,
  Typography,
  IconButton,
  ListItem,
  ListItemText,
  ListItemAvatar,
  Avatar,
} from '@mui/material';
import { alpha } from '@mui/material/styles';
import { Draggable } from '@hello-pangea/dnd';
import { useTranslation } from 'react-i18next';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import DragHandleIcon from '@mui/icons-material/DragHandleRounded';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import type { QueueItem } from '../hooks/queueContext';
import type { SongParticipantsApi } from '../hooks/useSongParticipants';
import { queuedSong } from '../logic/songParticipants';
import { SingerActions } from './SingerActions';
import { QueueParticipantAvatars } from './QueueParticipantAvatars';
import { onHover } from '../../../lib/hover';

interface QueueDrawerItemProps {
  item: QueueItem;
  index: number;
  draggable: boolean;
  songParticipants: SongParticipantsApi;
  onManageSingers: () => void;
  canRemove: boolean;
  onRemove: () => void;
}

/** One row of the host queue: drag handle, position, song, singers and actions. */
export const QueueDrawerItem: React.FC<QueueDrawerItemProps> = ({
  item,
  index,
  draggable,
  songParticipants,
  onManageSingers,
  canRemove,
  onRemove,
}) => {
  const { t } = useTranslation();
  const target = queuedSong(item.id);
  const participants = songParticipants.participantsOf(target) ?? [];

  return (
    <Draggable draggableId={item.id} index={index} isDragDisabled={!draggable}>
      {(provided, snapshot) => (
        <ListItem
          ref={provided.innerRef}
          {...provided.draggableProps}
          style={provided.draggableProps.style}
          sx={{
            px: 2.5,
            py: 1,
            bgcolor: snapshot.isDragging
              ? (theme) => alpha(theme.palette.primary.main, 0.16)
              : 'background.paper',
            boxShadow: snapshot.isDragging ? 4 : 0,
            ...onHover({ bgcolor: 'action.hover' }),
          }}
        >
          {draggable && (
            <Box
              {...provided.dragHandleProps}
              sx={{
                display: 'flex',
                alignItems: 'center',
                mr: 1.5,
                color: 'text.secondary',
                cursor: 'grab',
                touchAction: 'none',
                userSelect: 'none',
              }}
            >
              <DragHandleIcon fontSize="small" />
            </Box>
          )}

          <Typography
            variant="body2"
            sx={{
              color: 'text.secondary',
              minWidth: 24,
              textAlign: 'center',
              mr: 1.5,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {index + 1}
          </Typography>

          <ListItemAvatar sx={{ minWidth: 40 }}>
            <Avatar
              sx={{ width: 36, height: 36, bgcolor: 'action.selected', color: 'text.primary' }}
            >
              <MusicNoteIcon fontSize="small" />
            </Avatar>
          </ListItemAvatar>
          <ListItemText
            primary={item.song.title}
            secondary={
              item.requester
                ? `${item.song.artist} · ${t('melodiq.queue_added_by', { name: item.requester })}`
                : item.song.artist
            }
            primaryTypographyProps={{ noWrap: true, fontWeight: 500, fontSize: '0.875rem' }}
            secondaryTypographyProps={{
              noWrap: true,
              fontSize: '0.75rem',
              color: 'text.secondary',
            }}
            sx={{ mr: 2, flex: 1 }}
          />

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {participants.length > 0 && (
              <Box sx={{ mr: 1 }}>
                <QueueParticipantAvatars participants={participants} size={24} overlap="stack" />
              </Box>
            )}

            <SingerActions
              target={target}
              songParticipants={songParticipants}
              onManage={onManageSingers}
            />
            {canRemove && (
              <IconButton
                aria-label={t('melodiq.a11y.remove')}
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove();
                }}
                size="small"
                sx={{ color: 'text.secondary', ...onHover({ color: 'error.main' }) }}
              >
                <DeleteIcon fontSize="small" />
              </IconButton>
            )}
          </Box>
        </ListItem>
      )}
    </Draggable>
  );
};
