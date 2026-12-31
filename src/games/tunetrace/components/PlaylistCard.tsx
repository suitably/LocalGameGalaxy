/**
 * Playlists to play from; loaded decks can be deleted [ID: GAME-TUNETRACE-PLAYLISTS]
 */
import React, { useState } from 'react';
import {
  Button,
  Card,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import DownloadIcon from '@mui/icons-material/DownloadRounded';
import { useTranslation } from 'react-i18next';
import { ConfirmDialog } from '../../../components/common/ConfirmDialog';
import { SETUP_CARD_PADDING } from '../../../modules/player-management';
import { deleteDeck } from '../logic/library';
import type { Deck } from '../logic/types';

interface PlaylistCardProps {
  decks: readonly Deck[];
  /** False until it is known which decks the device has. */
  isReady: boolean;
  onPlay: (deck: Deck) => void;
  onLoadMore: () => void;
}

export const PlaylistCard: React.FC<PlaylistCardProps> = ({
  decks,
  isReady,
  onPlay,
  onLoadMore,
}) => {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState<Deck | null>(null);
  const isEmpty = isReady && !decks.length;
  const addedTo = (deck: Deck | null) =>
    Object.values(deck?.cards ?? {}).filter(({ added }) => added).length;
  const nameOf = (deck: Deck) =>
    deck.name ?? t('games.tunetrace.playlists.unnamed', { id: deck.id });

  return (
    <Card variant="outlined" sx={{ p: SETUP_CARD_PADDING }}>
      <Typography variant="h6" component="h2">
        {t('games.tunetrace.playlists.title')}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {t(isEmpty ? 'games.tunetrace.playlists.empty' : 'games.tunetrace.playlists.hint')}
      </Typography>
      <List disablePadding sx={{ my: 1 }}>
        {decks.map((deck) => (
          <ListItem
            key={deck.id}
            disablePadding
            secondaryAction={
              <IconButton
                edge="end"
                aria-label={t('games.tunetrace.playlists.delete', { name: nameOf(deck) })}
                onClick={() => setDeleting(deck)}
              >
                <DeleteIcon />
              </IconButton>
            }
          >
            <ListItemButton onClick={() => onPlay(deck)}>
              <ListItemText
                primary={nameOf(deck)}
                secondary={t('games.tunetrace.playlists.songs', {
                  count: Object.keys(deck.cards).length,
                })}
              />
            </ListItemButton>
          </ListItem>
        ))}
      </List>
      <Button
        variant={isEmpty ? 'contained' : 'outlined'}
        fullWidth
        startIcon={<DownloadIcon />}
        onClick={onLoadMore}
      >
        {t(isEmpty ? 'games.tunetrace.load.title' : 'games.tunetrace.load.open')}
      </Button>
      <Typography variant="body2" color="text.secondary" align="center" sx={{ mt: 1 }}>
        {t('games.tunetrace.load.privacy')}
      </Typography>
      <ConfirmDialog
        open={deleting !== null}
        message={[
          t('games.tunetrace.playlists.delete_question', {
            name: deleting ? nameOf(deleting) : '',
          }),
          ...(addedTo(deleting)
            ? [t('games.tunetrace.playlists.delete_added', { count: addedTo(deleting) })]
            : []),
        ].join(' ')}
        confirmText={t('common.delete')}
        confirmColor="error"
        onCancel={() => setDeleting(null)}
        onConfirm={() => {
          if (deleting) void deleteDeck(deleting.id);
          setDeleting(null);
        }}
      />
    </Card>
  );
};
