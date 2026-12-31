import React from 'react';
import {
  Avatar,
  Box,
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
import { StartingRing } from '../StartingRing';
import { useSongCover } from '../../hooks/useSongCover';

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
  isGuest,
  onSelect,
  onLongPress,
}) => {
  const { t } = useTranslation();
  const favorite = isFavorite(song.id);
  const cover = useSongCover(song) ?? undefined;
  return (
    <ListItem
      disablePadding
      sx={{ '& .MuiListItemButton-root': { pr: isGuest ? 7 : 12 } }}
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
          {!isGuest && (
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
      <ListItemButton onClick={() => onSelect(song)}>
        <ListItemAvatar>
          <Box sx={{ position: 'relative', width: 40, borderRadius: 1 }}>
            <Avatar variant="rounded" src={cover}>
              <MusicNoteIcon />
            </Avatar>
            <StartingRing songId={song.id} size={24} />
          </Box>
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
