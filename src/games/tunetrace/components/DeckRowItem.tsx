/**
 * One card in the list of the deck editor [ID: GAME-TUNETRACE-DECK-ROW]
 */
import React from 'react';
import {
  Box,
  Chip,
  IconButton,
  ListItem,
  ListItemButton,
  ListItemText,
  Typography,
} from '@mui/material';
import UndoIcon from '@mui/icons-material/UndoRounded';
import { useTranslation } from 'react-i18next';
import type { DeckRow } from '../logic/deckRows';

interface DeckRowItemProps {
  row: DeckRow;
  /** The change was submitted for everyone. */
  isSent: boolean;
  onOpen: (row: DeckRow) => void;
  onUndo: (row: DeckRow) => void;
}

/** Every change reads all decks anew, so the same card comes as another object. */
const isSame = (a: DeckRowItemProps, b: DeckRowItemProps) =>
  a.onOpen === b.onOpen &&
  a.onUndo === b.onUndo &&
  a.isSent === b.isSent &&
  JSON.stringify(a.row) === JSON.stringify(b.row);

export const DeckRowItem = React.memo<DeckRowItemProps>(({ row, isSent, onOpen, onUndo }) => {
  const { t } = useTranslation();
  const { song, change, problems } = row;
  const number = Number(row.number);
  const isRemoved = change === 'removed';
  const marks = [...(change ? [change] : []), ...(isSent ? ['sent' as const] : []), ...problems];

  const content = (
    <>
      <Typography
        component="span"
        color="text.secondary"
        sx={{ width: 48, flexShrink: 0, fontVariantNumeric: 'tabular-nums' }}
      >
        {number}
      </Typography>
      <Box sx={{ minWidth: 0, flexGrow: 1 }}>
        <ListItemText
          sx={{ my: 0, overflowWrap: 'anywhere' }}
          primary={song.title}
          secondary={[song.artist, song.year].filter(Boolean).join(' · ')}
          slotProps={{ primary: { sx: isRemoved ? { textDecoration: 'line-through' } : {} } }}
        />
        {marks.length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mt: 0.5 }}>
            {marks.map((mark) => (
              <Chip
                key={mark}
                size="small"
                variant="outlined"
                color={mark === 'sent' ? 'success' : mark === change ? 'primary' : 'warning'}
                label={t(`games.tunetrace.edit.mark.${mark}`)}
              />
            ))}
          </Box>
        )}
      </Box>
    </>
  );

  return (
    <ListItem
      disablePadding
      // Hundreds of rows: the browser lays out only those near the screen.
      sx={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 64px' }}
      secondaryAction={
        change && (
          <IconButton
            edge="end"
            aria-label={t('games.tunetrace.edit.undo', { number })}
            onClick={() => onUndo(row)}
          >
            <UndoIcon />
          </IconButton>
        )
      }
    >
      {isRemoved ? (
        <Box sx={{ display: 'flex', alignItems: 'center', width: '100%', py: 1, pl: 2, pr: 6 }}>
          {content}
        </Box>
      ) : (
        <ListItemButton onClick={() => onOpen(row)}>{content}</ListItemButton>
      )}
    </ListItem>
  );
}, isSame);
