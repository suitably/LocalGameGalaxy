import React, { useState } from 'react';
import { Box, Typography, Button, List, Switch, FormControlLabel } from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import PlaylistPlayIcon from '@mui/icons-material/PlaylistPlayRounded';
import { useTranslation } from 'react-i18next';
import { usePlaylists } from '../hooks/usePlaylists';
import { type LibraryPlaylist as Playlist } from '../../../modules/song-library';
import { PlaylistRow } from './PlaylistRow';
import { normalizePlaylistName } from '../logic/playlistName';
import { PlaylistNameDialog } from './PlaylistNameDialog';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';

interface MelodiqPlaylistsProps {
  onSelectPlaylist: (playlist: Playlist) => void;
}

export const MelodiqPlaylists: React.FC<MelodiqPlaylistsProps> = ({ onSelectPlaylist }) => {
  const { t } = useTranslation();
  const {
    playlists,
    showGlobalPlaylists,
    setShowGlobalPlaylists,
    storeKind,
    createPlaylist,
    deletePlaylist,
    updatePlaylistName,
  } = usePlaylists();

  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editPlaylist, setEditPlaylist] = useState<Playlist | null>(null);
  const [editName, setEditName] = useState('');
  const [playlistToDelete, setPlaylistToDelete] = useState<string | null>(null);

  const handleCreate = async () => {
    const name = normalizePlaylistName(newPlaylistName);
    if (name) {
      await createPlaylist(name);
      setNewPlaylistName('');
      setCreateDialogOpen(false);
    }
  };

  const handleEdit = async () => {
    const name = normalizePlaylistName(editName);
    if (editPlaylist && name) {
      await updatePlaylistName(editPlaylist.id, name);
      setEditDialogOpen(false);
      setEditPlaylist(null);
    }
  };

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* the tab or the header already names the view: no title of its own */}
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 1,
          px: { xs: 2, sm: 3 },
          py: 1.5,
        }}
      >
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={() => setCreateDialogOpen(true)}
          sx={{ borderRadius: 999, px: 3 }}
        >
          {t('melodiq.create_playlist')}
        </Button>
        <Box sx={{ flexGrow: 1 }} />
        {storeKind === 'companion' && (
          <FormControlLabel
            control={
              <Switch
                checked={showGlobalPlaylists}
                onChange={(e) => setShowGlobalPlaylists(e.target.checked)}
                color="primary"
              />
            }
            label={t('melodiq.global_playlists')}
          />
        )}
      </Box>

      <Box sx={{ flexGrow: 1, overflow: 'auto' }}>
        {playlists.length === 0 ? (
          <Box sx={{ textAlign: 'center', mt: 8, opacity: 0.6 }}>
            <PlaylistPlayIcon sx={{ fontSize: 64, mb: 2 }} />
            <Typography variant="h6">{t('melodiq.no_playlists')}</Typography>
          </Box>
        ) : (
          <List disablePadding>
            {playlists.map((playlist) => (
              <PlaylistRow
                key={playlist.id}
                playlist={playlist}
                onSelect={() => onSelectPlaylist(playlist)}
                onEdit={() => {
                  setEditPlaylist(playlist);
                  setEditName(playlist.name);
                  setEditDialogOpen(true);
                }}
                onDelete={() => setPlaylistToDelete(playlist.id)}
              />
            ))}
          </List>
        )}
      </Box>

      <PlaylistNameDialog
        open={createDialogOpen}
        title={t('melodiq.create_playlist')}
        confirmLabel={t('melodiq.create')}
        name={newPlaylistName}
        onNameChange={setNewPlaylistName}
        onClose={() => setCreateDialogOpen(false)}
        onConfirm={handleCreate}
      />

      <PlaylistNameDialog
        open={editDialogOpen}
        title={t('melodiq.edit_playlist')}
        confirmLabel={t('common.save')}
        name={editName}
        onNameChange={setEditName}
        onClose={() => setEditDialogOpen(false)}
        onConfirm={handleEdit}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(playlistToDelete)}
        title={t('melodiq.delete_playlist')}
        message={t('melodiq.confirm_delete_playlist')}
        confirmColor="error"
        confirmText={t('common.delete')}
        onConfirm={() => {
          if (playlistToDelete) {
            deletePlaylist(playlistToDelete);
            setPlaylistToDelete(null);
          }
        }}
        onCancel={() => setPlaylistToDelete(null)}
      />
    </Box>
  );
};
