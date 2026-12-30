import React, { useState } from 'react';
import { Box } from '@mui/material';
import { type SongMeta } from '../db';
import { type useSearchFilters } from '../hooks/useSearchFilters';
import { MelodiqSearchBar } from './MelodiqSearchBar';
import { LibraryEmptyState } from './LibraryEmptyState';
import { DeviceUsdbDialog } from './DeviceUsdbDialog';
import { OnlineSongsView } from './OnlineSongsView';
import { LocalSongsView } from './LocalSongsView';
import { MINI_PLAYER_OFFSET } from './miniPlayerLayout';
import { LibraryNoMatch } from './library/LibraryNoMatch';
import { LibraryTabs } from './library/LibraryTabs';
import { SongLibraryView } from './library/SongLibraryView';
import { isDeviceSongHost } from '../../../lib/deviceSongs';
import { type LibraryTab } from '../../../modules/song-library';
import { DataFolderWarning } from '../../../components/connection/DataFolderWarning';

type SearchFilterState = ReturnType<typeof useSearchFilters>;
type OnlineProps = React.ComponentProps<typeof OnlineSongsView>;

interface MelodiqHomeViewProps {
  visible: boolean;
  searchFilterState: SearchFilterState;
  songs: SongMeta[];
  jobs: OnlineProps['jobs'];
  isLoading: boolean;
  hasConnectionError: boolean;
  refreshSongs: () => Promise<unknown>;
  isClient: boolean;
  isGuest: boolean;
  canDownload: boolean;
  viewMode: 'list' | 'grid';
  handleSelectSong: OnlineProps['handleSelectSong'];
  handleSongLongPress: (song: SongMeta) => void;
  handleDownloadAndQueue: OnlineProps['handleDownloadAndQueue'];
  handleDownloadOnly: OnlineProps['handleDownloadOnly'];
  /** Opens a playlist from the library's Playlists tab. */
  onOpenPlaylist: (playlistId: string) => void;
}

/**
 * Song library of the Home/Session view (#636): search bar, tabs (All / Artists / Albums /
 * Favourites / Playlists), empty state, local or online results.
 */
export const MelodiqHomeView: React.FC<MelodiqHomeViewProps> = ({
  visible,
  searchFilterState,
  songs,
  jobs,
  isLoading,
  hasConnectionError,
  refreshSongs,
  isClient,
  isGuest,
  canDownload,
  viewMode,
  handleSelectSong,
  handleSongLongPress,
  handleDownloadAndQueue,
  handleDownloadOnly,
  onOpenPlaylist,
}) => {
  const [tab, setTab] = useState<LibraryTab>('all');
  const { isOnlineSearch, onlineSearch, filteredSongs, filteredOnlineSongs } = searchFilterState;
  /** `LibraryEmptyState` says so for the whole page and offers to connect again. */
  const libraryUnreachable = hasConnectionError && songs.length === 0;
  /** Songs still downloading are listed before the library has them. */
  const libraryEmpty = songs.length === 0 && filteredSongs.length === 0;
  const { searchQuery, setSearchQuery, clearFilters, setIsOnlineSearch } = searchFilterState;
  const noMatch = (
    <LibraryNoMatch
      onClear={() => {
        setSearchQuery('');
        clearFilters();
      }}
      onSearchOnline={
        searchQuery.trim() && !hasConnectionError
          ? () => {
              // the library's filters would hide what is found online
              clearFilters();
              setIsOnlineSearch(true);
            }
          : undefined
      }
    />
  );
  return (
    <Box
      sx={{
        display: visible ? 'flex' : 'none',
        height: '100%',
        flexDirection: 'column',
        overflow: 'hidden',
        pb: MINI_PLAYER_OFFSET,
      }}
    >
      {(isOnlineSearch || tab !== 'playlists') && (!hasConnectionError || songs.length > 0) && (
        <MelodiqSearchBar
          {...searchFilterState}
          filteredSongsLength={filteredSongs.length}
          totalSongsLength={songs.length}
          canSearchOnline={!hasConnectionError}
        />
      )}

      {!isOnlineSearch && (
        <LibraryTabs value={tab} onChange={setTab} hidden={isClient ? ['playlists'] : []} />
      )}

      {!isOnlineSearch && tab !== 'all' && (tab === 'playlists' || !libraryEmpty) && (
        <SongLibraryView
          tab={tab}
          songs={filteredSongs}
          librarySongs={songs}
          noMatch={noMatch}
          onSelectSong={handleSelectSong}
          onSongActions={handleSongLongPress}
          onOpenPlaylist={onOpenPlaylist}
          isGuest={isGuest}
        />
      )}

      {(isOnlineSearch || tab !== 'playlists') && (
        <LibraryEmptyState
          hasConnectionError={libraryUnreachable}
          isLoading={isLoading}
          songsLength={songs.length || filteredSongs.length}
          isOnlineSearch={isOnlineSearch}
          refreshSongs={refreshSongs}
          isClient={isClient}
          onSearchOnline={() => setIsOnlineSearch(true)}
        />
      )}

      <DeviceUsdbDialog
        open={searchFilterState.needsUsdbSignIn}
        onClose={searchFilterState.closeUsdbSignIn}
      />

      {isOnlineSearch && canDownload && !isClient && !isDeviceSongHost() && (
        <Box sx={{ px: { xs: 1, sm: 2 }, flexShrink: 0 }}>
          <DataFolderWarning kinds={['download']} />
        </Box>
      )}

      {isOnlineSearch && !(libraryUnreachable && onlineSearch.kind === 'failed') && (
        <OnlineSongsView
          onlineSearch={onlineSearch}
          onRetry={searchFilterState.retryOnlineSearch}
          viewMode={viewMode}
          filteredOnlineSongs={filteredOnlineSongs}
          songs={songs}
          jobs={jobs}
          handleSelectSong={handleSelectSong}
          handleDownloadAndQueue={handleDownloadAndQueue}
          handleSongLongPress={handleSongLongPress}
          handleDownloadOnly={handleDownloadOnly}
          isGuest={isGuest}
          canDownload={canDownload}
        />
      )}

      {!isOnlineSearch &&
        tab === 'all' &&
        songs.length > 0 &&
        filteredSongs.length === 0 &&
        noMatch}

      {!isOnlineSearch && tab === 'all' && (
        <LocalSongsView
          viewMode={viewMode}
          filteredSongs={filteredSongs}
          handleSelectSong={handleSelectSong}
          handleSongLongPress={handleSongLongPress}
          isGuest={isGuest}
          jobs={jobs}
        />
      )}
    </Box>
  );
};
