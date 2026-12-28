import React from 'react';
import { Box } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../components/common/EmptyState';
import { ListSkeleton } from '../../../components/common/ListSkeleton';
import { companionErrorText } from '../../../lib/companion/companionErrorText';
import { SongCard } from './SongCard';
import { SongListItem } from './SongListItem';
import { SongBrowseList } from './SongBrowseList';
import type { SongMeta } from '../db';
import type { UsdbSongItem } from '../types';
import type { DownloadJob } from '../hooks/useDownloads';
import type { OnlineSearch } from '../hooks/useOnlineSearch';
import { getSongItemActions } from './hooks/useSongItemActions';

interface OnlineSongsViewProps {
  onlineSearch: OnlineSearch;
  /** Asks for the same words again after a failure. */
  onRetry: () => void;
  viewMode: 'list' | 'grid';
  filteredOnlineSongs: UsdbSongItem[];
  songs: SongMeta[];
  jobs: DownloadJob[];
  handleSelectSong: (song: SongMeta) => void;
  handleDownloadAndQueue: (song: UsdbSongItem) => void;
  /** Opens the action menu of a downloaded song; none hides the menu button. */
  handleSongLongPress?: (song: SongMeta) => void;
  handleDownloadOnly: (song: UsdbSongItem) => void;
  isGuest?: boolean;
  canDownload?: boolean;
}

export const OnlineSongsView: React.FC<OnlineSongsViewProps> = ({
  onlineSearch,
  onRetry,
  viewMode,
  filteredOnlineSongs,
  songs,
  jobs,
  handleSelectSong,
  handleDownloadAndQueue,
  handleSongLongPress,
  handleDownloadOnly,
  isGuest,
  canDownload = true,
}) => {
  const { t } = useTranslation();

  if (onlineSearch.kind === 'searching') {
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

  if (onlineSearch.kind === 'failed') {
    return (
      <EmptyState
        message={companionErrorText(t, onlineSearch.error)}
        actionLabel={t('melodiq.song_load_retry')}
        onAction={onRetry}
      />
    );
  }

  if (onlineSearch.kind === 'done' && filteredOnlineSongs.length === 0) {
    return <EmptyState message={t('melodiq.library.no_results')} />;
  }

  const itemProps = (index: number) => {
    const a = getSongItemActions({
      song: filteredOnlineSongs[index],
      songs,
      jobs,
      isGuest,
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
