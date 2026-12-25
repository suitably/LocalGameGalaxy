import React from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from '../../../components/common/EmptyState';
import type { SongMeta } from '../db';
import { useIsPhoneClient } from '../hooks/useIsPhoneClient';
import { useSongs } from '../hooks/useSongsCore';
import { LibraryEmptyState } from './LibraryEmptyState';
import { LocalSongsView } from './LocalSongsView';

interface QueueSongListProps {
  filteredSongs: SongMeta[];
  onSelectSong: (song: SongMeta) => void;
}

/** The library songs of the queue page, or why there are none. */
export const QueueSongList: React.FC<QueueSongListProps> = ({ filteredSongs, onSelectSong }) => {
  const { t } = useTranslation();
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

  if (songs.length > 0) return <EmptyState message={t('melodiq.library.no_results')} />;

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
