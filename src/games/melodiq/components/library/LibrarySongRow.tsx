import React from 'react';
import {
  Avatar,
  IconButton,
  ListItem,
  ListItemAvatar,
  ListItemButton,
  ListItemText,
} from '@mui/material';
import MusicNoteIcon from '@mui/icons-material/MusicNoteRounded';
import FavoriteIcon from '@mui/icons-material/FavoriteRounded';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorderRounded';
import MoreVertIcon from '@mui/icons-material/MoreVertRounded';
import { useTranslation } from 'react-i18next';
import { type SongMeta } from '../../db';
import { type SongRowActions } from './types';
import { SeparationFailedIcon } from '../SeparationFailedIcon';
import { coverUrlOf } from '../../logic/songStatus';

interface LibrarySongRowProps extends SongRowActions {
  song: SongMeta;
  /** Second line; defaults to the artist. */
  secondary?: string;
}

/** One song in the library lists: tap picks it, the menu button opens its actions, heart toggles favourite. */
export const LibrarySongRow: React.FC<LibrarySongRowProps> = ({
  song,
  secondary,
  isFavorite,
  onToggleFavorite,
  isSinger,
  onSelect,
  onLongPress,
}) => {
  const { t } = useTranslation();
  const favorite = isFavorite(song.id);
  const cover = coverUrlOf(song) ?? undefined;
  return (
    <ListItem
      disablePadding
      sx={{ '& .MuiListItemButton-root': { pr: isSinger ? 7 : 12 } }}
      secondaryAction={
        <>
          <IconButton
            aria-label={t(
              favorite ? 'melodiq.library.remove_favorite' : 'melodiq.library.add_favorite',
            )}
            aria-pressed={favorite}
            onClick={() => onToggleFavorite(song.id)}
          >
            {favorite ? <FavoriteIcon color="error" /> : <FavoriteBorderIcon />}
          </IconButton>
          {!isSinger && (
            <IconButton
              edge="end"
              aria-label={t('melodiq.a11y.more_actions')}
              onClick={() => onLongPress(song)}
            >
              <MoreVertIcon />
            </IconButton>
          )}
        </>
      }
    >
      <ListItemButton onClick={isSinger ? undefined : () => onSelect(song)}>
        <ListItemAvatar>
          <Avatar variant="rounded" src={cover}>
            <MusicNoteIcon />
          </Avatar>
        </ListItemAvatar>
        <ListItemText
          primary={song.title}
          secondary={
            <>
              <SeparationFailedIcon failure={song.separationFailure} sx={{ mr: 0.5 }} />
              {secondary ?? song.artist}
            </>
          }
          primaryTypographyProps={{ noWrap: true }}
          secondaryTypographyProps={{ noWrap: true }}
        />
      </ListItemButton>
    </ListItem>
  );
};
