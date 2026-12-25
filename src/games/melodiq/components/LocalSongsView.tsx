import React from 'react';
import { SongCard } from './SongCard';
import { SongListItem } from './SongListItem';
import { SongBrowseList } from './SongBrowseList';
import { type SongMeta } from '../db';
import type { DownloadJob } from '../hooks/useDownloads';
import { findActiveJob } from '../logic/songStatus';

interface LocalSongsViewProps {
  viewMode: 'list' | 'grid';
  filteredSongs: SongMeta[];
  handleSelectSong: (song: SongMeta) => void;
  /** Opens the song's action menu; none hides the menu button. */
  handleSongLongPress?: (song: SongMeta) => void;
  isGuest?: boolean;
  jobs?: DownloadJob[];
}

const LocalSongsViewComponent: React.FC<LocalSongsViewProps> = ({
  viewMode,
  filteredSongs,
  handleSelectSong,
  handleSongLongPress,
  isGuest,
  jobs,
}) => {
  if (filteredSongs.length === 0) return null;

  const getItemProps = (index: number) => {
    const song = filteredSongs[index];
    const activeJob = findActiveJob(song, jobs);

    return {
      song,
      isDownloading: song.isDownloading === true,
      hasActiveJob: !!activeJob,
      activeJobType: activeJob?.type,
      downloadProgress: activeJob ? activeJob.progress : 0,
      // Guests' taps go through: the selection handler says why nothing is picked
      onClick: () => handleSelectSong(song),
      onMenuClick: isGuest || !handleSongLongPress ? undefined : () => handleSongLongPress(song),
    };
  };

  return (
    <SongBrowseList
      viewMode={viewMode}
      totalCount={filteredSongs.length}
      renderCard={(index) => <SongCard {...getItemProps(index)} />}
      renderRow={(index) => <SongListItem {...getItemProps(index)} />}
    />
  );
};

export const LocalSongsView = React.memo(LocalSongsViewComponent, (prevProps, nextProps) => {
  return (
    prevProps.viewMode === nextProps.viewMode &&
    prevProps.isGuest === nextProps.isGuest &&
    prevProps.filteredSongs === nextProps.filteredSongs &&
    prevProps.jobs === nextProps.jobs
  );
});
