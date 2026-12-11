import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MINI_PLAYER_OFFSET } from './miniPlayerLayout';
import { Drawer, Box, Typography, IconButton, List, Button, Badge, Divider } from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';
import PlaylistPlayIcon from '@mui/icons-material/PlaylistPlayRounded';
import DeleteSweepIcon from '@mui/icons-material/DeleteSweepRounded';
import HistoryIcon from '@mui/icons-material/HistoryRounded';
import { useQueue } from '../hooks/useQueue';
import { useQueueDrag } from '../hooks/useQueueDrag';
import { useClientEngine } from '../phoneClientContext';
import type { MelodiqParticipant, MelodiqProfile } from '../types';
import { CurrentSingersContext, type CurrentSingers } from '../hooks/currentSingersContext';
import { canArrangeQueue, canRemoveQueueItem, type SingerViewer } from '../logic/singerPermissions';
import type { SingerTarget } from '../hooks/useSingerTarget';
import { QueueParticipantDialog } from './QueueParticipantDialog';
import type { ParticipantProfile } from './queueParticipantTypes';
import { QueueNowPlaying } from './QueueNowPlaying';
import { QueueDrawerItem } from './QueueDrawerItem';
import { HistoryDrawer } from './HistoryDrawer';

interface HostQueueDrawerProps {
  open: boolean;
  onClose: () => void;
  /** Participants for the currently playing song, for editing. */
  activeParticipants?: MelodiqParticipant[] | null;
  /** Called when a participant is toggled on/off for the current song. */
  onToggleCurrentParticipant?: (deviceId: string, profile: MelodiqProfile) => void;
  /** Called when participants are reordered for the current song. */
  onReorderCurrentParticipant?: (startIndex: number, endIndex: number) => void;
  /** Phones: the host's list of who can be added as a singer. */
  selectableProfiles?: ParticipantProfile[];
}

export const HostQueueDrawer: React.FC<HostQueueDrawerProps> = ({
  open,
  onClose,
  activeParticipants,
  onToggleCurrentParticipant,
  onReorderCurrentParticipant,
  selectableProfiles,
}) => {
  const { t } = useTranslation();
  const { queue, nowPlaying, removeFromQueue, moveItem, clearQueue } = useQueue();
  const { clientRole, clientProfile } = useClientEngine();
  const isClient = new URLSearchParams(window.location.search).get('role') === 'client';
  const viewer: SingerViewer = { isClient, role: clientRole, deviceId: clientProfile.deviceId };
  const canManageQueue = canArrangeQueue(viewer);
  const currentSingers = useMemo<CurrentSingers>(
    () => ({
      participants: activeParticipants,
      selectable: selectableProfiles,
      toggle: (deviceId, profile) =>
        onToggleCurrentParticipant?.(deviceId, {
          deviceId,
          name: profile.name ?? '',
          hue: profile.hue ?? 0,
          isRemote: profile.isRemote,
          peerId: profile.peerId,
        }),
      reorder: onReorderCurrentParticipant,
    }),
    [
      activeParticipants,
      selectableProfiles,
      onToggleCurrentParticipant,
      onReorderCurrentParticipant,
    ],
  );

  const drag = useQueueDrag(moveItem);
  const [singerTarget, setSingerTarget] = useState<SingerTarget | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  return (
    <CurrentSingersContext.Provider value={currentSingers}>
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
              aria-label={t('melodiq.a11y.history')}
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
              onManageSingers={() => setSingerTarget({ kind: 'current' })}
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
            <List disablePadding>
              {queue.map((item, index) => (
                <QueueDrawerItem
                  key={item.id}
                  item={item}
                  index={index}
                  draggable={canManageQueue}
                  isDragging={drag.dragIndex === index}
                  isDragOver={drag.dragOverIndex === index}
                  onDragStart={() => drag.handleDragStart(index)}
                  onDragOver={(e) => drag.handleDragOver(e, index)}
                  onDrop={(e) => drag.handleDrop(e, index)}
                  onDragEnd={drag.handleDragEnd}
                  onManageSingers={() => setSingerTarget({ kind: 'queue', itemId: item.id })}
                  canRemove={canRemoveQueueItem(viewer, item)}
                  onRemove={() => removeFromQueue(item.id)}
                />
              ))}
            </List>
          )}
        </Box>

        <QueueParticipantDialog
          open={!!singerTarget}
          onClose={() => setSingerTarget(null)}
          target={singerTarget}
        />

        <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
      </Drawer>
    </CurrentSingersContext.Provider>
  );
};
