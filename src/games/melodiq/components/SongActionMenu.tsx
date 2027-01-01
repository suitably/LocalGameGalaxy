import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  Divider,
  Typography,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
} from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrowRounded';
import AddToQueueIcon from '@mui/icons-material/AddToQueueRounded';
import PlaylistPlayIcon from '@mui/icons-material/PlaylistPlayRounded';
import QueueMusicIcon from '@mui/icons-material/QueueMusicRounded';
import FavoriteIcon from '@mui/icons-material/FavoriteRounded';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorderRounded';
import VideoLibraryIcon from '@mui/icons-material/VideoLibraryRounded';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import ZipIcon from '@mui/icons-material/FolderZipRounded';
import { useTranslation } from 'react-i18next';
import type { SongSource } from '../db';
import { isOnThisDevice } from '../logic/localSongMeta';
import { can } from '../logic/permissions';
import { canQueueNext } from '../logic/queueRoom';
import { SongAiMenuEntries, type SongAiMenuEntriesProps } from './SongAiMenuEntries';

interface SongActionMenuProps extends SongAiMenuEntriesProps {
  open: boolean;
  onClose: () => void;
  /** Shown as the dialog title; without a title the generic label is used. */
  songTitle?: string;
  songArtist?: string;
  isClient?: boolean;
  clientRole?: string;
  isTVConnected: boolean;
  /** Files in an opened folder are only read; a server can do more than delete. */
  songSource?: SongSource;
  onQueueOption: (action: 'play_now' | 'play_next' | 'add_end') => void;
  onAddToPlaylist: () => void;
  /** Favourite toggle (#636); none hides the entry. */
  isFavorite?: boolean;
  onToggleFavorite?: () => void;
  /** None hides the entry: the server key may not change songs (#2227). */
  onChangeVideo?: () => void;
  onDelete: () => void;
  /** Separation on another of the owner's devices; none hides it. */
  remoteSeparation?: React.ReactNode;
  /** Set for a song of another device: it cannot be changed here, only copied (the entry). */
  download?: React.ReactNode;
  /** Link that downloads the song folder as a ZIP (#569); none hides the entry. */
  archiveUrl?: string;
}

/** The action list shown when a song is picked: queue, playlist and server-side song tools. */
export const SongActionMenu: React.FC<SongActionMenuProps> = (props) => {
  const { t } = useTranslation();
  const { isClient, clientRole } = props;
  // a song of another device is only read
  const isAdmin = !props.download && (!isClient || can(clientRole, 'manage_songs'));
  const canPlayNow = !isClient || can(clientRole, 'force_play');

  return (
    <Dialog
      open={props.open}
      onClose={props.onClose}
      aria-label={props.songTitle ? undefined : t('melodiq.song_actions')}
    >
      <DialogTitle sx={{ maxWidth: '100%', minWidth: 0 }}>
        {props.songTitle ? (
          <>
            <Typography variant="h6" component="span" noWrap sx={{ display: 'block' }}>
              {props.songTitle}
            </Typography>
            {props.songArtist && (
              <Typography
                variant="body2"
                color="text.secondary"
                component="span"
                noWrap
                sx={{ display: 'block' }}
              >
                {props.songArtist}
              </Typography>
            )}
          </>
        ) : (
          t('melodiq.song_actions')
        )}
      </DialogTitle>
      <DialogContent>
        <List>
          {canPlayNow && (
            <ListItemButton onClick={() => props.onQueueOption('play_now')}>
              <ListItemIcon>
                <PlayArrowIcon />
              </ListItemIcon>
              <ListItemText
                primary={t('melodiq.play_now')}
                secondary={
                  props.isTVConnected
                    ? t('melodiq.play_now_tv_desc')
                    : t('melodiq.play_now_locally_desc')
                }
              />
            </ListItemButton>
          )}
          {(!isClient || canQueueNext(clientRole)) && (
            <ListItemButton onClick={() => props.onQueueOption('play_next')}>
              <ListItemIcon>
                <PlaylistPlayIcon />
              </ListItemIcon>
              <ListItemText
                primary={t('melodiq.play_next')}
                secondary={t('melodiq.play_next_desc')}
              />
            </ListItemButton>
          )}
          <ListItemButton onClick={() => props.onQueueOption('add_end')}>
            <ListItemIcon>
              <AddToQueueIcon />
            </ListItemIcon>
            <ListItemText
              primary={t('melodiq.add_to_queue')}
              secondary={t('melodiq.add_end_desc')}
            />
          </ListItemButton>
          {props.onToggleFavorite && (
            <ListItemButton onClick={props.onToggleFavorite}>
              <ListItemIcon>
                {props.isFavorite ? <FavoriteIcon color="error" /> : <FavoriteBorderIcon />}
              </ListItemIcon>
              <ListItemText
                primary={t(
                  props.isFavorite
                    ? 'melodiq.library.remove_favorite'
                    : 'melodiq.library.add_favorite',
                )}
              />
            </ListItemButton>
          )}
          {!isClient && (
            <ListItemButton onClick={props.onAddToPlaylist}>
              <ListItemIcon>
                <QueueMusicIcon />
              </ListItemIcon>
              <ListItemText
                primary={t('melodiq.add_to_playlist')}
                secondary={t('melodiq.add_to_playlist_desc')}
              />
            </ListItemButton>
          )}
          {props.download}
          {isAdmin && props.songSource !== 'local' && <Divider />}
          {isAdmin && !isOnThisDevice({ source: props.songSource }) && (
            <>
              {props.onChangeVideo && (
                <ListItemButton onClick={props.onChangeVideo}>
                  <ListItemIcon>
                    <VideoLibraryIcon />
                  </ListItemIcon>
                  <ListItemText
                    primary={t('melodiq.change_video_title')}
                    secondary={t('melodiq.change_video_desc')}
                  />
                </ListItemButton>
              )}
              <SongAiMenuEntries {...props} />
              {props.remoteSeparation}
              {props.archiveUrl && (
                <ListItemButton component="a" href={props.archiveUrl} download>
                  <ListItemIcon>
                    <ZipIcon />
                  </ListItemIcon>
                  <ListItemText
                    primary={t('melodiq.download_zip_title')}
                    secondary={t('melodiq.download_zip_desc')}
                  />
                </ListItemButton>
              )}
            </>
          )}
          {isAdmin && props.songSource !== 'local' && (
            <ListItemButton onClick={props.onDelete} sx={{ color: 'error.main' }}>
              <ListItemIcon sx={{ color: 'error.main' }}>
                <DeleteIcon />
              </ListItemIcon>
              <ListItemText
                primary={t('melodiq.delete_song_title')}
                secondary={t(
                  props.songSource === 'device'
                    ? 'melodiq.device_songs.delete_desc'
                    : 'melodiq.delete_song_desc',
                )}
              />
            </ListItemButton>
          )}
        </List>
      </DialogContent>
    </Dialog>
  );
};
