import React from 'react';
import { Box } from '@mui/material';
import { MelodiqPlaylists } from './MelodiqPlaylists';
import { PlaylistDetails } from './PlaylistDetails';
import { MelodiqConnection } from '../MelodiqConnection';
import { type MelodiqView } from '../hooks/useMelodiqNavigation';

interface MelodiqSubViewsProps {
  currentView: MelodiqView;
  activePlaylistId: string | null;
  /** Shows the playlist details view for this playlist. */
  onOpenPlaylist: (playlistId: string) => void;
  /** The song on stage waits for a phone that sings along. */
  songAwaitsPhone: boolean;
}

/**
 * Connection and playlist screens. The playlists stay mounted and are toggled via `display`; the
 * connection page opens the party room, so it exists only while it is shown. No own back buttons: the GlobalHeader back arrow (useMelodiqHeader -> useMelodiqNavigation) leads
 * playlist details -> playlists -> home.
 */
export const MelodiqSubViews: React.FC<MelodiqSubViewsProps> = ({
  currentView,
  activePlaylistId,
  onOpenPlaylist,
  songAwaitsPhone,
}) => {
  return (
    <>
      {currentView === 'Connection' && (
        <Box sx={{ height: '100%', overflow: 'auto' }}>
          <MelodiqConnection songAwaitsPhone={songAwaitsPhone} />
        </Box>
      )}

      <Box sx={{ display: currentView === 'Playlists' ? 'block' : 'none', height: '100%' }}>
        <MelodiqPlaylists onSelectPlaylist={(p) => onOpenPlaylist(p.id)} />
      </Box>

      <Box sx={{ display: currentView === 'PlaylistDetails' ? 'block' : 'none', height: '100%' }}>
        {activePlaylistId && <PlaylistDetails playlistId={activePlaylistId} />}
      </Box>
    </>
  );
};
