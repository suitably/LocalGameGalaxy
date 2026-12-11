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
  isSinger?: boolean;
  jobs?: DownloadJob[];
}

const LocalSongsViewComponent: React.FC<LocalSongsViewProps> = ({
  viewMode,
  filteredSongs,
  handleSelectSong,
  handleSongLongPress,
  isSinger,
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
      onClick: isSinger ? () => {} : () => handleSelectSong(song),
      onMenuClick: isSinger || !handleSongLongPress ? undefined : () => handleSongLongPress(song),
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
    prevProps.isSinger === nextProps.isSinger &&
    prevProps.filteredSongs === nextProps.filteredSongs &&
    prevProps.jobs === nextProps.jobs
  );
});
