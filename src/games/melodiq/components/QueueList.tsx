import React from 'react';
import {
  alpha,
  Box,
  Typography,
  IconButton,
  List,
  ListItem,
  ListItemText,
  ListItemAvatar,
  Avatar,
  Paper,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownwardRounded';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../components/common/EmptyState';
import { type SongMeta } from '../db';
import type { QueueItem } from '../hooks/queueContext';
import { QueueClearButton } from './QueueClearButton';

interface QueueListProps {
  nowPlaying: SongMeta | null;
  queue: QueueItem[];
  clearQueue: () => void;
  /** The host's rules would accept this device's clear request. */
  canClear: boolean;
  removeFromQueue: (id: string) => void;
  moveItem: (oldIndex: number, newIndex: number) => void;
}

export const QueueList: React.FC<QueueListProps> = ({
  nowPlaying,
  queue,
  clearQueue,
  canClear,
  removeFromQueue,
  moveItem,
}) => {
  const { t } = useTranslation();

  const handleMove = (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index > 0) {
      moveItem(index, index - 1);
    } else if (direction === 'down' && index < queue.length - 1) {
      moveItem(index, index + 1);
    }
  };

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {nowPlaying && (
        <Paper
          sx={{
            p: 2,
            mb: 4,
            bgcolor: (theme) => alpha(theme.palette.success.main, 0.1),
            border: (theme) => `1px solid ${alpha(theme.palette.success.main, 0.3)}`,
          }}
        >
          <Typography variant="overline" color="success.main" fontWeight="bold">
            {t('melodiq.now_playing')}
          </Typography>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, mt: 1 }}>
            <Avatar sx={{ bgcolor: 'success.main' }}>
              <MusicNoteIcon />
            </Avatar>
            <Box>
              <Typography variant="h6">{nowPlaying.title}</Typography>
              <Typography variant="body2" color="text.secondary">
                {nowPlaying.artist}
              </Typography>
            </Box>
          </Box>
        </Paper>
      )}

      <Paper
        sx={{ p: 2, display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 2 }}
      >
        <Typography variant="h6">{t('melodiq.up_next', { count: queue.length })}</Typography>
        {queue.length > 0 && canClear && (
          <QueueClearButton
            count={queue.length}
            onConfirm={clearQueue}
            label={t('melodiq.clear_all')}
          />
        )}
      </Paper>

      <Box
        sx={{
          overflow: 'auto',
          bgcolor: 'background.paper',
          borderRadius: 2,
          maxHeight: { xs: '30dvh', md: 'none' },
          flexGrow: 1,
        }}
      >
        <List>
          {queue.map((item, index) => (
            <ListItem
              key={item.id}
              secondaryAction={
                <Box>
                  <IconButton
                    edge="end"
                    aria-label={t('melodiq.a11y.move_up')}
                    onClick={() => handleMove(index, 'up')}
                    disabled={index === 0}
                  >
                    <ArrowUpwardIcon />
                  </IconButton>
                  <IconButton
                    edge="end"
                    aria-label={t('melodiq.a11y.move_down')}
                    onClick={() => handleMove(index, 'down')}
                    disabled={index === queue.length - 1}
                  >
                    <ArrowDownwardIcon />
                  </IconButton>
                  <IconButton
                    edge="end"
                    aria-label={t('common.delete')}
                    onClick={() => removeFromQueue(item.id)}
                    color="error"
                  >
                    <DeleteIcon />
                  </IconButton>
                </Box>
              }
            >
              <ListItemAvatar>
                <Avatar>
                  <MusicNoteIcon />
                </Avatar>
              </ListItemAvatar>
              <ListItemText
                primary={item.song.title}
                secondary={`${item.song.artist} ${item.requester ? `(Requested by ${item.requester})` : ''} ${item.song.isDownloading ? '- Downloading...' : ''}`}
              />
            </ListItem>
          ))}
          {queue.length === 0 && (
            <EmptyState icon={<MusicNoteIcon />} message={t('melodiq.queue_empty')} />
          )}
        </List>
      </Box>
    </Box>
  );
};
