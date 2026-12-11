import React from 'react';
import { Box } from '@mui/material';
import { ListSkeleton } from '../../../components/common/ListSkeleton';
import { SongCard } from './SongCard';
import { SongListItem } from './SongListItem';
import { SongBrowseList } from './SongBrowseList';
import type { SongMeta } from '../db';
import type { UsdbSongItem } from '../types';
import type { DownloadJob } from '../hooks/useDownloads';
import { getSongItemActions } from './hooks/useSongItemActions';

interface OnlineSongsViewProps {
  isSearchingOnline: boolean;
  viewMode: 'list' | 'grid';
  filteredOnlineSongs: UsdbSongItem[];
  songs: SongMeta[];
  jobs: DownloadJob[];
  handleSelectSong: (song: SongMeta) => void;
  handleDownloadAndQueue: (song: UsdbSongItem) => void;
  /** Opens the action menu of a downloaded song; none hides the menu button. */
  handleSongLongPress?: (song: SongMeta) => void;
  handleDownloadOnly: (song: UsdbSongItem) => void;
  isSinger?: boolean;
  canDownload?: boolean;
}

export const OnlineSongsView: React.FC<OnlineSongsViewProps> = ({
  isSearchingOnline,
  viewMode,
  filteredOnlineSongs,
  songs,
  jobs,
  handleSelectSong,
  handleDownloadAndQueue,
  handleSongLongPress,
  handleDownloadOnly,
  isSinger,
  canDownload = true,
}) => {
  if (isSearchingOnline) {
    return (
      <Box
        sx={{
          flexGrow: 1,
          minHeight: 0,
          px: { xs: 1, sm: 2 },
          pb: 2,
          display: 'flex',
          justifyContent: 'center',
          pt: 4,
        }}
      >
        <ListSkeleton rows={6} rowHeight={56} />
      </Box>
    );
  }

  const itemProps = (index: number) => {
    const a = getSongItemActions({
      song: filteredOnlineSongs[index],
      songs,
      jobs,
      isSinger,
      canDownload,
      handleSelectSong,
      handleDownloadAndQueue,
      handleDownloadOnly,
      handleSongLongPress,
    });
    return {
      song: a.song,
      isDownloading: a.isDownloading,
      isDownloaded: a.isDownloaded,
      hasActiveJob: a.hasActiveJob,
      activeJobType: a.activeJobType,
      downloadProgress: a.progress,
      onClick: a.onClick,
      onActionClick: a.onActionClick,
      onMenuClick: a.onMenuClick,
    };
  };

  return (
    <SongBrowseList
      viewMode={viewMode}
      totalCount={filteredOnlineSongs.length}
      renderCard={(index) => <SongCard {...itemProps(index)} />}
      renderRow={(index) => <SongListItem {...itemProps(index)} />}
    />
  );
};
