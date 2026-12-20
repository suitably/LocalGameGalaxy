import React, { useState } from 'react';
import { Drawer, Box, Typography, IconButton, Button } from '@mui/material';
import CloseIcon from '@mui/icons-material/CloseRounded';
import HistoryIcon from '@mui/icons-material/HistoryRounded';
import PlaylistAddIcon from '@mui/icons-material/PlaylistAddRounded';
import { useTranslation } from 'react-i18next';
import { MINI_PLAYER_OFFSET } from './miniPlayerLayout';
import { SAFE_RIGHT, SAFE_TOP } from '../../../lib/safeArea';
import { useHistory } from '../hooks/useHistory';
import { useSongs } from '../hooks/useSongsCore';
import { useProfiles } from '../hooks/useProfiles';
import { usePlaylists } from '../hooks/usePlaylists';
import { HistorySessionItem } from './HistorySessionItem';
import { normalizePlaylistName } from '../logic/playlistName';
import { AddToPlaylistDialog } from './AddToPlaylistDialog';
import { EmptyState } from '../../../components/common/EmptyState';

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
}

export const HistoryDrawer: React.FC<HistoryDrawerProps> = ({ open, onClose }) => {
  const { t } = useTranslation();
  const { songs } = useSongs();
  const { profiles } = useProfiles();
  const { history, isLoading } = useHistory(songs, profiles);
  const { playlists, createPlaylist, addSongsToPlaylist } = usePlaylists();

  const [selectedSessions, setSelectedSessions] = useState<Set<string>>(new Set());
  const [playlistDialogOpen, setPlaylistDialogOpen] = useState(false);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string>('new');
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const handleToggleSelect = (sessionId: string) => {
    setSelectedSessions((prev) => {
      const next = new Set(prev);
      if (next.has(sessionId)) {
        next.delete(sessionId);
      } else {
        next.add(sessionId);
      }
      return next;
    });
  };

  const handleAddToPlaylist = async () => {
    const selectedSongIds = Array.from(selectedSessions)
      .map((id) => history.find((h) => h.id === id)?.songId)
      .filter(Boolean) as string[];

    if (selectedSongIds.length === 0) return;

    let targetId = selectedPlaylistId;
    if (selectedPlaylistId === 'new') {
      const name = normalizePlaylistName(newPlaylistName);
      if (!name) return;
      targetId = await createPlaylist(name);
    }
    await addSongsToPlaylist(targetId, selectedSongIds);
    setSelectedSessions(new Set());
    setSelectedPlaylistId('new');
    setNewPlaylistName('');
    setPlaylistDialogOpen(false);
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 400 },
          bgcolor: 'background.paper',
          display: 'flex',
          flexDirection: 'column',
          boxSizing: 'border-box',
          pt: SAFE_TOP,
          pr: SAFE_RIGHT,
        },
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          px: 2.5,
          py: 2,
          flexShrink: 0,
          borderBottom: 1,
          borderColor: 'divider',
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
          <HistoryIcon color="primary" />
          <Typography variant="h6" fontWeight="bold">
            {t('melodiq.history') || 'History'}
          </Typography>
        </Box>
        <IconButton
          aria-label={t('common.close')}
          onClick={onClose}
          size="small"
          sx={{ color: 'text.secondary' }}
        >
          <CloseIcon />
        </IconButton>
      </Box>

      <Box sx={{ overflow: 'auto', flexGrow: 1, p: 2 }}>
        {isLoading ? (
          <Typography color="text.secondary" align="center">
            {t('melodiq.session.loading')}
          </Typography>
        ) : history.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon sx={{ fontSize: 64 }} />}
            message={t('melodiq.no_history') || 'No History Yet'}
          />
        ) : (
          history.map((session) => (
            <HistorySessionItem
              key={session.id}
              session={session}
              selected={selectedSessions.has(session.id)}
              onToggle={() => handleToggleSelect(session.id)}
            />
          ))
        )}
      </Box>

      {/* Bottom Action Bar */}
      <Box
        sx={{
          p: 2,
          pb: `calc(16px + ${MINI_PLAYER_OFFSET})`,
          borderTop: 1,
          borderColor: 'divider',
          bgcolor: 'background.paper',
        }}
      >
        <Button
          variant="contained"
          fullWidth
          startIcon={<PlaylistAddIcon />}
          disabled={selectedSessions.size === 0}
          onClick={() => setPlaylistDialogOpen(true)}
        >
          {t('melodiq.add_selected_to_playlist') || `Add to Playlist (${selectedSessions.size})`}
        </Button>
      </Box>

      <AddToPlaylistDialog
        open={playlistDialogOpen}
        playlists={playlists}
        selectedPlaylistId={selectedPlaylistId}
        newPlaylistName={newPlaylistName}
        onSelectPlaylist={setSelectedPlaylistId}
        onNameChange={setNewPlaylistName}
        onClose={() => setPlaylistDialogOpen(false)}
        onConfirm={handleAddToPlaylist}
      />
    </Drawer>
  );
};
