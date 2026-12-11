import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MINI_PLAYER_OFFSET } from './miniPlayerLayout';
import { Drawer, Box, Typography, IconButton, List, Button, Badge, Divider } from '@mui/material';
import { DragDropContext, Droppable, type DropResult } from '@hello-pangea/dnd';
import CloseIcon from '@mui/icons-material/CloseRounded';
import PlaylistPlayIcon from '@mui/icons-material/PlaylistPlayRounded';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweepRounded';
import HistoryIcon from '@mui/icons-material/HistoryRounded';
import { useQueue } from '../hooks/useQueue';
import { canEditQueueItem, canManageQueue as canManageQueueRole } from '../logic/queueRoom';
import { useClientEngine } from '../phoneClientContext';
import type { SongParticipantsApi } from '../hooks/useSongParticipants';
import { CURRENT_SONG, queuedSong, type SongTarget } from '../logic/songParticipants';
import { QueueParticipantDialog } from './QueueParticipantDialog';
import { QueueNowPlaying } from './QueueNowPlaying';
import { QueueDrawerItem } from './QueueDrawerItem';
import { HistoryDrawer } from './HistoryDrawer';

interface HostQueueDrawerProps {
  open: boolean;
  onClose: () => void;
  /** Singers of the playing song and of the queue entries, and how to change them. */
  songParticipants: SongParticipantsApi;
}

export const HostQueueDrawer: React.FC<HostQueueDrawerProps> = ({
  open,
  onClose,
  songParticipants,
}) => {
  const { t } = useTranslation();
  const { queue, nowPlaying, removeFromQueue, moveItem, clearQueue } = useQueue();
  const { clientRole, clientProfile } = useClientEngine();
  const isClient = new URLSearchParams(window.location.search).get('role') === 'client';
  // The host always may; a phone only when the host would accept its move / clear request
  const canManageQueue = !isClient || canManageQueueRole(clientRole);

  const handleDragEnd = (result: DropResult) => {
    if (result.destination && result.destination.index !== result.source.index) {
      moveItem(result.source.index, result.destination.index);
    }
  };
  const [participantsTarget, setParticipantsTarget] = useState<SongTarget | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  return (
    <>
      <Drawer
        anchor="bottom"
        open={open}
        onClose={onClose}
        PaperProps={{
          sx: {
            maxHeight: '70dvh',
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            bgcolor: 'background.paper',
            display: 'flex',
            flexDirection: 'column',
            marginBottom: MINI_PLAYER_OFFSET,
          },
        }}
      >
        <Box sx={{ display: 'flex', justifyContent: 'center', pt: 1 }}>
          <Box sx={{ width: 40, height: 4, borderRadius: 2, bgcolor: 'divider' }} />
        </Box>

        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            px: 2.5,
            py: 1.5,
            flexShrink: 0,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <PlaylistPlayIcon color="primary" />
            <Typography variant="h6" fontWeight="bold">
              {t('melodiq.queue')}
            </Typography>
            {queue.length > 0 && (
              <Badge badgeContent={queue.length} color="primary" sx={{ ml: 0.5 }} />
            )}
          </Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {queue.length > 0 && canManageQueue && (
              <Button
                size="small"
                color="error"
                onClick={clearQueue}
                startIcon={<DeleteSweepIcon />}
                sx={{ borderRadius: 999, textTransform: 'none', mr: 1 }}
              >
                {t('melodiq.queue_drawer.clear')}
              </Button>
            )}
            <IconButton
              aria-label={t('melodiq.history')}
              onClick={() => setHistoryOpen(true)}
              size="small"
              sx={{ color: 'text.secondary' }}
            >
              <HistoryIcon />
            </IconButton>
            <IconButton
              aria-label={t('common.close')}
              onClick={onClose}
              size="small"
              sx={{ color: 'text.secondary' }}
            >
              <CloseIcon />
            </IconButton>
          </Box>
        </Box>

        <Divider />

        <Box sx={{ overflow: 'auto', flexGrow: 1, pb: 2 }}>
          {nowPlaying && (
            <QueueNowPlaying
              song={nowPlaying}
              songParticipants={songParticipants}
              onManageSingers={() => setParticipantsTarget(CURRENT_SONG)}
            />
          )}

          <Box sx={{ px: 2.5, pt: 2, pb: 0.5 }}>
            <Typography variant="overline" sx={{ color: 'text.secondary', letterSpacing: 1.5 }}>
              {t('melodiq.queue_drawer.up_next', {
                count: queue.length,
                defaultValue: 'Up Next · {{count}}',
              })}
            </Typography>
          </Box>

          {queue.length === 0 ? (
            <Box sx={{ px: 2.5, py: 6, textAlign: 'center' }}>
              <PlaylistPlayIcon sx={{ fontSize: 48, color: 'text.disabled', mb: 1 }} />
              <Typography color="text.secondary">{t('melodiq.queue_drawer.empty')}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
                {t('melodiq.queue_drawer.empty_hint')}
              </Typography>
            </Box>
          ) : (
            <DragDropContext onDragEnd={handleDragEnd}>
              <Droppable droppableId="host-queue">
                {(provided) => (
                  <List disablePadding {...provided.droppableProps} ref={provided.innerRef}>
                    {queue.map((item, index) => (
                      <QueueDrawerItem
                        key={item.id}
                        item={item}
                        index={index}
                        draggable={canManageQueue}
                        songParticipants={songParticipants}
                        onManageSingers={() => setParticipantsTarget(queuedSong(item.id))}
                        canRemove={
                          !isClient || canEditQueueItem(clientRole, item, clientProfile.deviceId)
                        }
                        onRemove={() => removeFromQueue(item.id)}
                      />
                    ))}
                    {provided.placeholder}
                  </List>
                )}
              </Droppable>
            </DragDropContext>
          )}
        </Box>

        <QueueParticipantDialog
          open={!!participantsTarget}
          onClose={() => setParticipantsTarget(null)}
          target={participantsTarget}
          songParticipants={songParticipants}
        />

        <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
      </Drawer>
    </>
  );
};
