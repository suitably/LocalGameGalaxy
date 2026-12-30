import React from 'react';
import type { SongMeta } from '../db';
import { useIsPhoneClient } from '../hooks/useIsPhoneClient';
import { useSongs } from '../hooks/useSongsCore';
import { LibraryEmptyState } from './LibraryEmptyState';
import { LocalSongsView } from './LocalSongsView';
import { LibraryNoMatch } from './library/LibraryNoMatch';

interface QueueSongListProps {
  filteredSongs: SongMeta[];
  /** Clears the search and the filters. */
  onShowAll: () => void;
  onSelectSong: (song: SongMeta) => void;
}

/** The library songs of the queue page, or why there are none. */
export const QueueSongList: React.FC<QueueSongListProps> = ({
  filteredSongs,
  onShowAll,
  onSelectSong,
}) => {
  const { songs, isLoading, hasConnectionError, refreshSongs } = useSongs();
  const isClient = useIsPhoneClient();

  if (filteredSongs.length > 0) {
    return (
      <LocalSongsView
        viewMode="grid"
        filteredSongs={filteredSongs}
        handleSelectSong={onSelectSong}
      />
    );
  }

  if (songs.length > 0) {
    return <LibraryNoMatch onClear={onShowAll} />;
  }

  return (
    <LibraryEmptyState
      hasConnectionError={hasConnectionError}
      isLoading={isLoading}
      songsLength={0}
      isOnlineSearch={false}
      refreshSongs={refreshSongs}
      isClient={isClient}
    />
  );
};
