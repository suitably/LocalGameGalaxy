import React, { useMemo } from 'react';
import { Box, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { type SongMeta } from '../../db';
import { useSongLibrary } from '../../hooks/useSongLibrary';
import {
  LibraryGroupList,
  VirtualRows,
  songsByIds,
  toAlbumGroups,
  toArtistGroups,
  type LibraryGroupLabels,
  type LibraryTab,
} from '../../../../modules/song-library';
import { MelodiqPlaylists } from '../MelodiqPlaylists';
import { LibrarySongRow } from './LibrarySongRow';

interface SongLibraryViewProps {
  tab: Exclude<LibraryTab, 'all'>;
  /** Songs after search and filters. */
  songs: SongMeta[];
  /** All songs, to tell a favourite that does not match from none at all. */
  librarySongs: SongMeta[];
  /** Shown when the library has songs for the tab, but none matches. */
  noMatch: React.ReactNode;
  onSelectSong: (song: SongMeta) => void;
  onSongActions: (song: SongMeta) => void;
  onOpenPlaylist: (playlistId: string) => void;
  /** Singers cannot pick songs or open their actions. */
  isGuest?: boolean;
}

/** Artists, albums, favourites or playlists of the song library (#636); "All" stays the song grid. */
export const SongLibraryView: React.FC<SongLibraryViewProps> = ({
  tab,
  songs,
  librarySongs,
  noMatch,
  onSelectSong,
  onSongActions,
  onOpenPlaylist,
  isGuest,
}) => {
  const { t } = useTranslation();
  const library = useSongLibrary();
  const rowActions = {
    isFavorite: library.isFavorite,
    onToggleFavorite: (id: string) => void library.toggleFavorite(id),
    isGuest,
    onSelect: onSelectSong,
    onLongPress: onSongActions,
  };

  const groups = useMemo(() => {
    if (tab !== 'artists' && tab !== 'albums') return [];
    const labels: LibraryGroupLabels = {
      unknownArtist: t('melodiq.library.unknown_artist'),
      unknownAlbum: t('melodiq.library.unknown_album'),
      artistSummary: (albums, count) =>
        `${t('melodiq.library.albums', { count: albums })} · ${t('melodiq.library.songs', { count })}`,
      albumSummary: (artist, count) => `${artist} · ${t('melodiq.library.songs', { count })}`,
    };
    return tab === 'artists' ? toArtistGroups(songs, labels) : toAlbumGroups(songs, labels);
  }, [tab, songs, t]);

  const favoriteSongs = useMemo(
    () => (tab === 'favorites' ? songsByIds(songs, library.favorites) : []),
    [tab, songs, library.favorites],
  );

  if (tab === 'playlists') {
    return <MelodiqPlaylists onSelectPlaylist={(p) => onOpenPlaylist(p.id)} />;
  }

  const empty = tab === 'favorites' ? favoriteSongs.length === 0 : groups.length === 0;
  if (empty) {
    if (tab !== 'favorites' || songsByIds(librarySongs, library.favorites).length > 0) {
      return noMatch;
    }
    return (
      <Box sx={{ textAlign: 'center', mt: 8, px: 3, opacity: 0.7 }}>
        <Typography>{t('melodiq.library.no_favorites')}</Typography>
      </Box>
    );
  }

  return (
    <Box sx={{ flexGrow: 1, overflow: 'auto' }}>
      {tab === 'favorites' ? (
        <VirtualRows
          role="list"
          items={favoriteSongs}
          rowKey={(song) => song.id}
          renderRow={(song) => <LibrarySongRow song={song} {...rowActions} />}
        />
      ) : (
        <LibraryGroupList
          groups={groups}
          renderSong={(song) => <LibrarySongRow song={song} {...rowActions} />}
        />
      )}
    </Box>
  );
};
