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
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import type { QueueItem } from '../hooks/queueContext';
import type { SongParticipantsApi } from '../hooks/useSongParticipants';
import { queuedSong } from '../logic/songParticipants';
import { SingerActions } from './SingerActions';
import { QueueParticipantAvatars } from './QueueParticipantAvatars';
import { ReorderHandle } from './ReorderHandle';
import { onHover } from '../../../lib/hover';
import { useIsPhone } from '../../../hooks/useBreakpoint';

interface QueueDrawerItemProps {
  item: QueueItem;
  index: number;
  draggable: boolean;
  songParticipants: SongParticipantsApi;
  onManageSingers: () => void;
  canRemove: boolean;
  onRemove: () => void;
}

const twoLines = {
  display: '-webkit-box',
  WebkitLineClamp: 2,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  overflowWrap: 'anywhere',
} as const;

/**
 * One row of the host queue: drag handle, position, song, singers and actions. On a phone the
 * singers stand below the title, and the title may take two lines, to tell the songs apart (#2322).
 */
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
  const isPhone = useIsPhone();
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
            <ReorderHandle
              dragHandleProps={provided.dragHandleProps}
              name={item.song.title}
              iconSize="small"
              ml={-2}
            />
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

          {!isPhone && (
            <ListItemAvatar sx={{ minWidth: 40 }}>
              <Avatar
                sx={{ width: 36, height: 36, bgcolor: 'action.selected', color: 'text.primary' }}
              >
                <MusicNoteIcon fontSize="small" />
              </Avatar>
            </ListItemAvatar>
          )}
          <Box sx={{ mr: isPhone ? 1 : 2, flex: 1, minWidth: 0 }}>
            <ListItemText
              primary={item.song.title}
              secondary={
                item.requester
                  ? `${item.song.artist} · ${t('melodiq.queue_added_by', { name: item.requester })}`
                  : item.song.artist
              }
              primaryTypographyProps={{
                noWrap: !isPhone,
                fontWeight: 500,
                fontSize: '0.875rem',
                sx: isPhone ? twoLines : undefined,
              }}
              secondaryTypographyProps={{
                noWrap: true,
                fontSize: '0.75rem',
                color: 'text.secondary',
              }}
            />
            {isPhone && participants.length > 0 && (
              <QueueParticipantAvatars participants={participants} size={20} overlap={0.5} />
            )}
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {!isPhone && participants.length > 0 && (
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
