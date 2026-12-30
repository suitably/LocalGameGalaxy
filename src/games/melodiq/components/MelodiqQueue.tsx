import React, { useState } from 'react';
import { alpha, Box, Typography, Grid } from '@mui/material';
import PlaylistPlayIcon from '@mui/icons-material/PlaylistPlayRounded';
import { useTranslation } from 'react-i18next';
import { useNotify } from '../../../hooks/notifyContextCore';
import { usePageTitle } from '../../../context/titleContextCore';
import { useQueue } from '../hooks/queueContext';
import { useSongs } from '../hooks/useSongsCore';
import { useDownloads } from '../hooks/useDownloads';
import { useSearchFilters } from '../hooks/useSearchFilters';
import { useSongDownloader } from '../hooks/useSongDownloader';
import { useIsPhoneClient } from '../hooks/useIsPhoneClient';
import { canManageQueue } from '../logic/queueRoom';
import { useClientEngine } from '../phoneClientContext';

import { MelodiqSearchBar } from './MelodiqSearchBar';
import { QueueList } from './QueueList';
import { QueueSongList } from './QueueSongList';
import { OnlineSongsView } from './OnlineSongsView';
import { HistoryDrawer } from './HistoryDrawer';
import HistoryIcon from '@mui/icons-material/HistoryRounded';
import { IconButton, Tooltip } from '@mui/material';

export const MelodiqQueue: React.FC = () => {
  const { t } = useTranslation();
  usePageTitle(t('melodiq.song_queue'));
  const { queue, nowPlaying, removeFromQueue, moveItem, clearQueue, addToQueue } = useQueue();
  const { songs } = useSongs();
  const { jobs } = useDownloads();
  const isClient = useIsPhoneClient();
  const { clientRole } = useClientEngine();

  const setFeedbackMessage = useNotify();
  const [historyOpen, setHistoryOpen] = useState(false);

  const searchFilterState = useSearchFilters(songs);
  const { isOnlineSearch, filteredSongs } = searchFilterState;

  const { handleDownloadOnly, handleDownloadAndQueue } = useSongDownloader({
    addToQueue,
    setFeedbackMessage,
  });

  return (
    <Box
      sx={{ p: 2, height: '100%', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          mb: 2,
          flexShrink: 0,
        }}
      >
        <Typography variant="h4" sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <PlaylistPlayIcon fontSize="large" color="primary" />
          {t('melodiq.song_queue')}
        </Typography>
        <Tooltip title={t('melodiq.history')}>
          <IconButton
            onClick={() => setHistoryOpen(true)}
            color="primary"
            sx={{ bgcolor: (theme) => alpha(theme.palette.text.primary, 0.05) }}
          >
            <HistoryIcon />
          </IconButton>
        </Tooltip>
      </Box>

      <Grid
        container
        spacing={4}
        sx={{ flexGrow: 1, minHeight: 0, overflowY: { xs: 'auto', md: 'hidden' } }}
      >
        {/* Left Side: Current Queue */}
        <Grid
          size={{ xs: 12, md: 6 }}
          sx={{ height: { md: '100%' }, display: 'flex', flexDirection: 'column' }}
        >
          <QueueList
            nowPlaying={nowPlaying}
            queue={queue}
            clearQueue={clearQueue}
            canClear={!isClient || canManageQueue(clientRole)}
            removeFromQueue={removeFromQueue}
            moveItem={moveItem}
          />
        </Grid>

        {/* Right Side: Add Songs */}
        <Grid
          size={{ xs: 12, md: 6 }}
          sx={{ height: { md: '100%' }, display: 'flex', flexDirection: 'column' }}
        >
          <Typography variant="h6" sx={{ mb: 2, flexShrink: 0 }}>
            {t('melodiq.add_songs')}
          </Typography>

          {/* Reusable Search Bar with Globe Icon Toggle */}
          <Box sx={{ flexShrink: 0 }}>
            <MelodiqSearchBar
              {...searchFilterState}
              filteredSongsLength={filteredSongs.length}
              totalSongsLength={songs.length}
            />
          </Box>

          {/* Song Lists */}
          <Box
            sx={{
              height: { xs: 'max(60dvh, 320px)', md: 'auto' },
              flexGrow: 1,
              minHeight: { xs: 320, md: 0 },
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {isOnlineSearch ? (
              <OnlineSongsView
                onlineSearch={searchFilterState.onlineSearch}
                onRetry={searchFilterState.retryOnlineSearch}
                viewMode="grid"
                onlineSongs={searchFilterState.sortedOnlineSongs}
                songs={songs}
                jobs={jobs}
                handleSelectSong={(song) => addToQueue(song, 'User')}
                handleDownloadAndQueue={handleDownloadAndQueue}
                handleDownloadOnly={handleDownloadOnly}
              />
            ) : (
              <QueueSongList
                filteredSongs={filteredSongs}
                onShowAll={searchFilterState.showAllSongs}
                onSelectSong={(song) => addToQueue(song, 'User')}
              />
            )}
          </Box>
        </Grid>
      </Grid>

      <HistoryDrawer open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </Box>
  );
};
