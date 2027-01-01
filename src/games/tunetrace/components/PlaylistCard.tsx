/**
 * Playlists to play from; decks can be edited and deleted [ID: GAME-TUNETRACE-PLAYLISTS]
 */
import React, { Fragment, useState } from 'react';
import {
  Box,
  Button,
  Card,
  IconButton,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/AddRounded';
import DeleteIcon from '@mui/icons-material/DeleteRounded';
import DownloadIcon from '@mui/icons-material/DownloadRounded';
import EditIcon from '@mui/icons-material/EditRounded';
import TimelineIcon from '@mui/icons-material/TimelineRounded';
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
  onPlayTimeline: (deck: Deck) => void;
  /** The player knows that the editor shows the solutions. */
  onEdit: (deck: Deck) => void;
  onLoadMore: () => void;
  onCreate: () => void;
}

export const PlaylistCard: React.FC<PlaylistCardProps> = ({
  decks,
  isReady,
  onPlay,
  onPlayTimeline,
  onEdit,
  onLoadMore,
  onCreate,
}) => {
  const { t } = useTranslation();
  const [deleting, setDeleting] = useState<Deck | null>(null);
  const [opening, setOpening] = useState<Deck | null>(null);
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
          <Fragment key={deck.id}>
            <ListItem
              disablePadding
              secondaryAction={
                <Box sx={{ display: 'flex' }}>
                  <IconButton
                    aria-label={t('games.tunetrace.edit.open', { name: nameOf(deck) })}
                    onClick={() => setOpening(deck)}
                  >
                    <EditIcon />
                  </IconButton>
                  <IconButton
                    edge="end"
                    aria-label={t('games.tunetrace.playlists.delete', { name: nameOf(deck) })}
                    onClick={() => setDeleting(deck)}
                  >
                    <DeleteIcon />
                  </IconButton>
                </Box>
              }
            >
              {/* Room for two buttons; the theme leaves it for one. */}
              <ListItemButton
                disabled={!Object.keys(deck.cards).length}
                sx={{ '&&': { pr: 12 } }}
                onClick={() => onPlay(deck)}
              >
                <ListItemText
                  primary={nameOf(deck)}
                  secondary={t('games.tunetrace.playlists.songs', {
                    count: Object.keys(deck.cards).length,
                  })}
                />
              </ListItemButton>
            </ListItem>
            <ListItem disablePadding sx={{ pl: 1, pb: 1 }}>
              <Button
                size="small"
                startIcon={<TimelineIcon />}
                disabled={!Object.keys(deck.cards).length}
                aria-label={t('games.tunetrace.timeline.play_deck', { name: nameOf(deck) })}
                onClick={() => onPlayTimeline(deck)}
              >
                {t('games.tunetrace.timeline.play')}
              </Button>
            </ListItem>
          </Fragment>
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
      <Button fullWidth startIcon={<AddIcon />} sx={{ mt: 1 }} onClick={onCreate}>
        {t('games.tunetrace.create.title')}
      </Button>
      <ConfirmDialog
        open={opening !== null}
        title={t('games.tunetrace.edit.spoiler_title')}
        message={t('games.tunetrace.edit.spoiler')}
        confirmText={t('games.tunetrace.edit.spoiler_open')}
        onCancel={() => setOpening(null)}
        onConfirm={() => {
          if (opening) onEdit(opening);
          setOpening(null);
        }}
      />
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
