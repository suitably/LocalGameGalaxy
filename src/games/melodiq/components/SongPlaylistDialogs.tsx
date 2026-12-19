import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
} from '@mui/material';
import QueueMusicIcon from '@mui/icons-material/QueueMusicRounded';
import AddIcon from '@mui/icons-material/AddRounded';
import { EmptyState } from '../../../components/common/EmptyState';
import { useTranslation } from 'react-i18next';
import { PlaylistNameDialog } from './PlaylistNameDialog';

interface PlaylistRef {
  id: string;
  name: string;
}

interface SongPlaylistDialogsProps {
  playlists: PlaylistRef[];
  selectOpen: boolean;
  onCloseSelect: () => void;
  onPick: (playlistId: string) => void;
  createOpen: boolean;
  onOpenCreate: () => void;
  onCloseCreate: () => void;
  name: string;
  onNameChange: (name: string) => void;
  onSubmit: () => Promise<void>;
}

/** "Add to playlist" picker and the nested "create playlist" dialog (shared `PlaylistNameDialog`). */
export const SongPlaylistDialogs: React.FC<SongPlaylistDialogsProps> = ({
  playlists,
  selectOpen,
  onCloseSelect,
  onPick,
  createOpen,
  onOpenCreate,
  onCloseCreate,
  name,
  onNameChange,
  onSubmit,
}) => {
  const { t } = useTranslation();
  return (
    <>
      <Dialog open={selectOpen} onClose={onCloseSelect}>
        <DialogTitle>{t('melodiq.select_playlist')}</DialogTitle>
        <DialogContent>
          {playlists.length === 0 ? (
            <EmptyState message={t('melodiq.no_playlists')} dense />
          ) : (
            <List>
              {playlists.map((p) => (
                <ListItemButton key={p.id} onClick={() => onPick(p.id)}>
                  <ListItemIcon>
                    <QueueMusicIcon />
                  </ListItemIcon>
                  <ListItemText primary={p.name} />
                </ListItemButton>
              ))}
            </List>
          )}
          <Divider />
          <List>
            <ListItemButton onClick={onOpenCreate}>
              <ListItemIcon>
                <AddIcon />
              </ListItemIcon>
              <ListItemText primary={t('melodiq.create_playlist')} />
            </ListItemButton>
          </List>
        </DialogContent>
      </Dialog>

      <PlaylistNameDialog
        open={createOpen}
        title={t('melodiq.create_playlist')}
        confirmLabel={t('common.save')}
        name={name}
        onNameChange={onNameChange}
        onClose={onCloseCreate}
        onConfirm={onSubmit}
      />
    </>
  );
};
