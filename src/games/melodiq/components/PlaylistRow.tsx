import React from 'react';
import {
  Avatar,
  IconButton,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import EditIcon from '@mui/icons-material/EditRounded';
import PlaylistPlayIcon from '@mui/icons-material/PlaylistPlayRounded';
import { useTranslation } from 'react-i18next';
import { type LibraryPlaylist as Playlist } from '../../../modules/song-library';

interface PlaylistRowProps {
  playlist: Playlist;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** One playlist in the list: tap opens it; own playlists get rename and delete buttons. */
export const PlaylistRow: React.FC<PlaylistRowProps> = ({
  playlist,
  onSelect,
  onEdit,
  onDelete,
}) => {
  const { t } = useTranslation();
  const owner =
    !playlist.mine && playlist.ownerName
      ? ` · ${t('melodiq.library.shared_by', { name: playlist.ownerName })}`
      : playlist.shared
        ? ` · ${t('melodiq.library.shared')}`
        : '';
  return (
    <ListItem
      disablePadding
      sx={{ '& .MuiListItemButton-root': { pr: playlist.mine ? 12 : 2 } }}
      secondaryAction={
        playlist.mine && (
          <>
            <IconButton aria-label={t('melodiq.a11y.edit')} onClick={onEdit}>
              <EditIcon />
            </IconButton>
            <IconButton edge="end" aria-label={t('common.delete')} color="error" onClick={onDelete}>
              <DeleteIcon />
            </IconButton>
          </>
        )
      }
    >
      <ListItemButton onClick={onSelect}>
        <ListItemAvatar>
          <Avatar variant="rounded">
            <PlaylistPlayIcon />
          </Avatar>
        </ListItemAvatar>
        <ListItemText
          primary={playlist.name}
          secondary={`${t('melodiq.library.songs', { count: playlist.songs.length })}${owner}`}
          slotProps={{ primary: { noWrap: true }, secondary: { noWrap: true } }}
        />
      </ListItemButton>
    </ListItem>
  );
};
